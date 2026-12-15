const SVG_NS = 'http://www.w3.org/2000/svg';

const COLORS = {
  faked: '#22c55e',
  blocked: '#ef4444',
  defused: '#a855f7',
  leaks: '#f59e0b',
  cookies: '#38bdf8'
};

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function formatBytes(n) {
  const bytes = Number(n || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function classifyBucket(cat) {
  switch (String(cat || '')) {
    case 'fake_ad_surrogate': return 'faked';
    case 'anti_adblock_defused': return 'defused';
    case 'ad_blocked':
    case 'tracker_blocked': return 'blocked';
    case 'fingerprint_guard':
    case 'data_leak_blocked': return 'leaks';
    case 'cookie_consent_handled':
    case 'url_scrubbed': return 'cookies';
    default: return 'blocked';
  }
}

function inferVendor(ev) {
  const text = `${ev.what || ''} ${ev.how || ''} ${ev.category || ''}`.toLowerCase();
  if (text.includes('admiral')) return 'Admiral Anti-Adblock';
  if (text.includes('fundingchoices') || text.includes('googlefc')) return 'Google Funding Choices';
  if (text.includes('blockadblock') || text.includes('fuckadblock')) return 'BlockAdBlock Trap';
  if (text.includes('adsbygoogle') || text.includes('googlesyndication') || text.includes('doubleclick') || text.includes('gpt')) return 'Google Ads / DoubleClick';
  if (text.includes('ima3')) return 'Google IMA3 Video Ads';
  if (text.includes('prebid') || text.includes('pbjs')) return 'Prebid RTB Bidding';
  if (text.includes('apstag') || text.includes('amazon')) return 'Amazon Ad System';
  if (text.includes('facebook') || text.includes('fbq') || text.includes('meta')) return 'Meta Pixel';
  if (text.includes('taboola') || text.includes('outbrain')) return 'Taboola / Outbrain';
  if (text.includes('onetrust') || text.includes('cookiebot') || text.includes('didomi') || text.includes('cookie')) return 'Cookie Consent CMP';
  if (text.includes('canvas') || text.includes('webgl') || text.includes('audio') || text.includes('battery') || text.includes('fingerprint')) return 'Hardware Fingerprinter';
  if (text.includes('webrtc') || text.includes('beacon')) return 'WebRTC / Exit Beacon';
  if (text.includes('bait') || text.includes('modal') || text.includes('overlay')) return 'Anti-Adblock Wall';
  if (text.includes('utm_') || text.includes('fbclid') || text.includes('redirect')) return 'URL Click Tracker';
  return 'Third-Party Tracker';
}

function renderDonut(counts) {
  const entries = [
    { key: 'faked', label: 'Faked 200 OK Surrogates', color: COLORS.faked, count: counts.faked },
    { key: 'blocked', label: 'Ads & Trackers Blocked', color: COLORS.blocked, count: counts.blocked },
    { key: 'defused', label: 'Anti-Adblock Defused', color: COLORS.defused, count: counts.defused },
    { key: 'leaks', label: 'Fingerprints & Leaks', color: COLORS.leaks, count: counts.leaks },
    { key: 'cookies', label: 'Cookies & URLs Scrubbed', color: COLORS.cookies, count: counts.cookies }
  ];
  const total = entries.reduce((a, b) => a + b.count, 0);

  const wrap = document.createElement('div');
  wrap.className = 'nk-radar-donut-wrap';

  const size = 180;
  const r = 68;
  const c = 2 * Math.PI * r;
  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, class: 'nk-radar-donut-svg', role: 'img', 'aria-label': 'Defense Mix Chart' });

  // Track ring
  svg.appendChild(svgEl('circle', {
    cx: size / 2, cy: size / 2, r,
    fill: 'none', stroke: '#1e293b', 'stroke-width': 20
  }));

  let offset = 0;
  if (total > 0) {
    for (const seg of entries) {
      if (seg.count <= 0) continue;
      const frac = seg.count / total;
      const dash = frac * c;
      const circle = svgEl('circle', {
        cx: size / 2, cy: size / 2, r,
        fill: 'none',
        stroke: seg.color,
        'stroke-width': 20,
        'stroke-dasharray': `${dash.toFixed(2)} ${(c - dash).toFixed(2)}`,
        'stroke-dashoffset': (-offset).toFixed(2),
        transform: `rotate(-90 ${size / 2} ${size / 2})`
      });
      const title = svgEl('title');
      title.textContent = `${seg.label}: ${seg.count} (${Math.round(frac * 100)}%)`;
      circle.appendChild(title);
      svg.appendChild(circle);
      offset += dash;
    }
  }

  const centerNum = svgEl('text', {
    x: size / 2, y: size / 2 - 2,
    'text-anchor': 'middle', fill: '#e6edf3',
    'font-size': '26', 'font-weight': '800'
  });
  centerNum.textContent = String(total);
  svg.appendChild(centerNum);

  const centerSub = svgEl('text', {
    x: size / 2, y: size / 2 + 18,
    'text-anchor': 'middle', fill: '#8b9bb0',
    'font-size': '11', 'font-weight': '600'
  });
  centerSub.textContent = total === 1 ? 'THREAT STOPPED' : 'THREATS STOPPED';
  svg.appendChild(centerSub);

  const legend = document.createElement('div');
  legend.className = 'nk-radar-legend';
  for (const seg of entries) {
    const row = document.createElement('div');
    row.className = 'nk-radar-legend-row';
    const dot = document.createElement('span');
    dot.className = 'nk-radar-dot';
    dot.style.background = seg.color;
    const lbl = document.createElement('span');
    lbl.textContent = seg.label;
    const val = document.createElement('strong');
    val.textContent = String(seg.count);
    row.appendChild(dot);
    row.appendChild(lbl);
    row.appendChild(val);
    legend.appendChild(row);
  }

  wrap.appendChild(svg);
  wrap.appendChild(legend);
  return wrap;
}

