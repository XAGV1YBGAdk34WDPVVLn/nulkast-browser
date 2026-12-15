// NulKast Browser MV3 Isolated-World Content Script Bridge
// 1. Forwards live X-Ray events from MAIN-world `nulkast-shield.user.js` -> background.js -> chrome.storage.local
// 2. Syncs saved global & per-site overrides from chrome.storage.local -> MAIN-world runtime

(function nulkastMv3Bridge() {
  'use strict';

  window.addEventListener('nulkast-xray-event', (ev) => {
    if (!ev || !ev.detail) return;
    try {
      chrome.runtime.sendMessage({ type: 'nk_event', event: ev.detail }, () => {
        // Ignore lastError if service worker is waking up
        void chrome.runtime.lastError;
      });
    } catch (_) {}
  });

  try {
    chrome.storage.local.get(['nk_config'], (res) => {
      void chrome.runtime.lastError;
      if (res && res.nk_config) {
        window.dispatchEvent(new CustomEvent('nulkast-config-sync', { detail: res.nk_config }));
      }
    });
  } catch (_) {}
})();
