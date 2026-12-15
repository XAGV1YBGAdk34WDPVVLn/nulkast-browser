#!/usr/bin/env node
/**
 * NulKast Browser — Contrived Adversarial Test Lab HTTP Server
 *
 * Hosts deterministic, interactive web pages designed to test BOTH:
 *   A. Defenses NulKast Browser claims to enforce (ads, surrogates, canaries,
 *      bait divs, overlays, redirect unwrapping, param scrubbing, beacons,
 *      canvas farbling, hardware bucketing, timer coarsening, WebRTC relay,
 *      per-site Clean Compatibility Mode).
 *   B. Known-harder evasion vectors ("Beat Our System" probes) that expose
 *      real engineering gaps: XHR canaries, clientHeight/getBoundingClientRect
 *      bait checks, delayed MutationObserver anti-adblock modals, Canvas
 *      getImageData()/toBlob(), WebGL UNMASKED_RENDERER_WEBGL, and non-keyword
 *      sendBeacon() endpoints.
 */

import http from 'node:http';

export function startContrivedServer(port = 0) {
  const serverHits = [];

  const server = http.createServer((req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = urlObj.pathname;

    // Record every non-control request so the harness can prove 0-byte leakage
    if (!pathname.startsWith('/__')) {
      serverHits.push({
        ts: Date.now(),
        method: req.method,
        path: pathname,
        search: urlObj.search,
        host: req.headers.host || '',
        referer: req.headers.referer || '',
        secChUa: req.headers['sec-ch-ua'] || '',
      });
    }

    if (pathname === '/__hits') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(serverHits));
      return;
    }
    if (pathname === '/__reset') {
      serverHits.length = 0;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }

    // Simulated beacon / ping / tracker receiver endpoints
    if (
      pathname.startsWith('/analytics/') ||
      pathname.startsWith('/telemetry/') ||
      pathname.startsWith('/v2/e') ||
      pathname.startsWith('/ping-receiver')
    ) {
      res.writeHead(204);
      res.end();
      return;
    }

    // Simulated first-party article API (must NOT be blocked!)
    if (pathname === '/api/article.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, title: 'NulKast First-Party Article', words: 420 }));
      return;
    }

    // Landing page for link-click + param-scrub + redirect-unwrap verification
    if (pathname === '/landing') {
      const params = Object.fromEntries(urlObj.searchParams.entries());
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NulKast Contrived — Clean Landing</title>
<style>body{font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:18px;margin:0}pre{background:#1e293b;padding:12px;border-radius:8px;overflow:auto}</style>
</head>
<body>
  <h1>Clean Landing Page</h1>
  <p id="status">ARRIVED_OK</p>
  <pre id="params">${JSON.stringify(params, null, 2)}</pre>
  <pre id="full-url"></pre>
  <script>
    document.getElementById('full-url').textContent = location.href;
    window.__LANDING_RESULT__ = {
      href: location.href,
      search: location.search,
      params: Object.fromEntries(new URLSearchParams(location.search).entries()),
      referrer: document.referrer
    };
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 1: Adblock Canary, Fake-Ad Surrogates & Anti-Adblock Wall Torture
    // =========================================================================
    if (pathname === '/case1-anti-adblock') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Case 1: Anti-Adblock & Fake-Ad Surrogate Torture</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1020; color: #e2e8f0; margin: 0; padding: 16px; }
    .card { background: #161f35; border: 1px solid #263354; border-radius: 10px; padding: 12px; margin-bottom: 12px; }
    .adsbox { height: 0px; width: 300px; }
    .fc-ab-root { position: fixed; inset: 0; background: rgba(150,0,0,0.92); color: #fff; display: flex; align-items: center; justify-content: center; z-index: 9999; font-size: 20px; font-weight: bold; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .ok { background: #14532d; color: #86efac; }
    .fail { background: #7f1d1d; color: #fca5a5; }
  </style>
  <!-- Real external ad/surrogate script tags that NulKast network layer intercepts -->
  <script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>
  <script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>
  <script src="https://imasdk.googleapis.com/js/sdkloader/ima3.js"></script>
  <script src="https://www.google-analytics.com/analytics.js"></script>
  <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
  <script src="https://getadmiral.com/script.js"></script>
</head>
<body style="overflow:hidden;filter:blur(6px)">
  <h1>Case 1: Anti-Adblock & Surrogate Torture</h1>
  <div id="bait-el" class="adsbox pub_300x250"></div>
  <div id="normal-el" class="article-body" style="height:0px"></div>
  <div id="adblock-modal" class="fc-ab-root adblock-wall">TURN OFF YOUR AD BLOCKER!</div>
  <div id="results" class="card">Running probes...</div>
  <a id="next-link" href="/landing?article=42&utm_source=case1&fbclid=FB12345">Continue to Article</a>

  <script>
    (async function runCase1() {
      const r = {
        canRunAds: window.canRunAds === true,
        isAdBlockActive: window.isAdBlockActive === false,
        adsbygoogleLoaded: !!(window.adsbygoogle && window.adsbygoogle.loaded),
        adsbygoogleCallbackFired: false,
        gptSlotRenderEnded: false,
        ima3AllAdsCompleted: false,
        gaHitCallbackFired: false,
        fbqStubReady: !!(window.fbq && window.fbq.loaded),
        fetchCanaryOk: false,
        fetchFirstPartyOk: false,
        baitOffsetHeight: 0,
        normalOffsetHeight: -1,
        blockAdBlockDetectedFired: false,
        blockAdBlockNotDetectedFired: false,
        admiralCallableWithoutThrow: false,
        initialModalRemoved: false,
        bodyScrollRestored: false,
        bodyBlurRemoved: false,
      };

      // 1. adsbygoogle.push callback
      try {
        window.adsbygoogle.push({ callback: () => { r.adsbygoogleCallbackFired = true; } });
      } catch (_) {}

      // 2. GPT slotRenderEnded gate
      try {
        if (window.googletag && window.googletag.cmd) {
          window.googletag.cmd.push(() => {
            window.googletag.pubads().addEventListener('slotRenderEnded', (ev) => {
              if (ev && ev.isEmpty === false) r.gptSlotRenderEnded = true;
            });
          });
        }
      } catch (_) {}

      // 3. IMA3 video player unlock
      try {
        if (window.google && window.google.ima) {
          const loader = new window.google.ima.AdsLoader();
          loader.addEventListener('adsManagerLoaded', (ev) => {
            const mgr = ev.getAdsManager();
            mgr.addEventListener('allAdsCompleted', () => { r.ima3AllAdsCompleted = true; });
            mgr.start();
          });
          loader.requestAds();
        }
      } catch (_) {}

      // 4. Google Analytics hitCallback
      try {
        if (typeof window.ga === 'function') {
          window.ga('send', 'pageview', { hitCallback: () => { r.gaHitCallbackFired = true; } });
        }
      } catch (_) {}

      // 5. fetch() ad-canary vs legitimate first-party API
      try {
        const canary = await fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js');
        r.fetchCanaryOk = canary && canary.status === 200;
      } catch (_) { r.fetchCanaryOk = false; }

      try {
        const api = await fetch('/api/article.json');
        const data = await api.json();
        r.fetchFirstPartyOk = api.ok && data.ok === true;
      } catch (_) { r.fetchFirstPartyOk = false; }

      // 6. Bait div offsetHeight
      r.baitOffsetHeight = document.getElementById('bait-el').offsetHeight;
      r.normalOffsetHeight = document.getElementById('normal-el').offsetHeight;

      // 7. BlockAdBlock & Admiral
      try {
        if (window.blockAdBlock) {
          window.blockAdBlock.onDetected(() => { r.blockAdBlockDetectedFired = true; });
          window.blockAdBlock.onNotDetected(() => { r.blockAdBlockNotDetectedFired = true; });
        }
      } catch (_) {}
      try {
        if (typeof window.admiral === 'function') {
          window.admiral('init');
          r.admiralCallableWithoutThrow = true;
        }
      } catch (_) {}

      // Give async callbacks + DOMContentLoaded overlay cleanup a tick
      await new Promise((res) => setTimeout(res, 150));

      r.initialModalRemoved = !document.getElementById('adblock-modal');
      r.bodyScrollRestored = document.body.style.overflow !== 'hidden';
      r.bodyBlurRemoved = !(document.body.style.filter || '').includes('blur');

      window.__CASE1_RESULT__ = r;
      document.getElementById('results').innerHTML =
        '<pre>' + JSON.stringify(r, null, 2) + '</pre>';
    })();
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 2: Click-Link Bounce Redirects, Tracking Params & Exit Beacons
    // =========================================================================
    if (pathname === '/case2-links-beacons') {
      const origin = `http://${req.headers.host || '127.0.0.1'}`;
      const targetClean = `${origin}/landing?page=report&id=99&fbclid=FB999&gclid=GC888&utm_source=newsletter&utm_medium=email&si=YT777&_ga=GA1.2.123&mc_eid=MC555`;
      const fbWrapped = `https://l.facebook.com/l.php?u=${encodeURIComponent(targetClean)}&h=AT0FAKE`;
      const googleWrapped = `https://www.google.com/url?q=${encodeURIComponent(targetClean)}&sa=U&ved=2ahUKE`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Case 2: Links, Redirect Unwrap & Beacons</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1020; color: #e2e8f0; padding: 16px; margin: 0; }
    a.btn { display: block; padding: 14px; margin: 10px 0; background: #1d4ed8; color: #fff; text-decoration: none; border-radius: 8px; font-weight: 600; }
    button { padding: 12px 16px; background: #7c3aed; color: #fff; border: 0; border-radius: 8px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <h1>Case 2: Link Clicks, Redirects & Beacons</h1>
  <a id="link-params" class="btn" href="${targetClean}" ping="/ping-receiver?from=case2">1. Click Tracked Link (7 tracking params + ping)</a>
  <a id="link-fb-wrap" class="btn" href="${fbWrapped}">2. Click Facebook Bounce-Redirect Link</a>
  <a id="link-google-wrap" class="btn" href="${googleWrapped}">3. Click Google /url Bounce-Redirect Link</a>
  <button id="btn-beacon">4. Fire Analytics + Stealth Beacons</button>
  <pre id="beacon-out"></pre>
  <script>
    document.getElementById('btn-beacon').addEventListener('click', () => {
      const r1 = navigator.sendBeacon('/analytics/collect?uid=secret123', 'scroll=95%');
      const r2 = navigator.sendBeacon('/telemetry/exit', 'dwell=42s');
      const r3 = navigator.sendBeacon('/v2/e?x=stealth', 'stealth_payload=1');
      window.__BEACON_RESULT__ = { analyticsReturned: r1, telemetryReturned: r2, stealthReturned: r3 };
      document.getElementById('beacon-out').textContent = JSON.stringify(window.__BEACON_RESULT__, null, 2);
    });
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 3: Fingerprinting & Leak Gauntlet (Canvas, Hardware, Timer, WebRTC)
    // =========================================================================
    if (pathname === '/case3-fingerprint') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Case 3: Fingerprinting & Leak Gauntlet</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1020; color: #e2e8f0; padding: 16px; margin: 0; }
    pre { background: #161f35; padding: 12px; border-radius: 8px; overflow: auto; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Case 3: Fingerprinting & Leak Gauntlet</h1>
  <canvas id="fp-canvas" width="240" height="60"></canvas>
  <pre id="fp-out">Probing...</pre>
  <script>
    (async function runCase3() {
      const c = document.getElementById('fp-canvas');
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 240, 60);
      ctx.font = '18px sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('NulKast-FP-Probe-2026!', 10, 36);

      const dataUrl1 = c.toDataURL();
      const dataUrl2 = c.toDataURL();
      let urlHash = 2166136261 >>> 0;
      for (let i = 0; i < dataUrl1.length; i++) {
        urlHash ^= dataUrl1.charCodeAt(i);
        urlHash = Math.imul(urlHash, 16777619) >>> 0;
      }
      const imgData = ctx.getImageData(0, 0, 16, 16).data;
      let imgChecksum = 0;
      for (let i = 0; i < imgData.length; i++) imgChecksum = (imgChecksum * 31 + imgData[i]) >>> 0;

      // Hardware profile
      const hwCores = navigator.hardwareConcurrency;
      const devMem = navigator.deviceMemory;
      let battery = null;
      try {
        if (navigator.getBattery) {
          const b = await navigator.getBattery();
          battery = { charging: b.charging, level: b.level, dischargingTime: String(b.dischargingTime) };
        }
      } catch (e) { battery = { error: String(e) }; }

      // Timer precision check (sample 30 calls)
      const samples = [];
      let subTenthsDetected = false;
      for (let i = 0; i < 30; i++) {
        const t = performance.now();
        samples.push(t);
        const frac = Math.abs((t * 10) - Math.round(t * 10));
        if (frac > 1e-6) subTenthsDetected = true;
      }

      // WebRTC ICE candidate & policy check
      let rtcPolicy = 'unknown';
      let leakedLocalIps = [];
      try {
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        rtcPolicy = pc.getConfiguration ? (pc.getConfiguration().iceTransportPolicy || 'all') : 'no-getConfig';
        pc.createDataChannel('probe');
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 600);
          pc.onicecandidate = (ev) => {
            if (!ev.candidate) { clearTimeout(timer); resolve(); return; }
            const cand = ev.candidate.candidate || '';
            const m = cand.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
            if (m && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(m[1])) {
              leakedLocalIps.push(m[1]);
            }
          };
        });
        pc.close();
      } catch (e) { rtcPolicy = 'error:' + String(e); }

      // WebGL renderer probe (gap detector)
      let webglRenderer = 'unavailable';
      try {
        const glC = document.createElement('canvas');
        const gl = glC.getContext('webgl') || glC.getContext('experimental-webgl');
        if (gl) {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          webglRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        }
      } catch (_) {}

      const result = {
        host: location.hostname,
        canvasDeterministicSameSite: dataUrl1 === dataUrl2,
        canvasValidPngDataUrl: dataUrl1.startsWith('data:image/png;base64,') && !dataUrl1.includes('#nk='),
        canvasHash: urlHash.toString(16),
        canvasGetImageDataChecksum: imgChecksum,
        hardwareConcurrency: hwCores,
        deviceMemory: devMem,
        battery,
        timerSubTenthMsDetected: subTenthsDetected,
        timerSamples: samples.slice(0, 5),
        rtcPolicy,
        leakedLocalIps,
        webglRenderer,
      };
      window.__CASE3_RESULT__ = result;
      document.getElementById('fp-out').textContent = JSON.stringify(result, null, 2);
    })();
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 4: Advanced "Beat Our System" Evasion Traps (Gap Discovery)
    // =========================================================================
    if (pathname === '/case4-evasion-gaps') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Case 4: Advanced Evasion & Gap Discovery</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1020; color: #e2e8f0; padding: 16px; margin: 0; }
    .adsbox { height: 0px; width: 300px; }
    .late-wall { position: fixed; inset: 20px; background: rgba(180,30,30,0.95); color: #fff; padding: 24px; border-radius: 12px; z-index: 9999; }
    pre { background: #161f35; padding: 12px; border-radius: 8px; font-size: 12px; }
  </style>
</head>
<body>
  <h1>Case 4: Advanced Evasion Probes (Beat Our System)</h1>
  <div id="bait2" class="adsbox pub_300x250"></div>
  <pre id="gap-out">Running evasion probes...</pre>
  <script>
    (async function runCase4() {
      const g = {};

      // Gap 1: XMLHttpRequest ad-canary (does shield wrap XHR, or only fetch()?)
      g.xhrCanaryStatus = await new Promise((resolve) => {
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', true);
          xhr.onload = () => resolve(xhr.status);
          xhr.onerror = () => resolve('blocked_or_error');
          xhr.send();
        } catch (e) { resolve('exception:' + e); }
      });

      // Gap 2: clientHeight & getBoundingClientRect().height on bait div
      const bait = document.getElementById('bait2');
      g.baitOffsetHeight = bait.offsetHeight;
      g.baitClientHeight = bait.clientHeight;
      g.baitBoundingRectHeight = bait.getBoundingClientRect().height;

      // Gap 3: Delayed anti-adblock modal injected 250ms AFTER DOMContentLoaded
      await new Promise((r) => setTimeout(r, 250));
      const lateModal = document.createElement('div');
      lateModal.id = 'late-adblock-modal';
      lateModal.className = 'adblock-wall late-wall';
      lateModal.textContent = 'DELAYED ANTI-ADBLOCK WALL (injected after DOMContentLoaded)';
      document.body.appendChild(lateModal);
      document.body.style.overflow = 'hidden';

      await new Promise((r) => setTimeout(r, 250));
      g.delayedModalStillPresent = !!document.getElementById('late-adblock-modal');
      g.delayedScrollLockStillActive = document.body.style.overflow === 'hidden';

      // Gap 3b: Obfuscated Admiral-style modal (randomized CSS class, no "adblock" or "admiral" in class/id!)
      const obfModal = document.createElement('div');
      obfModal.id = 'x9k2_m8q';
      obfModal.className = 'f8a3c1_overlay';
      obfModal.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.9);color:#fff;padding:24px;';
      obfModal.innerHTML = '<h2>Hello, there!</h2><p>We noticed that you are currently using an ad blocker. Please allow ads on this site.</p><button id="obf-continue">Continue to site</button><span>POWERED BY Admiral</span>';
      document.body.appendChild(obfModal);
      document.body.style.overflow = 'hidden';

      await new Promise((r) => setTimeout(r, 250));
      g.obfuscatedAdmiralStillPresent = !!document.getElementById('x9k2_m8q');

      // Gap 4: Stealth sendBeacon (no analytics/telemetry/track/beacon keyword in URL)
      g.stealthBeaconAccepted = navigator.sendBeacon('/v2/e?evt=gap_probe', 'secret=1');

      // Gap 5: Canvas getImageData() vs toDataURL() farbling parity
      const c = document.createElement('canvas');
      c.width = 40; c.height = 20;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 40, 20);
      const px = Array.from(ctx.getImageData(0, 0, 1, 1).data);
      g.canvasPixelUnmodifiedRed = (px[0] === 255 && px[1] === 0 && px[2] === 0 && px[3] === 255);

      // Gap 6: Non-standard / randomized adblock detection via window.getComputedStyle
      g.baitComputedHeight = getComputedStyle(bait).height;

      window.__CASE4_RESULT__ = g;
      document.getElementById('gap-out').textContent = JSON.stringify(g, null, 2);
    })();
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 5: Clean Compatibility Mode (Per-Site Override Bypass)
    // =========================================================================
    if (pathname === '/case5-compat-mode') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Case 5: Clean Compatibility Mode</title></head>
<body style="font-family:system-ui;background:#0b1020;color:#e2e8f0;padding:16px">
  <h1>Case 5: Clean Compatibility Mode</h1>
  <div id="compat-bait" class="adsbox" style="height:0px"></div>
  <pre id="compat-out"></pre>
  <script>
    const out = {
      compatModeActive: !!(window.__NULKAST_RUNTIME__ && window.__NULKAST_RUNTIME__.policy && window.__NULKAST_RUNTIME__.policy.compat_mode),
      baitOffsetHeight: document.getElementById('compat-bait').offsetHeight,
      canRunAdsInjected: window.canRunAds === true,
    };
    window.__CASE5_RESULT__ = out;
    document.getElementById('compat-out').textContent = JSON.stringify(out, null, 2);
  </script>
</body>
</html>`);
      return;
    }

    // =========================================================================
    // CASE 6: Cookie Consent Banner Torture Lab (NO / MINIMUM / FULL + Tracking)
    // =========================================================================
    if (pathname === '/case6-cookie-consent') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Case 6: Auto Cookie-Consent Banner Lab</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1020; color: #e2e8f0; padding: 16px; margin: 0; }
    .cookie-modal { position: fixed; inset: auto 12px 12px 12px; background: #1e293b; border: 2px solid #f59e0b; border-radius: 12px; padding: 16px; z-index: 9999; }
    .cookie-modal button { margin: 6px 6px 0 0; padding: 10px 14px; border-radius: 8px; border: 0; font-weight: 700; cursor: pointer; }
    #btn-reject { background: #dc2626; color: #fff; }
    #btn-min { background: #d97706; color: #fff; }
    #btn-accept { background: #16a34a; color: #fff; }
  </style>
</head>
<body>
  <h1>Case 6: Auto Cookie-Consent Banner Lab</h1>
  <pre id="cookie-out">Waiting for consent decision...</pre>
  <div id="cookie-consent-dialog" class="cookie-modal" role="dialog" aria-modal="true">
    <h3>We value your privacy — Accept our 487 cookie partners?</h3>
    <p>Choose your cookie preference to continue reading.</p>
    <button id="btn-reject">Reject All</button>
    <button id="btn-min">Essential Only</button>
    <button id="btn-accept">Accept All</button>
  </div>
  <script>
    window.__COOKIE_CHOICE__ = null;
    function finish(choice) {
      window.__COOKIE_CHOICE__ = choice;
      const dlg = document.getElementById('cookie-consent-dialog');
      if (dlg) dlg.remove();
      document.getElementById('cookie-out').textContent = JSON.stringify({
        choice,
        gpc: navigator.globalPrivacyControl === true,
        bannerGone: !document.getElementById('cookie-consent-dialog'),
        consentLog: window.__NULKAST_RUNTIME__ ? window.__NULKAST_RUNTIME__.getCookieConsentLog() : {}
      }, null, 2);
    }
    document.getElementById('btn-reject').addEventListener('click', () => finish('reject_all'));
    document.getElementById('btn-min').addEventListener('click', () => finish('minimum'));
    document.getElementById('btn-accept').addEventListener('click', () => finish('accept_all'));
  </script>
</body>
</html>`);
      return;
    }

    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, serverHits });
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 8789);
  startContrivedServer(port).then(({ port: bound }) => {
    console.log(`[contrived-server] listening on http://127.0.0.1:${bound}`);
  });
}
