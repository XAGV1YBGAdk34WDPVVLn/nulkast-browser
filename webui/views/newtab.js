const NTP_STORAGE_ENGINE = '__nulkast_ntp_engine_v1';
const NTP_STORAGE_PINS = '__nulkast_ntp_pins_v1';
const NTP_SVG_NS = 'http://www.w3.org/2000/svg';

const NTP_SEARCH_ENGINES = [
  { id: 'ddg', label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  { id: 'startpage', label: 'Startpage', url: 'https://www.startpage.com/sp/search?query=' },
  { id: 'brave', label: 'Brave', url: 'https://search.brave.com/search?q=' },
  { id: 'google', label: 'Google', url: 'https://www.google.com/search?q=' }
];

const NTP_GOOGLE_VAULT_TILES = [
  { label: 'Gmail', icon: 'mail', url: 'https://mail.google.com/', tint: ['rgba(239, 68, 68, 0.13)', '#f87171', 'rgba(239, 68, 68, 0.26)'] },
  { label: 'Drive', icon: 'drive', url: 'https://drive.google.com/', tint: ['rgba(34, 197, 94, 0.13)', '#4ade80', 'rgba(34, 197, 94, 0.26)'] },
  { label: 'Photos', icon: 'photos', url: 'https://photos.google.com/', tint: ['rgba(245, 158, 11, 0.13)', '#fbbf24', 'rgba(245, 158, 11, 0.26)'] },
  { label: 'YouTube', icon: 'play', url: 'https://www.youtube.com/', tint: ['rgba(244, 63, 94, 0.14)', '#fb7185', 'rgba(244, 63, 94, 0.28)'] },
  { label: 'Calendar', icon: 'calendar', url: 'https://calendar.google.com/', tint: ['rgba(56, 189, 248, 0.13)', '#38bdf8', 'rgba(56, 189, 248, 0.26)'] }
];

const NTP_DEFAULT_PINS = [
  { label: 'GitHub', badge: 'GH', url: 'https://github.com/' },
  { label: 'Wikipedia', badge: 'W', url: 'https://www.wikipedia.org/' },
  { label: 'MDN Docs', badge: 'MDN', url: 'https://developer.mozilla.org/' },
  { label: 'Proton Mail', badge: 'PM', url: 'https://mail.proton.me/' }
];

const NTP_TILE_PALETTE = [
  ['rgba(56, 189, 248, 0.13)', '#38bdf8', 'rgba(56, 189, 248, 0.26)'],
  ['rgba(168, 85, 247, 0.13)', '#c084fc', 'rgba(168, 85, 247, 0.26)'],
  ['rgba(34, 197, 94, 0.13)', '#4ade80', 'rgba(34, 197, 94, 0.26)'],
  ['rgba(245, 158, 11, 0.13)', '#fbbf24', 'rgba(245, 158, 11, 0.26)'],
  ['rgba(244, 114, 182, 0.13)', '#f472b6', 'rgba(244, 114, 182, 0.26)']
];

let ntpClockInterval = null;
let ntpSlashHandler = null;

function ntpLoadSavedEngine() {
  try {
    const saved = localStorage.getItem(NTP_STORAGE_ENGINE);
    if (NTP_SEARCH_ENGINES.some((e) => e.id === saved)) return saved;
  } catch (_) {}
  return 'ddg';
}

function ntpSaveEngine(id) {
  try { localStorage.setItem(NTP_STORAGE_ENGINE, id); } catch (_) {}
}

function ntpLoadPins() {
  try {
    const raw = localStorage.getItem(NTP_STORAGE_PINS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return NTP_DEFAULT_PINS.slice();
}

function ntpSavePins(pins) {
  try { localStorage.setItem(NTP_STORAGE_PINS, JSON.stringify(pins)); } catch (_) {}
}

function ntpFormatSavedBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function ntpFormatCount(n) {
  const v = Number(n || 0);
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`;
  if (v >= 10000) return `${(v / 1000).toFixed(1)}k`;
  return v.toLocaleString();
}

function ntpLooksLikeUrl(input) {
  if (/^https?:\/\//i.test(input)) return input;
  if (!/\s/.test(input) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(input)) {
    return 'https://' + input;
  }
  return null;
}

function ntpMakeBadgeText(label) {
  const clean = String(label || '?').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function ntpPaletteFor(label) {
  const s = String(label || '');
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  return NTP_TILE_PALETTE[Math.abs(hash) % NTP_TILE_PALETTE.length];
}

function ntpIconSvg(name, className = '') {
  const svg = document.createElementNS(NTP_SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);

  const add = (tag, attrs) => {
    const el = document.createElementNS(NTP_SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.appendChild(el);
  };

  switch (name) {
    case 'search':
      add('circle', { cx: 11, cy: 11, r: 7 });
      add('path', { d: 'M20 20l-3.6-3.6' });
      break;
    case 'arrow':
      add('path', { d: 'M5 12h14' });
      add('path', { d: 'M13 6l6 6-6 6' });
      break;
    case 'shield':
      add('path', { d: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z' });
      add('path', { d: 'M9.2 12.2l1.9 1.9 3.8-4.2' });
      break;
    case 'bolt':
      add('path', { d: 'M13 2L4.5 13.5H12l-1 8.5 8.5-11.5H12l1-8.5z' });
      break;
    case 'gauge':
      add('path', { d: 'M12 4v11' });
      add('path', { d: 'M7.5 10.5L12 15l4.5-4.5' });
      add('path', { d: 'M5 19h14' });
      break;
    case 'lock':
      add('rect', { x: 5, y: 11, width: 14, height: 9, rx: 2 });
      add('path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' });
      break;
    case 'mail':
      add('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2.2 });
      add('path', { d: 'M3.5 7l8.5 6 8.5-6' });
      break;
    case 'drive':
      add('path', { d: 'M8.5 4.5h7l5.5 9.5-3.5 5.5H6.5L3 14l5.5-9.5z' });
      add('path', { d: 'M8.5 4.5L14 14h7' });
      break;
    case 'photos':
      add('circle', { cx: 12, cy: 12, r: 3 });
      add('path', { d: 'M12 3a4.5 4.5 0 0 1 4.5 4.5V9H12V3z' });
      add('path', { d: 'M21 12a4.5 4.5 0 0 1-4.5 4.5H15V12h6z' });
      add('path', { d: 'M12 21a4.5 4.5 0 0 1-4.5-4.5V15H12v6z' });
      add('path', { d: 'M3 12a4.5 4.5 0 0 1 4.5-4.5H9V12H3z' });
      break;
    case 'play':
      add('rect', { x: 3, y: 6, width: 18, height: 12, rx: 3 });
      add('polygon', { points: '10,9.5 15.5,12 10,14.5', fill: 'currentColor', stroke: 'none' });
      break;
    case 'calendar':
      add('rect', { x: 3.5, y: 5, width: 17, height: 15, rx: 2.2 });
      add('path', { d: 'M8 3v4M16 3v4M3.5 10h17' });
      break;
    default:
      add('circle', { cx: 12, cy: 12, r: 8 });
      break;
  }
  return svg;
}

function ntpFormatClock(now) {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function ntpFormatDate(now) {
  try {
    return now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  } catch (_) {
    return now.toDateString();
  }
}

export const newtabView = {
  id: 'newtab',
  navLabel: 'New Tab',
  title: 'NulKast New Tab',
  description: 'Zero-bloat, zero-telemetry start page with live Shield analytics, private search, and Google Vault shortcuts.',

  async render(root, { store, navigate }) {
    if (ntpClockInterval) {
      clearInterval(ntpClockInterval);
      ntpClockInterval = null;
    }
    if (ntpSlashHandler) {
      window.removeEventListener('keydown', ntpSlashHandler);
      ntpSlashHandler = null;
    }

    const [cfg, summary] = await Promise.all([store.loadConfig(), store.loadSummary(250)]);
    const bySite = Array.isArray(summary.by_site) ? summary.by_site : [];
    const totals = bySite.reduce(
      (acc, s) => {
        acc.blocked += Number(s.trackers_blocked || 0);
        acc.faked += Number(s.fake_ads_faked || 0);
        acc.leaks += Number(s.leaks_stopped || 0);
        acc.cookies += Number(s.cookies_handled || 0);
        return acc;
      },
      { blocked: 0, faked: 0, leaks: 0, cookies: 0 }
    );
    const totalStopped = totals.blocked + totals.faked + totals.leaks + totals.cookies;

    const shell = document.createElement('div');
    shell.className = 'nk-ntp-shell';

    // 1. Sleek Hero Clock + Live Shield Status Pill
    const hero = document.createElement('section');
    hero.className = 'nk-ntp-hero';

    const now = new Date();
    const clockEl = document.createElement('div');
    clockEl.className = 'nk-ntp-clock';
    clockEl.textContent = ntpFormatClock(now);

    const metaRow = document.createElement('div');
    metaRow.className = 'nk-ntp-meta-row';

    const dateEl = document.createElement('span');
    dateEl.textContent = ntpFormatDate(now);

    const statusPill = document.createElement('button');
    statusPill.type = 'button';
    statusPill.className = 'nk-ntp-status-pill';
    const dot = document.createElement('span');
    dot.className = cfg.shield_enabled ? 'nk-pulse-dot' : 'nk-pulse-dot paused';
    const statusTxt = document.createElement('span');
    statusTxt.textContent = cfg.shield_enabled
      ? `Shield Armed · ${ntpFormatCount(totalStopped)} neutralized`
      : 'Shield Paused · Click to review';
    statusPill.appendChild(dot);
    statusPill.appendChild(statusTxt);
    statusPill.addEventListener('click', () => navigate('radar'));

    metaRow.appendChild(dateEl);
    metaRow.appendChild(statusPill);
    hero.appendChild(clockEl);
    hero.appendChild(metaRow);
    shell.appendChild(hero);

    ntpClockInterval = setInterval(() => {
      if (!clockEl.isConnected) {
        clearInterval(ntpClockInterval);
        ntpClockInterval = null;
        return;
      }
      const t = new Date();
      clockEl.textContent = ntpFormatClock(t);
      dateEl.textContent = ntpFormatDate(t);
    }, 15000);

    // 2. Spotlight Private Search Bar
    const searchWrap = document.createElement('section');
    searchWrap.className = 'nk-ntp-search-wrap';

    let activeEngineId = ntpLoadSavedEngine();

    const searchTop = document.createElement('div');
    searchTop.className = 'nk-ntp-search-top';

    const engineRow = document.createElement('div');
    engineRow.className = 'nk-ntp-engines';
    const engineBtns = [];

    const syncEngineButtons = () => {
      for (const { id, btn } of engineBtns) {
        btn.classList.toggle('active', id === activeEngineId);
      }
      const cur = NTP_SEARCH_ENGINES.find((x) => x.id === activeEngineId) || NTP_SEARCH_ENGINES[0];
      searchInput.placeholder = `Search with ${cur.label} or enter a URL...`;
    };

    for (const eng of NTP_SEARCH_ENGINES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nk-ntp-engine-btn';
      btn.textContent = eng.label;
      btn.addEventListener('click', () => {
        activeEngineId = eng.id;
        ntpSaveEngine(eng.id);
        syncEngineButtons();
        searchInput.focus();
      });
      engineBtns.push({ id: eng.id, btn });
      engineRow.appendChild(btn);
    }

    const hint = document.createElement('span');
    hint.className = 'nk-ntp-search-hint';
    hint.appendChild(document.createTextNode('Zero pings · Press '));
    const kbd = document.createElement('span');
    kbd.className = 'nk-kbd';
    kbd.textContent = '/';
    hint.appendChild(kbd);

    searchTop.appendChild(engineRow);
    searchTop.appendChild(hint);

    const form = document.createElement('form');
    form.className = 'nk-ntp-search-form';

    const searchIcon = ntpIconSvg('search', 'nk-ntp-search-icon');

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'nk-ntp-search-input';
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    searchInput.setAttribute('aria-label', 'Private search or URL');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'nk-ntp-search-clear';
    clearBtn.title = 'Clear search';
    clearBtn.textContent = '×';
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      clearBtn.classList.remove('visible');
      searchInput.focus();
    });

    searchInput.addEventListener('input', () => {
      clearBtn.classList.toggle('visible', searchInput.value.length > 0);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) {
        searchInput.value = '';
        clearBtn.classList.remove('visible');
      }
    });

    const goBtn = document.createElement('button');
    goBtn.type = 'submit';
    goBtn.className = 'nk-ntp-search-submit';
    goBtn.appendChild(document.createTextNode('Go'));
    goBtn.appendChild(ntpIconSvg('arrow'));

    form.appendChild(searchIcon);
    form.appendChild(searchInput);
    form.appendChild(clearBtn);
    form.appendChild(goBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (searchInput.value || '').trim();
      if (!q) return;
      const directUrl = ntpLooksLikeUrl(q);
      if (directUrl) {
        window.location.href = directUrl;
        return;
      }
      const eng = NTP_SEARCH_ENGINES.find((x) => x.id === activeEngineId) || NTP_SEARCH_ENGINES[0];
      window.location.href = eng.url + encodeURIComponent(q);
    });

    searchWrap.appendChild(searchTop);
    searchWrap.appendChild(form);
    shell.appendChild(searchWrap);
    syncEngineButtons();

    ntpSlashHandler = (e) => {
      if (!searchInput.isConnected) {
        window.removeEventListener('keydown', ntpSlashHandler);
        ntpSlashHandler = null;
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = document.activeElement;
        const tag = active ? String(active.tagName || '').toUpperCase() : '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          searchInput.focus();
        }
      }
    };
    window.addEventListener('keydown', ntpSlashHandler);

    // 3. Live Shield Analytics Bento Panel
    const telemetry = document.createElement('section');
    telemetry.className = 'nk-ntp-telemetry';

    const tHead = document.createElement('div');
    tHead.className = 'nk-ntp-telemetry-head';

    const tTitle = document.createElement('span');
    tTitle.className = 'nk-ntp-telemetry-title';
    tTitle.textContent = 'Live Shield Telemetry';

    const tLinks = document.createElement('div');
    tLinks.className = 'nk-ntp-telemetry-links';

    const radarLink = document.createElement('button');
    radarLink.type = 'button';
    radarLink.className = 'nk-ntp-link-btn';
    radarLink.textContent = 'Threat Radar →';
    radarLink.addEventListener('click', () => navigate('radar'));

    const xrayLink = document.createElement('button');
    xrayLink.type = 'button';
    xrayLink.className = 'nk-ntp-link-btn';
    xrayLink.textContent = 'X-Ray Feed →';
    xrayLink.addEventListener('click', () => navigate('analytics'));

    tLinks.appendChild(radarLink);
    tLinks.appendChild(xrayLink);
    tHead.appendChild(tTitle);
    tHead.appendChild(tLinks);
    telemetry.appendChild(tHead);

    const strip = document.createElement('div');
    strip.className = 'nk-ntp-strip';

    const stats = [
      { label: 'Trackers & Ads Blocked', value: ntpFormatCount(totals.blocked), icon: 'shield', color: '#ef4444', target: 'analytics' },
      { label: 'Fake-Ad Traps Defeated', value: ntpFormatCount(totals.faked), icon: 'bolt', color: '#22c55e', target: 'surrogates' },
      { label: 'Bandwidth Saved', value: ntpFormatSavedBytes(summary.total_bytes_saved), icon: 'gauge', color: '#38bdf8', target: 'radar' },
      { label: 'Cookies & Leaks Stopped', value: ntpFormatCount(totals.cookies + totals.leaks), icon: 'lock', color: '#f59e0b', target: 'analytics' }
    ];

    for (const st of stats) {
      const box = document.createElement('button');
      box.type = 'button';
      box.className = 'nk-ntp-stat';
      box.style.setProperty('--stat-accent', st.color);

      const top = document.createElement('div');
      top.className = 'nk-ntp-stat-top';
      const val = document.createElement('span');
      val.className = 'nk-ntp-stat-val';
      val.textContent = st.value;
      top.appendChild(val);
      top.appendChild(ntpIconSvg(st.icon, 'nk-ntp-stat-icon'));

      const lbl = document.createElement('span');
      lbl.className = 'nk-ntp-stat-lbl';
      lbl.textContent = st.label;

      box.appendChild(top);
      box.appendChild(lbl);
      box.addEventListener('click', () => navigate(st.target));
      strip.appendChild(box);
    }
    telemetry.appendChild(strip);

    // Proportional Defense Mix Bar + Top Blocked Site Summary
    const mixRow = document.createElement('div');
    mixRow.className = 'nk-ntp-mix-row';

    const mixBar = document.createElement('div');
    mixBar.className = 'nk-ntp-mix-bar';
    const mixParts = [
      { label: 'Blocked', count: totals.blocked, color: '#ef4444' },
      { label: 'Faked 200 OK', count: totals.faked, color: '#22c55e' },
      { label: 'Leaks Guarded', count: totals.leaks, color: '#f59e0b' },
      { label: 'Cookies Cleaned', count: totals.cookies, color: '#38bdf8' }
    ];
    if (totalStopped > 0) {
      for (const p of mixParts) {
        if (p.count <= 0) continue;
        const seg = document.createElement('span');
        seg.className = 'nk-ntp-mix-seg';
        seg.style.width = `${(p.count / totalStopped) * 100}%`;
        seg.style.background = p.color;
        seg.title = `${p.label}: ${p.count}`;
        mixBar.appendChild(seg);
      }
    }
    mixRow.appendChild(mixBar);

    const mixFoot = document.createElement('div');
    mixFoot.className = 'nk-ntp-mix-foot';

    const legend = document.createElement('div');
    legend.className = 'nk-ntp-mix-legend';
    for (const p of mixParts) {
      const item = document.createElement('span');
      item.className = 'nk-ntp-mix-item';
      const d = document.createElement('span');
      d.className = 'nk-ntp-mix-dot';
      d.style.background = p.color;
      item.appendChild(d);
      item.appendChild(document.createTextNode(`${p.label}: ${ntpFormatCount(p.count)}`));
      legend.appendChild(item);
    }

    const topSiteEl = document.createElement('span');
    topSiteEl.className = 'nk-ntp-top-site';
    if (bySite.length > 0) {
      const topSite = bySite[0];
      topSiteEl.textContent = `Top site: ${String(topSite.page_host || 'unknown')} (${topSite.total_events || 0})`;
    } else {
      topSiteEl.textContent = '100% Local Profile · Zero Cloud Telemetry';
    }

    mixFoot.appendChild(legend);
    mixFoot.appendChild(topSiteEl);
    mixRow.appendChild(mixFoot);
    telemetry.appendChild(mixRow);
    shell.appendChild(telemetry);

    // 4 & 5. Speed-Dial Bento Grid (Google Vault + Pinned Shortcuts side-by-side)
    const shortcutsGrid = document.createElement('div');
    shortcutsGrid.className = cfg.google_vault_enabled
      ? 'nk-ntp-shortcuts-grid'
      : 'nk-ntp-shortcuts-grid single';

    // 4. Google Vault Speed-Dial Card (when Google Vault is enabled)
    if (cfg.google_vault_enabled) {
      const vaultSec = document.createElement('section');
      vaultSec.className = 'nk-ntp-section';
      const vh = document.createElement('div');
      vh.className = 'nk-ntp-sec-head';
      const vTitle = document.createElement('h3');
      vTitle.textContent = 'Google Vault';
      const vSub = document.createElement('span');
      vSub.className = 'nk-pill ok';
      vSub.textContent = 'Zero Chrome Sync';
      vh.appendChild(vTitle);
      vh.appendChild(vSub);
      vaultSec.appendChild(vh);

      const vGrid = document.createElement('div');
      vGrid.className = 'nk-ntp-tiles vault-grid';
      for (const t of NTP_GOOGLE_VAULT_TILES) {
        const a = document.createElement('a');
        a.className = 'nk-ntp-tile';
        a.href = t.url;
        const icon = document.createElement('span');
        icon.className = 'nk-ntp-tile-badge vault';
        if (t.tint) {
          icon.style.setProperty('--tile-bg', t.tint[0]);
          icon.style.setProperty('--tile-fg', t.tint[1]);
          icon.style.setProperty('--tile-bd', t.tint[2]);
          icon.style.background = t.tint[0];
          icon.style.color = t.tint[1];
          icon.style.borderColor = t.tint[2];
        }
        icon.appendChild(ntpIconSvg(t.icon));
        const lbl = document.createElement('span');
        lbl.className = 'nk-ntp-tile-label';
        lbl.textContent = t.label;
        a.appendChild(icon);
        a.appendChild(lbl);
        vGrid.appendChild(a);
      }
      vaultSec.appendChild(vGrid);
      shortcutsGrid.appendChild(vaultSec);
    }

    // 5. User-Editable Pinned Speed-Dial Card
    const pinsSec = document.createElement('section');
    pinsSec.className = 'nk-ntp-section';
    const ph = document.createElement('div');
    ph.className = 'nk-ntp-sec-head';
    const pTitle = document.createElement('h3');
    pTitle.textContent = 'Pinned Shortcuts';
    const addPinToggle = document.createElement('button');
    addPinToggle.type = 'button';
    addPinToggle.className = 'nk-btn';
    addPinToggle.style.padding = '0.22rem 0.6rem';
    addPinToggle.style.fontSize = '0.74rem';
    addPinToggle.textContent = '+ Add';
    ph.appendChild(pTitle);
    ph.appendChild(addPinToggle);
    pinsSec.appendChild(ph);

    const addForm = document.createElement('form');
    addForm.className = 'nk-ntp-add-pin';
    addForm.style.display = 'none';
    const pinName = document.createElement('input');
    pinName.className = 'nk-input';
    pinName.placeholder = 'Name (e.g. News)';
    const pinUrl = document.createElement('input');
    pinUrl.className = 'nk-input';
    pinUrl.placeholder = 'URL (e.g. https://example.com)';
    const pinSave = document.createElement('button');
    pinSave.type = 'submit';
    pinSave.className = 'nk-btn primary';
    pinSave.textContent = 'Save';
    const pinCancel = document.createElement('button');
    pinCancel.type = 'button';
    pinCancel.className = 'nk-btn';
    pinCancel.textContent = 'Cancel';
    pinCancel.addEventListener('click', () => {
      addForm.style.display = 'none';
    });
    addForm.appendChild(pinName);
    addForm.appendChild(pinUrl);
    addForm.appendChild(pinSave);
    addForm.appendChild(pinCancel);
    pinsSec.appendChild(addForm);

    const pinsGrid = document.createElement('div');
    pinsGrid.className = 'nk-ntp-tiles';
    pinsSec.appendChild(pinsGrid);
    shortcutsGrid.appendChild(pinsSec);
    shell.appendChild(shortcutsGrid);

    let pins = ntpLoadPins();
    const renderPins = () => {
      pinsGrid.innerHTML = '';
      pins.forEach((p, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'nk-ntp-tile-wrap';

        const a = document.createElement('a');
        a.className = 'nk-ntp-tile';
        a.href = p.url;
        const [bg, fg, bd] = ntpPaletteFor(p.label);
        const icon = document.createElement('span');
        icon.className = 'nk-ntp-tile-badge';
        icon.style.setProperty('--tile-bg', bg);
        icon.style.setProperty('--tile-fg', fg);
        icon.style.setProperty('--tile-bd', bd);
        icon.textContent = p.badge || ntpMakeBadgeText(p.label);
        const lbl = document.createElement('span');
        lbl.className = 'nk-ntp-tile-label';
        lbl.textContent = p.label;
        a.appendChild(icon);
        a.appendChild(lbl);

        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'nk-ntp-tile-rm';
        rm.title = `Remove ${p.label}`;
        rm.setAttribute('aria-label', `Remove ${p.label}`);
        rm.textContent = '×';
        rm.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          pins.splice(idx, 1);
          ntpSavePins(pins);
          renderPins();
        });

        wrap.appendChild(a);
        wrap.appendChild(rm);
        pinsGrid.appendChild(wrap);
      });
    };

    addPinToggle.addEventListener('click', () => {
      const open = addForm.style.display === 'none';
      addForm.style.display = open ? 'flex' : 'none';
      if (open) pinName.focus();
    });

    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = (pinName.value || '').trim();
      const rawUrl = (pinUrl.value || '').trim();
      if (!label || !rawUrl) return;
      const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl;
      pins.push({ label, badge: ntpMakeBadgeText(label), url: normalized });
      ntpSavePins(pins);
      pinName.value = '';
      pinUrl.value = '';
      addForm.style.display = 'none';
      renderPins();
    });
    renderPins();

    // 6. Sleek Quick Privacy Control Dock
    const dock = document.createElement('section');
    dock.className = 'nk-ntp-dock';

    const makeDockPill = (label, isOn, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isOn ? 'nk-dock-pill on' : 'nk-dock-pill';
      const d = document.createElement('span');
      d.className = 'nk-dock-dot';
      btn.appendChild(d);
      btn.appendChild(document.createTextNode(label));
      btn.addEventListener('click', onClick);
      return btn;
    };

    const renderDock = () => {
      dock.innerHTML = '';

      const toggles = document.createElement('div');
      toggles.className = 'nk-ntp-dock-group';

      toggles.appendChild(
        makeDockPill(`Shield ${cfg.shield_enabled ? 'ON' : 'OFF'}`, cfg.shield_enabled, async () => {
          cfg.shield_enabled = !cfg.shield_enabled;
          await store.saveConfig(cfg);
          dot.className = cfg.shield_enabled ? 'nk-pulse-dot' : 'nk-pulse-dot paused';
          statusTxt.textContent = cfg.shield_enabled
            ? `Shield Armed · ${ntpFormatCount(totalStopped)} neutralized`
            : 'Shield Paused · Click to review';
          renderDock();
        })
      );
      toggles.appendChild(
        makeDockPill(`Fake-Ads ${cfg.fake_ads_enabled ? 'ON' : 'OFF'}`, cfg.fake_ads_enabled, async () => {
          cfg.fake_ads_enabled = !cfg.fake_ads_enabled;
          await store.saveConfig(cfg);
          renderDock();
        })
      );

      const cookieModes = ['reject_all', 'minimum', 'accept_all', 'off'];
      const cookieLabels = { reject_all: 'NO', minimum: 'MIN', accept_all: 'FULL', off: 'OFF' };
      const curMode = cfg.cookie_consent_mode || 'reject_all';
      toggles.appendChild(
        makeDockPill(`Cookies: ${cookieLabels[curMode] || 'NO'}`, curMode !== 'off', async () => {
          const nextIdx = (cookieModes.indexOf(curMode) + 1) % cookieModes.length;
          cfg.cookie_consent_mode = cookieModes[nextIdx];
          await store.saveConfig(cfg);
          renderDock();
        })
      );

      const navGroup = document.createElement('div');
      navGroup.className = 'nk-ntp-dock-group';

      const hubBtn = document.createElement('button');
      hubBtn.type = 'button';
      hubBtn.className = 'nk-btn';
      hubBtn.textContent = 'NulKast Hub';
      hubBtn.addEventListener('click', () => navigate('hub'));

      const cfgBtn = document.createElement('button');
      cfgBtn.type = 'button';
      cfgBtn.className = 'nk-btn';
      cfgBtn.textContent = 'Config & Overrides';
      cfgBtn.addEventListener('click', () => navigate('config'));

      navGroup.appendChild(hubBtn);
      navGroup.appendChild(cfgBtn);

      dock.appendChild(toggles);
      dock.appendChild(navGroup);
    };
    renderDock();
    shell.appendChild(dock);

    root.appendChild(shell);
  }
};
