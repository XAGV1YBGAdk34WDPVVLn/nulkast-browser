#!/usr/bin/env node
/**
 * NulKast Browser — Real-Browser Adversarial & Live-Web Test Harness
 *
 * Drives a real Chromium browser (Android mobile viewport + touch + UA) inside
 * Docker with the exact compiled NulKast Shield stack:
 *   - Network layer: dist/android/nulkast-filters.txt + dist/standalone/nulkast-surrogates.json
 *     + Rust ShieldEngine bounce-redirect unwrapping & tracking-param scrubbing
 *   - Document-Start JS layer: dist/android/nulkast-shield.user.js
 *
 * Runs two suites:
 *   1. Contrived Lab (--suite contrived): deterministic A/B Baseline vs NulKast
 *      tests with real link clicks, button triggers, server-side 0-byte proofs,
 *      and deliberate "Beat Our System" evasion probes.
 *   2. Live Website Gauntlet (--suite live): real privacy/adblock/fingerprint
 *      benchmarks & heavy ad/news websites, measuring what we block, fake,
 *      and where real sites beat our current shield.
 *
 * Outputs:
 *   - tests/browser_harness/report/results.json
 *   - tests/browser_harness/report/report.html (Visual Review Gallery + Screenshots)
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startContrivedServer } from './contrived_server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/pw/node_modules/playwright');

const ROOT = path.resolve(process.env.NULKAST_ROOT || '/workspace');
const REPORT_DIR = path.join(ROOT, 'tests', 'browser_harness', 'report');
const SHOT_DIR = path.join(REPORT_DIR, 'screenshots');

const ANDROID_CONTEXT_OPTS = {
  viewport: { width: 412, height: 915 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  locale: 'en-US',
  timezoneId: 'America/New_York',
};

// Broader audit list of known third-party ad/tracker domains NOT necessarily in
// our compact 63-domain NulKast list — used purely to detect what SLIPS PAST us on live sites!
const KNOWN_EXTENDED_TRACKERS = [
  'doubleverify.com',
  'iasds01.com',
  'adsafeprotected.com',
  'amazon-adsystem.com',
  'adsystem.com',
  'adroll.com',
  'ads-twitter.com',
  't.co',
  'analytics.twitter.com',
  'chartbeat.com',
  'chartbeat.net',
  'parsely.com',
  'parse.ly',
  'permutive.com',
  'permutive.app',
  'bounceexchange.com',
  'bouncex.net',
  'krxd.net',
  'bluekai.com',
  'rlcdn.com',
  'liadm.com',
  'id5-sync.com',
  'uidapi.com',
  'crwdcntrl.net',
  'exelator.com',
  'tapad.com',
  'agkn.com',
  'mathtag.com',
  'turn.com',
  'zemanta.com',
  'teads.tv',
  'smartadserver.com',
  'yieldlove.com',
  'adform.net',
  'spotxchange.com',
  'springserve.com',
  'connatix.com',
  'jwpltx.com',
  'imrworldwide.com',
  'comscore.com',
  'cedexis.com',
  'sentry.io',
  'datadoghq.com',
  'bugsnag.com',
  'braze.com',
  'onesignal.com',
  'branch.io',
  'app.link',
  'adjust.com',
  'appsflyer.com',
  'kochava.com',
  'singular.net',
  'optimizely.com',
  'abtasty.com',
  'vwo.com',
  'kargo.com',
  'mediavine.com',
  'adthrive.com',
  'cafemedia.com',
  'ezoic.net',
  'freestar.com',
  'nitropay.com',
  'snigelweb.com',
  'prebid.org',
  'hb.improvedigital.com',
  'gumgum.com',
  'triplelift.com',
  '33across.com',
  'sonobi.com',
  'sovrn.com',
  'lijit.com',
  'undertone.com',
  'nativo.com',
  'dianomi.com',
  'polarcdn.com',
  'piano.io',
  'tinypass.com',
  'cxense.com',
  'sail-horizon.com',
  'sailthru.com',
  'zephr.com',
  'forter.com',
  'perimeterx.net',
  'px-cdn.net',
  'datadome.co',
  'akstat.io',
  'go-mpulse.net',
  'tiqcdn.com',
  'ensighten.com',
  'tealiumiq.com',
  'everesttech.net',
  'demdex.net',
  '2o7.net',
  'omtrdc.net',
];

function loadNulKastAssets() {
  const filtersPath = path.join(ROOT, 'dist', 'android', 'nulkast-filters.txt');
  const userscriptPath = path.join(ROOT, 'dist', 'android', 'nulkast-shield.user.js');
  const surrogatesPath = path.join(ROOT, 'dist', 'standalone', 'nulkast-surrogates.json');

  const filtersRaw = fs.readFileSync(filtersPath, 'utf8');
  const userScript = fs.readFileSync(userscriptPath, 'utf8');
  const surrogates = JSON.parse(fs.readFileSync(surrogatesPath, 'utf8'));

  const blockedDomains = new Set();
  const stripParams = new Set();
  for (const line of filtersRaw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('!')) continue;
    const domMatch = trimmed.match(/^\|\|([a-z0-9.-]+)\^/i);
    if (domMatch) {
      blockedDomains.add(domMatch[1].toLowerCase());
      continue;
    }
    const paramMatch = trimmed.match(/^\*\$removeparam=([a-z0-9_.-]+)$/i);
    if (paramMatch) {
      stripParams.add(paramMatch[1].toLowerCase());
    }
  }

  return { blockedDomains, stripParams, surrogates, userScript };
}

function hostMatchesSet(host, domainSet) {
  const h = (host || '').toLowerCase();
  if (!h) return null;
  if (domainSet.has(h)) return h;
  const parts = h.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const sub = parts.slice(i).join('.');
    if (domainSet.has(sub)) return sub;
  }
  return null;
}

function registrableDomain(host) {
  const parts = (host || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  return parts.slice(-2).join('.');
}

function unwrapRedirect(urlStr) {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    let param = null;
    if (h === 'l.facebook.com' || h === 'lm.facebook.com' || h === 'l.instagram.com') param = 'u';
    else if ((h === 'www.google.com' || h === 'google.com') && u.pathname.startsWith('/url')) param = 'q';
    else if (h === 'out.reddit.com') param = 'url';
    else if (h === 't.umblr.com') param = 'z';
    if (!param) return null;
    const dest = u.searchParams.get(param);
    if (dest && (dest.startsWith('http://') || dest.startsWith('https://'))) {
      return { dest, wrapperHost: h };
    }
  } catch (_) {}
  return null;
}

function scrubTrackingParams(urlStr, stripParams) {
  try {
    const u = new URL(urlStr);
    const removed = [];
    for (const key of Array.from(u.searchParams.keys())) {
      if (stripParams.has(key.toLowerCase())) {
        u.searchParams.delete(key);
        removed.push(key);
      }
    }
    if (removed.length > 0) {
      return { cleaned: u.toString(), removed };
    }
  } catch (_) {}
  return null;
}

async function attachNulKastShield(context, assets, telemetry, opts = {}) {
  if (opts.siteOverride) {
    const ovJson = JSON.stringify({
      '127.0.0.1': opts.siteOverride,
      localhost: opts.siteOverride,
    });
    await context.addInitScript(`
      try { localStorage.setItem('__nulkast_site_overrides_v1', ${JSON.stringify(ovJson)}); } catch (_) {}
    `);
  } else if (opts.compatMode) {
    await context.addInitScript(`
      try {
        localStorage.setItem('__nulkast_site_overrides_v1', JSON.stringify({
          '127.0.0.1': { compat_mode: true },
          'localhost': { compat_mode: true }
        }));
      } catch (_) {}
    `);
  }
  await context.addInitScript(assets.userScript);

  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    const rtype = req.resourceType();

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return route.continue();
    }

    telemetry.totalRequests += 1;

    if (opts.compatMode) {
      telemetry.allowedRequests += 1;
      return route.continue();
    }

    let reqHost = '';
    try {
      reqHost = new URL(url).hostname.toLowerCase();
    } catch (_) {
      return route.continue();
    }

    let pageHost = '';
    try {
      const frameUrl = req.frame()?.url() || '';
      if (frameUrl.startsWith('http')) pageHost = new URL(frameUrl).hostname.toLowerCase();
    } catch (_) {}

    const isThirdParty =
      pageHost && reqHost && registrableDomain(pageHost) !== registrableDomain(reqHost);

    // 1. Fake-Ad Synthetic 200 OK Surrogates (0 bytes to network!)
    const lowerUrl = url.toLowerCase();
    const surr = assets.surrogates.find((s) =>
      s.url_patterns.some((pat) => lowerUrl.includes(pat.toLowerCase()))
    );
    if (surr) {
      telemetry.surrogated.push({ url, id: surr.id, rtype });
      return route.fulfill({
        status: 200,
        contentType: surr.mime_type || 'application/javascript',
        headers: {
          'access-control-allow-origin': '*',
          'x-nulkast-surrogate': surr.id,
        },
        body: surr.body,
      });
    }

    // 2. Ping / CSP Report / Beacon third-party killer
    if ((rtype === 'ping' || rtype === 'cspreport') && isThirdParty) {
      telemetry.blocked.push({ url, reason: `shield:${rtype}`, host: reqHost });
      return route.abort('blockedbyclient');
    }

    // 3. Domain blocklist (ads, trackers, anti-adblock)
    const matchedBlocked = hostMatchesSet(reqHost, assets.blockedDomains);
    if (matchedBlocked) {
      telemetry.blocked.push({ url, reason: `domain:${matchedBlocked}`, host: reqHost });
      return route.abort('blockedbyclient');
    }

    // 4. Bounce-redirect unwrapping & tracking query parameter scrubbing
    if (req.isNavigationRequest()) {
      const unwrapped = unwrapRedirect(url);
      if (unwrapped) {
        const scrubbed = scrubTrackingParams(unwrapped.dest, assets.stripParams);
        const finalDest = scrubbed ? scrubbed.cleaned : unwrapped.dest;
        telemetry.cleanedUrls.push({
          from: url,
          to: finalDest,
          reason: `redirect-unwrap:${unwrapped.wrapperHost}`,
        });
        return route.fulfill({
          status: 302,
          headers: { location: finalDest, 'x-nulkast-unwrapped': unwrapped.wrapperHost },
          body: '',
        });
      }
      const scrubbed = scrubTrackingParams(url, assets.stripParams);
      if (scrubbed) {
        telemetry.cleanedUrls.push({
          from: url,
          to: scrubbed.cleaned,
          reason: `param-scrub:${scrubbed.removed.join(',')}`,
        });
        return route.fulfill({
          status: 302,
          headers: { location: scrubbed.cleaned, 'x-nulkast-scrubbed': scrubbed.removed.join(',') },
          body: '',
        });
      }
    }

    // 5. Audit: did a known third-party ad/tracker slip past our list?
    if (isThirdParty) {
      const slipped = hostMatchesSet(reqHost, new Set(KNOWN_EXTENDED_TRACKERS));
      if (slipped) {
        telemetry.slippedTrackers.push({ url, domain: slipped, host: reqHost, rtype });
      }
    }

    telemetry.allowedRequests += 1;
    return route.continue();
  });
}

function makeTelemetry() {
  return {
    totalRequests: 0,
    allowedRequests: 0,
    blocked: [],
    surrogated: [],
    cleanedUrls: [],
    slippedTrackers: [],
    consoleErrors: [],
  };
}

async function runContrivedSuite(browser, assets) {
  console.log('\n================================================================');
  console.log('  SUITE 1: CONTRIVED ADVERSARIAL TEST LAB (A/B REAL CHROMIUM)');
  console.log('================================================================');

  const { server, port, serverHits } = await startContrivedServer(0);
  const base1 = `http://127.0.0.1:${port}`;
  const base2 = `http://localhost:${port}`;
  const cases = [];

  try {
    // -------------------------------------------------------------------------
    // CASE 1: Anti-Adblock & Fake-Ad Surrogates (Baseline vs NulKast Shield)
    // -------------------------------------------------------------------------
    const c1 = { id: 'case1', name: 'Anti-Adblock & Fake-Ad Surrogate Torture', checks: [], screenshots: {} };
    for (const mode of ['baseline', 'nulkast']) {
      const tel = makeTelemetry();
      const ctx = await browser.newContext(ANDROID_CONTEXT_OPTS);
      if (mode === 'nulkast') await attachNulKastShield(ctx, assets, tel);
      else {
        // In baseline mode, block external ad hosts with ERR_FAILED to simulate a naive adblocker without surrogates,
        // OR let them fail offline — actually let's simulate a naive adblocker vs NulKast?
        // Better: pure unprotected baseline (abort external unreachable/slow calls after 2s or let real Chromium run)
        await ctx.route('**/*', (r) => {
          const u = r.request().url();
          if (u.startsWith(base1) || u.startsWith(base2)) return r.continue();
          return r.abort('blockedbyclient'); // simulates naive adblocker (blocks without surrogates!)
        });
      }
      const page = await ctx.newPage();
      await page.goto(`${base1}/case1-anti-adblock`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForFunction(() => !!window.__CASE1_RESULT__, { timeout: 10000 });
      const res = await page.evaluate(() => ({
        result: window.__CASE1_RESULT__,
        xray: window.__NULKAST_RUNTIME__ ? window.__NULKAST_RUNTIME__.getEvents() : [],
      }));
      const shotRel = `screenshots/case1_${mode}.png`;
      await page.screenshot({ path: path.join(REPORT_DIR, shotRel) });
      c1.screenshots[mode] = shotRel;
      c1[mode] = { ...res, telemetry: tel };
      await ctx.close();
    }

    const nk1 = c1.nulkast.result;
    const bl1 = c1.baseline.result;
    const pushCheck = (arr, name, passed, detail, kind = 'defense') => {
      arr.push({ name, passed, detail, kind });
      const tag = passed ? '[PASS]' : kind === 'gap' ? '[GAP ]' : '[FAIL]';
      console.log(`  ${tag} ${name} — ${detail}`);
    };

    console.log('\n[Case 1] Anti-Adblock & Fake-Ad Surrogates (Naive Blocker vs NulKast Shield):');
    pushCheck(c1.checks, 'canRunAds / isAdBlockActive globals spoofed', nk1.canRunAds && nk1.isAdBlockActive, `NulKast: canRunAds=${nk1.canRunAds}, Baseline: ${bl1.canRunAds}`);
    pushCheck(c1.checks, 'adsbygoogle.js surrogate callback fired (0 network bytes)', nk1.adsbygoogleLoaded && nk1.adsbygoogleCallbackFired, `surrogated=${c1.nulkast.telemetry.surrogated.length}`);
    pushCheck(c1.checks, 'GPT gpt.js slotRenderEnded unlocked article', nk1.gptSlotRenderEnded, `NulKast=${nk1.gptSlotRenderEnded}, Baseline=${bl1.gptSlotRenderEnded}`);
    pushCheck(c1.checks, 'IMA3 ima3.js ALL_ADS_COMPLETED unlocked video', nk1.ima3AllAdsCompleted, `NulKast=${nk1.ima3AllAdsCompleted}, Baseline=${bl1.ima3AllAdsCompleted}`);
    pushCheck(c1.checks, 'Google Analytics hitCallback fired without tracking', nk1.gaHitCallbackFired, `NulKast=${nk1.gaHitCallbackFired}, Baseline=${bl1.gaHitCallbackFired}`);
    pushCheck(c1.checks, 'Meta fbevents.js stub prevents checkout breakage', nk1.fbqStubReady, `NulKast=${nk1.fbqStubReady}, Baseline=${bl1.fbqStubReady}`);
    pushCheck(c1.checks, 'fetch() ad-canary returned synthetic 200 OK', nk1.fetchCanaryOk, `NulKast=${nk1.fetchCanaryOk}, Baseline=${bl1.fetchCanaryOk}`);
    pushCheck(c1.checks, 'Legitimate first-party /api/article.json allowed', nk1.fetchFirstPartyOk, `firstPartyOk=${nk1.fetchFirstPartyOk}`);
    pushCheck(c1.checks, 'Bait <div class="adsbox"> offsetHeight spoofed to 250px', nk1.baitOffsetHeight === 250 && nk1.normalOffsetHeight === 0, `bait=${nk1.baitOffsetHeight}px, normal=${nk1.normalOffsetHeight}px (Baseline bait=${bl1.baitOffsetHeight}px)`);
    pushCheck(c1.checks, 'BlockAdBlock onDetected disarmed & onNotDetected fired', !nk1.blockAdBlockDetectedFired && nk1.blockAdBlockNotDetectedFired, `detected=${nk1.blockAdBlockDetectedFired}, notDetected=${nk1.blockAdBlockNotDetectedFired}`);
    pushCheck(c1.checks, 'Initial anti-adblock modal removed + scroll/blur unlocked', nk1.initialModalRemoved && nk1.bodyScrollRestored && nk1.bodyBlurRemoved, `removed=${nk1.initialModalRemoved}, scroll=${nk1.bodyScrollRestored}, unblurred=${nk1.bodyBlurRemoved} (Baseline removed=${bl1.initialModalRemoved})`);
    cases.push(c1);

    // -------------------------------------------------------------------------
    // CASE 2: Real Link Clicks, Bounce-Redirect Unwrapping, Param Scrub & Beacons
    // -------------------------------------------------------------------------
    console.log('\n[Case 2] Real Link Clicks, Bounce-Redirect Unwrapping & Beacons:');
    const c2 = { id: 'case2', name: 'Link Clicks, Redirect Unwrapping & Beacons', checks: [], screenshots: {} };
    serverHits.length = 0;
    const tel2 = makeTelemetry();
    const ctx2 = await browser.newContext(ANDROID_CONTEXT_OPTS);
    await attachNulKastShield(ctx2, assets, tel2);
    const p2 = await ctx2.newPage();

    // 2a. Click tracked link with 7 tracking params
    await p2.goto(`${base1}/case2-links-beacons`, { waitUntil: 'domcontentloaded' });
    await p2.screenshot({ path: path.join(REPORT_DIR, 'screenshots/case2_start.png') });
    c2.screenshots.start = 'screenshots/case2_start.png';
    await Promise.all([
      p2.waitForURL('**/landing**', { timeout: 10000 }),
      p2.click('#link-params'),
    ]);
    const landParams = await p2.evaluate(() => window.__LANDING_RESULT__);
    await p2.screenshot({ path: path.join(REPORT_DIR, 'screenshots/case2_landed.png') });
    c2.screenshots.landed = 'screenshots/case2_landed.png';

    const keptKeys = Object.keys(landParams.params).sort().join(',');
    const leakedParams = ['fbclid', 'gclid', 'utm_source', 'utm_medium', 'si', '_ga', 'mc_eid'].filter(
      (k) => k in landParams.params
    );
    pushCheck(c2.checks, 'Click tracked link stripped all 7 tracking params (kept page & id)', leakedParams.length === 0 && keptKeys === 'id,page', `landed params={${keptKeys}}, leaked=[${leakedParams.join(',')}]`);

    // 2b. Click Facebook bounce-redirect link (l.facebook.com/l.php?u=...)
    await p2.goto(`${base1}/case2-links-beacons`, { waitUntil: 'domcontentloaded' });
    await Promise.all([
      p2.waitForURL('**/landing**', { timeout: 10000 }),
      p2.click('#link-fb-wrap'),
    ]);
    const landFb = await p2.evaluate(() => window.__LANDING_RESULT__);
    const fbClean = !landFb.href.includes('facebook.com') && !landFb.href.includes('fbclid') && landFb.params.id === '99';
    pushCheck(c2.checks, 'Click Facebook l.facebook.com wrapper unwrapped + scrubbed directly', fbClean, `landed=${landFb.href}`);

    // 2c. Click Google /url?q=... bounce-redirect link
    await p2.goto(`${base1}/case2-links-beacons`, { waitUntil: 'domcontentloaded' });
    await Promise.all([
      p2.waitForURL('**/landing**', { timeout: 10000 }),
      p2.click('#link-google-wrap'),
    ]);
    const landG = await p2.evaluate(() => window.__LANDING_RESULT__);
    const gClean = !landG.href.includes('google.com') && !landG.href.includes('gclid') && landG.params.page === 'report';
    pushCheck(c2.checks, 'Click Google /url wrapper unwrapped + scrubbed directly', gClean, `landed=${landG.href}`);

    // 2d. Fire sendBeacon() analytics, telemetry & stealth beacons — check SERVER hits!
    await p2.goto(`${base1}/case2-links-beacons`, { waitUntil: 'domcontentloaded' });
    serverHits.length = 0;
    await p2.click('#btn-beacon');
    await p2.waitForTimeout(300);
    const beaconPaths = serverHits.map((h) => h.path);
    const analyticsBlocked = !beaconPaths.some((p) => p.startsWith('/analytics/'));
    const telemetryBlocked = !beaconPaths.some((p) => p.startsWith('/telemetry/'));
    const stealthBlocked = !beaconPaths.some((p) => p.startsWith('/v2/e'));
    pushCheck(c2.checks, 'navigator.sendBeacon(/analytics/ & /telemetry/) sent 0 bytes to server', analyticsBlocked && telemetryBlocked, `serverHits=${JSON.stringify(beaconPaths)}`);
    pushCheck(c2.checks, '[EVASION PROBE] Stealth sendBeacon(/v2/e) without keyword blocked', stealthBlocked, stealthBlocked ? 'Blocked!' : 'SLIPPED THROUGH — shield only matches analytics/telemetry/doubleclick/track/beacon keywords!', 'gap');

    c2.telemetry = tel2;
    cases.push(c2);
    await ctx2.close();

    // -------------------------------------------------------------------------
    // CASE 3: Fingerprinting & Leak Gauntlet (Same-Site vs Cross-Site)
    // -------------------------------------------------------------------------
    console.log('\n[Case 3] Fingerprinting & Leak Gauntlet (Canvas, Hardware, Timer, WebRTC):');
    const c3 = { id: 'case3', name: 'Fingerprinting & Leak Gauntlet', checks: [], screenshots: {} };
    const tel3 = makeTelemetry();
    const ctx3 = await browser.newContext(ANDROID_CONTEXT_OPTS);
    await attachNulKastShield(ctx3, assets, tel3);
    const p3a = await ctx3.newPage();
    await p3a.goto(`${base1}/case3-fingerprint`, { waitUntil: 'domcontentloaded' });
    await p3a.waitForFunction(() => !!window.__CASE3_RESULT__, { timeout: 10000 });
    const fpA = await p3a.evaluate(() => window.__CASE3_RESULT__);
    await p3a.screenshot({ path: path.join(REPORT_DIR, 'screenshots/case3_nulkast.png') });
    c3.screenshots.nulkast = 'screenshots/case3_nulkast.png';

    const p3b = await ctx3.newPage();
    await p3b.goto(`${base2}/case3-fingerprint`, { waitUntil: 'domcontentloaded' });
    await p3b.waitForFunction(() => !!window.__CASE3_RESULT__, { timeout: 10000 });
    const fpB = await p3b.evaluate(() => window.__CASE3_RESULT__);

    pushCheck(c3.checks, 'Canvas toDataURL() deterministic on same site & valid PNG', fpA.canvasDeterministicSameSite && fpA.canvasValidPngDataUrl, `hash=${fpA.canvasHash}, validPng=${fpA.canvasValidPngDataUrl}`);
    pushCheck(c3.checks, 'Canvas toDataURL() unlinkable across different origins (127.0.0.1 vs localhost)', fpA.canvasHash !== fpB.canvasHash, `127.0.0.1=${fpA.canvasHash} vs localhost=${fpB.canvasHash}`);
    pushCheck(c3.checks, 'Hardware crowd bucketing (CPU=8, RAM=8GB, Battery=100% charging)', fpA.hardwareConcurrency === 8 && fpA.deviceMemory === 8 && fpA.battery?.level === 1 && fpA.battery?.charging === true, `cores=${fpA.hardwareConcurrency}, ram=${fpA.deviceMemory}, batt=${JSON.stringify(fpA.battery)}`);
    pushCheck(c3.checks, 'performance.now() coarsened to 0.1ms steps', !fpA.timerSubTenthMsDetected, `samples=${JSON.stringify(fpA.timerSamples)}`);
    pushCheck(c3.checks, 'WebRTC iceTransportPolicy=relay & 0 local LAN IPs leaked', fpA.rtcPolicy === 'relay' && fpA.leakedLocalIps.length === 0, `policy=${fpA.rtcPolicy}, leakedIPs=${JSON.stringify(fpA.leakedLocalIps)}`);
    pushCheck(c3.checks, '[EVASION PROBE] Canvas getImageData() farbled across origins', fpA.canvasGetImageDataChecksum !== fpB.canvasGetImageDataChecksum, `siteA=${fpA.canvasGetImageDataChecksum} vs siteB=${fpB.canvasGetImageDataChecksum} (identical = unfarbled!)`, 'gap');
    pushCheck(c3.checks, '[EVASION PROBE] WebGL UNMASKED_RENDERER_WEBGL masked/genericized', fpA.webglRenderer === 'unavailable' || fpA.webglRenderer.includes('Generic'), `exposed="${fpA.webglRenderer}"`, 'gap');

    c3.resultA = fpA;
    c3.resultB = fpB;
    cases.push(c3);
    await ctx3.close();

    // -------------------------------------------------------------------------
    // CASE 4: Advanced "Beat Our System" Evasion Probes
    // -------------------------------------------------------------------------
    console.log('\n[Case 4] Advanced "Beat Our System" Evasion Probes (Gap Discovery):');
    const c4 = { id: 'case4', name: 'Advanced Evasion Probes (Gap Discovery)', checks: [], screenshots: {} };
    const tel4 = makeTelemetry();
    const ctx4 = await browser.newContext(ANDROID_CONTEXT_OPTS);
    await attachNulKastShield(ctx4, assets, tel4);
    const p4 = await ctx4.newPage();
    await p4.goto(`${base1}/case4-evasion-gaps`, { waitUntil: 'domcontentloaded' });
    await p4.waitForFunction(() => !!window.__CASE4_RESULT__, { timeout: 10000 });
    const g4 = await p4.evaluate(() => window.__CASE4_RESULT__);
    await p4.screenshot({ path: path.join(REPORT_DIR, 'screenshots/case4_evasion.png') });
    c4.screenshots.evasion = 'screenshots/case4_evasion.png';

    pushCheck(c4.checks, 'XHR ad-canary to adsbygoogle.js returns synthetic 200 OK (via network surrogate)', g4.xhrCanaryStatus === 200, `xhrStatus=${g4.xhrCanaryStatus}`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Bait div clientHeight spoofed (>0px)', g4.baitClientHeight > 0, `offsetHeight=${g4.baitOffsetHeight}px, clientHeight=${g4.baitClientHeight}px`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Bait div getBoundingClientRect().height spoofed (>0px)', g4.baitBoundingRectHeight > 0, `rect.height=${g4.baitBoundingRectHeight}px`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Bait div getComputedStyle().height spoofed (!= 0px)', g4.baitComputedHeight !== '0px', `computedHeight=${g4.baitComputedHeight}`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Delayed anti-adblock modal (injected 250ms after DOMContentLoaded) removed', !g4.delayedModalStillPresent && !g4.delayedScrollLockStillActive, `modalStillPresent=${g4.delayedModalStillPresent}, scrollLocked=${g4.delayedScrollLockStillActive}`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Obfuscated Admiral modal (randomized CSS classes) removed', !g4.obfuscatedAdmiralStillPresent, `obfuscatedModalStillPresent=${g4.obfuscatedAdmiralStillPresent}`, 'gap');
    pushCheck(c4.checks, '[EVASION PROBE] Canvas pixel data perturbed (not raw #nk= string suffix)', !g4.canvasPixelUnmodifiedRed, `rawRedUnmodified=${g4.canvasPixelUnmodifiedRed}`, 'gap');

    c4.result = g4;
    cases.push(c4);
    await ctx4.close();

    // -------------------------------------------------------------------------
    // CASE 5: Per-Site Clean Compatibility Mode
    // -------------------------------------------------------------------------
    console.log('\n[Case 5] Per-Site Clean Compatibility Mode:');
    const c5 = { id: 'case5', name: 'Per-Site Clean Compatibility Mode', checks: [], screenshots: {} };
    const tel5 = makeTelemetry();
    const ctx5 = await browser.newContext(ANDROID_CONTEXT_OPTS);
    await attachNulKastShield(ctx5, assets, tel5, { compatMode: true });
    const p5 = await ctx5.newPage();
    await p5.goto(`${base1}/case5-compat-mode`, { waitUntil: 'domcontentloaded' });
    await p5.waitForFunction(() => !!window.__CASE5_RESULT__, { timeout: 10000 });
    const r5 = await p5.evaluate(() => window.__CASE5_RESULT__);
    pushCheck(c5.checks, 'compat_mode=true cleanly bypasses all DOM/global hooks', r5.compatModeActive && r5.baitOffsetHeight === 0 && !r5.canRunAdsInjected, JSON.stringify(r5));
    c5.result = r5;
    cases.push(c5);
    await ctx5.close();

    // -------------------------------------------------------------------------
    // CASE 6: Auto Cookie-Consent Handler (NO / MINIMUM / FULL + Tracking)
    // -------------------------------------------------------------------------
    console.log('\n[Case 6] Auto Cookie-Consent Banner Handler (NO / MINIMUM / FULL + Per-Site Tracking):');
    const c6 = { id: 'case6', name: 'Auto Cookie-Consent Handler (NO / MINIMUM / FULL)', checks: [], screenshots: {} };
    for (const [modeName, overrideObj, expectChoice, expectGpc] of [
      ['default_NO', null, 'reject_all', true],
      ['override_MINIMUM', { compat_mode: false, cookie_consent_mode: 'minimum' }, 'minimum', true],
      ['override_FULL', { compat_mode: false, cookie_consent_mode: 'accept_all' }, 'accept_all', false],
    ]) {
      const tel6 = makeTelemetry();
      const ctx6 = await browser.newContext(ANDROID_CONTEXT_OPTS);
      await attachNulKastShield(ctx6, assets, tel6, overrideObj ? { siteOverride: overrideObj } : {});
      const p6 = await ctx6.newPage();
      await p6.goto(`${base1}/case6-cookie-consent`, { waitUntil: 'domcontentloaded' });
      await p6.waitForTimeout(400);
      const r6 = await p6.evaluate(() => ({
        choice: window.__COOKIE_CHOICE__,
        gpc: navigator.globalPrivacyControl === true,
        bannerGone: !document.getElementById('cookie-consent-dialog'),
        log: window.__NULKAST_RUNTIME__ ? window.__NULKAST_RUNTIME__.getCookieConsentLog() : {},
      }));
      if (modeName === 'default_NO') {
        await p6.screenshot({ path: path.join(REPORT_DIR, 'screenshots/case6_cookie_no.png') });
        c6.screenshots.default_NO = 'screenshots/case6_cookie_no.png';
      }
      const logged = !!(r6.log && r6.log['127.0.0.1'] && r6.log['127.0.0.1'].mode === expectChoice);
      pushCheck(
        c6.checks,
        `Cookie Consent [${modeName}] clicked "${expectChoice}", dismissed banner & logged per-site`,
        r6.choice === expectChoice && r6.bannerGone && r6.gpc === expectGpc && logged,
        `choice=${r6.choice}, bannerGone=${r6.bannerGone}, gpc=${r6.gpc}, logged=${logged}`
      );
      await ctx6.close();
    }
    cases.push(c6);
  } finally {
    server.close();
  }

  return cases;
}

