import { state } from "./js/state.js";
import { dom } from "./js/dom.js";
import { setupModalEvents, openDemoInfoModal } from "./js/modals.js";
import { setupLightboxEvents } from "./js/lightbox.js";
import { setupRawBrowserEvents, applyRawFiltersAndPaginate } from "./js/raw-browser.js";
import { setupAiSearchEvents, applyAiFiltersAndPaginate } from "./js/ai-search.js";
import { setupExtractorEvents, loadDemoVault } from "./js/extractor.js";

// Global Tab Switcher shared by the modules
window.switchTab = function(targetId) {
  if (dom.supportModal) dom.supportModal.classList.add("hidden");
  if (dom.browserWarningModal) dom.browserWarningModal.classList.add("hidden");

  dom.navTabs.forEach(t => t.classList.toggle("active", t.dataset.tab === targetId));
  dom.screenViews.forEach(v => v.classList.toggle("active", v.id === targetId));

  if (targetId === "tabRawBrowser") {
    applyRawFiltersAndPaginate();
  }

  if (targetId === "tabAiSearch") {
    applyAiFiltersAndPaginate();
    if (!state.hasShownLabelDemoModal) {
      openDemoInfoModal();
      state.hasShownLabelDemoModal = true;
    }
  }
};

function setupNavigation() {
  dom.navTabs.forEach(tab => {
    tab.addEventListener("click", () => window.switchTab(tab.dataset.tab));
  });
  dom.navBrand.addEventListener("click", () => window.switchTab("tabExtractor"));
  dom.btnEmptyDownload.addEventListener("click", () => window.switchTab("tabExtractor"));
  dom.btnViewLive.addEventListener("click", () => window.switchTab("tabRawBrowser"));
}

function setupEnvironmentMode() {
  if (typeof window.showDirectoryPicker !== "function") {
    if (dom.browserWarningModal) {
      dom.browserWarningModal.classList.remove("hidden");
    }
  }
}

// Window Unload & Safety Handlers
window.addEventListener("beforeunload", (e) => {
  if (state.isExtractionRunning) {
    e.preventDefault();
    e.returnValue = "Processing is currently in progress. Leaving this page will abort extraction.";
    return e.returnValue;
  }
});

// App Startup Bootstrapper
window.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  setupModalEvents();
  setupLightboxEvents();
  setupRawBrowserEvents();
  setupAiSearchEvents();
  setupExtractorEvents();

  setupEnvironmentMode();
  loadDemoVault();
  applyRawFiltersAndPaginate();
});