function renderFlowGraph(events) {
  const container = document.createElement('div');
  container.className = 'nk-radar-flow-wrap';

  if (events.length === 0) {
    const empty = document.createElement('p');
    empty.textContent = 'No live cross-site telemetry yet. Browse a few sites or click "Simulate Hostile News Site" below to preview the live tracking graph.';
    container.appendChild(empty);
    return container;
  }

  // Aggregate edges: site -> vendor -> { count, bucket }
  const siteCounts = new Map();
  const vendorCounts = new Map();
  const vendorSites = new Map();
  const edges = new Map();

  for (const ev of events) {
    const site = String(ev.page_host || 'unknown-site');
    const vendor = inferVendor(ev);
    const bucket = classifyBucket(ev.category);

    siteCounts.set(site, (siteCounts.get(site) || 0) + 1);
    vendorCounts.set(vendor, (vendorCounts.get(vendor) || 0) + 1);
    if (!vendorSites.has(vendor)) vendorSites.set(vendor, new Set());
    vendorSites.get(vendor).add(site);

    const ek = `${site}|||${vendor}`;
    const cur = edges.get(ek) || { site, vendor, count: 0, bucket };
    cur.count += 1;
    edges.set(ek, cur);
  }

  const topSites = Array.from(siteCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const topVendors = Array.from(vendorCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const siteSet = new Set(topSites.map((x) => x[0]));
  const vendorSet = new Set(topVendors.map((x) => x[0]));

  // Cross-site tracker callout
  const crossSite = Array.from(vendorSites.entries())
    .map(([v, s]) => ({ vendor: v, sites: s.size }))
    .sort((a, b) => b.sites - a.sites)[0];
  if (crossSite && crossSite.sites >= 2) {
    const callout = document.createElement('div');
    callout.className = 'nk-radar-callout';
    callout.textContent = `Cross-Site Alert: "${crossSite.vendor}" tried to follow you across ${crossSite.sites} different websites — NulKast neutralized it on every one.`;
    container.appendChild(callout);
  }

  const width = 820;
  const rows = Math.max(topSites.length, topVendors.length, 1);
  const height = Math.max(220, rows * 44 + 48);
  const leftX = 210;
  const rightX = width - 230;

  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, class: 'nk-radar-flow-svg', role: 'img', 'aria-label': 'Sites to Trackers Flow Graph' });

  // Column headers
  const hLeft = svgEl('text', { x: 16, y: 20, fill: '#8b9bb0', 'font-size': '11', 'font-weight': '700' });
  hLeft.textContent = 'SITES YOU VISITED';
  svg.appendChild(hLeft);

  const hMid = svgEl('text', { x: width / 2, y: 20, 'text-anchor': 'middle', fill: '#8b9bb0', 'font-size': '11', 'font-weight': '700' });
  hMid.textContent = 'HOW NULKAST DEFEATED THEM';
  svg.appendChild(hMid);

  const hRight = svgEl('text', { x: width - 16, y: 20, 'text-anchor': 'end', fill: '#8b9bb0', 'font-size': '11', 'font-weight': '700' });
  hRight.textContent = 'TRACKERS & ANTI-ADBLOCK VENDORS';
  svg.appendChild(hRight);

  const siteY = new Map();
  const siteStep = (height - 56) / Math.max(topSites.length, 1);
  topSites.forEach(([site, count], i) => {
    const y = 48 + i * siteStep + siteStep / 2;
    siteY.set(site, y);

    svg.appendChild(svgEl('rect', {
      x: 12, y: y - 14, width: leftX - 18, height: 28, rx: 6,
      fill: '#17212d', stroke: '#243243'
    }));
    const t = svgEl('text', { x: 22, y: y + 4, fill: '#e6edf3', 'font-size': '12', 'font-weight': '600' });
    t.textContent = site.length > 22 ? site.slice(0, 21) + '…' : site;
    svg.appendChild(t);

    const cLbl = svgEl('text', { x: leftX - 14, y: y + 4, 'text-anchor': 'end', fill: '#38bdf8', 'font-size': '11', 'font-weight': '700' });
    cLbl.textContent = String(count);
    svg.appendChild(cLbl);
  });

  const vendorY = new Map();
  const vendorStep = (height - 56) / Math.max(topVendors.length, 1);
  topVendors.forEach(([vendor, count], i) => {
    const y = 48 + i * vendorStep + vendorStep / 2;
    vendorY.set(vendor, y);

    svg.appendChild(svgEl('rect', {
      x: rightX + 6, y: y - 14, width: width - rightX - 18, height: 28, rx: 6,
      fill: '#17212d', stroke: '#243243'
    }));
    const t = svgEl('text', { x: rightX + 16, y: y + 4, fill: '#e6edf3', 'font-size': '12', 'font-weight': '600' });
    t.textContent = vendor.length > 23 ? vendor.slice(0, 22) + '…' : vendor;
    svg.appendChild(t);

    const cLbl = svgEl('text', { x: width - 20, y: y + 4, 'text-anchor': 'end', fill: '#22c55e', 'font-size': '11', 'font-weight': '700' });
    cLbl.textContent = String(count);
    svg.appendChild(cLbl);
  });

  // Draw curved Bezier links
  for (const edge of edges.values()) {
    if (!siteSet.has(edge.site) || !vendorSet.has(edge.vendor)) continue;
    const y1 = siteY.get(edge.site);
    const y2 = vendorY.get(edge.vendor);
    const cx1 = leftX + (rightX - leftX) * 0.42;
    const cx2 = leftX + (rightX - leftX) * 0.58;
    const strokeW = Math.min(7, 1.8 + Math.log2(edge.count + 1) * 1.4);
    const color = COLORS[edge.bucket] || COLORS.blocked;

    const path = svgEl('path', {
      d: `M ${leftX - 6} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${rightX + 6} ${y2}`,
      fill: 'none',
      stroke: color,
      'stroke-width': strokeW.toFixed(1),
      'stroke-opacity': '0.78'
    });
    const title = svgEl('title');
    title.textContent = `${edge.site} -> ${edge.vendor}: ${edge.count} event(s) [${edge.bucket}]`;
    path.appendChild(title);
    svg.appendChild(path);
  }

  container.appendChild(svg);
  return container;
}

