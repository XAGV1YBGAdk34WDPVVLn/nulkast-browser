// NulKast Browser MV3 Service Worker
// Collects live network DNR blocks + in-page Fake-Ad/Fingerprint/Cookie events into
// chrome.storage.local so Threat Radar & X-Ray Analytics update in real time across all tabs.

const STORAGE_KEY_EVENTS = 'nk_events';
const STORAGE_KEY_CONFIG = 'nk_config';
const MAX_EVENTS = 500;

let pendingQueue = [];
let flushTimer = null;

function safeHost(urlStr) {
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function enqueueEvent(evt) {
  if (!evt || typeof evt !== 'object') return;
  pendingQueue.push(evt);
  if (!flushTimer) {
    flushTimer = setTimeout(flushEvents, 250);
  }
}

async function flushEvents() {
  flushTimer = null;
  if (pendingQueue.length === 0) return;
  const batch = pendingQueue.splice(0, pendingQueue.length);
  try {
    const res = await chrome.storage.local.get([STORAGE_KEY_EVENTS, STORAGE_KEY_CONFIG]);
    const cfg = res[STORAGE_KEY_CONFIG] || {};
    if (cfg.analytics_logging_enabled === false) return;
    const existing = Array.isArray(res[STORAGE_KEY_EVENTS]) ? res[STORAGE_KEY_EVENTS] : [];
    const merged = batch.reverse().concat(existing).slice(0, MAX_EVENTS);
    await chrome.storage.local.set({ [STORAGE_KEY_EVENTS]: merged });
  } catch (_) {}
}

// 1. Receive in-page events from bridge.js (Fake-Ad surrogates, fetch/XHR canaries, bait spoofing,
//    Admiral overlays, cookie banners, sendBeacon kills, Canvas/WebGL/Audio farbling, WebRTC)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'nk_event' && msg.event) {
    const ev = Object.assign({}, msg.event);
    if (!ev.page_host && sender && sender.tab && sender.tab.url) {
      ev.page_host = safeHost(sender.tab.url);
    }
    enqueueEvent(ev);
    sendResponse({ ok: true });
    return false;
  }
  return false;
});

// 2. Capture live network-layer DNR blocks (fires for unpacked --load-extension on every blocked request!)
if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    try {
      const req = info.request || {};
      const ruleId = Number(info.rule && info.rule.ruleId) || 0;
      const reqHost = safeHost(req.url || '');
      const pageHost = safeHost(req.initiator || '') || reqHost || 'unknown-site';

      // Rule ID ranges match compiler.rs::compile_mv3_dnr_rules_json():
      // 1..=8 Anti-Adblock, 9..=49 Ad Exchanges, 50+ Trackers
      let category = 'tracker_blocked';
      let what = `Third-party tracker request to ${reqHost || req.url}`;
      let why = 'Cross-site behavioral analytics or session-replay tracker blocked before connecting.';
      let estBytes = 28672;

      if (ruleId >= 1 && ruleId <= 8) {
        category = 'anti_adblock_defused';
        what = `Anti-adblock vendor script at ${reqHost}`;
        why = 'Vendor exists specifically to detect ad blockers and show "Turn off your ad blocker" walls.';
        estBytes = 36864;
      } else if (ruleId >= 9 && ruleId <= 49) {
        category = 'ad_blocked';
        what = `Programmatic ad exchange request to ${reqHost}`;
        why = 'Ad network serving intrusive ads and real-time bidding trackers.';
        estBytes = 49152;
      }

      enqueueEvent({
        ts_ms: Date.now(),
        page_host: pageHost,
        category,
        what,
        how: 'Blocked natively at network layer before TCP/TLS connection (0 bytes sent)',
        why,
        est_bytes_saved: estBytes
      });
    } catch (_) {}
  });
}

// 3. Keep DNR ruleset enabled/disabled in sync with global shield_enabled toggle
async function syncDnrState(cfg) {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateEnabledRulesets) return;
  try {
    const enabled = cfg.shield_enabled !== false;
    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enabled ? ['nulkast_core_shield'] : [],
      disableRulesetIds: enabled ? [] : ['nulkast_core_shield']
    });
  } catch (_) {}
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY_CONFIG]) {
    syncDnrState(changes[STORAGE_KEY_CONFIG].newValue || {});
  }
});
