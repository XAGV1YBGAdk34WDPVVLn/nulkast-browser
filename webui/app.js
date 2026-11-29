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
  site_overrides: {}
};

const STORAGE_CFG = '__nulkast_webui_config_v1';
const STORAGE_EVT = '__nulkast_xray_events_v1';

/**
 * Abstract transport bridge:
 * - Inside custom Chromium build: talks directly to Chromium WebUI Mojo (`chrome.send` / `window.nulkastMojo`)
 * - In standalone / local preview: stores 100% inside browser-local storage (zero HTTP server!)
 */
export const store = {
  mode() {
    if (window.nulkastMojo) return 'chromium-webui-mojo';
    return 'browser-local-profile';
  },

  async loadConfig() {
    if (window.nulkastMojo && typeof window.nulkastMojo.getConfig === 'function') {
      return await window.nulkastMojo.getConfig();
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
    try {
      localStorage.setItem(STORAGE_CFG, JSON.stringify(cfg));
    } catch (_) {}
  },

  async loadEvents() {
    if (window.nulkastMojo && typeof window.nulkastMojo.getEvents === 'function') {
      return await window.nulkastMojo.getEvents();
    }
    try {
      const raw = localStorage.getItem(STORAGE_EVT);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  },

  async clearEvents() {
    if (window.nulkastMojo && typeof window.nulkastMojo.clearEvents === 'function') {
      await window.nulkastMojo.clearEvents();
      return;
    }
    try {
      localStorage.removeItem(STORAGE_EVT);
    } catch (_) {}
  }
};

function currentRoute() {
  const hash = (window.location.hash || '#/').replace(/^#\/?/, '').trim().toLowerCase();
  return hash || 'hub';
}

export function navigate(routeId) {
  window.location.hash = routeId === 'hub' ? '#/' : `#/${routeId}`;
}

async function render() {
  const routeId = currentRoute();
  const nav = document.getElementById('nk-nav');
  const root = document.getElementById('nk-view-root');
  const badge = document.getElementById('nk-transport-badge');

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

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', render);
