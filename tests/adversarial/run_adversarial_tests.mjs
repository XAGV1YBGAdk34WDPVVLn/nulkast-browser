#!/usr/bin/env node
/**
 * NulKast Browser — Dockerized Adversarial Anti-Adblock & Data-Leak Test Suite
 *
 * Deterministically verifies that the compiled `dist/standalone/nulkast-shield.user.js`
 * defeats real-world anti-adblock traps (fetch + XHR canaries, bait geometry, obfuscated
 * Admiral overlays, cookie-consent banners), applies deterministic per-site Canvas/WebGL/
 * Audio/ClientRects farbling, respects Google Vault relaxation & parent-domain overrides,
 * logs plain-English What/How/Why X-Ray events, and cleanly bypasses all hooks in Compat Mode.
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
  let outboundXhrCalls = 0;
  let outboundBeaconCalls = 0;
  let capturedRtcConfig = null;
  let cookieRejectClicked = false;
  let cookieAcceptClicked = false;

  class MockElement {
    constructor(className = '', id = '', textContent = '') {
      this.className = className;
      this.id = id;
      this.textContent = textContent;
      this.innerText = textContent;
      this.style = {};
      this.removed = false;
      this._attrs = {};
    }
    get clientHeight() {
      return 0;
    }
    getBoundingClientRect() {
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    }
    getClientRects() {
      return [{ x: 10, y: 20, top: 20, left: 10, right: 110, bottom: 40, width: 100, height: 20 }];
    }
    getAttribute(k) {
      return this._attrs[k] || null;
    }
    querySelectorAll() {
      return [];
    }
    remove() {
      this.removed = true;
    }
  }

  class MockHTMLElement extends MockElement {
    get offsetHeight() {
      return 0; // Simulates collapsed ad container (defined on HTMLElement.prototype per DOM spec)
    }
  }

  class MockCanvasElement {
    toDataURL() {
      return 'data:image/png;base64,MOCK_CANVAS';
    }
  }

  class MockWebGLContext {
    getParameter(param) {
      if (param === 0x9246) return 'NVIDIA GeForce RTX 5080 Direct3D11';
      if (param === 0x9245) return 'Google Inc. (NVIDIA)';
      return null;
    }
  }

  class MockAudioBuffer {
    constructor() {
      this._buf = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]);
    }
    getChannelData() {
      return this._buf;
    }
  }

  class MockXMLHttpRequest {
    open(method, url) {
      this._method = method;
      this._url = url;
    }
    send() {
      outboundXhrCalls += 1;
    }
  }

  class MockRTCPeerConnection {
    constructor(cfg) {
      capturedRtcConfig = cfg;
    }
  }

  const modalEl = new MockHTMLElement('fc-ab-root adblock-wall', 'adblock-modal');
  const admiralEl = new MockHTMLElement(
    'rnd_x91a2',
    'obf_771',
    'We noticed that you are currently using an ad blocker. Please turn off your ad blocker to continue. Powered by Admiral.'
  );
  const rejectBtn = {
    innerText: 'Reject All',
    textContent: 'Reject All',
    getAttribute: () => null,
    click: () => { cookieRejectClicked = true; }
  };
  const acceptBtn = {
    innerText: 'Accept All',
    textContent: 'Accept All',
    getAttribute: () => null,
    click: () => { cookieAcceptClicked = true; }
  };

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
    Float32Array,
    Proxy,
    Math,
    location: { hostname, href: `https://${hostname}/article` },
    URL,
    localStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k)
    },
    Element: MockElement,
    HTMLElement: MockHTMLElement,
    HTMLCanvasElement: MockCanvasElement,
    WebGLRenderingContext: MockWebGLContext,
    AudioBuffer: MockAudioBuffer,
    XMLHttpRequest: MockXMLHttpRequest,
    RTCPeerConnection: MockRTCPeerConnection,
    getComputedStyle: (el) => {
      if (el === admiralEl) return { position: 'fixed', zIndex: '99999', height: '400px', display: 'block' };
      return { height: '0px', display: 'none', visibility: 'hidden', position: 'static', zIndex: '0' };
    },
    document: {
      documentElement: docEl,
      body: bodyEl,
      querySelector: (sel) => {
        if (sel.includes('onetrust-reject-all-handler')) return rejectBtn;
        if (sel.includes('onetrust-accept-btn-handler')) return acceptBtn;
        return null;
      },
      querySelectorAll: (sel) => {
        if (sel.includes('body > div')) return [admiralEl];
        return [modalEl];
      }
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
      outboundXhrCalls,
      outboundBeaconCalls,
      capturedRtcConfig,
      modalEl,
      admiralEl,
      bodyEl,
      docEl,
      cookieRejectClicked,
      cookieAcceptClicked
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
  assert.equal(win.navigator.globalPrivacyControl, true, 'GPC must be broadcast under reject_all');

  // 1a. fetch() ad-canary trap -> synthetic 200 OK with 0 outbound calls
  const canaryResp = await win.fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', { mode: 'no-cors' });
  assert.equal(canaryResp.status, 200, 'Ad canary fetch must return synthetic 200 OK');
  assert.equal(win._metrics().outboundFetchCalls, 0, 'Ad canary must send 0 network requests');

  // Non-ad fetch passes through normally
  await win.fetch('https://hostile-news.example/api/article.json');
  assert.equal(win._metrics().outboundFetchCalls, 1, 'Legitimate first-party fetch must pass through');

  // 1a-ii. XMLHttpRequest ad-canary trap -> synthetic 200 OK with 0 outbound calls
  const xhr = new win.XMLHttpRequest();
  let xhrLoaded = false;
  xhr.onload = () => { xhrLoaded = true; };
  xhr.open('GET', 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js');
  xhr.send();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(xhr.status, 200, 'XHR ad canary must resolve with status 200');
  assert.equal(xhrLoaded, true, 'XHR ad canary must invoke onload callback');
  assert.equal(win._metrics().outboundXhrCalls, 0, 'XHR ad canary must send 0 outbound requests');

  const normalXhr = new win.XMLHttpRequest();
  normalXhr.open('GET', 'https://hostile-news.example/api/feed.json');
  normalXhr.send();
  assert.equal(win._metrics().outboundXhrCalls, 1, 'Legitimate XHR must pass through');

  // 1b. Bait <div> geometry spoofing (offsetHeight, clientHeight, getBoundingClientRect, getComputedStyle)
  const bait = new win.HTMLElement('adsbox pub_300x250');
  assert.equal(bait.offsetHeight, 250, 'Bait ad div must report spoofed 250px offsetHeight');
  assert.equal(bait.clientHeight, 250, 'Bait ad div must report spoofed 250px clientHeight');
  assert.equal(bait.getBoundingClientRect().height, 250, 'Bait ad div getBoundingClientRect must report 250px height');
  assert.equal(win.getComputedStyle(bait).display, 'block', 'Bait ad div getComputedStyle must report block');
  const normalDiv = new win.HTMLElement('article-body');
  assert.equal(normalDiv.offsetHeight, 0, 'Normal non-bait div must preserve real offsetHeight');

  // 1c. BlockAdBlock & Admiral defused
  let detectedFired = false;
  win.blockAdBlock.onDetected(() => { detectedFired = true; });
  assert.equal(detectedFired, false, 'BlockAdBlock onDetected must never fire');
  win.admiral();

  // 1d. Overlay & scroll-lock killer (both class-matched & obfuscated Admiral fixed overlay)
  win.__NULKAST_RUNTIME__.runOverlayCleanup();
  assert.equal(win._metrics().modalEl.removed, true, 'Anti-adblock modal must be removed');
  assert.equal(win._metrics().admiralEl.removed, true, 'Obfuscated Admiral fixed overlay must be removed');
  assert.equal(win._metrics().bodyEl.style.overflow, '', 'Body scroll-lock must be cleared');
  assert.equal(win._metrics().bodyEl.style.filter, '', 'Body blur filter must be cleared');

  // 1e. Cookie-Consent auto-handling (default reject_all)
  win.__NULKAST_RUNTIME__.runCookieConsent();
  assert.equal(win._metrics().cookieRejectClicked, true, 'Default cookie policy must auto-click Reject All');

  // 1f. sendBeacon telemetry blocked silently
  const beaconRes = win.navigator.sendBeacon('https://analytics.example.net/collect', 'payload');
  assert.equal(beaconRes, true, 'Blocked beacon must return true so page logic never throws');
  assert.equal(win._metrics().outboundBeaconCalls, 0, 'Telemetry beacon must not transmit');

  // 1g. Onion Layers 3, 4 & 7: Canvas, WebGL, AudioContext, ClientRects, Hardware Bucketing, Timer & WebRTC
  const canvas = new win.HTMLCanvasElement();
  const fp1 = canvas.toDataURL();
  const fp2 = canvas.toDataURL();
  assert.equal(fp1, fp2, 'Deterministic per-site farbling must return identical output on repeat calls to the same site');

  const otherSite = createMockWindow('another-tracker.example');
  const otherFp = new otherSite.HTMLCanvasElement().toDataURL();
  assert.notEqual(fp1, otherFp, 'Different sites must receive different farbled canvas hashes');

  const webgl = new win.WebGLRenderingContext();
  assert.equal(webgl.getParameter(0x9246), 'Generic WebGL Renderer', 'WebGL renderer must be masked');

  const audio1 = new win.AudioBuffer().getChannelData()[0];
  const audio2 = new win.AudioBuffer().getChannelData()[0];
  assert.equal(audio1, audio2, 'AudioContext farbling must be deterministic on the same site');

  const rectA = normalDiv.getClientRects()[0].x;
  const rectB = new otherSite.HTMLElement('article-body').getClientRects()[0].x;
  assert.notEqual(rectA, 10, 'ClientRects must apply subtle deterministic per-site delta');
  assert.ok(Math.abs(rectA - 10) < 0.001, 'ClientRects delta must be sub-pixel (<0.001px)');
  assert.ok(typeof rectB === 'number');

  assert.equal(win.navigator.hardwareConcurrency, 8, 'CPU cores must be crowd-bucketed to 8');
  assert.equal(win.navigator.deviceMemory, 8, 'Device memory must be crowd-bucketed to 8');
  const batt = await win.navigator.getBattery();
  assert.equal(batt.level, 1.0, 'Battery API must return standard plugged-in crowd profile');
  assert.equal(win.performance.now(), 123.4, 'performance.now() must be coarsened to 0.1ms steps');

  new win.RTCPeerConnection({});
  assert.equal(win._metrics().capturedRtcConfig.iceTransportPolicy, 'relay', 'WebRTC must enforce relay policy');

  // 1h. Verify plain-English X-Ray analytics events were captured locally
  const events = win.__NULKAST_RUNTIME__.getEvents();
  assert.ok(events.length >= 10, `Expected >= 10 X-Ray events, got ${events.length}`);
  for (const ev of events) {
    assert.ok(ev.what && ev.how && ev.why, 'Every X-Ray event must include plain-English what/how/why');
  }
  console.log(`[PASS] Hostile site defenses verified (${events.length} plain-English X-Ray events logged).`);

  // 2. Per-site OFF / Clean Compatibility Mode with parent-domain inheritance
  const cleanWin = createMockWindow('login.fragile-bank.example', {
    'fragile-bank.example': { compat_mode: true }
  });
  assert.equal(cleanWin.__NULKAST_RUNTIME__.policy.compat_mode, true, 'Subdomain must inherit parent compat_mode');
  await cleanWin.fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js');
  assert.equal(cleanWin._metrics().outboundFetchCalls, 1, 'Compat mode must bypass fetch interception completely');
  const cleanBait = new cleanWin.HTMLElement('adsbox pub_300x250');
  assert.equal(cleanBait.offsetHeight, 0, 'Compat mode must not spoof DOM geometry');
  console.log('[PASS] Per-site Clean Compatibility Mode & parent-domain inheritance verified.');

  // 3. Google Vault relaxation (drive.google.com & chat.google.com keep Shield ON, relax fingerprint farbling)
  const driveWin = createMockWindow('drive.google.com');
  assert.equal(driveWin.__NULKAST_RUNTIME__.policy.is_google_vault_origin, true);
  assert.equal(driveWin.__NULKAST_RUNTIME__.policy.shield_enabled, true);
  assert.equal(driveWin.__NULKAST_RUNTIME__.policy.fingerprint_noise_enabled, false);

  const chatWin = createMockWindow('chat.google.com');
  assert.equal(chatWin.__NULKAST_RUNTIME__.policy.is_google_vault_origin, true);
  assert.equal(chatWin.__NULKAST_RUNTIME__.policy.fingerprint_noise_enabled, false);

  // 3b. Gmail / Google Chat zero-leak telemetry surrogate + signaler-pa real-time push allowance
  const mailWin = createMockWindow('mail.google.com');
  const logFetchRes = await mailWin.fetch('https://play.google.com/log?format=json&hasfast=true');
  assert.equal(logFetchRes.status, 200, 'play.google.com/log fetch must return synthetic 200 OK');
  const logBody = await logFetchRes.text();
  assert.ok(logBody.includes('nextRequestWaitMillis'), 'play.google.com/log surrogate must return valid Clearcut JSON');
  assert.equal(mailWin._metrics().outboundFetchCalls, 0, 'play.google.com/log fetch must leak 0 bytes');

  const logBeaconOk = mailWin.navigator.sendBeacon('https://play.google.com/log?format=json', 'telemetry');
  assert.equal(logBeaconOk, true, 'Blocked play.google.com/log beacon must return true');
  assert.equal(mailWin._metrics().outboundBeaconCalls, 0, 'play.google.com/log beacon must leak 0 bytes');

  const signalerOk = mailWin.navigator.sendBeacon(
    'https://signaler-pa.clients6.google.com/punctual/multi-watch/channel?VER=8',
    'push-state'
  );
  assert.equal(signalerOk, true, 'Google Vault signaler-pa channel beacon must succeed');
  assert.equal(mailWin._metrics().outboundBeaconCalls, 1, 'Google Vault signaler-pa channel beacon must pass through');
  console.log('[PASS] Google Vault & Gmail/Chat zero-leak telemetry surrogate verified.');

  // 4. Per-site Cookie Consent FULL override
  const fullCookieWin = createMockWindow('shop.example.org', {
    'shop.example.org': { cookie_consent_mode: 'accept_all' }
  });
  fullCookieWin.__NULKAST_RUNTIME__.runCookieConsent();
  assert.equal(fullCookieWin._metrics().cookieAcceptClicked, true, 'Per-site accept_all must auto-click Accept All');
  console.log('[PASS] Per-site Cookie Consent FULL override verified.');

  console.log('=== ALL ADVERSARIAL LAB TESTS PASSED ===');
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
