#![forbid(unsafe_code)]

use crate::config::{ModuleConfig, GOOGLE_VAULT_DOMAINS};
use crate::shield::{
    BLOCKED_AD_DOMAINS, BLOCKED_ANTI_ADBLOCK_DOMAINS, BLOCKED_TRACKER_DOMAINS,
    HOST_SCOPED_TRACKING_PARAMS, TRACKING_QUERY_PARAMS,
};

/// Generates native Adblock Plus / Cromite network filter list (works identically on Win11, Linux & Android).
pub fn compile_cromite_filter_list() -> String {
    let mut out = String::new();
    out.push_str("! Title: NulKast Browser Native Shield (Ads, Trackers & Anti-Adblock)\n");
    out.push_str("! Description: Zero-bloat native filter list compiled by nulkast-core\n");
    out.push_str("! Expires: 1 days\n\n");

    out.push_str("! === Anti-Adblock & Visitor Recovery Vendors ===\n");
    for d in BLOCKED_ANTI_ADBLOCK_DOMAINS {
        out.push_str(&format!("||{d}^$third-party\n"));
    }

    out.push_str("\n! === Programmatic Ad Exchanges ===\n");
    for d in BLOCKED_AD_DOMAINS {
        out.push_str(&format!("||{d}^$third-party\n"));
    }

    out.push_str("\n! === Trackers, Analytics & Session-Replay Recorders ===\n");
    for d in BLOCKED_TRACKER_DOMAINS {
        out.push_str(&format!("||{d}^$third-party\n"));
    }

    out.push_str("\n! === Third-Party Ping / Beacon Telemetry ===\n");
    out.push_str("*$ping,third-party\n");

    out.push_str("\n! === Global Tracking Query Parameter Stripping ===\n");
    for p in TRACKING_QUERY_PARAMS {
        out.push_str(&format!("*$removeparam={p}\n"));
    }

    out.push_str("\n! === Host-Scoped Tracking Query Parameter Stripping ===\n");
    for (dom, params) in HOST_SCOPED_TRACKING_PARAMS {
        for p in *params {
            out.push_str(&format!("*$removeparam={p},domain={dom}\n"));
        }
    }

    out.push_str("\n! === Google Vault Functional Chat Exceptions (counter aggressive third-party lists while keeping play.google.com/log & ads blocked) ===\n");
    out.push_str("@@||clients4.google.com^$domain=mail.google.com|chat.google.com\n");
    out.push_str("@@||peoplestack-pa.clients6.google.com^$domain=mail.google.com|chat.google.com\n");
    out.push_str("@@||peoplestack-pa.googleapis.com^$domain=mail.google.com|chat.google.com\n");

    out
}

/// Generates a Manifest V3 `declarativeNetRequest` static ruleset JSON (`dnr-rules.json`)
/// from the Rust core blocklists so Windows/Linux Cromite blocks ad/tracker/anti-adblock
/// domains natively at the network layer and reports every hit to Threat Radar & X-Ray Analytics.
pub fn compile_mv3_dnr_rules_json() -> String {
    let mut rules: Vec<serde_json::Value> = Vec::new();
    let mut id: u32 = 1;

    for d in BLOCKED_ANTI_ADBLOCK_DOMAINS {
        rules.push(serde_json::json!({
            "id": id,
            "priority": 2,
            "action": { "type": "block" },
            "condition": {
                "urlFilter": format!("||{d}^"),
                "domainType": "thirdParty"
            }
        }));
        id += 1;
    }

    for d in BLOCKED_AD_DOMAINS {
        rules.push(serde_json::json!({
            "id": id,
            "priority": 1,
            "action": { "type": "block" },
            "condition": {
                "urlFilter": format!("||{d}^"),
                "domainType": "thirdParty"
            }
        }));
        id += 1;
    }

    for d in BLOCKED_TRACKER_DOMAINS {
        rules.push(serde_json::json!({
            "id": id,
            "priority": 1,
            "action": { "type": "block" },
            "condition": {
                "urlFilter": format!("||{d}^"),
                "domainType": "thirdParty"
            }
        }));
        id += 1;
    }

    serde_json::to_string_pretty(&rules).unwrap_or_else(|_| "[]".into())
}

