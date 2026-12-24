import { dom } from "./dom.js";

export function openDemoInfoModal() {
  dom.modalTag.textContent = "Sample Gallery";
  dom.modalTitle.textContent = "About the Pre-Indexed Images";
  dom.modalBody.innerHTML = `
    <p>
      Until you open an indexed folder, this tab shows a <strong>sample collection</strong> bundled with DisDump. It was pre-scanned with <strong>Qwen2.5-VL</strong> to demonstrate OCR and visual tag indexing.
    </p>
    <p>
      To generate tags and OCR search for your own downloaded media, run our offline script on your own NVIDIA GPU, then open the folder here. Your images stay on your computer.
    </p>
    <div class="support-action-row">
      <a href="https://github.com/wyOmar/DisDump" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-modal-action">
        <svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
        </svg>
        GitHub
      </a>
      <a href="https://discord.gg/WDwrfnxU8a" target="_blank" rel="noopener noreferrer" class="btn btn-discord-white btn-modal-action">
        <svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
        </svg>
        Discord Server
      </a>
    </div>
  `;
  dom.supportModal.classList.remove("hidden");
}

export function openCompletionModal(type, result = null) {
  dom.modalTag.className = "tag-experimental-inline";
  dom.modalTag.style.background = "rgba(35, 165, 90, 0.15)";
  dom.modalTag.style.color = "#86efac";
  dom.modalTag.style.borderColor = "rgba(35, 165, 90, 0.3)";

  if (type === "download") {
    const { total, alreadySaved, saved, unavailable, failed, storageFull, summary } = result;
    if (storageFull || failed || !(saved || alreadySaved)) {
      dom.modalTag.style.background = "rgba(240, 178, 50, 0.15)";
      dom.modalTag.style.color = "#fcd34d";
      dom.modalTag.style.borderColor = "rgba(240, 178, 50, 0.3)";
    }
    dom.modalTag.textContent = storageFull ? "Export Stopped" : "Export Finished";
    if (storageFull) dom.modalTitle.textContent = "Your Storage Is Full";
    else if (alreadySaved === total) dom.modalTitle.textContent = "Everything Was Already Saved";
    else if (!saved && !alreadySaved) dom.modalTitle.textContent = "No Attachments Were Saved";
    else dom.modalTitle.textContent = failed ? "Some Attachments Could Not Be Saved" : "Your Attachments Are Ready!";
    dom.modalBody.innerHTML = `
      <p><strong>${summary}</strong></p>
      ${saved || alreadySaved ? "<p>Saved files are sorted by type in your <code>disdump-download</code> folder.</p>" : ""}
      ${unavailable ? "<p>Unavailable files were deleted from Discord or their links have expired.</p>" : ""}
      ${storageFull ? "<p>The export stopped early. Free up space, then run the export again with the same folder to resume.</p>" : ""}
      ${failed && !storageFull ? "<p>Failed files hit a network, server or disk error. Run the export again with the same folder to download only what is missing.</p>" : ""}
      <p class="subtle-note">
        DisDump is free, and its source code is public on GitHub. If it helped you recover your memories, consider supporting the project or joining the community:
      </p>
      <div class="support-action-row">
        <a href="https://github.com/wyOmar/DisDump" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-modal-action">
          <svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
          </svg>
          GitHub
        </a>
        <a href="https://discord.gg/WDwrfnxU8a" target="_blank" rel="noopener noreferrer" class="btn btn-discord-white btn-modal-action">
          <svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.893.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
          </svg>
          Discord Server
        </a>
        <a href="https://ko-fi.com/chanvincent" target="_blank" rel="noopener noreferrer" class="btn btn-kofi btn-modal-action">
          <svg class="btn-icon" viewBox="0 0 24 24" fill="currentColor">
            <path d="M23.881 8.948c-.773-4.085-4.859-4.593-4.859-4.593H.723c-.604 0-.679.798-.679.798s-.082 7.324-.022 11.822c.164 2.424 2.586 2.672 2.586 2.672s8.267-.023 11.966-.049c2.438-.426 2.683-2.566 2.658-3.734 4.352.24 7.422-2.831 6.649-6.916zm-11.062 3.511c-1.246 1.453-4.047 3.974-4.047 3.974s-2.8-2.521-4.047-3.974c-1.332-1.554-.832-4.071 1.069-4.57 1.901-.5 2.978 1.002 2.978 1.002s1.077-1.502 2.978-1.002c1.901.499 2.401 3.016 1.069 4.57zm6.305-1.232c-.377 1.99-2.029 2.378-2.029 2.378v-4.834s1.652.466 2.029 2.456z"/>
          </svg>
          Support on Ko-fi
        </a>
        <button class="btn btn-primary btn-modal-action" id="btnViewAttachments">
          View My Attachments
        </button>
      </div>
    `;
    document.getElementById("btnViewAttachments").addEventListener("click", () => dom.supportModal.classList.add("hidden"));
  }
  dom.supportModal.classList.remove("hidden");
}

export function setupModalEvents() {
  if (dom.btnOpenLocalDemoInfo) dom.btnOpenLocalDemoInfo.addEventListener("click", openDemoInfoModal);
  if (dom.btnCloseSupportModal) dom.btnCloseSupportModal.addEventListener("click", () => dom.supportModal.classList.add("hidden"));
  if (dom.supportModal) {
    dom.supportModal.addEventListener("click", (e) => {
      if (e.target === dom.supportModal) dom.supportModal.classList.add("hidden");
    });
  }

  if (dom.btnCloseBrowserWarning) {
    dom.btnCloseBrowserWarning.addEventListener("click", () => dom.browserWarningModal.classList.add("hidden"));
  }
  if (dom.btnAcknowledgeBrowserWarning) {
    dom.btnAcknowledgeBrowserWarning.addEventListener("click", () => dom.browserWarningModal.classList.add("hidden"));
  }
}