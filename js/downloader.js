const CONCURRENCY = 16;
const MAX_ATTEMPTS = 5;
const SIZE_CHECK_BATCH = 100;
const MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

class DiskWriteError extends Error {
  constructor(cause) {
    super(cause.message, { cause });
  }
}

const onDisk = (promise) => promise.catch((cause) => { throw new DiskWriteError(cause); });

// Resolves early on abort; callers re-check the signal.
function sleep(ms, signal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
  });
}

// Null when the header is absent, which includes CORS not exposing it.
function getRetryAfterMs(resp) {
  const value = resp.headers.get("Retry-After");
  if (!value) return null;
  const ms = isNaN(value) ? Date.parse(value) - Date.now() : Number(value) * 1000;
  return ms > 0 ? Math.min(ms, MAX_RETRY_AFTER_MS) : null;
}

async function streamToDisk(resp, item, getFolder) {
  const reader = resp.body.getReader();
  let folder, handle, writable;
  try {
    folder = await onDisk(getFolder(item.ext));
    handle = await onDisk(folder.getFileHandle(item.filename, { create: true }));
    writable = await onDisk(handle.createWritable());
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      await onDisk(writable.write(value));
    }
    await onDisk(writable.close());
    return handle;
  } catch (err) {
    reader.cancel().catch(() => {});
    if (writable) await writable.abort().catch(() => {});
    // Writes only reach the real file on close, so a failed new file is empty.
    // A non-empty one was saved earlier under the same name: keep it.
    if (handle) {
      try {
        if ((await handle.getFile()).size === 0) await folder.removeEntry(item.filename);
      } catch {}
    }
    throw err;
  }
}

/**
 * Returns the items already in `rootHandle`, with their file handles set.
 * A download only leaves a non-empty file once complete, so any non-empty file counts.
 */
export async function findSavedAttachments(items, { rootHandle, signal, onProgress }) {
  const itemsByFolder = new Map();
  for (const item of items) {
    if (!itemsByFolder.has(item.ext)) itemsByFolder.set(item.ext, new Map());
    itemsByFolder.get(item.ext).set(item.filename, item);
  }

  const found = [];
  for (const [ext, itemsByName] of itemsByFolder) {
    signal.throwIfAborted();
    try {
      const folder = await rootHandle.getDirectoryHandle(ext);
      for await (const handle of folder.values()) {
        signal.throwIfAborted();
        const item = itemsByName.get(handle.name);
        if (item && handle.kind === "file") found.push({ item, handle });
      }
    } catch (err) {
      // The folder may not exist yet. Stop on anything else rather than download it all again.
      if (err.name !== "NotFoundError") throw err;
    }
  }

  const saved = [];
  for (let i = 0; i < found.length; i += SIZE_CHECK_BATCH) {
    signal.throwIfAborted();
    const batch = found.slice(i, i + SIZE_CHECK_BATCH);
    const sizes = await Promise.all(batch.map(({ handle }) => handle.getFile().then((file) => file.size, (err) => {
      if (err.name === "NotFoundError") return 0;
      throw new Error(`Could not read ${handle.name}: ${err.message}`, { cause: err });
    })));
    batch.forEach(({ item, handle }, j) => {
      if (!sizes[j]) return;
      item.fileHandle = handle;
      item.url = null; // Previews must not fall back to Discord.
      saved.push(item);
    });
    onProgress(i + batch.length, found.length);
  }
  signal.throwIfAborted();
  return saved;
}

/**
 * Downloads every item to disk. An item counts as saved only once its file has closed.
 * Aborting `controller` stops the run; a full disk aborts it from in here.
 */
export async function downloadAttachments(items, { getFolder, controller, onSaved, onProgress, onRateLimit, retryBaseMs = 1000 }) {
  const { signal } = controller;
  const result = { total: items.length, saved: 0, unavailable: 0, failed: 0, storageFull: false };
  let nextIndex = 0;
  let pausedUntil = 0;

  // Returns the counter to bump, or null if the run stopped first.
  async function download(item) {
    for (let attempt = 1; ; attempt++) {
      // Shared by all workers, and may be extended while waiting.
      while (!signal.aborted && pausedUntil > Date.now()) await sleep(pausedUntil - Date.now(), signal);
      if (signal.aborted) return null;

      let retryDelay = retryBaseMs * 2 ** (attempt - 1);
      try {
        const resp = await fetch(item.url, { signal });
        if (resp.ok) {
          item.fileHandle = await streamToDisk(resp, item, getFolder);
          return "saved";
        }
        resp.body?.cancel().catch(() => {});
        if (resp.status === 404 || resp.status === 403) return "unavailable";
        if (resp.status === 429) {
          pausedUntil = Math.max(pausedUntil, Date.now() + (getRetryAfterMs(resp) ?? retryDelay * 2));
          retryDelay = 0;
          onRateLimit(pausedUntil - Date.now());
        } else if (resp.status < 500) {
          return "failed";
        }
      } catch (err) {
        if (err instanceof DiskWriteError) {
          console.warn(`Could not write ${item.filename}:`, err.cause);
          if (err.cause.name === "QuotaExceededError") {
            result.storageFull = true;
            controller.abort();
          }
          return "failed";
        }
        if (signal.aborted) return null;
      }

      if (attempt === MAX_ATTEMPTS) return "failed";
      await sleep(retryDelay, signal);
    }
  }

  async function worker() {
    while (nextIndex < items.length && !signal.aborted) {
      const item = items[nextIndex++];
      const outcome = await download(item);
      if (!outcome) return;
      result[outcome]++;
      if (outcome === "saved") onSaved(item, result);
      onProgress(result);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return result;
}
