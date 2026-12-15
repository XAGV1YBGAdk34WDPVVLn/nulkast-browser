const CATEGORIES = [
  ['all', 'All Events'],
  ['fake_ad_surrogate', 'Fake-Ad Surrogates'],
  ['anti_adblock_defused', 'Anti-Adblock Defused'],
  ['ad_blocked', 'Ads Blocked'],
  ['tracker_blocked', 'Trackers Blocked'],
  ['fingerprint_guard', 'Fingerprint Guard'],
  ['data_leak_blocked', 'Data Leaks Stopped'],
  ['url_scrubbed', 'URLs Scrubbed'],
  ['cookie_consent_handled', 'Cookie Popups']
];

function formatBytes(n) {
  const bytes = Number(n || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const analyticsView = {
  id: 'analytics',
  navLabel: 'X-Ray Analytics',
  title: 'Site X-Ray Analytics (What, How & Why)',
  description: 'Plain-English inspector showing what sites tried to track, fake-ad traps defeated, and data leaks stopped.',

  async render(root, { store }) {
    const summary = await store.loadSummary(200);
    const events = Array.isArray(summary.recent) ? summary.recent : [];
    const bySite = Array.isArray(summary.by_site) ? summary.by_site : [];

    // Header + Top Metrics
    const header = document.createElement('section');
    header.className = 'nk-card';
    header.style.marginBottom = '1rem';

    const topBar = document.createElement('div');
    topBar.style.display = 'flex';
    topBar.style.justifyContent = 'space-between';
    topBar.style.alignItems = 'center';
    topBar.style.flexWrap = 'wrap';
    topBar.style.gap = '0.75rem';

    const titleWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.style.marginBottom = '0.2rem';
    h2.textContent = 'Local X-Ray Event Feed';
    const sub = document.createElement('p');
    sub.style.margin = '0';
    sub.textContent = `100% stored in your browser profile · ${summary.total_events || 0} event(s) · ${formatBytes(summary.total_bytes_saved)} saved across ${bySite.length} site(s).`;
    titleWrap.appendChild(h2);
    titleWrap.appendChild(sub);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'nk-btn danger';
    clearBtn.textContent = 'Clear Local History';
    clearBtn.addEventListener('click', async () => {
      await store.clearEvents();
      root.innerHTML = '';
      await analyticsView.render(root, { store });
    });

    topBar.appendChild(titleWrap);
    topBar.appendChild(clearBtn);
    header.appendChild(topBar);
    root.appendChild(header);

    // Per-Site Breakdown Card (when data exists)
    if (bySite.length > 0) {
      const siteCard = document.createElement('section');
      siteCard.className = 'nk-card';
      siteCard.style.marginBottom = '1rem';
      const sh2 = document.createElement('h2');
      sh2.textContent = 'Per-Site Breakdown';
      siteCard.appendChild(sh2);

      for (const s of bySite.slice(0, 15)) {
        const row = document.createElement('div');
        row.className = 'nk-row';

        const left = document.createElement('div');
        const hostEl = document.createElement('strong');
        hostEl.textContent = String(s.page_host || 'unknown');
        left.appendChild(hostEl);

        const right = document.createElement('div');
        right.style.display = 'flex';
        right.style.gap = '0.4rem';
        right.style.flexWrap = 'wrap';
        const pills = [
          [`${s.fake_ads_faked || 0} faked`, 'ok'],
          [`${s.trackers_blocked || 0} blocked`, ''],
          [`${s.leaks_stopped || 0} leaks`, ''],
          [`${s.cookies_handled || 0} cookies`, ''],
          [formatBytes(s.est_bytes_saved), 'ok']
        ];
        for (const [label, cls] of pills) {
          const sp = document.createElement('span');
          sp.className = cls ? `nk-pill ${cls}` : 'nk-pill';
          sp.textContent = label;
          right.appendChild(sp);
        }

        row.appendChild(left);
        row.appendChild(right);
        siteCard.appendChild(row);
      }
      root.appendChild(siteCard);
    }

    // Filter Controls (Hostname Search + Category Selector)
    const filterBar = document.createElement('section');
    filterBar.className = 'nk-card';
    filterBar.style.marginBottom = '1rem';
    filterBar.style.display = 'flex';
    filterBar.style.gap = '0.6rem';
    filterBar.style.flexWrap = 'wrap';
    filterBar.style.alignItems = 'center';

    const searchInput = document.createElement('input');
    searchInput.className = 'nk-input';
    searchInput.placeholder = 'Filter by hostname or detail...';

    const catSelect = document.createElement('select');
    catSelect.className = 'nk-input';
    catSelect.style.width = 'auto';
    for (const [val, label] of CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      catSelect.appendChild(opt);
    }

    filterBar.appendChild(searchInput);
    filterBar.appendChild(catSelect);
    root.appendChild(filterBar);

    const feed = document.createElement('section');
    root.appendChild(feed);

    const addLine = (parent, label, value) => {
      const line = document.createElement('div');
      line.className = 'nk-event-line';
      const strong = document.createElement('strong');
      strong.textContent = label;
      line.appendChild(strong);
      line.appendChild(document.createTextNode(' ' + String(value || '')));
      parent.appendChild(line);
    };

    const renderFeed = () => {
      feed.innerHTML = '';
      const q = (searchInput.value || '').trim().toLowerCase();
      const cat = catSelect.value;

      const filtered = events.filter((ev) => {
        if (cat !== 'all' && String(ev.category || '') !== cat) return false;
        if (q) {
          const hay = `${ev.page_host || ''} ${ev.what || ''} ${ev.how || ''} ${ev.why || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'nk-card';
        const empty = document.createElement('p');
        empty.textContent = events.length === 0
          ? 'No intercepted events recorded yet. Browse a site with NulKast Shield enabled to see live plain-English explanations of trackers, anti-adblock probes, and fingerprint attempts.'
          : 'No events match the active search/category filter.';
        emptyCard.appendChild(empty);
        feed.appendChild(emptyCard);
        return;
      }

      // Strict DOM textContent rendering (100% immune to XSS from hostile site URLs/hostnames)
      for (const ev of filtered) {
        const card = document.createElement('div');
        card.className = 'nk-event';

        const meta = document.createElement('div');
        meta.className = 'nk-event-meta';
        const left = document.createElement('span');
        const hostEl = document.createElement('strong');
        hostEl.textContent = String(ev.page_host || 'unknown-site');
        const pill = document.createElement('span');
        pill.className = 'nk-pill ok';
        pill.textContent = String(ev.category || 'event');
        left.appendChild(hostEl);
        left.appendChild(document.createTextNode(' · '));
        left.appendChild(pill);

        const right = document.createElement('span');
        right.textContent = new Date(ev.ts_ms || Date.now()).toLocaleTimeString();
        meta.appendChild(left);
        meta.appendChild(right);
        card.appendChild(meta);

        addLine(card, 'What the site tried:', ev.what);
        addLine(card, 'How NulKast handled it:', ev.how);
        addLine(card, 'Why sites do this:', ev.why);
        feed.appendChild(card);
      }
    };

    searchInput.addEventListener('input', renderFeed);
    catSelect.addEventListener('change', renderFeed);
    renderFeed();
  }
};
