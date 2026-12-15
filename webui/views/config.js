const MODULE_TOGGLES = [
  { key: 'shield_enabled', label: '1. Ad & Tracker Shield', desc: 'Block programmatic ad exchanges, third-party trackers, and session-replay scripts.' },
  { key: 'strip_tracking_params', label: '   Strip Tracking URL Params (Host-Scoped + Global)', desc: 'Remove fbclid, gclid, utm_*, and host-scoped YouTube/Google tracking IDs without breaking web apps.' },
  { key: 'unwrap_tracking_redirects', label: '   Unwrap Bounce-Tracking Redirects', desc: 'Bypass l.facebook.com, google.com/url, and out.reddit.com click-wrappers directly to the clean destination.' },
  { key: 'block_beacons_and_pings', label: '   Block Invisible Beacons & Pings', desc: 'Drop navigator.sendBeacon() and <a ping> background exit trackers.' },
  { key: 'fake_ads_enabled', label: '2. Fake-Ad & Anti-Adblock Engine', desc: 'Master switch for synthetic 200 OK surrogates and anti-adblock deflection.' },
  { key: 'fake_fetch_canaries', label: '   Fake fetch() & XMLHttpRequest Ad Canaries', desc: 'Resolve ad-network probe requests locally with 200 OK (0 bytes sent).' },
  { key: 'spoof_bait_elements', label: '   Spoof Bait <div> Geometry', desc: 'Report non-zero offsetHeight/clientHeight/getBoundingClientRect on hidden ad-bait traps while painting nothing.' },
  { key: 'kill_adblock_overlays', label: '   Kill Adblock Overlays & Scroll Locks', desc: 'Strip blocking modals (including obfuscated Admiral overlays) and unlock overflow:hidden / blur traps.' },
  { key: 'leak_guard_enabled', label: '3. Leak & Fingerprint Guard', desc: 'Master switch for WebRTC local-IP blocking, Client Hints hygiene, and Canvas/WebGL/Audio farbling.' },
  { key: 'block_webrtc_local_ip', label: '   Block WebRTC Local LAN IP Leak', desc: 'Prevent sites from discovering private LAN IPs through WebRTC ICE candidates.' },
  { key: 'fingerprint_noise_enabled', label: '   Fingerprint Detection & Guard', desc: 'Detect and log Canvas/WebGL/Audio/ClientRects fingerprinting probes.' },
  { key: 'farble_per_site_seed', label: '   Deterministic Per-Site Farbling (Blend In)', desc: 'Fuzzes Canvas, AudioContext, and ClientRects consistently per site so spoofer checks pass while cross-site hashes never match.' },
  { key: 'bucket_hardware_profile', label: '   Crowd-Bucket Hardware & Battery API', desc: 'Reports common crowd values (8 cores, 8 GB RAM, plugged-in battery) instead of your unique hardware.' },
  { key: 'coarsen_perf_timers', label: '   Coarsen High-Precision Timers (0.1ms)', desc: 'Quantizes performance.now() to defeat timing side-channels and CPU-speed fingerprinting.' },
  { key: 'google_vault_enabled', label: '4. Google Vault (Drive/Photos/Gmail)', desc: 'Keep single Google web login working across Gmail, Drive, Photos & YouTube with zero Chrome Sync.' },
  { key: 'perf_optimizer_enabled', label: '5. RAM, CPU & Bloat Optimizer', desc: 'Disable speculative prefetch/prerender, block autoplay, and aggressively freeze idle tabs.' },
  { key: 'analytics_logging_enabled', label: 'Local X-Ray Analytics Logging', desc: 'Record plain-English what/how/why events inside your local browser profile.' }
];

