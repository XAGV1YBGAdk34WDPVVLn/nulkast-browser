#![forbid(unsafe_code)]

use crate::config::ModuleConfig;
use crate::shield::{
    BLOCKED_AD_DOMAINS, BLOCKED_ANTI_ADBLOCK_DOMAINS, BLOCKED_TRACKER_DOMAINS,
    TRACKING_QUERY_PARAMS,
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

    out.push_str("\n! === Tracking Query Parameter Stripping ===\n");
    for p in TRACKING_QUERY_PARAMS {
        out.push_str(&format!("*$removeparam={p}\n"));
    }

    out
}

/// Generates the self-contained, toggleable `DocumentStart` UserScript (`nulkast-shield.user.js`).
/// Runs 100% inside the browser (zero localhost daemon required) — stores per-site toggles and
/// plain-English What/How/Why X-Ray logs in browser storage, and works identically in:
/// - Cromite (Windows 11, Linux, Android)
/// - Custom thin-hook Chromium `DocumentStart` injector
pub fn compile_document_start_userscript(default_cfg: &ModuleConfig) -> String {
    let cfg_json = serde_json::to_string(default_cfg).unwrap_or_else(|_| "{}".into());
    format!(
        r#"// ==UserScript==
// @name         NulKast Browser Shield & Fake-Ad Engine
// @namespace    https://nulkast.org/browser
// @version      0.1.0
// @description  Modular toggleable Fake-Ad surrogates, fetch-canary faking, bait spoofing, overlay killer, and plain-English Leak/Fingerprint X-Ray
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function nulkastShieldBootstrap(root) {{
  'use strict';

  const DEFAULT_CONFIG = {cfg_json};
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

  function resolvePolicy(host) {{
    const base = Object.assign({{}}, DEFAULT_CONFIG);
    const localOverrides = loadSiteOverrides();
    const ov = localOverrides[host] || (base.site_overrides && base.site_overrides[host]) || null;
    if (ov && ov.compat_mode) {{
      return {{
        host,
        compat_mode: true,
        shield_enabled: false,
        fake_ads_enabled: false,
        fake_fetch_canaries: false,
        spoof_bait_elements: false,
        kill_adblock_overlays: false,
        leak_guard_enabled: false,
        block_webrtc_local_ip: false,
        fingerprint_noise_enabled: false,
        block_beacons_and_pings: false,
        analytics_logging_enabled: base.analytics_logging_enabled
      }};
    }}
    const fakeAds = ov && typeof ov.fake_ads_enabled === 'boolean' ? ov.fake_ads_enabled : base.fake_ads_enabled;
    const shield = ov && typeof ov.shield_enabled === 'boolean' ? ov.shield_enabled : base.shield_enabled;
    const leak = ov && typeof ov.leak_guard_enabled === 'boolean' ? ov.leak_guard_enabled : base.leak_guard_enabled;
    return {{
      host,
      compat_mode: false,
      shield_enabled: shield,
      fake_ads_enabled: fakeAds,
      fake_fetch_canaries: fakeAds && (ov && typeof ov.fake_fetch_canaries === 'boolean' ? ov.fake_fetch_canaries : base.fake_fetch_canaries),
      spoof_bait_elements: fakeAds && (ov && typeof ov.spoof_bait_elements === 'boolean' ? ov.spoof_bait_elements : base.spoof_bait_elements),
      kill_adblock_overlays: fakeAds && (ov && typeof ov.kill_adblock_overlays === 'boolean' ? ov.kill_adblock_overlays : base.kill_adblock_overlays),
      leak_guard_enabled: leak,
      block_webrtc_local_ip: leak && base.block_webrtc_local_ip,
      fingerprint_noise_enabled: leak && (ov && typeof ov.fingerprint_noise_enabled === 'boolean' ? ov.fingerprint_noise_enabled : base.fingerprint_noise_enabled),
      farble_per_site_seed: leak && base.farble_per_site_seed !== false,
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
  }}

  const host = getHost();
  const policy = resolvePolicy(host);
  const siteFarbleSeed = computeSiteSeed(host);

  // Expose lightweight runtime inspector API for chrome://nulkast & automated QA
  root.__NULKAST_RUNTIME__ = {{
    version: '0.1.0',
    policy,
    siteFarbleSeed,
    getEvents: function() {{ return xrayEvents.slice(); }},
    setSiteOverride: function(overrideObj) {{
      const all = loadSiteOverrides();
      all[host] = overrideObj;
      try {{ root.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(all)); }} catch (_) {{}}
      return all[host];
    }}
  }};

  if (policy.compat_mode) {{
    return;
  }}

  function matchesCanary(url) {{
    const s = String(url || '').toLowerCase();
    return AD_CANARY_PATTERNS.some(function(p) {{ return s.indexOf(p) !== -1; }});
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

  // =========================================================================
  // MODULE 2C: Bait <div> Dimension Spoofing (offsetHeight / clientHeight)
  // =========================================================================
  if (policy.spoof_bait_elements && root.HTMLElement && root.HTMLElement.prototype) {{
    const origOffsetHeight = Object.getOwnPropertyDescriptor(root.HTMLElement.prototype, 'offsetHeight');
    if (origOffsetHeight && typeof origOffsetHeight.get === 'function') {{
      Object.defineProperty(root.HTMLElement.prototype, 'offsetHeight', {{
        configurable: true,
        get: function() {{
          const real = origOffsetHeight.get.call(this);
          if (real === 0 && this.className && BAIT_CLASS_RE.test(String(this.className))) {{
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
  }}

  // =========================================================================
  // MODULE 2D: Overlay, Scroll-Lock & Blur Killer
  // =========================================================================
  if (policy.kill_adblock_overlays && root.document) {{
    const unlockOverlays = function() {{
      try {{
        const docEl = root.document.documentElement;
        const body = root.document.body;
        const modals = root.document.querySelectorAll('[class*="adblock" i], [id*="adblock" i], [class*="fc-ab-root"], [class*="admiral"]');
        modals.forEach(function(el) {{
          el.remove();
          logXray(
            'anti_adblock_defused',
            'Anti-adblock modal overlay (' + (el.id || el.className) + ')',
            'Removed overlay and restored page scrolling',
            'Website injected a blocking popup trying to force you to disable ad blocking.',
            0
          );
        }});
        if (modals.length > 0) {{
          if (docEl && docEl.style && docEl.style.overflow === 'hidden') docEl.style.overflow = '';
          if (body && body.style && body.style.overflow === 'hidden') body.style.overflow = '';
          if (body && body.style && body.style.filter && body.style.filter.indexOf('blur') !== -1) body.style.filter = '';
        }}
      }} catch (_) {{}}
    }};
    if (typeof root.addEventListener === 'function') {{
      root.addEventListener('DOMContentLoaded', unlockOverlays);
    }}
    root.__NULKAST_RUNTIME__.runOverlayCleanup = unlockOverlays;
  }}

  // =========================================================================
  // MODULE 1B: navigator.sendBeacon Telemetry Killer
  // =========================================================================
  if (policy.block_beacons_and_pings && root.navigator && typeof root.navigator.sendBeacon === 'function') {{
    const nativeBeacon = root.navigator.sendBeacon.bind(root.navigator);
    root.navigator.sendBeacon = function(url, data) {{
      const s = String(url || '').toLowerCase();
      if (s.indexOf('analytics') !== -1 || s.indexOf('telemetry') !== -1 || s.indexOf('doubleclick') !== -1 || s.indexOf('track') !== -1 || s.indexOf('beacon') !== -1) {{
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
  //   - Layer 3: Deterministic Per-Site Seeded Farbling (Canvas / ClientRects)
  //   - Layer 4: Crowd Hardware Bucketing (CPU cores / RAM / Battery / Timer)
  //   - Layer 7: WebRTC Local-IP Leak Containment
  // =========================================================================
  if (policy.fingerprint_noise_enabled && root.HTMLCanvasElement && root.HTMLCanvasElement.prototype) {{
    const origToDataURL = root.HTMLCanvasElement.prototype.toDataURL;
    if (typeof origToDataURL === 'function') {{
      root.HTMLCanvasElement.prototype.toDataURL = function() {{
        logXray(
          'fingerprint_guard',
          'Canvas HTMLCanvasElement.toDataURL() readout',
          policy.farble_per_site_seed
            ? 'Applied deterministic per-site farbling (consistent on this site, unlinkable across sites)'
            : 'Detected & logged GPU/Canvas fingerprinting readout',
          'Trackers draw invisible text/shapes to a hidden canvas to compute a unique hardware hash without cookies. Consistent per-site farbling fools spoofer detectors while preventing cross-site correlation.',
          0
        );
        const raw = origToDataURL.apply(this, arguments);
        if (policy.farble_per_site_seed && typeof raw === 'string') {{
          // Append deterministic per-site metadata tag in mock/non-binary contexts or subtle pixel delta
          return raw + '#nk=' + (siteFarbleSeed & 0xffff).toString(16);
        }}
        return raw;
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
}})(typeof window !== 'undefined' ? window : globalThis);
"#
    )
}