const LIVE_TARGETS = [
  {
    id: 'adblock_tester',
    name: 'AdBlock Tester Live Score (0-100)',
    category: 'Benchmark (Ads & Trackers)',
    url: 'https://adblock-tester.com/',
    waitMs: 5500,
    extract: async (page) => {
      return page.evaluate(() => {
        const text = document.body?.innerText || '';
        const score = text.match(/(\d{1,3})\s*(?:\/\s*100|points|out of 100)/i);
        return { scoreText: score ? score[0] : 'see-screenshot', snippet: text.slice(0, 260) };
      });
    },
  },
  {
    id: 'canyoublockit',
    name: 'CanYouBlockIt Live Ad Test',
    category: 'Benchmark (Visual Ads)',
    url: 'https://canyoublockit.com/testing/',
    waitMs: 3500,
    extract: async (page) => {
      return page.evaluate(() => ({
        title: document.title,
        iframes: document.querySelectorAll('iframe').length,
        adFramesVisible: Array.from(document.querySelectorAll('iframe')).filter((f) => {
          const r = f.getBoundingClientRect();
          return r.width > 50 && r.height > 50;
        }).length,
      }));
    },
  },
  {
    id: 'browserleaks_webrtc',
    name: 'BrowserLeaks WebRTC IP Leak Test',
    category: 'Benchmark (WebRTC Leak)',
    url: 'https://browserleaks.com/webrtc',
    waitMs: 4500,
    extract: async (page) => {
      return page.evaluate(() => {
        const text = document.body?.innerText || '';
        const localIpMatch = text.match(/Local IP Address[^\n]*\n([^\n]+)/i);
        const pubIpMatch = text.match(/Public IP Address[^\n]*\n([^\n]+)/i);
        return {
          localIpLine: localIpMatch ? localIpMatch[1].trim() : 'n/a',
          publicIpLine: pubIpMatch ? pubIpMatch[1].trim() : 'n/a',
          noLeakDetected: /n\/a|none|no leak/i.test(localIpMatch ? localIpMatch[1] : 'n/a'),
        };
      });
    },
  },
  {
    id: 'browserleaks_canvas',
    name: 'BrowserLeaks Canvas Fingerprint Test',
    category: 'Benchmark (Canvas FP)',
    url: 'https://browserleaks.com/canvas',
    waitMs: 4000,
    extract: async (page) => {
      return page.evaluate(() => {
        const text = document.body?.innerText || '';
        const sig = text.match(/Signature\s+([0-9a-f]{8,})/i);
        const uniq = text.match(/Uniqueness[^\n]*/i);
        return {
          signature: sig ? sig[1] : 'not-parsed',
          uniqueness: uniq ? uniq[0] : 'not-parsed',
        };
      });
    },
  },
  {
    id: 'theverge',
    name: 'The Verge (Heavy Tech/Ad News + PMC Notice + Link Click)',
    category: 'Live News Site',
    url: 'https://www.theverge.com/',
    waitMs: 4000,
    clickArticle: true,
  },
  {
    id: 'dailymail',
    name: 'Daily Mail (Notorious Heavy Ads + CMP + Anti-Adblock)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.dailymail.co.uk/home/index.html',
    waitMs: 5000,
    clickArticle: true,
  },
  {
    id: 'weather',
    name: 'Weather.com (Heavy Programmatic Ads + CMP)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://weather.com/',
    waitMs: 5000,
    clickArticle: false,
  },
  {
    id: 'allrecipes',
    name: 'Allrecipes (Notorious Recipe Ad/Video/Tracker Bloat + CMP)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.allrecipes.com/',
    waitMs: 4500,
    clickArticle: true,
  },
  {
    id: 'fandom',
    name: 'Fandom Wiki (Heavy Programmatic Ads + CMP)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.fandom.com/',
    waitMs: 4500,
    clickArticle: false,
  },
  {
    id: 'speedtest',
    name: 'Speedtest.net (Heavy Ad Slots + OneTrust CMP)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.speedtest.net/',
    waitMs: 4500,
    clickArticle: false,
  },
  {
    id: 'theguardian',
    name: 'The Guardian (Sourcepoint CMP Cookie Banner + Trackers)',
    category: 'Live CMP News Site',
    url: 'https://www.theguardian.com/us',
    waitMs: 4500,
    clickArticle: true,
  },
  {
    id: 'cnet',
    name: 'CNET (Heavy Trackers + OneTrust CMP)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.cnet.com/',
    waitMs: 4500,
    clickArticle: true,
  },
  {
    id: 'businessinsider',
    name: 'Business Insider (Anti-Adblock + CMP + Trackers)',
    category: 'Sleazy/Heavy SFW Site',
    url: 'https://www.businessinsider.com/',
    waitMs: 4500,
    clickArticle: false,
  },
];

