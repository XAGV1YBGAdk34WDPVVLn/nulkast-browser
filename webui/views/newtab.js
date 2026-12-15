const STORAGE_NTP_ENGINE = '__nulkast_ntp_engine_v1';
const STORAGE_NTP_PINS = '__nulkast_ntp_pins_v1';

const SEARCH_ENGINES = [
  { id: 'ddg', label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  { id: 'startpage', label: 'Startpage', url: 'https://www.startpage.com/sp/search?query=' },
  { id: 'brave', label: 'Brave Search', url: 'https://search.brave.com/search?q=' },
  { id: 'google', label: 'Google', url: 'https://www.google.com/search?q=' }
];

const GOOGLE_VAULT_TILES = [
  { label: 'Gmail', badge: 'M', url: 'https://mail.google.com/' },
  { label: 'Drive', badge: 'D', url: 'https://drive.google.com/' },
  { label: 'Photos', badge: 'P', url: 'https://photos.google.com/' },
  { label: 'YouTube', badge: 'YT', url: 'https://www.youtube.com/' },
  { label: 'Calendar', badge: 'C', url: 'https://calendar.google.com/' }
];

const DEFAULT_PINS = [
  { label: 'GitHub', badge: 'GH', url: 'https://github.com/' },
  { label: 'Wikipedia', badge: 'W', url: 'https://www.wikipedia.org/' },
  { label: 'MDN Docs', badge: 'MDN', url: 'https://developer.mozilla.org/' },
  { label: 'Proton Mail', badge: 'PM', url: 'https://mail.proton.me/' }
];

function loadSavedEngine() {
  try {
    const saved = localStorage.getItem(STORAGE_NTP_ENGINE);
    if (SEARCH_ENGINES.some((e) => e.id === saved)) return saved;
  } catch (_) {}
  return 'ddg';
}

function saveEngine(id) {
  try { localStorage.setItem(STORAGE_NTP_ENGINE, id); } catch (_) {}
}

function loadPins() {
  try {
    const raw = localStorage.getItem(STORAGE_NTP_PINS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return DEFAULT_PINS.slice();
}

function savePins(pins) {
  try { localStorage.setItem(STORAGE_NTP_PINS, JSON.stringify(pins)); } catch (_) {}
}

function formatSavedBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function looksLikeUrl(input) {
  if (/^https?:\/\//i.test(input)) return input;
  if (!/\s/.test(input) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(input)) {
    return 'https://' + input;
  }
  return null;
}

function makeBadgeText(label) {
  const clean = String(label || '?').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export const newtabView = {
  id: 'newtab',
  navLabel: 'New Tab',
  title: 'NulKast New Tab',
  description: 'Zero-bloat, zero-telemetry start page with live Shield counters, private search, and Google Vault shortcuts.',

  async render(root, { store, navigate }) {
    const [cfg, summary] = await Promise.all([store.loadConfig(), store.loadSummary(200)]);
    const bySite = Array.isArray(summary.by_site) ? summary.by_site : [];
    const totals = bySite.reduce(
      (acc, s) => {
        acc.blocked += Number(s.trackers_blocked || 0);
        acc.faked += Number(s.fake_ads_faked || 0);
        acc.cookies += Number(s.cookies_handled || 0);
        return acc;
      },
      { blocked: 0, faked: 0, cookies: 0 }
    );

    // 1. Compact Live Shield Strip
    const strip = document.createElement('section');
    strip.className = 'nk-ntp-strip';
    const stats = [
      { label: 'Trackers & Ads Blocked', value: String(totals.blocked) },
      { label: 'Fake-Ad Traps Defeated', value: String(totals.faked) },
      { label: 'Bandwidth Saved', value: formatSavedBytes(summary.total_bytes_saved) },
      { label: 'Cookie Popups Handled', value: String(totals.cookies) }
    ];
    for (const st of stats) {
      const box = document.createElement('button');
      box.type = 'button';
      box.className = 'nk-ntp-stat';
      const val = document.createElement('span');
      val.className = 'nk-ntp-stat-val';
      val.textContent = st.value;
      const lbl = document.createElement('span');
      lbl.className = 'nk-ntp-stat-lbl';
      lbl.textContent = st.label;
      box.appendChild(val);
      box.appendChild(lbl);
      box.addEventListener('click', () => navigate('analytics'));
      strip.appendChild(box);
    }
    root.appendChild(strip);

    // 2. Zero-Telemetry Search / Jump Bar
    const searchWrap = document.createElement('section');
    searchWrap.className = 'nk-card nk-ntp-search-card';

    let activeEngineId = loadSavedEngine();
    const engineRow = document.createElement('div');
    engineRow.className = 'nk-ntp-engines';
    const engineBtns = [];

    const syncEngineButtons = () => {
      for (const { id, btn } of engineBtns) {
        btn.classList.toggle('active', id === activeEngineId);
      }
    };

    for (const eng of SEARCH_ENGINES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nk-ntp-engine-btn';
      btn.textContent = eng.label;
      btn.addEventListener('click', () => {
        activeEngineId = eng.id;
        saveEngine(eng.id);
        syncEngineButtons();
        searchInput.focus();
      });
      engineBtns.push({ id: eng.id, btn });
      engineRow.appendChild(btn);
    }

    const form = document.createElement('form');
    form.className = 'nk-ntp-search-form';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'nk-input nk-ntp-search-input';
    searchInput.placeholder = 'Search privately or enter a URL (zero autocomplete pings)...';
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;

    const goBtn = document.createElement('button');
    goBtn.type = 'submit';
    goBtn.className = 'nk-btn primary';
    goBtn.textContent = 'Go';

    form.appendChild(searchInput);
    form.appendChild(goBtn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (searchInput.value || '').trim();
      if (!q) return;
      const directUrl = looksLikeUrl(q);
      if (directUrl) {
        window.location.href = directUrl;
        return;
      }
      const eng = SEARCH_ENGINES.find((x) => x.id === activeEngineId) || SEARCH_ENGINES[0];
      window.location.href = eng.url + encodeURIComponent(q);
    });

    searchWrap.appendChild(engineRow);
    searchWrap.appendChild(form);
    root.appendChild(searchWrap);
    syncEngineButtons();

    // 3. Google Vault Speed-Dial Row (when Google Vault is enabled)
    if (cfg.google_vault_enabled) {
      const vaultSec = document.createElement('section');
      vaultSec.className = 'nk-ntp-section';
      const vh = document.createElement('div');
      vh.className = 'nk-ntp-sec-head';
      const vTitle = document.createElement('h3');
      vTitle.textContent = 'Google Vault';
      const vSub = document.createElement('span');
      vSub.className = 'nk-pill ok';
      vSub.textContent = 'Single Web Login · Zero Chrome Sync';
      vh.appendChild(vTitle);
      vh.appendChild(vSub);
      vaultSec.appendChild(vh);

      const vGrid = document.createElement('div');
      vGrid.className = 'nk-ntp-tiles';
      for (const t of GOOGLE_VAULT_TILES) {
        const a = document.createElement('a');
        a.className = 'nk-ntp-tile';
        a.href = t.url;
        const icon = document.createElement('span');
        icon.className = 'nk-ntp-tile-badge vault';
        icon.textContent = t.badge;
        const lbl = document.createElement('span');
        lbl.className = 'nk-ntp-tile-label';
        lbl.textContent = t.label;
        a.appendChild(icon);
        a.appendChild(lbl);
        vGrid.appendChild(a);
      }
      vaultSec.appendChild(vGrid);
      root.appendChild(vaultSec);
    }

    // 4. User-Editable Pinned Speed-Dial Row
    const pinsSec = document.createElement('section');
    pinsSec.className = 'nk-ntp-section';
    const ph = document.createElement('div');
    ph.className = 'nk-ntp-sec-head';
    const pTitle = document.createElement('h3');
    pTitle.textContent = 'Pinned Sites';
    const addPinToggle = document.createElement('button');
    addPinToggle.type = 'button';
    addPinToggle.className = 'nk-btn';
    addPinToggle.textContent = '+ Add Shortcut';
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
    addForm.appendChild(pinName);
    addForm.appendChild(pinUrl);
    addForm.appendChild(pinSave);
    pinsSec.appendChild(addForm);

    const pinsGrid = document.createElement('div');
    pinsGrid.className = 'nk-ntp-tiles';
    pinsSec.appendChild(pinsGrid);
    root.appendChild(pinsSec);

    let pins = loadPins();
    const renderPins = () => {
      pinsGrid.innerHTML = '';
      pins.forEach((p, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'nk-ntp-tile-wrap';

        const a = document.createElement('a');
        a.className = 'nk-ntp-tile';
        a.href = p.url;
        const icon = document.createElement('span');
        icon.className = 'nk-ntp-tile-badge';
        icon.textContent = p.badge || makeBadgeText(p.label);
        const lbl = document.createElement('span');
        lbl.className = 'nk-ntp-tile-label';
        lbl.textContent = p.label;
        a.appendChild(icon);
        a.appendChild(lbl);

        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'nk-ntp-tile-rm';
        rm.title = `Remove ${p.label}`;
        rm.textContent = '×';
        rm.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          pins.splice(idx, 1);
          savePins(pins);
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
      pins.push({ label, badge: makeBadgeText(label), url: normalized });
      savePins(pins);
      pinName.value = '';
      pinUrl.value = '';
      addForm.style.display = 'none';
      renderPins();
    });
    renderPins();

    // 5. Quick Privacy Toggle Dock
    const dock = document.createElement('section');
    dock.className = 'nk-card nk-ntp-dock';

    const makeTogglePill = (label, isOn, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isOn ? 'nk-btn primary' : 'nk-btn';
      btn.textContent = label;
      btn.addEventListener('click', onClick);
      return btn;
    };

    const renderDock = () => {
      dock.innerHTML = '';
      dock.appendChild(
        makeTogglePill(`Shield: ${cfg.shield_enabled ? 'ON' : 'OFF'}`, cfg.shield_enabled, async () => {
          cfg.shield_enabled = !cfg.shield_enabled;
          await store.saveConfig(cfg);
          renderDock();
        })
      );
      dock.appendChild(
        makeTogglePill(`Fake-Ads: ${cfg.fake_ads_enabled ? 'ON' : 'OFF'}`, cfg.fake_ads_enabled, async () => {
          cfg.fake_ads_enabled = !cfg.fake_ads_enabled;
          await store.saveConfig(cfg);
          renderDock();
        })
      );

      const cookieModes = ['reject_all', 'minimum', 'accept_all', 'off'];
      const cookieLabels = { reject_all: 'NO', minimum: 'MIN', accept_all: 'FULL', off: 'OFF' };
      const curMode = cfg.cookie_consent_mode || 'reject_all';
      dock.appendChild(
        makeTogglePill(`Cookies: ${cookieLabels[curMode] || 'NO'}`, curMode !== 'off', async () => {
          const nextIdx = (cookieModes.indexOf(curMode) + 1) % cookieModes.length;
          cfg.cookie_consent_mode = cookieModes[nextIdx];
          await store.saveConfig(cfg);
          renderDock();
        })
      );

      const hubBtn = document.createElement('button');
      hubBtn.type = 'button';
      hubBtn.className = 'nk-btn';
      hubBtn.textContent = 'Open NulKast Hub';
      hubBtn.addEventListener('click', () => navigate('hub'));
      dock.appendChild(hubBtn);

      const cfgBtn = document.createElement('button');
      cfgBtn.type = 'button';
      cfgBtn.className = 'nk-btn';
      cfgBtn.textContent = 'Config & Overrides';
      cfgBtn.addEventListener('click', () => navigate('config'));
      dock.appendChild(cfgBtn);
    };
    renderDock();
    root.appendChild(dock);
  }
};
