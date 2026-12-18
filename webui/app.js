import { VIEW_REGISTRY } from './views/registry.js';

const DEFAULT_CONFIG = {
  shield_enabled: true,
  strip_tracking_params: true,
  unwrap_tracking_redirects: true,
  block_beacons_and_pings: true,
  fake_ads_enabled: true,
  fake_fetch_canaries: true,
  spoof_bait_elements: true,
  kill_adblock_overlays: true,
  cookie_consent_mode: 'reject_all',
  leak_guard_enabled: true,
  block_webrtc_local_ip: true,
  fingerprint_noise_enabled: true,
  farble_per_site_seed: true,
  bucket_hardware_profile: true,
  coarsen_perf_timers: true,
  sanitize_referer_and_hints: true,
  google_vault_enabled: true,
  perf_optimizer_enabled: true,
  idle_tab_freeze_minutes: 10,
  disable_prefetch_prerender: true,
  block_autoplay_media: true,
  analytics_logging_enabled: true,
  analytics_max_events: 5000,
  site_overrides: {},
  custom_filter_rules: []
};

const STORAGE_CFG = '__nulkast_webui_config_v1';
const STORAGE_EVT = '__nulkast_xray_events_v1';
const EXT_STORAGE_CFG = 'nk_config';
const EXT_STORAGE_EVT = 'nk_events';

function hasExtensionStorage() {
  return typeof window !== 'undefined'
    && window.chrome
    && window.chrome.storage
    && window.chrome.storage.local;
}

// Lightweight promise bridge for Chromium WebUIMessageHandler (`chrome.send` / `cr.webUIResponse`)
const pendingWebUICallbacks = new Map();
let webUICallbackSeq = 0;

if (typeof window !== 'undefined') {
  window.cr = window.cr || {};
  const prevResp = window.cr.webUIResponse;
  window.cr.webUIResponse = function(id, isSuccess, response) {
    const entry = pendingWebUICallbacks.get(id);
    if (entry) {
      pendingWebUICallbacks.delete(id);
      if (isSuccess) entry.resolve(response);
      else entry.reject(response);
      return;
    }
    if (typeof prevResp === 'function') prevResp(id, isSuccess, response);
  };
}

function hasChromeWebUIBridge() {
  return typeof window !== 'undefined'
    && window.location
    && window.location.protocol === 'chrome:'
    && window.chrome
    && typeof window.chrome.send === 'function';
}

function sendWebUIMessage(name, args = []) {
  return new Promise((resolve, reject) => {
    const id = `nk_cb_${++webUICallbackSeq}`;
    pendingWebUICallbacks.set(id, { resolve, reject });
    try {
      window.chrome.send(name, [id, ...args]);
    } catch (err) {
      pendingWebUICallbacks.delete(id);
      reject(err);
    }
  });
}

function buildLocalSummary(events) {
  const bySiteMap = new Map();
  let totalBytes = 0;
  for (const ev of events) {
    const host = String(ev.page_host || 'unknown-site');
    const bytes = Number(ev.est_bytes_saved || 0);
    totalBytes += bytes;
    if (!bySiteMap.has(host)) {
      bySiteMap.set(host, {
        page_host: host,
        total_events: 0,
        fake_ads_faked: 0,
        trackers_blocked: 0,
        leaks_stopped: 0,
        cookies_handled: 0,
        est_bytes_saved: 0
      });
    }
    const stat = bySiteMap.get(host);
    stat.total_events += 1;
    stat.est_bytes_saved += bytes;
    const cat = String(ev.category || '');
    if (cat === 'fake_ad_surrogate' || cat === 'anti_adblock_defused') stat.fake_ads_faked += 1;
    else if (cat === 'ad_blocked' || cat === 'tracker_blocked') stat.trackers_blocked += 1;
    else if (cat === 'cookie_consent_handled') stat.cookies_handled += 1;
    else if (cat === 'fingerprint_guard' || cat === 'data_leak_blocked' || cat === 'url_scrubbed') stat.leaks_stopped += 1;
  }
  const by_site = Array.from(bySiteMap.values()).sort((a, b) => b.total_events - a.total_events);
  return {
    total_events: events.length,
    total_bytes_saved: totalBytes,
    by_site,
    recent: events
  };
}

/**
 * Abstract transport bridge:
 * - Inside custom Chromium build (`chrome://nulkast`): talks directly to `NulKastMessageHandler` -> Rust SQLite WAL
 * - In standalone / local preview (`file://`): stores 100% inside browser-local storage (zero HTTP server!)
 */