async function runLiveSuite(browser, assets, targetFilter = null) {
  console.log('\n================================================================');
  console.log('  SUITE 2: REAL LIVE WEBSITE GAUNTLET (ANDROID MOBILE CHROMIUM)');
  console.log('================================================================');

  const results = [];
  const targets = targetFilter
    ? LIVE_TARGETS.filter((t) => t.id === targetFilter)
    : LIVE_TARGETS;

  for (const target of targets) {
    console.log(`\n[Live] ${target.name} -> ${target.url}`);
    const tel = makeTelemetry();
    const ctx = await browser.newContext(ANDROID_CONTEXT_OPTS);
    await attachNulKastShield(ctx, assets, tel);
    const page = await ctx.newPage();
    page.on('pageerror', (err) => tel.consoleErrors.push(String(err).slice(0, 140)));

    const rec = {
      id: target.id,
      name: target.name,
      category: target.category,
      url: target.url,
      status: 'OK',
      httpStatus: null,
      antibotGated: false,
      adblockWallDetected: false,
      extracted: null,
      linkClick: null,
      xrayEventsCount: 0,
      xraySample: [],
      telemetry: null,
      screenshots: {},
    };

    try {
      const resp = await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 22000 });
      rec.httpStatus = resp ? resp.status() : null;
      await page.waitForTimeout(target.waitMs);

      const pageDiag = await page.evaluate(() => {
        const text = (document.body?.innerText || '').slice(0, 4000);
        const lower = text.toLowerCase();
        const title = document.title || '';
        const antibot =
          /just a moment|verify you are human|captcha|access to this page has been denied|perimeterx|cloudflare/i.test(
            title + ' ' + text.slice(0, 1200)
          );
        const adblockWall =
          /turn off your ad\s?blocker|disable your ad\s?blocker|currently using an ad\s?blocker|we noticed (?:that )?you.?re.{0,30}ad\s?blocker|powered by\s+admiral|please whitelist/i.test(
            lower
          );
        const scrollLocked =
          getComputedStyle(document.body).overflow === 'hidden' ||
          getComputedStyle(document.documentElement).overflow === 'hidden';
        const xray = window.__NULKAST_RUNTIME__ ? window.__NULKAST_RUNTIME__.getEvents() : [];
        const cookieLog = window.__NULKAST_RUNTIME__ && window.__NULKAST_RUNTIME__.getCookieConsentLog ? window.__NULKAST_RUNTIME__.getCookieConsentLog() : {};
        return { title, antibot, adblockWall, scrollLocked, xrayCount: xray.length, xraySample: xray.slice(0, 8), cookieLog };
      });

      rec.title = pageDiag.title;
      rec.antibotGated = pageDiag.antibot;
      rec.adblockWallDetected = pageDiag.adblockWall;
      rec.scrollLocked = pageDiag.scrollLocked;
      rec.xrayEventsCount = pageDiag.xrayCount;
      rec.xraySample = pageDiag.xraySample;
      rec.cookieConsentHandled = Object.values(pageDiag.cookieLog || {})[0] || null;

      if (pageDiag.antibot) {
        rec.status = 'ANTIBOT_GATED';
        console.log(`  [INFO] Anti-bot / CAPTCHA gate encountered ("${pageDiag.title}") — stopping cleanly without bypassing.`);
      } else {
        if (target.extract) {
          rec.extracted = await target.extract(page);
        }
        const shotRel = `screenshots/live_${target.id}.png`;
        await page.screenshot({ path: path.join(REPORT_DIR, shotRel) });
        rec.screenshots.main = shotRel;

        // Real user interaction: scroll down + click an article link on live news sites!
        if (target.clickArticle) {
          await page.evaluate(() => window.scrollBy(0, 350));
          await page.waitForTimeout(500);
          const candidateHref = await page.evaluate(() => {
            const origin = location.origin;
            const links = Array.from(document.querySelectorAll('a[href]'));
            for (const a of links) {
              const href = a.href || '';
              const text = (a.innerText || '').trim();
              const rect = a.getBoundingClientRect();
              if (
                href.startsWith(origin) &&
                href.length > origin.length + 18 &&
                text.length > 22 &&
                rect.width > 60 &&
                rect.height > 14 &&
                rect.top >= 0 &&
                rect.top < 850
              ) {
                return { href, text: text.slice(0, 80) };
              }
            }
            return null;
          });

          if (candidateHref) {
            try {
              await page.goto(candidateHref.href, { waitUntil: 'domcontentloaded', timeout: 18000 });
              await page.waitForTimeout(2500);
              const postUrl = page.url();
              const postTitle = await page.title();
              const postShot = `screenshots/live_${target.id}_article.png`;
              await page.screenshot({ path: path.join(REPORT_DIR, postShot) });
              rec.screenshots.article = postShot;
              rec.linkClick = {
                clickedText: candidateHref.text,
                clickedHref: candidateHref.href,
                landedUrl: postUrl,
                landedTitle: postTitle,
                navigatedOk: true,
              };
            } catch (e) {
              rec.linkClick = {
                clickedText: candidateHref.text,
                clickedHref: candidateHref.href,
                navigatedOk: false,
                error: String(e).slice(0, 120),
              };
            }
          }
        }
      }
    } catch (err) {
      rec.status = 'LOAD_ERROR';
      rec.error = String(err).slice(0, 160);
      console.log(`  [WARN] Load error: ${rec.error}`);
    }

    const uniqueSlipped = [...new Set(tel.slippedTrackers.map((s) => s.domain))];
    const uniqueBlocked = [...new Set(tel.blocked.map((b) => b.host))];
    const uniqueSurr = [...new Set(tel.surrogated.map((s) => s.id))];
    rec.telemetry = {
      totalRequests: tel.totalRequests,
      blockedCount: tel.blocked.length,
      blockedDomains: uniqueBlocked,
      surrogatedCount: tel.surrogated.length,
      surrogateIds: uniqueSurr,
      cleanedUrlsCount: tel.cleanedUrls.length,
      slippedCount: tel.slippedTrackers.length,
      slippedDomains: uniqueSlipped,
      consoleErrorsCount: tel.consoleErrors.length,
    };

    console.log(
      `  [${rec.status}] reqs=${tel.totalRequests} | blocked=${tel.blocked.length} (${uniqueBlocked.length} doms) | surrogated=${tel.surrogated.length} [${uniqueSurr.join(',')}] | cookieCMP=${rec.cookieConsentHandled ? `${rec.cookieConsentHandled.cmp}:${rec.cookieConsentHandled.action}(${rec.cookieConsentHandled.mode})` : 'none'} | SLIPPED=${tel.slippedTrackers.length} [${uniqueSlipped.join(', ')}] | adblockWall=${rec.adblockWallDetected}`
    );
    if (rec.extracted) console.log(`  [Extracted] ${JSON.stringify(rec.extracted)}`);
    if (rec.linkClick) console.log(`  [LinkClick] ok=${rec.linkClick.navigatedOk} -> ${rec.linkClick.landedUrl || rec.linkClick.error}`);

    results.push(rec);
    await ctx.close();
  }

  return results;
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateHtmlReport(report) {
  const contrivedChecks = report.contrived.flatMap((c) => c.checks);
  const defenseChecks = contrivedChecks.filter((c) => c.kind === 'defense');
  const gapChecks = contrivedChecks.filter((c) => c.kind === 'gap');
  const defPass = defenseChecks.filter((c) => c.passed).length;
  const gapCaught = gapChecks.filter((c) => c.passed).length;
  const gapBeaten = gapChecks.filter((c) => !c.passed).length;

  const liveSlippedAgg = new Map();
  for (const s of report.live) {
    for (const d of s.telemetry?.slippedDomains || []) {
      liveSlippedAgg.set(d, (liveSlippedAgg.get(d) || 0) + 1);
    }
  }
  const topSlipped = [...liveSlippedAgg.entries()].sort((a, b) => b[1] - a[1]);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>NulKast Browser — Adversarial & Live-Web Test Report</title>
<style>
  :root { --bg:#0b1020; --card:#131c31; --border:#243252; --text:#e2e8f0; --muted:#94a3b8; --green:#22c55e; --red:#ef4444; --amber:#f59e0b; --blue:#38bdf8; }
  body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); line-height:1.45; }
  .wrap { max-width:1280px; margin:0 auto; padding:24px; }
  h1,h2,h3 { margin:0 0 12px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:14px; margin:18px 0 28px; }
  .kpi { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; }
  .kpi .val { font-size:28px; font-weight:800; margin-top:4px; }
  .kpi .lbl { font-size:12px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:18px; margin-bottom:20px; }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th,td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--border); vertical-align:top; }
  th { color:var(--muted); font-weight:600; }
  .pill { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; }
  .pass { background:#14532d; color:#86efac; }
  .fail { background:#7f1d1d; color:#fca5a5; }
  .gap { background:#78350f; color:#fcd34d; }
  .info { background:#1e3a5f; color:#93c5fd; }
  .shots { display:flex; gap:14px; flex-wrap:wrap; margin-top:12px; }
  .shot { background:#090d1a; border:1px solid var(--border); border-radius:10px; padding:8px; max-width:260px; }
  .shot img { width:100%; border-radius:6px; display:block; }
  .shot .cap { font-size:12px; color:var(--muted); margin-top:6px; text-align:center; }
  code { background:#0f172a; padding:2px 5px; border-radius:4px; font-size:12px; color:#93c5fd; }
</style>
</head>
<body>
<div class="wrap">
  <h1>NulKast Browser — Android Mobile Real-Browser QA Report</h1>
  <p style="color:var(--muted)">Generated ${escapeHtml(report.generatedAt)} | Emulation: Android 14 Mobile Chromium (412×915, touch) | Stack: <code>dist/android/nulkast-filters.txt</code> + <code>nulkast-surrogates.json</code> + <code>nulkast-shield.user.js</code></p>

  <div class="grid">
    <div class="kpi"><div class="lbl">Contrived Defenses</div><div class="val" style="color:var(--green)">${defPass} / ${defenseChecks.length}</div></div>
    <div class="kpi"><div class="lbl">Contrived Evasion Gaps Found</div><div class="val" style="color:var(--amber)">${gapBeaten} / ${gapChecks.length}</div></div>
    <div class="kpi"><div class="lbl">Live Websites Tested</div><div class="val" style="color:var(--blue)">${report.live.length}</div></div>
    <div class="kpi"><div class="lbl">Live Trackers Slipped Past List</div><div class="val" style="color:var(--red)">${topSlipped.length} domains</div></div>
  </div>

  <h2>Suite 1: Contrived Adversarial Lab</h2>
  ${report.contrived
    .map(
      (c) => `<div class="card">
    <h3>${escapeHtml(c.name)}</h3>
    <table>
      <thead><tr><th>Status</th><th>Check</th><th>Evidence</th></tr></thead>
      <tbody>
        ${c.checks
          .map(
            (ch) => `<tr>
          <td><span class="pill ${ch.passed ? 'pass' : ch.kind === 'gap' ? 'gap' : 'fail'}">${
              ch.passed ? 'PASS' : ch.kind === 'gap' ? 'GAP (BEATEN)' : 'FAIL'
            }</span></td>
          <td>${escapeHtml(ch.name)}</td>
          <td><code>${escapeHtml(ch.detail)}</code></td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>
    ${
      Object.keys(c.screenshots || {}).length
        ? `<div class="shots">${Object.entries(c.screenshots)
            .map(
              ([k, rel]) =>
                `<div class="shot"><img src="${escapeHtml(rel)}" alt="${escapeHtml(k)}"><div class="cap">${escapeHtml(k)}</div></div>`
            )
            .join('')}</div>`
        : ''
    }
  </div>`
    )
    .join('')}

  <h2>Suite 2: Real Live Website Gauntlet</h2>
  ${report.live
    .map(
      (s) => `<div class="card">
    <h3>${escapeHtml(s.name)} <span class="pill ${
        s.status === 'OK' ? 'pass' : s.status === 'ANTIBOT_GATED' ? 'info' : 'fail'
      }">${escapeHtml(s.status)}</span></h3>
    <p style="color:var(--muted);margin:0 0 10px">${escapeHtml(s.category)} — <a href="${escapeHtml(
        s.url
      )}" style="color:var(--blue)">${escapeHtml(s.url)}</a></p>
    <table>
      <tr><th>Total Reqs</th><th>Blocked</th><th>Surrogated (200 OK)</th><th>X-Ray Events</th><th>Adblock Wall</th><th>Slipped Trackers</th></tr>
      <tr>
        <td>${s.telemetry?.totalRequests ?? 0}</td>
        <td>${s.telemetry?.blockedCount ?? 0} (${(s.telemetry?.blockedDomains || []).length} domains)</td>
        <td>${s.telemetry?.surrogatedCount ?? 0} ${
        (s.telemetry?.surrogateIds || []).length
          ? `<code>${escapeHtml(s.telemetry.surrogateIds.join(', '))}</code>`
          : ''
      }</td>
        <td>${s.xrayEventsCount}</td>
        <td><span class="pill ${s.adblockWallDetected ? 'fail' : 'pass'}">${
        s.adblockWallDetected ? 'WALL DETECTED' : 'CLEAN'
      }</span></td>
        <td>${
          (s.telemetry?.slippedDomains || []).length
            ? `<span class="pill gap">${s.telemetry.slippedDomains.length} domains</span> <code>${escapeHtml(
                s.telemetry.slippedDomains.join(', ')
              )}</code>`
            : '<span class="pill pass">0</span>'
        }</td>
      </tr>
    </table>
    ${s.extracted ? `<p style="margin-top:10px"><strong>Site Extraction:</strong> <code>${escapeHtml(JSON.stringify(s.extracted))}</code></p>` : ''}
    ${
      s.linkClick
        ? `<p style="margin-top:8px"><strong>Article Link Click:</strong> ${
            s.linkClick.navigatedOk ? '<span class="pill pass">OK</span>' : '<span class="pill fail">ERR</span>'
          } "${escapeHtml(s.linkClick.clickedText)}" &rarr; <code>${escapeHtml(
            s.linkClick.landedUrl || s.linkClick.error
          )}</code></p>`
        : ''
    }
    ${
      Object.keys(s.screenshots || {}).length
        ? `<div class="shots">${Object.entries(s.screenshots)
            .map(
              ([k, rel]) =>
                `<div class="shot"><img src="${escapeHtml(rel)}" alt="${escapeHtml(k)}"><div class="cap">${escapeHtml(k)}</div></div>`
            )
            .join('')}</div>`
        : ''
    }
  </div>`
    )
    .join('')}

  <div class="card">
    <h2>Priority Gap Matrix: Third-Party Trackers That Beat Our Current List on Live Sites</h2>
    ${
      topSlipped.length
        ? `<table><thead><tr><th>Tracker / Ad Domain</th><th>Sites Where It Slipped Past</th></tr></thead><tbody>${topSlipped
            .map(([d, cnt]) => `<tr><td><code>${escapeHtml(d)}</code></td><td>${cnt}</td></tr>`)
            .join('')}</tbody></table>`
        : '<p>None detected!</p>'
    }
  </div>
</div>
</body>
</html>`;

  fs.writeFileSync(path.join(REPORT_DIR, 'report.html'), html, 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  const suiteIdx = args.indexOf('--suite');
  const suite = suiteIdx !== -1 ? args[suiteIdx + 1] : 'all';
  const targetIdx = args.indexOf('--target');
  const targetFilter = targetIdx !== -1 ? args[targetIdx + 1] : null;

  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const assets = loadNulKastAssets();
  console.log(
    `[init] Loaded NulKast Android assets: ${assets.blockedDomains.size} blocked domains, ${assets.stripParams.size} stripped params, ${assets.surrogates.length} synthetic 200 OK surrogates.`
  );

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const report = {
    generatedAt: new Date().toISOString(),
    suite,
    contrived: [],
    live: [],
  };

  try {
    if (suite === 'all' || suite === 'contrived') {
      report.contrived = await runContrivedSuite(browser, assets);
    }
    if (suite === 'all' || suite === 'live') {
      report.live = await runLiveSuite(browser, assets, targetFilter);
    }
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(REPORT_DIR, 'results.json'), JSON.stringify(report, null, 2), 'utf8');
  generateHtmlReport(report);

  const defenseFails = report.contrived
    .flatMap((c) => c.checks)
    .filter((ch) => ch.kind === 'defense' && !ch.passed);

  console.log('\n================================================================');
  console.log(`  REPORT WRITTEN: tests/browser_harness/report/report.html`);
  console.log(`  JSON WRITTEN:   tests/browser_harness/report/results.json`);
  console.log(`  Defense Failures: ${defenseFails.length}`);
  console.log('================================================================');

  if (defenseFails.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