export const configView = {
  id: 'config',
  navLabel: 'Config',
  title: 'Modular Configuration & Per-Site Overrides',
  description: 'Toggle any privacy, fake-ad, or optimization module globally or per-domain.',

  async render(root, { store }) {
    const cfg = await store.loadConfig();

    const card = document.createElement('section');
    card.className = 'nk-card';
    const h2 = document.createElement('h2');
    h2.textContent = 'Global Modular Switches';
    const p = document.createElement('p');
    p.textContent = 'Changes save immediately to your local browser profile.';
    card.appendChild(h2);
    card.appendChild(p);

    for (const item of MODULE_TOGGLES) {
      const row = document.createElement('div');
      row.className = 'nk-row';

      const info = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = item.label;
      const desc = document.createElement('span');
      desc.style.color = 'var(--muted)';
      desc.style.fontSize = '0.84rem';
      desc.textContent = item.desc;
      info.appendChild(strong);
      info.appendChild(document.createElement('br'));
      info.appendChild(desc);

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(cfg[item.key]);
      cb.addEventListener('change', async () => {
        cfg[item.key] = cb.checked;
        await store.saveConfig(cfg);
      });

      row.appendChild(info);
      row.appendChild(cb);
      card.appendChild(row);
    }

    // Auto Cookie-Consent Banner Mode selector (NO / MINIMUM / FULL / OFF)
    const cookieRow = document.createElement('div');
    cookieRow.className = 'nk-row';
    const cookieInfo = document.createElement('div');
    const cookieTitle = document.createElement('strong');
    cookieTitle.textContent = 'Auto Cookie-Consent Banners (GDPR / CCPA Popups)';
    const cookieDesc = document.createElement('span');
    cookieDesc.style.color = 'var(--muted)';
    cookieDesc.style.fontSize = '0.84rem';
    cookieDesc.textContent = 'Automatically answer & dismiss cookie popups. Every decision is tracked per-site so you can switch any site to MINIMUM or FULL if it breaks.';
    cookieInfo.appendChild(cookieTitle);
    cookieInfo.appendChild(document.createElement('br'));
    cookieInfo.appendChild(cookieDesc);

    const cookieSel = document.createElement('select');
    cookieSel.className = 'nk-input';
    cookieSel.style.width = 'auto';
    [
      ['reject_all', 'NO — Reject All (Default)'],
      ['minimum', 'MINIMUM — Essential Only'],
      ['accept_all', 'FULL — Accept All'],
      ['off', 'OFF — Ask Me Manually']
    ].forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      cookieSel.appendChild(opt);
    });
    cookieSel.value = cfg.cookie_consent_mode || 'reject_all';
    cookieSel.addEventListener('change', async () => {
      cfg.cookie_consent_mode = cookieSel.value;
      await store.saveConfig(cfg);
    });
    cookieRow.appendChild(cookieInfo);
    cookieRow.appendChild(cookieSel);
    card.appendChild(cookieRow);
    root.appendChild(card);

    // Per-Site Compatibility Overrides
    const ovCard = document.createElement('section');
    ovCard.className = 'nk-card';
    ovCard.style.marginTop = '1rem';
    ovCard.innerHTML = `
      <h2>Per-Site Compatibility Overrides</h2>
      <p>If a banking site or fragile portal breaks, add its domain below for 1-click Clean Compatibility Mode or surgical overrides.</p>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.85rem;">
        <input id="nk-ov-host" class="nk-input" placeholder="e.g. bank.example.com" />
        <button id="nk-ov-compat" class="nk-btn primary">Add Clean Compat Mode</button>
        <button id="nk-ov-nofake" class="nk-btn">Disable Fake-Ads Only</button>
        <button id="nk-ov-cookie-min" class="nk-btn">Cookies: MINIMUM</button>
        <button id="nk-ov-cookie-full" class="nk-btn">Cookies: FULL</button>
      </div>
      <div id="nk-ov-list"></div>
    `;
    root.appendChild(ovCard);

    const renderOverrides = () => {
      const list = ovCard.querySelector('#nk-ov-list');
      list.innerHTML = '';
      const entries = Object.entries(cfg.site_overrides || {});
      if (entries.length === 0) {
        const empty = document.createElement('p');
        empty.textContent = 'No per-site overrides configured yet.';
        list.appendChild(empty);
        return;
      }
      for (const [host, ov] of entries) {
        const row = document.createElement('div');
        row.className = 'nk-row';
        const left = document.createElement('div');
        const hostEl = document.createElement('strong');
        hostEl.textContent = host;
        const badge = document.createElement('span');
        badge.className = ov.compat_mode ? 'nk-pill warn' : 'nk-pill';
        const parts = [];
        if (ov.compat_mode) parts.push('Clean Compat Mode');
        if (ov.fake_ads_enabled === false && !ov.compat_mode) parts.push('Fake-Ads Off');
        if (ov.cookie_consent_mode) parts.push('Cookies: ' + String(ov.cookie_consent_mode).toUpperCase());
        badge.textContent = parts.length ? parts.join(' · ') : 'Custom Surgical Override';
        left.appendChild(hostEl);
        left.appendChild(document.createTextNode(' '));
        left.appendChild(badge);
        row.appendChild(left);
        const del = document.createElement('button');
        del.className = 'nk-btn danger';
        del.textContent = 'Remove';
        del.addEventListener('click', async () => {
          delete cfg.site_overrides[host];
          await store.saveConfig(cfg);
          renderOverrides();
        });
        row.appendChild(del);
        list.appendChild(row);
      }
    };

    const addOverride = async (overrideObj) => {
      const input = ovCard.querySelector('#nk-ov-host');
      const host = (input.value || '').trim().toLowerCase();
      if (!host) return;
      cfg.site_overrides = cfg.site_overrides || {};
      cfg.site_overrides[host] = overrideObj;
      await store.saveConfig(cfg);
      input.value = '';
      renderOverrides();
    };

    ovCard.querySelector('#nk-ov-compat').addEventListener('click', () => addOverride({ compat_mode: true }));
    ovCard.querySelector('#nk-ov-nofake').addEventListener('click', () => addOverride({ compat_mode: false, fake_ads_enabled: false }));
    ovCard.querySelector('#nk-ov-cookie-min').addEventListener('click', () => addOverride({ compat_mode: false, cookie_consent_mode: 'minimum' }));
    ovCard.querySelector('#nk-ov-cookie-full').addEventListener('click', () => addOverride({ compat_mode: false, cookie_consent_mode: 'accept_all' }));
    renderOverrides();

    // Custom Adblock Plus / EasyList Filter Rules + Sync-Free JSON Export/Import
    const filterCard = document.createElement('section');
    filterCard.className = 'nk-card';
    filterCard.style.marginTop = '1rem';
    const fh2 = document.createElement('h2');
    fh2.textContent = 'Custom Filter Rules (EasyList / ABP Syntax) & Sync-Free Backup';
    const fp = document.createElement('p');
    fp.textContent = 'One rule per line: ||tracker.example^, ||thirdparty.example^$third-party, or @@||allow.example^ for exceptions.';
    const ta = document.createElement('textarea');
    ta.className = 'nk-input';
    ta.rows = 5;
    ta.style.width = '100%';
    ta.style.fontFamily = 'monospace';
    ta.placeholder = '! Example custom rules\n||annoying-tracker.example^\n@@||trusted-partner.example^';
    ta.value = Array.isArray(cfg.custom_filter_rules) ? cfg.custom_filter_rules.join('\n') : '';

    const btnBar = document.createElement('div');
    btnBar.style.display = 'flex';
    btnBar.style.gap = '0.5rem';
    btnBar.style.flexWrap = 'wrap';
    btnBar.style.marginTop = '0.75rem';

    const saveRulesBtn = document.createElement('button');
    saveRulesBtn.className = 'nk-btn primary';
    saveRulesBtn.textContent = 'Save Custom Rules';
    const statusMsg = document.createElement('span');
    statusMsg.style.color = 'var(--muted)';
    statusMsg.style.fontSize = '0.84rem';
    statusMsg.style.alignSelf = 'center';

    saveRulesBtn.addEventListener('click', async () => {
      cfg.custom_filter_rules = ta.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      await store.saveConfig(cfg);
      statusMsg.textContent = `Saved ${cfg.custom_filter_rules.length} custom rule line(s).`;
    });

    const exportBtn = document.createElement('button');
    exportBtn.className = 'nk-btn';
    exportBtn.textContent = 'Export Config JSON';
    exportBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nulkast-browser-config.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusMsg.textContent = 'Exported nulkast-browser-config.json (zero cloud sync).';
    });

    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = 'application/json,.json';
    importInput.style.display = 'none';
    importInput.addEventListener('change', async () => {
      const file = importInput.files && importInput.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON object');
        Object.assign(cfg, parsed);
        await store.saveConfig(cfg);
        root.innerHTML = '';
        await configView.render(root, { store });
      } catch (err) {
        statusMsg.textContent = 'Import failed: ' + String(err && err.message ? err.message : err);
      }
    });

    const importBtn = document.createElement('button');
    importBtn.className = 'nk-btn';
    importBtn.textContent = 'Import Config JSON';
    importBtn.addEventListener('click', () => importInput.click());

    btnBar.appendChild(saveRulesBtn);
    btnBar.appendChild(exportBtn);
    btnBar.appendChild(importBtn);
    btnBar.appendChild(importInput);
    btnBar.appendChild(statusMsg);

    filterCard.appendChild(fh2);
    filterCard.appendChild(fp);
    filterCard.appendChild(ta);
    filterCard.appendChild(btnBar);
    root.appendChild(filterCard);
  }
};
