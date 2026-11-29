const MODULE_TOGGLES = [
  { key: 'shield_enabled', label: '1. Ad & Tracker Shield', desc: 'Block programmatic ad exchanges, third-party trackers, and session-replay scripts.' },
  { key: 'strip_tracking_params', label: '   Strip Tracking URL Params (53+)', desc: 'Remove fbclid, gclid, utm_*, si, and attribution IDs before navigation.' },
  { key: 'unwrap_tracking_redirects', label: '   Unwrap Bounce-Tracking Redirects', desc: 'Bypass l.facebook.com, google.com/url, and out.reddit.com click-wrappers directly to the clean destination.' },
  { key: 'block_beacons_and_pings', label: '   Block Invisible Beacons & Pings', desc: 'Drop navigator.sendBeacon() and <a ping> background exit trackers.' },
  { key: 'fake_ads_enabled', label: '2. Fake-Ad & Anti-Adblock Engine', desc: 'Master switch for synthetic 200 OK surrogates and anti-adblock deflection.' },
  { key: 'fake_fetch_canaries', label: '   Fake fetch()/XHR Ad Canaries', desc: 'Resolve ad-network probe requests locally with 200 OK (0 bytes sent).' },
  { key: 'spoof_bait_elements', label: '   Spoof Bait <div> Geometry', desc: 'Report non-zero offsetHeight on hidden ad-bait traps while painting nothing.' },
  { key: 'kill_adblock_overlays', label: '   Kill Adblock Overlays & Scroll Locks', desc: 'Strip blocking modals and unlock overflow:hidden / blur traps.' },
  { key: 'leak_guard_enabled', label: '3. Leak & Fingerprint Guard', desc: 'Master switch for WebRTC local-IP blocking, Client Hints hygiene, and Canvas/WebGL noise.' },
  { key: 'block_webrtc_local_ip', label: '   Block WebRTC Local LAN IP Leak', desc: 'Prevent sites from discovering private LAN IPs through WebRTC ICE candidates.' },
  { key: 'fingerprint_noise_enabled', label: '   Fingerprint Detection & Guard', desc: 'Detect and log Canvas/WebGL/Audio fingerprinting probes.' },
  { key: 'farble_per_site_seed', label: '   Deterministic Per-Site Farbling (Blend In)', desc: 'Fuzzes fingerprints consistently per site so spoofer checks pass while cross-site hashes never match.' },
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
    card.innerHTML = '<h2>Global Modular Switches</h2><p>Changes save immediately to your local browser profile.</p>';

    for (const item of MODULE_TOGGLES) {
      const row = document.createElement('div');
      row.className = 'nk-row';

      const info = document.createElement('div');
      info.innerHTML = `<strong>${item.label}</strong><br><span style="color:var(--muted);font-size:0.84rem;">${item.desc}</span>`;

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
    root.appendChild(card);

    const ovCard = document.createElement('section');
    ovCard.className = 'nk-card';
    ovCard.style.marginTop = '1rem';
    ovCard.innerHTML = `
      <h2>Per-Site Compatibility Overrides</h2>
      <p>If a banking site or fragile portal breaks, add its domain below for 1-click Clean Compatibility Mode or disable Fake-Ads just for that site.</p>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.85rem;">
        <input id="nk-ov-host" class="nk-input" placeholder="e.g. bank.example.com" />
        <button id="nk-ov-compat" class="nk-btn primary">Add Clean Compat Mode</button>
        <button id="nk-ov-nofake" class="nk-btn">Disable Fake-Ads Only</button>
      </div>
      <div id="nk-ov-list"></div>
    `;
    root.appendChild(ovCard);

    const renderOverrides = () => {
      const list = ovCard.querySelector('#nk-ov-list');
      list.innerHTML = '';
      const entries = Object.entries(cfg.site_overrides || {});
      if (entries.length === 0) {
        list.innerHTML = '<p>No per-site overrides configured yet.</p>';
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
        badge.textContent = ov.compat_mode ? 'Clean Compat Mode (All Off)' : 'Custom Surgical Override';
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
    renderOverrides();
  }
};