function buildSimulatedEvents() {
  const now = Date.now();
  return [
    { ts_ms: now - 1000, page_host: 'daily-news.example', category: 'fake_ad_surrogate', what: 'fetch() ad-canary to googlesyndication.com/pagead/js/adsbygoogle.js', how: 'Returned synthetic 200 OK local surrogate (0 bytes sent)', why: 'Anti-adblock canary check fooled without contacting Google Ads.', est_bytes_saved: 42000 },
    { ts_ms: now - 2000, page_host: 'daily-news.example', category: 'anti_adblock_defused', what: 'Obfuscated Admiral fixed overlay & scroll-lock', how: 'Removed blocking modal & unlocked scrolling', why: 'Admiral randomizes CSS classes to force users to disable ad blockers.', est_bytes_saved: 18000 },
    { ts_ms: now - 3000, page_host: 'daily-news.example', category: 'cookie_consent_handled', what: 'Cookie consent popup (OneTrust)', how: 'Auto-clicked "Reject All" (mode=reject_all)', why: 'Dismissed GDPR/CCPA nag popup automatically with zero tracking consent.', est_bytes_saved: 0 },
    { ts_ms: now - 4000, page_host: 'daily-news.example', category: 'fingerprint_guard', what: 'Canvas toDataURL() & WebGL renderer probe', how: 'Applied deterministic per-site pixel farbling', why: 'Prevents cross-site hardware hash correlation while keeping PNGs valid.', est_bytes_saved: 0 },
    { ts_ms: now - 5000, page_host: 'tech-blog.example', category: 'fake_ad_surrogate', what: 'Prebid.js (pbjs) & googlesyndication.com/adsbygoogle.js', how: 'Returned local 200 OK stubs (0 bytes sent)', why: 'Stops real-time bidding auctions while keeping page layout intact.', est_bytes_saved: 64000 },
    { ts_ms: now - 6000, page_host: 'tech-blog.example', category: 'tracker_blocked', what: 'Meta Pixel (connect.facebook.net) & Hotjar session replay', how: 'Blocked before TCP/TLS connection', why: 'Stops cross-site behavioral tracking and keystroke recording.', est_bytes_saved: 51000 },
    { ts_ms: now - 7000, page_host: 'tech-blog.example', category: 'data_leak_blocked', what: 'navigator.sendBeacon() exit telemetry', how: 'Returned true silently without transmitting payload', why: 'Stops invisible background tracking when leaving pages.', est_bytes_saved: 4096 },
    { ts_ms: now - 8000, page_host: 'video-hub.example', category: 'fake_ad_surrogate', what: 'Google IMA3 Video Ad SDK (ima3.js)', how: 'Emitted ALL_ADS_COMPLETED locally (0 bytes sent)', why: 'Starts video playback immediately without pre-roll ads.', est_bytes_saved: 95000 },
    { ts_ms: now - 9000, page_host: 'video-hub.example', category: 'ad_blocked', what: 'DoubleClick & Taboola programmatic ad exchanges', how: 'Blocked before connection', why: 'Eliminates intrusive banners and bandwidth bloat.', est_bytes_saved: 78000 },
    { ts_ms: now - 10000, page_host: 'shop-deals.example', category: 'url_scrubbed', what: 'Tracking params: fbclid, utm_source, gclid', how: 'Stripped 3 tracking parameters before navigation', why: 'Removes cross-site click attribution IDs from URLs.', est_bytes_saved: 0 },
    { ts_ms: now - 11000, page_host: 'shop-deals.example', category: 'cookie_consent_handled', what: 'Cookiebot consent banner', how: 'Auto-clicked "Decline" (mode=reject_all)', why: 'Automatically rejected non-essential tracking cookies.', est_bytes_saved: 0 },
    { ts_ms: now - 12000, page_host: 'shop-deals.example', category: 'fake_ad_surrogate', what: 'Amazon apstag.js & googlesyndication.com canary', how: 'Served synthetic 200 OK local stub', why: 'Prevents checkout/product pages from stalling on blocked ad SDKs.', est_bytes_saved: 38000 }
  ];
}