export const store = {
  mode() {
    if (window.nulkastMojo) return 'chromium-webui-mojo';
    if (hasChromeWebUIBridge()) return 'chromium-webui-sqlite';
    if (hasExtensionStorage()) return 'chromium-mv3-extension';
    return 'browser-local-profile';
  },

  async loadConfig() {
    if (window.nulkastMojo && typeof window.nulkastMojo.getConfig === 'function') {
      return Object.assign({}, DEFAULT_CONFIG, await window.nulkastMojo.getConfig());
    }
    if (hasChromeWebUIBridge()) {
      try {
        const res = await sendWebUIMessage('nulkastGetConfig');
        return Object.assign({}, DEFAULT_CONFIG, res || {});
      } catch (_) {}
    }
    if (hasExtensionStorage()) {
      try {
        const res = await chrome.storage.local.get([EXT_STORAGE_CFG]);
        return Object.assign({}, DEFAULT_CONFIG, res[EXT_STORAGE_CFG] || {});
      } catch (_) {}
    }
    try {
      const raw = localStorage.getItem(STORAGE_CFG);
      return raw ? Object.assign({}, DEFAULT_CONFIG, JSON.parse(raw)) : Object.assign({}, DEFAULT_CONFIG);
    } catch (_) {
      return Object.assign({}, DEFAULT_CONFIG);
    }
  },

  async saveConfig(cfg) {
    if (window.nulkastMojo && typeof window.nulkastMojo.setConfig === 'function') {
      await window.nulkastMojo.setConfig(cfg);
      return;
    }
    if (hasChromeWebUIBridge()) {
      try {
        await sendWebUIMessage('nulkastSetConfig', [cfg]);
        return;
      } catch (_) {}
    }
    if (hasExtensionStorage()) {
      try {
        await chrome.storage.local.set({ [EXT_STORAGE_CFG]: cfg });
        return;
      } catch (_) {}
    }
    try {
      localStorage.setItem(STORAGE_CFG, JSON.stringify(cfg));
    } catch (_) {}
  },

  async loadSummary(limit = 150) {
    if (hasChromeWebUIBridge()) {
      try {
        const res = await sendWebUIMessage('nulkastGetSummary', [limit]);
        if (res && Array.isArray(res.recent)) return res;
      } catch (_) {}
    }
    const events = await this.loadEvents();
    return buildLocalSummary(events.slice(0, limit));
  },

  async loadEvents() {
    if (window.nulkastMojo && typeof window.nulkastMojo.getEvents === 'function') {
      return await window.nulkastMojo.getEvents();
    }
    if (hasChromeWebUIBridge()) {
      try {
        const res = await sendWebUIMessage('nulkastGetSummary', [150]);
        return (res && Array.isArray(res.recent)) ? res.recent : [];
      } catch (_) {}
    }
    if (hasExtensionStorage()) {
      try {
        const res = await chrome.storage.local.get([EXT_STORAGE_EVT]);
        return Array.isArray(res[EXT_STORAGE_EVT]) ? res[EXT_STORAGE_EVT] : [];
      } catch (_) {}
    }
    try {
      const raw = localStorage.getItem(STORAGE_EVT);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  },

  async appendEvents(newEvents) {
    const existing = await this.loadEvents();
    const merged = newEvents.concat(existing).slice(0, 500);
    if (hasExtensionStorage()) {
      try {
        await chrome.storage.local.set({ [EXT_STORAGE_EVT]: merged });
        return;
      } catch (_) {}
    }
    try {
      localStorage.setItem(STORAGE_EVT, JSON.stringify(merged));
    } catch (_) {}
  },

  async clearEvents() {
    if (window.nulkastMojo && typeof window.nulkastMojo.clearEvents === 'function') {
      await window.nulkastMojo.clearEvents();
      return;
    }
    if (hasChromeWebUIBridge()) {
      try {
        await sendWebUIMessage('nulkastClearEvents');
        return;
      } catch (_) {}
    }
    if (hasExtensionStorage()) {
      try {
        await chrome.storage.local.remove([EXT_STORAGE_EVT]);
        return;
      } catch (_) {}
    }
    try {
      localStorage.removeItem(STORAGE_EVT);
    } catch (_) {}
  }
};

function currentRoute() {
  const hash = (window.location.hash || '#/').replace(/^#\/?/, '').trim().toLowerCase();
  return hash || 'newtab';
}

export function navigate(routeId) {
  window.location.hash = routeId === 'newtab' ? '#/' : `#/${routeId}`;
}

async function render() {
  const routeId = currentRoute();
  const nav = document.getElementById('nk-nav');
  const root = document.getElementById('nk-view-root');
  const badge = document.getElementById('nk-transport-badge');

  document.body.dataset.view = routeId;
  badge.textContent = `Transport: ${store.mode()}`;

  nav.innerHTML = '';
  for (const view of VIEW_REGISTRY) {
    const btn = document.createElement('button');
    btn.textContent = view.navLabel;
    if (view.id === routeId) btn.classList.add('active');
    btn.addEventListener('click', () => navigate(view.id));
    nav.appendChild(btn);
  }

  const active = VIEW_REGISTRY.find((v) => v.id === routeId) || VIEW_REGISTRY[0];
  root.innerHTML = '';
  await active.render(root, { store, navigate, registry: VIEW_REGISTRY });
}

function isTypingInFormField() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', render);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !isTypingInFormField()) {
    const r = currentRoute();
    if (r === 'newtab' || r === 'radar' || r === 'analytics') {
      render();
    }
  }
});

if (typeof window !== 'undefined' && window.chrome && window.chrome.storage && window.chrome.storage.onChanged) {
  let liveRefreshTimer = null;
  window.chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || (!changes[EXT_STORAGE_EVT] && !changes[EXT_STORAGE_CFG])) return;
    if (document.visibilityState !== 'visible' || isTypingInFormField()) return;
    const r = currentRoute();
    if (r !== 'newtab' && r !== 'radar' && r !== 'analytics') return;
    if (liveRefreshTimer) clearTimeout(liveRefreshTimer);
    liveRefreshTimer = setTimeout(() => {
      liveRefreshTimer = null;
      if (!isTypingInFormField()) render();
    }, 450);
  });
}
