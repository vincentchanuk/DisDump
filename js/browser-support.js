import { dom } from "./dom.js";

export function canPickFolders() {
  return typeof window.showDirectoryPicker === "function";
}

function isPhoneOrTablet() {
  // iPadOS Safari identifies itself as a Mac, so check for touch as well.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
}

export function openBrowserWarning() {
  dom.browserWarningModal.classList.remove("hidden");
}

export function setupBrowserSupport() {
  if (canPickFolders()) return;

  if (isPhoneOrTablet()) {
    const title = "Open DisDump on a Computer";
    dom.browserNoticeTitle.textContent = title;
    dom.browserWarningTitle.textContent = title;
    dom.browserNoticeText.textContent = "Exporting does not work in this phone or tablet browser. On a computer, open this site in Chrome or Edge.";
    dom.browserWarningText.textContent = "This phone or tablet browser cannot save attachments to a folder or open one. To export, open this site on a computer in Google Chrome or Microsoft Edge.";
    dom.browserWarningBraveNote.classList.add("hidden");
  }
  dom.browserNotice.classList.remove("hidden");
}