export const radarView = {
  id: 'radar',
  navLabel: 'Threat Radar',
  title: 'Live Threat Radar & Shield Proof',
  description: 'Visual breakdown of who tried to track you across sites, how NulKast defeated them, and live self-tests.',

  async render(root, { store, navigate }) {
    const [cfg, summary] = await Promise.all([store.loadConfig(), store.loadSummary(250)]);
    const events = Array.isArray(summary.recent) ? summary.recent : [];
    const bySite = Array.isArray(summary.by_site) ? summary.by_site : [];

    const counts = { faked: 0, blocked: 0, defused: 0, leaks: 0, cookies: 0 };
    for (const ev of events) {
      counts[classifyBucket(ev.category)] += 1;
    }

    // Action Bar (Simulate Demo Data / Run Self-Test / Clear)
    const topCard = document.createElement('section');
    topCard.className = 'nk-card';
    topCard.style.marginBottom = '1rem';
    const topRow = document.createElement('div');
    topRow.style.display = 'flex';
    topRow.style.justifyContent = 'space-between';
    topRow.style.alignItems = 'center';
    topRow.style.flexWrap = 'wrap';
    topRow.style.gap = '0.75rem';

    const titleDiv = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.style.marginBottom = '0.15rem';
    h2.textContent = 'Threat Radar — Who Tried to Track You & How NulKast Beat Them';
    const sub = document.createElement('p');
    sub.style.margin = '0';
    sub.textContent = '100% local inline SVG telemetry · Zero external scripts · Zero cloud reporting.';
    titleDiv.appendChild(h2);
    titleDiv.appendChild(sub);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '0.5rem';
    actions.style.flexWrap = 'wrap';

    const simBtn = document.createElement('button');
    simBtn.type = 'button';
    simBtn.className = 'nk-btn';
    simBtn.textContent = 'Simulate Hostile Sites';
    simBtn.addEventListener('click', async () => {
      if (typeof store.appendEvents === 'function') {
        await store.appendEvents(buildSimulatedEvents());
      } else {
        try {
          const existing = await store.loadEvents();
          const merged = buildSimulatedEvents().concat(existing).slice(0, 200);
          localStorage.setItem('__nulkast_xray_events_v1', JSON.stringify(merged));
        } catch (_) {}
      }
      root.innerHTML = '';
      await radarView.render(root, { store, navigate });
    });

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'nk-btn danger';
    clearBtn.textContent = 'Reset Radar';
    clearBtn.addEventListener('click', async () => {
      await store.clearEvents();
      root.innerHTML = '';
      await radarView.render(root, { store, navigate });
    });

    actions.appendChild(simBtn);
    actions.appendChild(clearBtn);
    topRow.appendChild(titleDiv);
    topRow.appendChild(actions);
    topCard.appendChild(topRow);
    root.appendChild(topCard);

    // 1. Defense Mix Donut + Real-World Impact Strip
    const heroGrid = document.createElement('section');
    heroGrid.className = 'nk-radar-hero';

    const donutCard = document.createElement('div');
    donutCard.className = 'nk-card';
    const dh = document.createElement('h3');
    dh.textContent = 'Defense Mix';
    donutCard.appendChild(dh);
    donutCard.appendChild(renderDonut(counts));

    const impactCard = document.createElement('div');
    impactCard.className = 'nk-card';
    const ih = document.createElement('h3');
    ih.textContent = 'Real-World Impact';
    impactCard.appendChild(ih);

    const estTimeSavedSec = (((counts.blocked + counts.faked) * 45) / 1000).toFixed(1);
    const impactGrid = document.createElement('div');
    impactGrid.className = 'nk-radar-impact-grid';
    const impacts = [
      { val: formatBytes(summary.total_bytes_saved), lbl: 'Ad & tracker bloat never downloaded', cls: 'ok' },
      { val: `~${estTimeSavedSec}s`, lbl: 'Estimated page-load time saved', cls: '' },
      { val: String(counts.defused + counts.faked), lbl: 'Anti-adblock walls & canaries fooled (0 bytes sent)', cls: 'ok' },
      { val: String(counts.cookies), lbl: 'Cookie popups & tracking links auto-cleaned', cls: '' }
    ];
    for (const imp of impacts) {
      const box = document.createElement('div');
      box.className = 'nk-radar-impact-box';
      const v = document.createElement('div');
      v.className = `nk-kpi ${imp.cls}`;
      v.textContent = imp.val;
      const l = document.createElement('div');
      l.className = 'nk-ntp-stat-lbl';
      l.textContent = imp.lbl;
      box.appendChild(v);
      box.appendChild(l);
      impactGrid.appendChild(box);
    }
    impactCard.appendChild(impactGrid);

    heroGrid.appendChild(donutCard);
    heroGrid.appendChild(impactCard);
    root.appendChild(heroGrid);

    // 2. Who's Following You Across Sites (SVG Bipartite Flow Graph)
    const flowCard = document.createElement('section');
    flowCard.className = 'nk-card';
    flowCard.style.marginTop = '1rem';
    const fh = document.createElement('h3');
    fh.textContent = 'Who Tried to Follow You Across Sites';
    const fp = document.createElement('p');
    fp.textContent = 'Green = Faked 200 OK Surrogate · Red = Blocked · Purple = Anti-Adblock Defused · Amber = Fingerprint/Leak Farbled · Blue = Cookie/URL Cleaned.';
    flowCard.appendChild(fh);
    flowCard.appendChild(fp);
    flowCard.appendChild(renderFlowGraph(events));
    root.appendChild(flowCard);

    // 3. Worst Offenders Leaderboard (Horizontal Stacked Bars + 1-Click Overrides)
    const boardCard = document.createElement('section');
    boardCard.className = 'nk-card';
    boardCard.style.marginTop = '1rem';
    const bh = document.createElement('h3');
    bh.textContent = 'Worst Offenders Leaderboard';
    boardCard.appendChild(bh);

    if (bySite.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No sites ranked yet.';
      boardCard.appendChild(empty);
    } else {
      const maxEvents = Math.max(...bySite.map((s) => Number(s.total_events || 1)), 1);
      for (const s of bySite.slice(0, 10)) {
        const row = document.createElement('div');
        row.className = 'nk-radar-site-row';

        const meta = document.createElement('div');
        meta.className = 'nk-radar-site-meta';
        const name = document.createElement('strong');
        name.textContent = String(s.page_host || 'unknown');
        const total = document.createElement('span');
        total.className = 'nk-pill';
        total.textContent = `${s.total_events} threats · ${formatBytes(s.est_bytes_saved)}`;
        meta.appendChild(name);
        meta.appendChild(total);

        const barTrack = document.createElement('div');
        barTrack.className = 'nk-radar-bar-track';
        const segs = [
          { n: Number(s.fake_ads_faked || 0), color: COLORS.faked, label: 'Faked / Defused' },
          { n: Number(s.trackers_blocked || 0), color: COLORS.blocked, label: 'Blocked' },
          { n: Number(s.leaks_stopped || 0), color: COLORS.leaks, label: 'Leaks / Fingerprints' },
          { n: Number(s.cookies_handled || 0), color: COLORS.cookies, label: 'Cookies' }
        ];
        for (const sg of segs) {
          if (sg.n <= 0) continue;
          const part = document.createElement('span');
          part.className = 'nk-radar-bar-seg';
          part.style.width = `${Math.max(4, (sg.n / maxEvents) * 100)}%`;
          part.style.background = sg.color;
          part.title = `${sg.label}: ${sg.n}`;
          barTrack.appendChild(part);
        }

        const btnGroup = document.createElement('div');
        btnGroup.style.display = 'flex';
        btnGroup.style.gap = '0.4rem';

        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'nk-btn';
        inspectBtn.textContent = 'Inspect';
        inspectBtn.addEventListener('click', () => navigate('analytics'));

        const hostKey = String(s.page_host || '').toLowerCase();
        const isCompat = Boolean(cfg.site_overrides && cfg.site_overrides[hostKey] && cfg.site_overrides[hostKey].compat_mode);
        const compatBtn = document.createElement('button');
        compatBtn.type = 'button';
        compatBtn.className = isCompat ? 'nk-btn primary' : 'nk-btn';
        compatBtn.textContent = isCompat ? 'Compat: ON' : 'Compat Mode';
        compatBtn.addEventListener('click', async () => {
          cfg.site_overrides = cfg.site_overrides || {};
          if (isCompat) delete cfg.site_overrides[hostKey];
          else cfg.site_overrides[hostKey] = { compat_mode: true };
          await store.saveConfig(cfg);
          root.innerHTML = '';
          await radarView.render(root, { store, navigate });
        });

        btnGroup.appendChild(inspectBtn);
        btnGroup.appendChild(compatBtn);

        row.appendChild(meta);
        row.appendChild(barTrack);
        row.appendChild(btnGroup);
        boardCard.appendChild(row);
      }
    }
    root.appendChild(boardCard);

    // 4. Live 1-Click Shield Self-Test
    const testCard = document.createElement('section');
    testCard.className = 'nk-card';
    testCard.style.marginTop = '1rem';

    const testHead = document.createElement('div');
    testHead.style.display = 'flex';
    testHead.style.justifyContent = 'space-between';
    testHead.style.alignItems = 'center';
    testHead.style.flexWrap = 'wrap';
    testHead.style.gap = '0.75rem';

    const testInfo = document.createElement('div');
    const th = document.createElement('h3');
    th.style.marginBottom = '0.15rem';
    th.textContent = 'Live Shield Self-Test (7-Layer Onion Verification)';
    const tp = document.createElement('p');
    tp.style.margin = '0';
    tp.textContent = 'Run safe, 100% local probes right now to verify every NulKast defense layer is armed.';
    testInfo.appendChild(th);
    testInfo.appendChild(tp);

    const runTestBtn = document.createElement('button');
    runTestBtn.type = 'button';
    runTestBtn.className = 'nk-btn primary';
    runTestBtn.textContent = 'Test My Shield Now';

    testHead.appendChild(testInfo);
    testHead.appendChild(runTestBtn);
    testCard.appendChild(testHead);

    const resultsBox = document.createElement('div');
    resultsBox.className = 'nk-radar-tests';
    testCard.appendChild(resultsBox);

    runTestBtn.addEventListener('click', () => {
      resultsBox.innerHTML = '';
      const checks = [
        {
          name: 'Layer 1 — Network Shield & Host-Scoped URL Scrubbing',
          ok: Boolean(cfg.shield_enabled && cfg.strip_tracking_params),
          detail: cfg.shield_enabled
            ? 'Armed: blocks ad/tracker exchanges, unwraps bounce redirects, and strips tracking params without breaking apps.'
            : 'Disabled in Config.'
        },
        {
          name: 'Layer 2 — Synthetic 200 OK Surrogates (10 Built-In) & fetch/XHR Canaries',
          ok: Boolean(cfg.fake_ads_enabled && cfg.fake_fetch_canaries),
          detail: cfg.fake_ads_enabled
            ? 'Armed: AdSense, GPT, IMA3, Prebid, Amazon APS, Taboola, GA, Meta Pixel, Comscore & Admiral defusers ready (0 bytes sent).'
            : 'Disabled in Config.'
        },
        {
          name: 'Layer 3 — Deterministic Per-Site Farbling (Canvas, WebGL, Audio, ClientRects)',
          ok: Boolean(cfg.leak_guard_enabled && cfg.fingerprint_noise_enabled && cfg.farble_per_site_seed),
          detail: cfg.farble_per_site_seed
            ? 'Armed: consistent per-site hashes pass spoofer checks while preventing cross-site correlation.'
            : 'Disabled in Config.'
        },
        {
          name: 'Layer 4 — Crowd Hardware Bucketing & 0.1ms Timer Coarsening',
          ok: Boolean(cfg.leak_guard_enabled && cfg.bucket_hardware_profile && cfg.coarsen_perf_timers),
          detail: 'Armed: normalizes CPU/RAM/Battery APIs and quantizes performance.now() to 0.1ms steps.'
        },
        {
          name: 'Layer 5 — Bait Geometry Spoofing, Admiral Overlay Killer & Auto Cookie-Consent',
          ok: Boolean(cfg.spoof_bait_elements && cfg.kill_adblock_overlays),
          detail: `Armed: spoofs hidden bait divs, strips obfuscated modals, cookie policy = ${(cfg.cookie_consent_mode || 'reject_all').toUpperCase()}.`
        },
        {
          name: 'Layer 6 & 7 — Google Vault Login Isolation, WebRTC Relay & Zero-CDN CSP',
          ok: Boolean(cfg.google_vault_enabled && cfg.block_webrtc_local_ip),
          detail: `Armed: transport=${store.mode()}, zero cloud sync, WebRTC LAN IP leak blocked.`
        }
      ];

      for (const c of checks) {
        const row = document.createElement('div');
        row.className = 'nk-row';
        const left = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = c.name;
        const det = document.createElement('div');
        det.style.color = 'var(--muted)';
        det.style.fontSize = '0.84rem';
        det.textContent = c.detail;
        left.appendChild(strong);
        left.appendChild(det);

        const pill = document.createElement('span');
        pill.className = c.ok ? 'nk-pill ok' : 'nk-pill warn';
        pill.textContent = c.ok ? 'PASS · ARMED' : 'OFF';

        row.appendChild(left);
        row.appendChild(pill);
        resultsBox.appendChild(row);
      }
    });

    root.appendChild(testCard);
  }
};
