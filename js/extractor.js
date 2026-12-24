import { state } from "./state.js";
import { dom } from "./dom.js";
import {
  formatNumber,
  getCategory,
  normalizeDiscordUrl,
  extractDateFromFilename,
  initSql,
  getSubfolder,
  clearAllBlobUrls,
  renderBadgeUI
} from "./utils.js";
import { buildAttachmentName } from "./attachment-name.js";
import { updateTimelineBounds, updateRawPaginationUI, applyRawFiltersAndPaginate } from "./raw-browser.js";
import { updateAiTimelineBounds, applyAiFiltersAndPaginate } from "./ai-search.js";
import { openCompletionModal } from "./modals.js";
import { downloadAttachments, findSavedAttachments } from "./downloader.js";
import { canPickFolders, openBrowserWarning } from "./browser-support.js";

const CORRUPT_ZIP_MESSAGE = "This zip file is corrupt or incomplete. Download package.zip from Discord again and retry.";

async function assertCompleteZip(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    throw new Error("This file is not a zip. Select the package.zip you received from Discord.");
  }
  // Every complete zip ends with an "end of central directory" record (22 bytes + up to 64 KB comment).
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) return;
  }
  throw new Error(CORRUPT_ZIP_MESSAGE);
}

export async function extractAllAttachments(file, maxLimit = null, signal = null) {
  await assertCompleteZip(file);
  const manifest = [];
  const seen = new Map();
  const attachmentUrlRegex = /https?:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\/([0-9]+)\/([0-9]{1,20})\/([^\s"',?]+)(?:\?[^\s"',]*)?/gi;

  // Lists each attachment ID once. The original record beats links pasted in
  // message text; between links, the latest expiry wins since old ones are dead.
  // Returns true once maxLimit is reached.
  function addAttachments(text, timestamp, isRecord) {
    for (const [fullUrl, , attachId, originalName] of text.matchAll(attachmentUrlRegex)) {
      const rank = isRecord ? Infinity : parseInt(fullUrl.match(/[?&]ex=([0-9a-f]+)/i)?.[1] || "0", 16);
      const previous = seen.get(attachId);
      if (previous && rank <= previous.rank) continue;

      const { filename, ext } = buildAttachmentName(attachId, normalizeDiscordUrl(originalName), timestamp);
      const item = {
        id: previous ? previous.id : manifest.length,
        filename,
        originalName,
        ext,
        category: getCategory(ext),
        timestamp: extractDateFromFilename(filename),
        url: normalizeDiscordUrl(fullUrl),
        blobUrl: null,
        fileHandle: null,
        ocrText: "",
        visualTags: ""
      };
      manifest[item.id] = item;
      seen.set(attachId, { id: item.id, rank });

      if (maxLimit && manifest.length >= maxLimit) return true;
    }
    return false;
  }

  return new Promise((resolve, reject) => {
    let zipError = null;
    const unzipper = new fflate.Unzip();
    unzipper.register(fflate.UnzipInflate);

    unzipper.onfile = (entry) => {
      if (entry.name.includes("messages") && (entry.name.endsWith(".json") || entry.name.endsWith(".csv"))) {
        const textChunks = [];
        let bytesRead = 0;
        const decoder = new TextDecoder("utf-8");

        entry.ondata = (err, chunk, final) => {
          if (err) {
            zipError = err;
            return;
          }
          textChunks.push(decoder.decode(chunk, { stream: !final }));
          bytesRead += chunk.length;

          if (final) {
            // Damaged data can still decompress without an error. The size is unknown for streamed zips.
            if (entry.originalSize !== undefined && bytesRead !== entry.originalSize) {
              zipError = new Error(`${entry.name} has the wrong size`);
              return;
            }
            const rawContent = textChunks.join("");
            try {
              const messages = JSON.parse(rawContent);
              if (Array.isArray(messages)) {
                for (const msg of messages) {
                  const timestamp = msg.Timestamp || msg.timestamp || "";
                  if (addAttachments(String(msg.Contents || msg.content || ""), timestamp, false) ||
                      addAttachments(String(msg.Attachments || ""), timestamp, true)) {
                    resolve(manifest.slice(0, maxLimit));
                    return;
                  }
                }
                return;
              }
            } catch (err) {
              if (err instanceof SyntaxError && entry.name.endsWith(".json") && rawContent.trim()) {
                zipError = err;
                return;
              }
            }

            if (addAttachments(rawContent, "", false)) resolve(manifest.slice(0, maxLimit));
          }
        };
        entry.start();
      }
    };

    const reader = file.stream().getReader();
    function pushToUnzipper(chunk, final) {
      try {
        unzipper.push(chunk, final);
      } catch (err) {
        zipError = err;
      }
      if (zipError) throw new Error(CORRUPT_ZIP_MESSAGE, { cause: zipError });
    }
    async function pump() {
      while (true) {
        signal?.throwIfAborted();
        const { done, value } = await reader.read();
        if (done) {
          pushToUnzipper(new Uint8Array(0), true);
          resolve(maxLimit ? manifest.slice(0, maxLimit) : manifest);
          break;
        }
        pushToUnzipper(value, false);
      }
    }
    pump().catch(reject);
  });
}

export async function openExistingFolder(providedHandle = null) {
  if (!canPickFolders()) {
    openBrowserWarning();
    return;
  }
  if (state.isExtractionRunning) {
    alert("An export is still running. Wait for it to finish or cancel it before opening a folder.");
    return;
  }
  if (state.isFolderLoading) return;
  state.isFolderLoading = true;
  try {
    let pickedHandle = providedHandle;
    if (!pickedHandle) {
      pickedHandle = await window.showDirectoryPicker({ 
        mode: "read",
        startIn: "downloads"
      });
    }
    
    let targetHandle = pickedHandle;
    if (pickedHandle.name !== "disdump-download") {
      try {
        targetHandle = await pickedHandle.getDirectoryHandle("disdump-download");
      } catch {
        targetHandle = pickedHandle;
      }
    }

    window.switchTab("tabRawBrowser");
    dom.downloadStatusBar.classList.remove("hidden");
    dom.dlStatusTitle.textContent = "Scanning folder...";
    dom.dlStatusDetail.textContent = "Discovering files...";
    dom.dlProgressBar.style.width = "10%";

    clearAllBlobUrls();
    state.allMediaRegistry = [];
    state.rawCategoryCounts = { image: 0, video: 0, audio: 0, doc: 0, other: 0 };
    state.folderHandleCache.clear();
    state.hasIndexedDbLoaded = false;

    let dbFileHandle = null;
    let dbSourceName = null;

    try {
      dbFileHandle = await targetHandle.getFileHandle("screenshots.db");
      dbSourceName = "screenshots.db (Local Index)";
    } catch {
      try {
        dbFileHandle = await targetHandle.getFileHandle("demo.db");
        dbSourceName = "demo.db (Previous Demo Index)";
      } catch {}
    }

    let searchMap = new Map();
    if (dbFileHandle) {
      try {
        const f = await dbFileHandle.getFile();
        await initSql();
        state.activeDb = new state.sqlEngine.Database(new Uint8Array(await f.arrayBuffer()));
        const res = state.activeDb.exec("SELECT image_filename, ocr_text, visual_tags FROM screenshot_search");
        if (res.length) {
          for (const [fname, ocr, tags] of res[0].values) {
            searchMap.set(fname, { ocr: ocr || "", tags: tags || "" });
          }
          state.hasIndexedDbLoaded = true;
        }
      } catch (err) {
        console.warn("Could not query SQLite table", err);
      }
    }

    const dirEntries = [];
    for await (const entry of targetHandle.values()) {
      if (entry.kind === "directory") dirEntries.push(entry);
    }

    let scannedFilesCount = 0;
    const totalDirs = dirEntries.length || 1;

    for (let d = 0; d < dirEntries.length; d++) {
      const handle = dirEntries[d];
      const folderName = handle.name;

      try {
        for await (const fileHandle of handle.values()) {
          if (fileHandle.kind === "file") {
            const fileName = fileHandle.name;
            const ext = fileName.split(".").pop().toLowerCase();
            const cat = getCategory(ext);
            const dbMatch = searchMap.get(fileName) || { ocr: "", tags: "" };

            state.rawCategoryCounts[cat] = (state.rawCategoryCounts[cat] || 0) + 1;

            state.allMediaRegistry.push({
              id: state.allMediaRegistry.length,
              filename: fileName,
              ext: ext,
              category: cat,
              timestamp: extractDateFromFilename(fileName),
              fileHandle: fileHandle,
              blobUrl: null,
              url: null,
              ocrText: dbMatch.ocr,
              visualTags: dbMatch.tags
            });

            scannedFilesCount++;
            if (scannedFilesCount % 150 === 0) {
              const approxProgress = Math.min(88, 15 + Math.floor((d / totalDirs) * 70));
              dom.dlProgressBar.style.width = `${approxProgress}%`;
              dom.dlStatusDetail.textContent = `Reading /${folderName} • Found ${formatNumber(scannedFilesCount)} files...`;
              renderBadgeUI();
            }
          }
        }
      } catch (dirErr) {
        console.warn(`Could not read '${folderName}':`, dirErr);
      }

      const dirProgress = Math.min(90, 15 + Math.floor(((d + 1) / totalDirs) * 75));
      dom.dlProgressBar.style.width = `${dirProgress}%`;
      dom.dlStatusDetail.textContent = `Completed /${folderName} • Found ${formatNumber(scannedFilesCount)} files...`;
    }

    dom.dlProgressBar.style.width = "100%";
    dom.dlStatusTitle.textContent = "Folder Loaded";
    dom.dlStatusDetail.textContent = `Successfully loaded ${formatNumber(state.allMediaRegistry.length)} files.`;
    
    setTimeout(() => {
      if (!state.isExtractionRunning) dom.downloadStatusBar.classList.add("hidden");
    }, 3000);

    updateTimelineBounds();
    updateAiTimelineBounds();
    renderBadgeUI();
    applyRawFiltersAndPaginate();

    dom.aiIndexStatus.textContent = state.hasIndexedDbLoaded 
      ? `Loaded Local Archive (${formatNumber(state.allMediaRegistry.filter(i => i.visualTags || i.ocrText).length)} items with ${dbSourceName})`
      : `Sample Gallery (${formatNumber(state.demoMediaRegistry.length)} items) - No index found in your folder`;
  } catch (err) {
    dom.downloadStatusBar.classList.add("hidden");
    if (err.name === "SecurityError") {
      alert("Browser Security Notice: Browsers block selecting root folders (like Downloads or Desktop) directly. Please select a subfolder inside them instead (e.g. Downloads/MyMedia).");
    } else if (err.name !== "AbortError") {
      alert("Could not open folder: " + err.message);
    }
  } finally {
    state.isFolderLoading = false;
  }
}

export async function loadDemoVault() {
  try {
    await initSql();
    const dbResp = await fetch("demo/screenshots.db");
    if (!dbResp.ok) throw new Error("demo/screenshots.db not found");
    const dbBuf = await dbResp.arrayBuffer();

    state.activeDb = new state.sqlEngine.Database(new Uint8Array(dbBuf));
    const res = state.activeDb.exec("SELECT image_filename, ocr_text, visual_tags FROM screenshot_search");

    if (res.length > 0) {
      state.demoMediaRegistry = [];
      state.aiCategoryCounts = { image: 0, video: 0, audio: 0, doc: 0, other: 0 };

      for (const [filename, ocrText, visualTags] of res[0].values) {
        const ext = filename.split(".").pop().toLowerCase();
        const folder = (ext === "png") ? "png" : "jpg";
        const cat = getCategory(ext);
        state.aiCategoryCounts[cat] = (state.aiCategoryCounts[cat] || 0) + 1;

        state.demoMediaRegistry.push({
          id: state.demoMediaRegistry.length,
          filename: filename,
          ext: ext,
          category: cat,
          timestamp: extractDateFromFilename(filename),
          blobUrl: `demo/${folder}/${filename}`,
          fileHandle: null,
          url: null,
          ocrText: ocrText || "",
          visualTags: visualTags || ""
        });
      }

      updateAiTimelineBounds();
      renderBadgeUI();
      dom.aiIndexStatus.textContent = `Sample Gallery (${state.demoMediaRegistry.length} items)`;
      // The tab may already be open and showing an empty grid.
      applyAiFiltersAndPaginate();
    }
  } catch (err) {
    dom.aiIndexStatus.textContent = "No database loaded. Open a folder indexed with qwen-rtx.py.";
  }
}

function handleZipFileSelection(file) {
  if (!file) return;
  if (!canPickFolders()) {
    openBrowserWarning();
    return;
  }
  state.selectedZipFile = file;

  const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
  if (dom.selectedZipFilename) {
    dom.selectedZipFilename.textContent = `${file.name} (${sizeMb} MB)`;
  }
  
  if (dom.zipDropzonePrompt) dom.zipDropzonePrompt.classList.add("hidden");
  if (dom.zipSelectedInfo) dom.zipSelectedInfo.classList.remove("hidden");
  if (dom.btnStartExportPipeline) {
    dom.btnStartExportPipeline.classList.remove("hidden");
    dom.btnStartExportPipeline.disabled = state.isExtractionRunning;
  }
}

function setExtractionRunning(running) {
  state.isExtractionRunning = running;
  dom.btnStartExportPipeline.disabled = running;
}

function describeExportResult({ total, alreadySaved, saved, unavailable, failed }) {
  const parts = [];
  if (alreadySaved) parts.push(`${formatNumber(alreadySaved)} already saved`);
  if (saved || !alreadySaved) parts.push(`${formatNumber(saved)} saved`);
  if (unavailable) parts.push(`${formatNumber(unavailable)} unavailable`);
  if (failed) parts.push(`${formatNumber(failed)} failed`);
  const remaining = total - alreadySaved - saved - unavailable - failed;
  if (remaining) parts.push(`${formatNumber(remaining)} not downloaded`);
  return parts.join(" • ");
}

export function setupExtractorEvents() {
  // Zip Dropzone: Click
  if (dom.zipDropzone) {
    dom.zipDropzone.addEventListener("click", () => {
      if (!canPickFolders()) {
        openBrowserWarning();
        return;
      }
      if (dom.extractorZipInput) dom.extractorZipInput.click();
    });

    // Zip Dropzone: Drag & Drop
    dom.zipDropzone.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dom.zipDropzone.classList.add("drag-over");
    });

    dom.zipDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dom.zipDropzone.classList.add("drag-over");
    });

    dom.zipDropzone.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dom.zipDropzone.classList.remove("drag-over");
    });

    dom.zipDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dom.zipDropzone.classList.remove("drag-over");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleZipFileSelection(e.dataTransfer.files[0]);
      }
    });
  }

  // File Input change listener
  if (dom.extractorZipInput) {
    dom.extractorZipInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files.length > 0) {
        handleZipFileSelection(e.target.files[0]);
      }
    });
  }

  // Folder Dropzone: Click & Drag & Drop
  if (dom.folderDropzone) {
    dom.folderDropzone.addEventListener("click", () => openExistingFolder());

    dom.folderDropzone.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dom.folderDropzone.classList.add("drag-over");
    });

    dom.folderDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dom.folderDropzone.classList.add("drag-over");
    });

    dom.folderDropzone.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dom.folderDropzone.classList.remove("drag-over");
    });

    dom.folderDropzone.addEventListener("drop", async (e) => {
      e.preventDefault();
      dom.folderDropzone.classList.remove("drag-over");

      const items = e.dataTransfer ? e.dataTransfer.items : null;
      if (items && items.length > 0) {
        const item = items[0];
        if (item.getAsFileSystemHandle) {
          try {
            const handle = await item.getAsFileSystemHandle();
            if (handle && handle.kind === "directory") {
              openExistingFolder(handle);
              return;
            }
          } catch (err) {
            console.warn("Could not get directory handle via drop:", err);
          }
        }
      }
      openExistingFolder();
    });
  }

  // Pipeline Execution Button
  if (dom.btnStartExportPipeline) {
    dom.btnStartExportPipeline.addEventListener("click", async () => {
      if (!state.selectedZipFile || state.isExtractionRunning) return;
      if (state.isFolderLoading) {
        alert("A folder is still loading. Wait for it to finish before starting an export.");
        return;
      }
      setExtractionRunning(true);
      const controller = new AbortController();
      let cancelled = false;
      let started = false;
      dom.btnCancelExport.disabled = false;
      dom.btnCancelExport.onclick = () => {
        cancelled = true;
        dom.btnCancelExport.disabled = true;
        dom.dlStatusTitle.textContent = "Cancelling...";
        controller.abort();
      };

      try {
        const parentDirHandle = await window.showDirectoryPicker({ 
          mode: "readwrite",
          startIn: "downloads"
        });
        // Picking disdump-download itself resumes it instead of nesting another one inside.
        state.currentExportDirHandle = parentDirHandle.name === "disdump-download"
          ? parentDirHandle
          : await parentDirHandle.getDirectoryHandle("disdump-download", { create: true });
        
        clearAllBlobUrls();
        state.allMediaRegistry = [];
        state.rawCategoryCounts = { image: 0, video: 0, audio: 0, doc: 0, other: 0 };
        state.rawCurrentPage = 1;
        state.folderHandleCache.clear();
        state.hasIndexedDbLoaded = false;
        started = true;

        window.switchTab("tabRawBrowser");

        dom.downloadStatusBar.classList.remove("hidden");
        dom.btnCancelExport.classList.remove("hidden");
        dom.dlStatusTitle.textContent = "Scanning package.zip message history...";
        dom.dlStatusDetail.textContent = "";
        dom.dlProgressBar.style.width = "0%";

        const manifest = await extractAllAttachments(state.selectedZipFile, null, controller.signal);
        const totalFiles = manifest.length;
        if (!totalFiles) throw new Error("No Discord attachments were found in this zip. Make sure your data request included Messages.");

        dom.dlStatusTitle.textContent = "Checking for files already saved...";
        const alreadySavedItems = await findSavedAttachments(manifest, {
          rootHandle: state.currentExportDirHandle,
          signal: controller.signal,
          onProgress(checked, found) {
            dom.dlStatusDetail.textContent = `Checked ${formatNumber(checked)} of ${formatNumber(found)} existing files`;
          }
        });
        const alreadySaved = alreadySavedItems.length;
        const missing = manifest.filter((item) => !item.fileHandle);

        for (const item of alreadySavedItems) {
          state.rawCategoryCounts[item.category] = (state.rawCategoryCounts[item.category] || 0) + 1;
          state.allMediaRegistry.push(item);
        }
        if (alreadySaved && missing.length) {
          renderBadgeUI();
          applyRawFiltersAndPaginate();
          dom.dlProgressBar.style.width = `${((alreadySaved / totalFiles) * 100).toFixed(1)}%`;
        }
        dom.dlStatusTitle.textContent = `Downloading & sorting ${formatNumber(missing.length)} attachments...`;
        dom.dlStatusDetail.textContent = alreadySaved ? `${formatNumber(alreadySaved)} already saved` : "";

        let lastUiUpdate = Date.now();
        let hasRenderedLiveInitialBatch = alreadySaved >= 30;

        const downloadResult = await downloadAttachments(missing, {
          controller,
          getFolder: (ext) => getSubfolder(state.currentExportDirHandle, ext),
          onSaved(item) {
            state.rawCategoryCounts[item.category] = (state.rawCategoryCounts[item.category] || 0) + 1;
            state.allMediaRegistry.push(item);

            if (!hasRenderedLiveInitialBatch && state.allMediaRegistry.length >= 30) {
              hasRenderedLiveInitialBatch = true;
              applyRawFiltersAndPaginate();
            }
          },
          onRateLimit(waitMs) {
            if (cancelled) return;
            dom.dlStatusDetail.textContent = `Discord is limiting requests. Pausing for ${formatNumber(Math.ceil(waitMs / 1000))}s...`;
          },
          onProgress({ saved, unavailable, failed }) {
            const now = Date.now();
            if (now - lastUiUpdate <= 200) return;
            lastUiUpdate = now;
            const processed = alreadySaved + saved + unavailable + failed;
            const pct = ((processed / totalFiles) * 100).toFixed(1);
            dom.dlProgressBar.style.width = `${pct}%`;
            dom.dlStatusDetail.textContent = `${pct}% • ${describeExportResult({ total: processed, alreadySaved, saved, unavailable, failed })}`;
            renderBadgeUI();

            if (hasRenderedLiveInitialBatch) {
              state.rawFilteredRegistry = state.allMediaRegistry.filter(m => state.rawSelectedCategories.has(m.category));
              updateRawPaginationUI();
            }
          }
        });

        const result = { ...downloadResult, total: totalFiles, alreadySaved };

        if (result.storageFull) dom.dlStatusTitle.textContent = "Export stopped: storage is full";
        else if (cancelled) dom.dlStatusTitle.textContent = "Export cancelled";
        else dom.dlStatusTitle.textContent = result.failed ? "Export finished with errors" : "Export finished";
        dom.dlStatusDetail.textContent = describeExportResult(result) + (cancelled ? " • Run the export again to resume" : "");
        if (!cancelled && !result.storageFull) dom.dlProgressBar.style.width = "100%";
        
        renderBadgeUI();
        updateTimelineBounds();
        applyRawFiltersAndPaginate();

        if (!cancelled || result.storageFull) {
          setTimeout(() => {
            openCompletionModal("download", { ...result, summary: describeExportResult(result) });
          }, 600);
        }

      } catch (err) {
        controller.abort();
        if (cancelled) {
          dom.dlStatusTitle.textContent = "Export cancelled";
          dom.dlStatusDetail.textContent = "No files were downloaded.";
        } else if (err.name === "SecurityError") {
          alert("Browser Security Notice: Browsers block selecting root folders (like Downloads or Desktop) directly. Please open Downloads, create a new folder (e.g. 'MyDiscordMedia'), and select that folder.");
        } else if (err.name !== "AbortError") {
          if (started) {
            dom.dlStatusTitle.textContent = "Export failed";
            dom.dlStatusDetail.textContent = err.message;
          }
          alert("Export failed: " + err.message);
        }
      } finally {
        setExtractionRunning(false);
        dom.btnCancelExport.classList.add("hidden");
      }
    });
  }

  if (dom.btnRawOpenFolder) dom.btnRawOpenFolder.addEventListener("click", () => openExistingFolder());
  if (dom.btnAiOpenFolder) dom.btnAiOpenFolder.addEventListener("click", () => openExistingFolder());
  if (dom.btnEmptyOpenFolder) dom.btnEmptyOpenFolder.addEventListener("click", () => openExistingFolder());
}