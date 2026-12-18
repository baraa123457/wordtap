/**
 * WordTap Options Page Script
 */
(() => {
  const DEFAULTS = {
    targetLang: "ar",
    selectionMode: "immediate",
    translateSaveMode: "manual",
    translationProvider: "google",
    websiteUrl: "http://localhost:3000",
  };

  const form = document.getElementById("optionsForm");
  const langSelect = document.getElementById("lang");
  const providerSelect = document.getElementById("translationProvider");
  const websiteUrlInput = document.getElementById("websiteUrl");
  const resetBtn = document.getElementById("resetBtn");
  const statusMsg = document.getElementById("statusMsg");

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.translationProvider && providerSelect) {
      providerSelect.value = changes.translationProvider.newValue || "google";
    }
  });

  function restoreOptions() {
    chrome.storage.sync.get(DEFAULTS, (items) => {
      if (langSelect) langSelect.value = items.targetLang || "ar";
      if (providerSelect) providerSelect.value = items.translationProvider || "google";
      if (websiteUrlInput) websiteUrlInput.value = items.websiteUrl || DEFAULTS.websiteUrl;
      const mode = items.selectionMode || "immediate";
      const radio = document.querySelector(`input[name="selectionMode"][value="${mode}"]`);
      if (radio) radio.checked = true;

      const saveMode = items.translateSaveMode || (items.saveWords ? "auto" : "manual");
      const saveRadio = document.querySelector(`input[name="translateSaveMode"][value="${saveMode}"]`);
      if (saveRadio) saveRadio.checked = true;
    });
  }

  function saveOptions(e) {
    if (e) e.preventDefault();
    const selectedMode = document.querySelector('input[name="selectionMode"]:checked')?.value || "immediate";
    const selectedSaveMode = document.querySelector('input[name="translateSaveMode"]:checked')?.value || "manual";
    const selectedLang = langSelect ? langSelect.value : DEFAULTS.targetLang;
    const selectedProvider = providerSelect ? providerSelect.value : "google";
    const rawUrl = websiteUrlInput ? websiteUrlInput.value.trim().replace(/\/+$/, "") : DEFAULTS.websiteUrl;
    const websiteUrl = rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : DEFAULTS.websiteUrl;
    if (websiteUrlInput) websiteUrlInput.value = websiteUrl;

    chrome.storage.sync.set(
      {
        targetLang: selectedLang,
        translationProvider: selectedProvider,
        selectionMode: selectedMode,
        translateSaveMode: selectedSaveMode,
        saveWords: selectedSaveMode !== "manual",
        websiteUrl,
      },
      () => {
        if (statusMsg) {
          statusMsg.style.display = "inline";
          setTimeout(() => {
            statusMsg.style.display = "none";
          }, 2000);
        }
      }
    );
  }

  function resetOptions() {
    if (langSelect) langSelect.value = DEFAULTS.targetLang;
    if (websiteUrlInput) websiteUrlInput.value = DEFAULTS.websiteUrl;
    const defaultRadio = document.querySelector(`input[name="selectionMode"][value="${DEFAULTS.selectionMode}"]`);
    if (defaultRadio) defaultRadio.checked = true;
    const defaultSave = document.querySelector(`input[name="translateSaveMode"][value="${DEFAULTS.translateSaveMode}"]`);
    if (defaultSave) defaultSave.checked = true;
    saveOptions();
  }

  document.addEventListener("DOMContentLoaded", () => {
    restoreOptions();
    if (form) form.addEventListener("submit", saveOptions);
    if (resetBtn) resetBtn.addEventListener("click", resetOptions);
  });
})();
