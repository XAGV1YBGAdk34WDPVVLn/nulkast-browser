#!/usr/bin/env node
/**
 * NulKast Browser — Dockerized Adversarial Anti-Adblock & Data-Leak Test Suite
 *
 * Deterministically verifies that the compiled `dist/standalone/nulkast-shield.user.js`
 * defeats real-world anti-adblock traps, logs plain-English What/How/Why X-Ray events,
 * and cleanly bypasses all hooks when toggled OFF per-site.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const scriptPath = path.resolve('dist/standalone/nulkast-shield.user.js');
assert.ok(fs.existsSync(scriptPath), `Missing compiled userscript at ${scriptPath}`);
const userScriptSource = fs.readFileSync(scriptPath, 'utf8');

function createMockWindow(hostname, preloadedOverrides = null) {
  const storageMap = new Map();
  if (preloadedOverrides) {
    storageMap.set('__nulkast_site_overrides_v1', JSON.stringify(preloadedOverrides));
  }

  let outboundFetchCalls = 0;
  let outboundBeaconCalls = 0;
  let capturedRtcConfig = null;

  class MockHTMLElement {
    constructor(className = '', id = '') {
      this.className = className;
      this.id = id;
      this.style = {};
      this.removed = false;
    }
    get offsetHeight() {
      return 0; // Simulates collapsed ad container
    }
    remove() {
      this.removed = true;
    }
  }

  class MockCanvasElement {
    toDataURL() {
      return 'data:image/png;base64,MOCK_CANVAS';
    }
  }

  class MockRTCPeerConnection {
    constructor(cfg) {
      capturedRtcConfig = cfg;
    }
  }

  const modalEl = new MockHTMLElement('fc-ab-root adblock-wall', 'adblock-modal');
  const bodyEl = { style: { overflow: 'hidden', filter: 'blur(8px)' } };
  const docEl = { style: { overflow: 'hidden' } };

  const sandbox = {
    console,
    setTimeout,
    Date,
    Object,
    Array,
    Promise,
    String,
    Boolean,
    JSON,
    location: { hostname },
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k)
    },
    HTMLElement: MockHTMLElement,
    HTMLCanvasElement: MockCanvasElement,
    RTCPeerConnection: MockRTCPeerConnection,
    document: {
      documentElement: docEl,
      body: bodyEl,
      querySelectorAll: () => [modalEl]
    },
    addEventListener: () => {},
    performance: {
      now: () => 123.456789
    },
    navigator: {
      hardwareConcurrency: 24,
      deviceMemory: 32,
      getBattery: async () => ({ charging: false, level: 0.37 }),
      sendBeacon: () => {
        outboundBeaconCalls += 1;
        return true;
      }
    },
    fetch: async () => {
      outboundFetchCalls += 1;
      return { ok: true, status: 200 };
    },
    _metrics: () => ({
      outboundFetchCalls,
      outboundBeaconCalls,
      capturedRtcConfig,
      modalEl,
      bodyEl,
      docEl
    })
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(userScriptSource, sandbox);
  return sandbox;
}

async function runTests() {
  console.log('=== NulKast Browser Adversarial Anti-Adblock & Leak Test Lab ===');

  // 1. Default ON mode on hostile news site
  const win = createMockWindow('hostile-news.example');
  assert.equal(win.canRunAds, true, 'canRunAds must be true');
  assert.equal(win.isAdBlockActive, false, 'isAdBlockActive must be false');

  // 1a. fetch() ad-canary trap -> synthetic 200 OK with 0 outbound calls
  const canaryResp = await win.fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', { mode: 'no-cors' });
  assert.equal(canaryResp.status, 200, 'Ad canary fetch must return synthetic 200 OK');
  assert.equal(win._metrics().outboundFetchCalls, 0, 'Ad canary must send 0 network requests');

  // Non-ad fetch passes through normally
  await win.fetch('https://hostile-news.example/api/article.json');
  assert.equal(win._metrics().outboundFetchCalls, 1, 'Legitimate first-party fetch must pass through');

  // 1b. Bait <div> offsetHeight check -> spoofed 250px
  const bait = new win.HTMLElement('adsbox pub_300x250');
  assert.equal(bait.offsetHeight, 250, 'Bait ad div must report spoofed 250px height');
  const normalDiv = new win.HTMLElement('article-body');
  assert.equal(normalDiv.offsetHeight, 0, 'Normal non-bait div must preserve real offsetHeight');

  // 1c. BlockAdBlock & Admiral defused
  let detectedFired = false;
  win.blockAdBlock.onDetected(() => { detectedFired = true; });
  assert.equal(detectedFired, false, 'BlockAdBlock onDetected must never fire');
  win.admiral();

  // 1d. Overlay & scroll-lock killer
  win.__NULKAST_RUNTIME__.runOverlayCleanup();
  assert.equal(win._metrics().modalEl.removed, true, 'Anti-adblock modal must be removed');
  assert.equal(win._metrics().bodyEl.style.overflow, '', 'Body scroll-lock must be cleared');
  assert.equal(win._metrics().bodyEl.style.filter, '', 'Body blur filter must be cleared');

  // 1e. sendBeacon telemetry blocked silently
  const beaconRes = win.navigator.sendBeacon('https://analytics.example.net/collect', 'payload');
  assert.equal(beaconRes, true, 'Blocked beacon must return true so page logic never throws');
  assert.equal(win._metrics().outboundBeaconCalls, 0, 'Telemetry beacon must not transmit');

  // 1f. Onion Layers 3, 4 & 7: Deterministic Farbling, Crowd Hardware Bucketing, Timer Coarsening & WebRTC
  const canvas = new win.HTMLCanvasElement();
  const fp1 = canvas.toDataURL();
  const fp2 = canvas.toDataURL();
  assert.equal(fp1, fp2, 'Deterministic per-site farbling must return identical output on repeat calls to the same site');

  const otherSite = createMockWindow('another-tracker.example');
  const otherFp = new otherSite.HTMLCanvasElement().toDataURL();
  assert.notEqual(fp1, otherFp, 'Different sites must receive different farbled canvas hashes so they cannot correlate you');

  assert.equal(win.navigator.hardwareConcurrency, 8, 'CPU cores must be crowd-bucketed to 8');
  assert.equal(win.navigator.deviceMemory, 8, 'Device memory must be crowd-bucketed to 8');
  const batt = await win.navigator.getBattery();
  assert.equal(batt.level, 1.0, 'Battery API must return standard plugged-in crowd profile');
  assert.equal(win.performance.now(), 123.4, 'performance.now() must be coarsened to 0.1ms steps');

  new win.RTCPeerConnection({});
  assert.equal(win._metrics().capturedRtcConfig.iceTransportPolicy, 'relay', 'WebRTC must enforce relay policy');

  // 1g. Verify plain-English X-Ray analytics events were captured locally
  const events = win.__NULKAST_RUNTIME__.getEvents();
  assert.ok(events.length >= 6, `Expected >= 6 X-Ray events, got ${events.length}`);
  for (const ev of events) {
    assert.ok(ev.what && ev.how && ev.why, 'Every X-Ray event must include plain-English what/how/why');
  }
  console.log(`[PASS] Hostile site defenses verified (${events.length} plain-English X-Ray events logged).`);

  // 2. Per-site OFF / Clean Compatibility Mode verification
  const cleanWin = createMockWindow('fragile-bank.example', {
    'fragile-bank.example': { compat_mode: true }
  });
  assert.equal(cleanWin.__NULKAST_RUNTIME__.policy.compat_mode, true);
  await cleanWin.fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js');
  assert.equal(cleanWin._metrics().outboundFetchCalls, 1, 'Compat mode must bypass fetch interception completely');
  const cleanBait = new cleanWin.HTMLElement('adsbox pub_300x250');
  assert.equal(cleanBait.offsetHeight, 0, 'Compat mode must not spoof DOM geometry');
  console.log('[PASS] Per-site Clean Compatibility Mode clean bypass verified.');

  console.log('=== ALL ADVERSARIAL LAB TESTS PASSED ===');
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