/// Generates the self-contained, toggleable `DocumentStart` UserScript (`nulkast-shield.user.js`).
/// Runs 100% inside the browser (zero localhost daemon required) — stores per-site toggles and
/// plain-English What/How/Why X-Ray logs in browser storage, and works identically in:
/// - Cromite (Windows 11, Linux, Android)
/// - Custom thin-hook Chromium `DocumentStart` injector
pub fn compile_document_start_userscript(default_cfg: &ModuleConfig) -> String {
    let cfg_json = serde_json::to_string(default_cfg).unwrap_or_else(|_| "{}".into());
    let vault_json = serde_json::to_string(GOOGLE_VAULT_DOMAINS).unwrap_or_else(|_| "[]".into());
    format!(
        r#"// ==UserScript==
// @name         NulKast Browser Shield & Fake-Ad Engine
// @namespace    https://nulkast.org/browser
// @version      0.2.0
// @description  Modular toggleable Fake-Ad surrogates, fetch/XHR canary faking, bait spoofing, overlay killer, Audio/Canvas/WebGL/ClientRects farbling, and plain-English Leak/Fingerprint X-Ray
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function nulkastShieldBootstrap(root) {{
  'use strict';

  const DEFAULT_CONFIG = {cfg_json};
  const GOOGLE_VAULT_DOMAINS = {vault_json};
  const STORAGE_KEY_OVERRIDES = '__nulkast_site_overrides_v1';
  const STORAGE_KEY_EVENTS = '__nulkast_xray_events_v1';
  const MAX_LOCAL_EVENTS = 250;

  const AD_CANARY_PATTERNS = [
    'googlesyndication.com/pagead/js/adsbygoogle',
    'doubleclick.net/tag/js/gpt',
    'doubleclick.net/pagead/',
    'imasdk.googleapis.com/js/sdkloader/ima3',
    'getadmiral.com',
    'fundingchoicesmessages.google.com',
    'blockthrough.com',
    'pagefair.com',
    'adrecover.com',
    'detectadblock.com',
    '/ads.js',
    '/prebid.js',
    '/adframe.js'
  ];

  const BAIT_CLASS_RE = /\b(adsbox|ad-banner|pub_300x250|pub_728x90|textad|ad-slot|adsense|ad_unit|sponsored-ad)\b/i;
  const GOOGLE_LOG_SURROGATE_RE = /^https?:\/\/play\.google\.com\/log\b/i;
  const GOOGLE_VAULT_SIGNALER_HOSTS = {{ 'signaler-pa.clients6.google.com': true }};

  function getHost() {{
    try {{
      return (root.location && root.location.hostname || '').toLowerCase();
    }} catch (_) {{
      return '';
    }}
  }}

  function loadSiteOverrides() {{
    try {{
      const raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY_OVERRIDES);
      return raw ? JSON.parse(raw) : {{}};
    }} catch (_) {{
      return {{}};
    }}
  }}

  function isGoogleVaultHost(host) {{
    if (!host) return false;
    return GOOGLE_VAULT_DOMAINS.some(function(d) {{
      return host === d || (host.length > d.length && host.endsWith('.' + d));
    }});
  }}

  function findOverride(host, map) {{
    if (!host || !map) return null;
    let slice = host;
    while (slice) {{
      if (Object.prototype.hasOwnProperty.call(map, slice)) {{
        return map[slice];
      }}
      const dot = slice.indexOf('.');
      if (dot === -1) return null;
      const next = slice.slice(dot + 1);
      if (next.indexOf('.') === -1) return null;
      slice = next;
    }}
    return null;
  }}

  function resolvePolicy(host) {{
    const base = Object.assign({{}}, DEFAULT_CONFIG);
    const isGoogle = Boolean(base.google_vault_enabled) && isGoogleVaultHost(host);
    const localOverrides = loadSiteOverrides();
    const ov = findOverride(host, localOverrides) || findOverride(host, base.site_overrides) || null;
    if (ov && ov.compat_mode) {{
      return {{
        host,
        is_google_vault_origin: isGoogle,
        compat_mode: true,
        shield_enabled: false,
        fake_ads_enabled: false,
        fake_fetch_canaries: false,
        spoof_bait_elements: false,
        kill_adblock_overlays: false,
        cookie_consent_mode: (ov && ov.cookie_consent_mode) || 'off',
        leak_guard_enabled: false,
        block_webrtc_local_ip: Boolean(base.block_webrtc_local_ip),
        fingerprint_noise_enabled: false,
        farble_per_site_seed: false,
        bucket_hardware_profile: false,
        coarsen_perf_timers: false,
        block_beacons_and_pings: false,
        analytics_logging_enabled: base.analytics_logging_enabled
      }};
    }}
    const fakeAds = ov && typeof ov.fake_ads_enabled === 'boolean' ? ov.fake_ads_enabled : base.fake_ads_enabled;
    const shield = ov && typeof ov.shield_enabled === 'boolean' ? ov.shield_enabled : base.shield_enabled;
    const leak = ov && typeof ov.leak_guard_enabled === 'boolean' ? ov.leak_guard_enabled : base.leak_guard_enabled;
    const fpDefault = isGoogle ? false : base.fingerprint_noise_enabled;
    return {{
      host,
      is_google_vault_origin: isGoogle,
      compat_mode: false,
      shield_enabled: shield,
      fake_ads_enabled: fakeAds,
      fake_fetch_canaries: fakeAds && (ov && typeof ov.fake_fetch_canaries === 'boolean' ? ov.fake_fetch_canaries : base.fake_fetch_canaries),
      spoof_bait_elements: fakeAds && (ov && typeof ov.spoof_bait_elements === 'boolean' ? ov.spoof_bait_elements : base.spoof_bait_elements),
      kill_adblock_overlays: fakeAds && (ov && typeof ov.kill_adblock_overlays === 'boolean' ? ov.kill_adblock_overlays : base.kill_adblock_overlays),
      cookie_consent_mode: (ov && ov.cookie_consent_mode) || base.cookie_consent_mode || 'reject_all',
      leak_guard_enabled: leak,
      block_webrtc_local_ip: leak && base.block_webrtc_local_ip,
      fingerprint_noise_enabled: leak && (ov && typeof ov.fingerprint_noise_enabled === 'boolean' ? ov.fingerprint_noise_enabled : fpDefault),
      farble_per_site_seed: leak && !isGoogle && base.farble_per_site_seed !== false,
      bucket_hardware_profile: leak && base.bucket_hardware_profile !== false,
      coarsen_perf_timers: leak && base.coarsen_perf_timers !== false,
      block_beacons_and_pings: shield && base.block_beacons_and_pings,
      analytics_logging_enabled: base.analytics_logging_enabled
    }};
  }}

  // Deterministic per-site + per-session FNV-1a farble seed (Brave-style crowd blending:
  // identical within the same site so spoofer-detectors see a consistent device, different across sites!)
  function computeSiteSeed(domain) {{
    let h = 2166136261 >>> 0;
    const key = 'nulkast-session:' + String(domain || 'local');
    for (let i = 0; i < key.length; i++) {{
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }}
    return h >>> 0;
  }}

  const xrayEvents = [];

  function logXray(category, what, how, why, estBytesSaved) {{
    if (!policy.analytics_logging_enabled) return;
    const evt = {{
      ts_ms: Date.now(),
      page_host: policy.host,
      category,
      what,
      how,
      why,
      est_bytes_saved: estBytesSaved || 0
    }};
    xrayEvents.unshift(evt);
    if (xrayEvents.length > MAX_LOCAL_EVENTS) xrayEvents.length = MAX_LOCAL_EVENTS;
    try {{
      if (root.chrome && root.chrome.nulkast && typeof root.chrome.nulkast.recordEvent === 'function') {{
        root.chrome.nulkast.recordEvent(evt);
      }} else if (root.localStorage) {{
        root.localStorage.setItem(STORAGE_KEY_EVENTS, JSON.stringify(xrayEvents.slice(0, 100)));
      }}
    }} catch (_) {{}}
    try {{
      if (typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {{
        root.dispatchEvent(new root.CustomEvent('nulkast-xray-event', {{ detail: evt }}));
      }}
    }} catch (_) {{}}
  }}

  const host = getHost();
  const policy = resolvePolicy(host);
  const siteFarbleSeed = computeSiteSeed(host);

  const STORAGE_KEY_COOKIE_LOG = '__nulkast_cookie_consent_log_v1';

  function loadCookieConsentLog() {{
    try {{
      const raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY_COOKIE_LOG);
      return raw ? JSON.parse(raw) : {{}};
    }} catch (_) {{
      return {{}};
    }}
  }}

  function recordCookieConsent(entry) {{
    try {{
      const all = loadCookieConsentLog();
      all[host] = Object.assign({{ host, ts_ms: Date.now() }}, entry);
      if (root.localStorage) {{
        root.localStorage.setItem(STORAGE_KEY_COOKIE_LOG, JSON.stringify(all));
      }}
    }} catch (_) {{}}
  }}

  // Expose lightweight runtime inspector & 1-click breakage-rescue API for chrome://nulkast & automated QA
  root.__NULKAST_RUNTIME__ = {{
    version: '0.2.0',
    policy,
    siteFarbleSeed,
    getEvents: function() {{ return xrayEvents.slice(); }},
    getCookieConsentLog: function() {{ return loadCookieConsentLog(); }},
    setSiteOverride: function(overrideObj) {{
      const all = loadSiteOverrides();
      all[host] = overrideObj;
      try {{ root.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(all)); }} catch (_) {{}}
      return all[host];
    }},
    toggleCompatMode: function() {{
      const all = loadSiteOverrides();
      const cur = all[host] || {{}};
      cur.compat_mode = !cur.compat_mode;
      all[host] = cur;
      try {{ root.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(all)); }} catch (_) {{}}
      return cur;
    }},
    setCookieMode: function(mode) {{
      const all = loadSiteOverrides();
      const cur = all[host] || {{}};
      cur.cookie_consent_mode = mode;
      all[host] = cur;
      try {{ root.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(all)); }} catch (_) {{}}
      return cur;
    }}
  }};

  // Listen for live config updates pushed by the MV3 isolated-world bridge
  try {{
    if (typeof root.addEventListener === 'function') {{
      root.addEventListener('nulkast-config-sync', function(ev) {{
        if (!ev || !ev.detail || typeof ev.detail !== 'object') return;
        const incoming = ev.detail;
        if (incoming.site_overrides && typeof incoming.site_overrides === 'object') {{
          try {{ root.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(incoming.site_overrides)); }} catch (_) {{}}
        }}
      }});
    }}
  }} catch (_) {{}}

  if (policy.compat_mode) {{
    return;
  }}

  function matchesCanary(url) {{
    const s = String(url || '').toLowerCase();
    return AD_CANARY_PATTERNS.some(function(p) {{ return s.indexOf(p) !== -1; }});
  }}

  function isGoogleTelemetryLog(url) {{
    return GOOGLE_LOG_SURROGATE_RE.test(String(url || ''));
  }}

  // =========================================================================
  // MODULE 2A: Fake-Ad SDK Globals & Anti-Adblock Defuser
  // =========================================================================
  if (policy.fake_ads_enabled) {{
    try {{
      Object.defineProperty(root, 'canRunAds', {{ value: true, writable: false, configurable: true }});
      Object.defineProperty(root, 'isAdBlockActive', {{ value: false, writable: false, configurable: true }});
      Object.defineProperty(root, 'adblock', {{ value: false, writable: false, configurable: true }});
    }} catch (_) {{
      root.canRunAds = true;
      root.isAdBlockActive = false;
    }}

    if (!root.adsbygoogle) {{
      root.adsbygoogle = {{
        loaded: true,
        push: function(item) {{
          try {{ if (item && typeof item.callback === 'function') item.callback(); }} catch (_) {{}}
          logXray('fake_ad_surrogate', 'adsbygoogle.push() invoked', 'Handled by local NulKast AdSense stub (0 network packets)', 'Sites push slots to adsbygoogle and check for errors to detect ad blockers.', 32000);
          return 1;
        }}
      }};
    }}

    const noopFab = {{
      onDetected: function() {{
        logXray('anti_adblock_defused', 'BlockAdBlock / FuckAdBlock detector registered', 'Disarmed onDetected() callback', 'Anti-adblock library tried to attach a detection callback to lock the page.', 4096);
        return this;
      }},
      onNotDetected: function(cb) {{ if (typeof cb === 'function') setTimeout(cb, 0); return this; }},
      on: function(detected, cb) {{ if (!detected && typeof cb === 'function') setTimeout(cb, 0); return this; }},
      check: function() {{ return false; }}
    }};
    root.blockAdBlock = noopFab;
    root.fuckAdBlock = noopFab;
    root.admiral = function() {{
      logXray('anti_adblock_defused', 'window.admiral() bootstrapper called', 'Replaced with silent no-op', 'Admiral is a commercial anti-adblock paywall/nag vendor.', 18000);
    }};
  }}

  // =========================================================================
  // MODULE 2B: fetch() & XMLHttpRequest Ad-Canary 200 OK Faker (0 Bytes Sent)
  // =========================================================================
  if (policy.fake_fetch_canaries && typeof root.fetch === 'function') {{
    const nativeFetch = root.fetch.bind(root);
    root.fetch = function(input, init) {{
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (policy.block_beacons_and_pings && isGoogleTelemetryLog(url)) {{
        logXray(
          'data_leak_blocked',
          'fetch() telemetry log to ' + url,
          'Returned synthetic 200 OK Clearcut JSON locally (0 bytes sent)',
          'Google web apps (Gmail/Chat) post behavioral click/UI logs to play.google.com/log; returning a local 200 OK JSON stub keeps UI handlers working without leaking telemetry.',
          2048
        );
        const body = '{{"nextRequestWaitMillis":"-1"}}';
        if (typeof root.Response === 'function') {{
          return Promise.resolve(new root.Response(body, {{
            status: 200,
            statusText: 'OK',
            headers: {{ 'content-type': 'application/json' }}
          }}));
        }}
        return Promise.resolve({{
          ok: true,
          status: 200,
          statusText: 'OK',
          text: function() {{ return Promise.resolve(body); }},
          json: function() {{ return Promise.resolve({{ nextRequestWaitMillis: '-1' }}); }}
        }});
      }}
      if (matchesCanary(url)) {{
        logXray(
          'fake_ad_surrogate',
          'fetch() ad-canary probe to ' + url,
          'Intercepted locally & returned synthetic 200 OK Response (0 bytes sent)',
          'Adblock Canary — site checks whether an ad script request fails so it can pop up a "Turn off your ad blocker" wall.',
          24000
        );
        if (typeof root.Response === 'function') {{
          return Promise.resolve(new root.Response('/* nulkast synthetic surrogate */', {{
            status: 200,
            statusText: 'OK',
            headers: {{ 'content-type': 'application/javascript' }}
          }}));
        }}
        return Promise.resolve({{
          ok: true,
          status: 200,
          statusText: 'OK',
          text: function() {{ return Promise.resolve('/* nulkast synthetic surrogate */'); }},
          json: function() {{ return Promise.resolve({{}}); }}
        }});
      }}
      return nativeFetch(input, init);
    }};
  }}

  if (policy.fake_fetch_canaries && root.XMLHttpRequest && root.XMLHttpRequest.prototype) {{
    const xhrProto = root.XMLHttpRequest.prototype;
    const origOpen = xhrProto.open;
    const origSend = xhrProto.send;
    if (typeof origOpen === 'function' && typeof origSend === 'function') {{
      xhrProto.open = function(method, url) {{
        this.__nkCanaryUrl = matchesCanary(url) ? String(url) : null;
        this.__nkTelemetryLogUrl = (policy.block_beacons_and_pings && isGoogleTelemetryLog(url)) ? String(url) : null;
        return origOpen.apply(this, arguments);
      }};
      xhrProto.send = function() {{
        if (this.__nkTelemetryLogUrl) {{
          const targetUrl = this.__nkTelemetryLogUrl;
          const body = '{{"nextRequestWaitMillis":"-1"}}';
          logXray(
            'data_leak_blocked',
            'XMLHttpRequest telemetry log to ' + targetUrl,
            'Dispatched synthetic 200 OK Clearcut JSON locally (0 bytes sent)',
            'Google web apps post behavioral telemetry to play.google.com/log; returning a local 200 OK JSON stub prevents UI stalls while leaking zero data.',
            2048
          );
          const self = this;
          try {{
            Object.defineProperty(self, 'readyState', {{ value: 4, configurable: true }});
            Object.defineProperty(self, 'status', {{ value: 200, configurable: true }});
            Object.defineProperty(self, 'statusText', {{ value: 'OK', configurable: true }});
            Object.defineProperty(self, 'responseText', {{ value: body, configurable: true }});
            Object.defineProperty(self, 'response', {{ value: body, configurable: true }});
          }} catch (_) {{}}
          setTimeout(function() {{
            try {{ if (typeof self.onreadystatechange === 'function') self.onreadystatechange(); }} catch (_) {{}}
            try {{ if (typeof self.onload === 'function') self.onload({{ target: self }}); }} catch (_) {{}}
            try {{ if (typeof self.dispatchEvent === 'function' && typeof root.Event === 'function') self.dispatchEvent(new root.Event('load')); }} catch (_) {{}}
          }}, 0);
          return;
        }}
        if (this.__nkCanaryUrl) {{
          const targetUrl = this.__nkCanaryUrl;
          logXray(
            'fake_ad_surrogate',
            'XMLHttpRequest ad-canary probe to ' + targetUrl,
            'Intercepted locally & dispatched synthetic 200 OK XHR load (0 bytes sent)',
            'Adblock Canary — legacy anti-adblock scripts use XMLHttpRequest to test if ad scripts fail to load.',
            24000
          );
          const self = this;
          try {{
            Object.defineProperty(self, 'readyState', {{ value: 4, configurable: true }});
            Object.defineProperty(self, 'status', {{ value: 200, configurable: true }});
            Object.defineProperty(self, 'statusText', {{ value: 'OK', configurable: true }});
            Object.defineProperty(self, 'responseText', {{ value: '/* nulkast synthetic surrogate */', configurable: true }});
            Object.defineProperty(self, 'response', {{ value: '/* nulkast synthetic surrogate */', configurable: true }});
          }} catch (_) {{}}
          setTimeout(function() {{
            try {{ if (typeof self.onreadystatechange === 'function') self.onreadystatechange(); }} catch (_) {{}}
            try {{ if (typeof self.onload === 'function') self.onload({{ target: self }}); }} catch (_) {{}}
            try {{ if (typeof self.dispatchEvent === 'function' && typeof root.Event === 'function') self.dispatchEvent(new root.Event('load')); }} catch (_) {{}}
          }}, 0);
          return;
        }}
        return origSend.apply(this, arguments);
      }};
    }}
  }}

  const isSubframe = (function() {{ try {{ return root.self !== root.top; }} catch (_) {{ return true; }} }})();

  // =========================================================================
  // MODULE 2C: Bait <div> Dimension Spoofing (offsetHeight / clientHeight /
  //            getBoundingClientRect / getComputedStyle)
  // =========================================================================
  if (policy.spoof_bait_elements && !policy.is_google_vault_origin && root.HTMLElement && root.HTMLElement.prototype) {{
    const isBaitEl = function(el) {{
      return !!(el && el.className && BAIT_CLASS_RE.test(String(el.className)));
    }};

    const origOffsetHeight = Object.getOwnPropertyDescriptor(root.HTMLElement.prototype, 'offsetHeight');
    if (origOffsetHeight && typeof origOffsetHeight.get === 'function') {{
      Object.defineProperty(root.HTMLElement.prototype, 'offsetHeight', {{
        configurable: true,
        get: function() {{
          const real = origOffsetHeight.get.call(this);
          if (real === 0 && isBaitEl(this)) {{
            logXray(
              'anti_adblock_defused',
              'Bait element <div class="' + String(this.className) + '"> offsetHeight check',
              'Spoofed offsetHeight = 250px while keeping visual paint hidden',
              'Site injected a hidden bait ad element and checked if its height collapsed to 0px to catch ad blockers.',
              0
            );
            return 250;
          }}
          return real;
        }}
      }});
    }}

    const elemProto = (root.Element && root.Element.prototype) || root.HTMLElement.prototype;
    const origClientHeight = Object.getOwnPropertyDescriptor(elemProto, 'clientHeight');
    if (origClientHeight && typeof origClientHeight.get === 'function') {{
      Object.defineProperty(elemProto, 'clientHeight', {{
        configurable: true,
        get: function() {{
          const real = origClientHeight.get.call(this);
          if (real === 0 && isBaitEl(this)) {{
            return 250;
          }}
          return real;
        }}
      }});
    }}

    if (typeof elemProto.getBoundingClientRect === 'function') {{
      const origRect = elemProto.getBoundingClientRect;
      elemProto.getBoundingClientRect = function() {{
        const rect = origRect.apply(this, arguments);
        if (rect && rect.height === 0 && isBaitEl(this)) {{
          return {{
            x: rect.x, y: rect.y, top: rect.top, left: rect.left,
            width: rect.width || 300, height: 250,
            right: (rect.left || 0) + (rect.width || 300),
            bottom: (rect.top || 0) + 250,
            toJSON: function() {{ return this; }}
          }};
        }}
        return rect;
      }};
    }}

    if (typeof root.getComputedStyle === 'function') {{
      const origGCS = root.getComputedStyle.bind(root);
      root.getComputedStyle = function(el, pseudo) {{
        const style = origGCS(el, pseudo);
        if (style && isBaitEl(el) && (style.height === '0px' || style.display === 'none')) {{
          return new Proxy(style, {{
            get: function(target, prop) {{
              if (prop === 'height') return '250px';
              if (prop === 'display') return 'block';
              if (prop === 'visibility') return 'visible';
              const v = target[prop];
              return typeof v === 'function' ? v.bind(target) : v;
            }}
          }});
        }}
        return style;
      }};
    }}
  }}

  // =========================================================================
  // MODULE 2D: Overlay, Scroll-Lock & Blur Killer (+ Obfuscated Admiral /
  //            Fixed-Overlay Text Heuristic + MutationObserver)
  // =========================================================================
  if (policy.kill_adblock_overlays && !policy.is_google_vault_origin && !isSubframe && root.document) {{
    const ADBLOCK_TEXT_RE = /(currently using an ad\s?blocker|we noticed\s+(?:that\s+)?you.?re[\s\S]{{0,40}}ad\s?blocker|turn off your ad\s?blocker|disable your ad\s?blocker|removing the ad\s?blocker|powered by\s+admiral|allow ads on\s)/i;
    const CONTINUE_BTN_RE = /^(continue to site|continue without|no thanks|dismiss|close)$/i;

    const unlockOverlays = function() {{
      try {{
        const docEl = root.document.documentElement;
        const body = root.document.body;
        let removedCount = 0;

        // Pass 1: Known class/id selectors
        const modals = root.document.querySelectorAll('[class*="adblock" i], [id*="adblock" i], [class*="fc-ab-root"], [class*="admiral"]');
        modals.forEach(function(el) {{
          el.remove();
          removedCount += 1;
          logXray(
            'anti_adblock_defused',
            'Anti-adblock modal overlay (' + (el.id || el.className) + ')',
            'Removed overlay and restored page scrolling',
            'Website injected a blocking popup trying to force you to disable ad blocking.',
            0
          );
        }});

        // Pass 2: Obfuscated fixed/high-z-index overlays (e.g. Admiral randomized classes)
        if (body && typeof root.getComputedStyle === 'function') {{
          const candidates = root.document.querySelectorAll('body > div, body > section, body > aside, [role="dialog"], [aria-modal="true"]');
          candidates.forEach(function(el) {{
            try {{
              // Use textContent first (zero layout reflow) before ever querying getComputedStyle
              const txt = (el.textContent || '').trim();
              if (!txt || txt.length > 4000 || !ADBLOCK_TEXT_RE.test(txt)) return;
              const cs = root.getComputedStyle(el);
              const z = parseInt(cs && cs.zIndex, 10) || 0;
              const isOverlay = (cs && (cs.position === 'fixed' || cs.position === 'sticky')) || z >= 999 || el.getAttribute('role') === 'dialog' || el.getAttribute('aria-modal') === 'true';
              if (!isOverlay) return;

              // Prefer clicking "Continue to site" if offered so site state unlocks cleanly
              const btns = el.querySelectorAll('button, a, [role="button"]');
              for (let i = 0; i < btns.length; i++) {{
                const bt = (btns[i].innerText || btns[i].textContent || '').trim();
                if (CONTINUE_BTN_RE.test(bt) && typeof btns[i].click === 'function') {{
                  try {{ btns[i].click(); }} catch (_) {{}}
                  break;
                }}
              }}
              el.remove();
              removedCount += 1;
              logXray(
                'anti_adblock_defused',
                'Obfuscated anti-adblock modal (Admiral / randomized CSS)',
                'Detected anti-adblock text in fixed overlay, removed modal & unlocked scrolling',
                'Anti-adblock vendors like Admiral randomize CSS class names to evade simple selectors; NulKast detects and removes the fixed overlay directly.',
                0
              );
            }} catch (_) {{}}
          }});
        }}

        if (removedCount > 0) {{
          if (docEl && docEl.style && docEl.style.overflow === 'hidden') docEl.style.overflow = '';
          if (body && body.style && body.style.overflow === 'hidden') body.style.overflow = '';
          if (body && body.style && body.style.filter && body.style.filter.indexOf('blur') !== -1) body.style.filter = '';
        }}
      }} catch (_) {{}}
    }};
    if (typeof root.addEventListener === 'function') {{
      root.addEventListener('DOMContentLoaded', function() {{
        unlockOverlays();
        setTimeout(unlockOverlays, 800);
        setTimeout(unlockOverlays, 2000);
        setTimeout(unlockOverlays, 3500);
        if (typeof root.MutationObserver === 'function' && root.document.documentElement) {{
          let scheduled = false;
          const obs = new root.MutationObserver(function() {{
            if (scheduled) return;
            scheduled = true;
            setTimeout(function() {{
              scheduled = false;
              unlockOverlays();
            }}, 80);
          }});
          obs.observe(root.document.documentElement, {{ childList: true, subtree: true }});
        }}
      }});
    }}
    root.__NULKAST_RUNTIME__.runOverlayCleanup = unlockOverlays;
  }}

  // =========================================================================
  // MODULE 1B: navigator.sendBeacon Telemetry Killer
  // =========================================================================
  if (policy.block_beacons_and_pings && root.navigator && typeof root.navigator.sendBeacon === 'function') {{
    const nativeBeacon = root.navigator.sendBeacon.bind(root.navigator);
    const BEACON_PATH_RE = /(analytics|telemetry|doubleclick|track|beacon|collect|metrics|pixel|ping|\/v\d+\/e\b|\/events?\b)/i;
    root.navigator.sendBeacon = function(url, data) {{
      const s = String(url || '');
      let isCrossOrigin = false;
      let targetHost = '';
      try {{
        if (root.URL && root.location && root.location.href) {{
          const parsed = new root.URL(s, root.location.href);
          targetHost = parsed.hostname.toLowerCase();
          isCrossOrigin = targetHost !== host;
        }}
      }} catch (_) {{}}
      if (policy.is_google_vault_origin && GOOGLE_VAULT_SIGNALER_HOSTS[targetHost] && !BEACON_PATH_RE.test(s)) {{
        return nativeBeacon(url, data);
      }}
      if (isCrossOrigin || BEACON_PATH_RE.test(s)) {{
        logXray(
          'data_leak_blocked',
          'navigator.sendBeacon() to ' + url,
          'Returned true silently without transmitting payload',
          'Sites use sendBeacon() to silently phone home reading time, scroll depth, and exit clicks when you leave a page.',
          2048
        );
        return true;
      }}
      return nativeBeacon(url, data);
    }};
  }}

  // =========================================================================
  // MODULE 3: Onion-Layered Fingerprint & Data-Leak Guard (Blend In!)
  //   - Layer 3: Deterministic Per-Site Seeded Farbling (Canvas Pixels / WebGL)
  //   - Layer 4: Crowd Hardware Bucketing (CPU cores / RAM / Battery / Timer)
  //   - Layer 7: WebRTC Local-IP Leak Containment
  // =========================================================================
  if (policy.fingerprint_noise_enabled && root.HTMLCanvasElement && root.HTMLCanvasElement.prototype) {{
    const farblePixelData = function(data) {{
      if (!data || !data.length) return;
      const len = data.length;
      const delta = (siteFarbleSeed & 1) ? 1 : -1;
      const step = Math.max(4, Math.floor(len / 32) & ~3);
      for (let i = 0; i < len; i += step) {{
        const ch = (siteFarbleSeed + i) % 3;
        const idx = i + ch;
        if (idx < len) {{
          const v = data[idx];
          data[idx] = v === 0 ? 1 : (v === 255 ? 254 : v + delta);
        }}
      }}
    }};

    const ctx2dProto = root.CanvasRenderingContext2D && root.CanvasRenderingContext2D.prototype;
    const origGetImageData = ctx2dProto && typeof ctx2dProto.getImageData === 'function' ? ctx2dProto.getImageData : null;
    if (origGetImageData) {{
      ctx2dProto.getImageData = function() {{
        const img = origGetImageData.apply(this, arguments);
        if (policy.farble_per_site_seed && img && img.data) {{
          farblePixelData(img.data);
        }}
        return img;
      }};
    }}

    const origToDataURL = root.HTMLCanvasElement.prototype.toDataURL;
    if (typeof origToDataURL === 'function') {{
      root.HTMLCanvasElement.prototype.toDataURL = function() {{
        logXray(
          'fingerprint_guard',
          'Canvas HTMLCanvasElement.toDataURL() readout',
          policy.farble_per_site_seed
            ? 'Applied deterministic per-site pixel farbling (valid PNG, consistent on this site, unlinkable across sites)'
            : 'Detected & logged GPU/Canvas fingerprinting readout',
          'Trackers draw invisible text/shapes to a hidden canvas to compute a unique hardware hash without cookies. Consistent per-site pixel farbling keeps PNG decoding valid while preventing cross-site correlation.',
          0
        );
        if (policy.farble_per_site_seed && typeof this.getContext === 'function' && this.width > 0 && this.height > 0 && root.document && typeof root.document.createElement === 'function') {{
          try {{
            const clone = root.document.createElement('canvas');
            clone.width = this.width;
            clone.height = this.height;
            const cctx = clone.getContext('2d');
            if (cctx && origGetImageData) {{
              cctx.drawImage(this, 0, 0);
              const img = origGetImageData.call(cctx, 0, 0, clone.width, clone.height);
              farblePixelData(img.data);
              cctx.putImageData(img, 0, 0);
              return origToDataURL.apply(clone, arguments);
            }}
          }} catch (_) {{}}
        }}
        const raw = origToDataURL.apply(this, arguments);
        if (policy.farble_per_site_seed && typeof raw === 'string' && typeof this.getContext !== 'function') {{
          return raw + '#nk=' + (siteFarbleSeed & 0xffff).toString(16);
        }}
        return raw;
      }};
    }}

    const maskWebglProto = function(proto) {{
      if (!proto || typeof proto.getParameter !== 'function') return;
      const origGetParam = proto.getParameter;
      proto.getParameter = function(param) {{
        if (param === 0x9246) {{
          logXray('fingerprint_guard', 'WebGL UNMASKED_RENDERER_WEBGL probe', 'Returned generic crowd GPU renderer string', 'Trackers query exact GPU model strings via WEBGL_debug_renderer_info to fingerprint your hardware.', 0);
          return 'Generic WebGL Renderer';
        }}
        if (param === 0x9245) {{
          return 'Generic WebGL Vendor';
        }}
        return origGetParam.apply(this, arguments);
      }};
    }};
    maskWebglProto(root.WebGLRenderingContext && root.WebGLRenderingContext.prototype);
    maskWebglProto(root.WebGL2RenderingContext && root.WebGL2RenderingContext.prototype);

    // Deterministic per-site AudioContext farbling (defeats AudioFingerprint hashes without audible artifacts)
    if (policy.farble_per_site_seed && root.AudioBuffer && root.AudioBuffer.prototype && typeof root.AudioBuffer.prototype.getChannelData === 'function') {{
      const origGetChannelData = root.AudioBuffer.prototype.getChannelData;
      root.AudioBuffer.prototype.getChannelData = function() {{
        const arr = origGetChannelData.apply(this, arguments);
        if (arr && arr.length && !arr.__nkFarbled) {{
          const eps = ((siteFarbleSeed & 1) ? 1 : -1) * 1e-7;
          const step = Math.max(1, Math.floor(arr.length / 16));
          for (let i = 0; i < arr.length; i += step) {{
            arr[i] = arr[i] + eps;
          }}
          try {{ arr.__nkFarbled = true; }} catch (_) {{}}
          logXray(
            'fingerprint_guard',
            'AudioBuffer.getChannelData() readout',
            'Applied deterministic per-site 1e-7 sample farbling (inaudible, unlinkable across sites)',
            'Trackers synthesize an inaudible WebAudio waveform and hash the floating-point samples to fingerprint your audio stack.',
            0
          );
        }}
        return arr;
      }};
    }}

    // Deterministic per-site sub-pixel ClientRects farbling (defeats font/layout sub-pixel fingerprinting)
    if (policy.farble_per_site_seed && root.Element && root.Element.prototype && typeof root.Element.prototype.getClientRects === 'function') {{
      const origGetClientRects = root.Element.prototype.getClientRects;
      const rectDelta = (((siteFarbleSeed & 7) - 3.5) * 0.0001);
      root.Element.prototype.getClientRects = function() {{
        const list = origGetClientRects.apply(this, arguments);
        if (!list || !list.length) return list;
        const out = [];
        for (let i = 0; i < list.length; i++) {{
          const r = list[i];
          out.push({{
            x: r.x + rectDelta,
            y: r.y,
            top: r.top,
            left: r.left + rectDelta,
            right: r.right + rectDelta,
            bottom: r.bottom,
            width: r.width,
            height: r.height
          }});
        }}
        out.item = function(idx) {{ return this[idx] || null; }};
        return out;
      }};
    }}
  }}

  if (policy.bucket_hardware_profile && root.navigator) {{
    try {{
      Object.defineProperty(root.navigator, 'hardwareConcurrency', {{
        configurable: true,
        get: function() {{ return 8; }}
      }});
      Object.defineProperty(root.navigator, 'deviceMemory', {{
        configurable: true,
        get: function() {{ return 8; }}
      }});
      if (typeof root.navigator.getBattery === 'function') {{
        root.navigator.getBattery = function() {{
          logXray(
            'fingerprint_guard',
            'navigator.getBattery() probe',
            'Returned standard plugged-in crowd profile (100%, charging)',
            'Trackers combine exact battery percentage and discharge seconds to identify your device across sites.',
            0
          );
          return Promise.resolve({{ charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1.0 }});
        }};
      }}
    }} catch (_) {{}}
  }}

  if (policy.coarsen_perf_timers && root.performance && typeof root.performance.now === 'function') {{
    const origNow = root.performance.now.bind(root.performance);
    root.performance.now = function() {{
      // Quantize to 0.1ms (100us) steps to defeat timing side-channels & CPU-speed fingerprinting
      return Math.floor(origNow() * 10) / 10;
    }};
  }}

  if (policy.block_webrtc_local_ip && typeof root.RTCPeerConnection === 'function') {{
    const NativeRTC = root.RTCPeerConnection;
    root.RTCPeerConnection = function(cfg, constraints) {{
      logXray(
        'data_leak_blocked',
        'RTCPeerConnection instantiated',
        'Enforced relay/non-local ICE candidate policy to prevent LAN IP leak',
        'Websites can silently probe WebRTC ICE candidates to discover your private local network IP address even behind a VPN.',
        0
      );
      const safeCfg = Object.assign({{}}, cfg || {{}}, {{ iceTransportPolicy: 'relay' }});
      return new NativeRTC(safeCfg, constraints);
    }};
    root.RTCPeerConnection.prototype = NativeRTC.prototype;
  }}

  // =========================================================================
  // MODULE 2E: Auto Cookie-Consent Banner Handler (NO / MINIMUM / FULL / OFF)
  //            Tracks every auto-handled site so user can override per-domain
  // =========================================================================
  if (policy.cookie_consent_mode && policy.cookie_consent_mode !== 'off' && !policy.is_google_vault_origin && !isSubframe) {{
    const cmode = policy.cookie_consent_mode;

    // Broadcast Global Privacy Control (GPC) when mode is NO (reject_all) or MINIMUM
    if ((cmode === 'reject_all' || cmode === 'minimum') && root.navigator) {{
      try {{
        Object.defineProperty(root.navigator, 'globalPrivacyControl', {{
          configurable: true,
          get: function() {{ return true; }}
        }});
      }} catch (_) {{}}
    }}

    let cookieHandled = false;
    const CMP_SELECTORS = {{
      reject_all: [
        ['OneTrust', '#onetrust-reject-all-handler'],
        ['Cookiebot', '#CybotCookiebotDialogBodyButtonDecline'],
        ['Didomi', '#didomi-notice-disagree-button'],
        ['Quantcast', '.qc-cmp2-summary-buttons button[mode="secondary"]'],
        ['CookieYes', '.cky-btn-reject'],
        ['Osano', '.osano-cm-denyAll'],
        ['Sourcepoint', 'button[title*="Reject" i], button[aria-label*="Reject" i], button[title*="Decline" i]']
      ],
      minimum: [
        ['OneTrust', '#onetrust-reject-all-handler, .save-preference-btn-handler'],
        ['Cookiebot', '#CybotCookiebotDialogBodyButtonDecline, #CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll'],
        ['Didomi', '#didomi-notice-disagree-button'],
        ['Quantcast', '.qc-cmp2-summary-buttons button[mode="secondary"]'],
        ['CookieYes', '.cky-btn-reject'],
        ['Osano', '.osano-cm-save']
      ],
      accept_all: [
        ['OneTrust', '#onetrust-accept-btn-handler'],
        ['Cookiebot', '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll, #CybotCookiebotDialogBodyButtonAccept'],
        ['Didomi', '#didomi-notice-agree-button'],
        ['Quantcast', '.qc-cmp2-summary-buttons button[mode="primary"]'],
        ['CookieYes', '.cky-btn-accept'],
        ['Osano', '.osano-cm-accept-all'],
        ['Sourcepoint', 'button[title*="Accept" i], button[aria-label*="Accept" i]']
      ]
    }};

    const TEXT_MATCHERS = {{
      reject_all: [
        /^(reject all|decline all|refuse all|deny all|reject|decline|disagree|do not accept|do not sell|no,?\s*thanks|continue without accepting|opt out)$/i,
        /^(essential only|necessary only|strictly necessary|only essential|only necessary)$/i
      ],
      minimum: [
        /^(essential only|necessary only|strictly necessary|only essential|only necessary|accept essential|save preferences|confirm my choices)$/i,
        /^(reject all|decline all)$/i
      ],
      accept_all: [
        /^(accept all|allow all|agree|i agree|accept cookies|yes,?\s*i agree|accept & continue|accept and continue|accept)$/i
      ]
    }};

    const CONTAINER_RE = /(cookie|consent|gdpr|ccpa|privacy|onetrust|cybot|didomi|qc-cmp|trustarc|sp_message|osano|cky-|pmc-privacy|terms of use)/i;

    const handleCookieBanners = function() {{
      if (cookieHandled || !root.document || !root.document.querySelectorAll) return;
      try {{
        // 1. Direct CMP button selectors
        const directList = CMP_SELECTORS[cmode] || [];
        for (let i = 0; i < directList.length; i++) {{
          const cmpName = directList[i][0];
          const sel = directList[i][1];
          const btn = root.document.querySelector(sel);
          if (btn && typeof btn.click === 'function') {{
            const txt = (btn.innerText || btn.textContent || btn.getAttribute('aria-label') || '').trim().slice(0, 60);
            btn.click();
            cookieHandled = true;
            recordCookieConsent({{ mode: cmode, cmp: cmpName, action: 'clicked', buttonText: txt }});
            logXray('cookie_consent_handled', 'Cookie consent popup (' + cmpName + ')', 'Auto-clicked "' + (txt || sel) + '" (mode=' + cmode + ')', 'Automatically dismissed cookie popup per your NulKast Cookie Consent policy (' + cmode + '). Tracked per-site in case you need to allow cookies for this site.', 0);
            return;
          }}
        }}

        // 2. Semantic button search inside cookie/privacy containers (priority-ordered passes)
        const rxList = TEXT_MATCHERS[cmode] || [];
        const containers = root.document.querySelectorAll('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="privacy" i], [class*="privacy" i], [role="dialog"], [aria-modal="true"]');
        for (let c = 0; c < containers.length; c++) {{
          const box = containers[c];
          const meta = (box.id || '') + ' ' + (box.className || '') + ' ' + ((box.innerText || '').slice(0, 260));
          if (!CONTAINER_RE.test(meta)) continue;
          const btns = box.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"]');
          for (let p = 0; p < rxList.length; p++) {{
            const rx = rxList[p];
            for (let b = 0; b < btns.length; b++) {{
              const btn = btns[b];
              const txt = (btn.innerText || btn.textContent || btn.value || btn.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
              if (txt && rx.test(txt)) {{
                btn.click();
                cookieHandled = true;
                recordCookieConsent({{ mode: cmode, cmp: 'GenericCMP', action: 'clicked', buttonText: txt.slice(0, 60) }});
                logXray('cookie_consent_handled', 'Cookie consent dialog', 'Auto-clicked "' + txt.slice(0, 60) + '" (mode=' + cmode + ')', 'Automatically answered cookie consent banner per your NulKast policy (' + cmode + '). Tracked per-site so you can override if needed.', 0);
                return;
              }}
            }}
          }}
          // 3. Informational notice-only privacy bars (e.g. PMC Terms/Privacy Rights with only a close X)
          if (cmode === 'reject_all' || cmode === 'minimum') {{
            const closeBtn = box.querySelector('button[aria-label*="close" i], button[aria-label*="dismiss" i], .close-button, [class*="close" i]');
            if (closeBtn && typeof closeBtn.click === 'function') {{
              closeBtn.click();
              cookieHandled = true;
              recordCookieConsent({{ mode: cmode, cmp: 'NoticeBanner', action: 'dismissed', buttonText: 'close' }});
              logXray('cookie_consent_handled', 'Privacy/cookie notice bar', 'Auto-dismissed notice banner (mode=' + cmode + ')', 'Dismissed non-blocking cookie/privacy notice bar automatically.', 0);
              return;
            }}
          }}
        }}
      }} catch (_) {{}}
    }};

    if (typeof root.addEventListener === 'function') {{
      root.addEventListener('DOMContentLoaded', function() {{
        handleCookieBanners();
        setTimeout(handleCookieBanners, 700);
        setTimeout(handleCookieBanners, 1800);
        if (typeof root.MutationObserver === 'function' && root.document.documentElement) {{
          let cSched = false;
          const cObs = new root.MutationObserver(function() {{
            if (cookieHandled) {{
              try {{ cObs.disconnect(); }} catch (_) {{}}
              return;
            }}
            if (cSched) return;
            cSched = true;
            setTimeout(function() {{
              cSched = false;
              handleCookieBanners();
              if (cookieHandled) {{
                try {{ cObs.disconnect(); }} catch (_) {{}}
              }}
            }}, 120);
          }});
          cObs.observe(root.document.documentElement, {{ childList: true, subtree: true }});
          setTimeout(function() {{ try {{ cObs.disconnect(); }} catch (_) {{}} }}, 15000);
        }}
      }});
    }}
    root.__NULKAST_RUNTIME__.runCookieConsent = handleCookieBanners;
  }}
}})(typeof window !== 'undefined' ? window : globalThis);
"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filter_list_uses_host_scoped_removeparam_for_generic_params() {
        let fl = compile_cromite_filter_list();
        assert!(fl.contains("*$removeparam=fbclid\n"));
        assert!(fl.contains("*$removeparam=si,domain=youtube.com\n"));
        assert!(!fl.contains("*$removeparam=si\n"));
        assert!(fl.contains("@@||clients4.google.com^$domain=mail.google.com|chat.google.com\n"));
        assert!(fl.contains("@@||peoplestack-pa.clients6.google.com^$domain=mail.google.com|chat.google.com\n"));
    }

    #[test]
    fn userscript_includes_xhr_audio_clientrects_and_google_vault() {
        let js = compile_document_start_userscript(&ModuleConfig::default());
        assert!(js.contains("XMLHttpRequest"));
        assert!(js.contains("AudioBuffer"));
        assert!(js.contains("getClientRects"));
        assert!(js.contains("GOOGLE_VAULT_DOMAINS"));
        assert!(js.contains("chat.google.com"));
        assert!(js.contains("play\\.google\\.com\\/log"));
        assert!(js.contains("signaler-pa.clients6.google.com"));
        assert!(js.contains("toggleCompatMode"));
    }
}
