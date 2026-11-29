export const hubView = {
  id: 'hub',
  navLabel: 'Hub',
  title: 'NulKast Browser Hub',
  description: 'Central landing page for all NulKast configuration, X-Ray analytics, and modular tools.',

  async render(root, { store, navigate, registry }) {
    const cfg = await store.loadConfig();
    const events = await store.loadEvents();
    const fakedCount = events.filter((e) => e.category === 'fake_ad_surrogate' || e.category === 'anti_adblock_defused').length;
    const leaksCount = events.filter((e) => e.category === 'fingerprint_guard' || e.category === 'data_leak_blocked').length;
    const bytesSavedKb = Math.round(events.reduce((acc, e) => acc + (e.est_bytes_saved || 0), 0) / 1024);

    const kpiSection = document.createElement('section');
    kpiSection.className = 'nk-grid';
    kpiSection.style.marginBottom = '1.25rem';
    kpiSection.innerHTML = `
      <div class="nk-card">
        <h3>Protection Status</h3>
        <div class="nk-kpi">${cfg.shield_enabled ? 'ACTIVE' : 'PAUSED'}</div>
        <p>Fake-Ad Engine: <strong>${cfg.fake_ads_enabled ? 'ON' : 'OFF'}</strong> · Google Vault: <strong>${cfg.google_vault_enabled ? 'ON' : 'OFF'}</strong></p>
      </div>
      <div class="nk-card">
        <h3>Anti-Adblock Walls Faked</h3>
        <div class="nk-kpi">${fakedCount}</div>
        <p>Synthetic 200 OK surrogates &amp; bait traps neutralized (0 bytes sent).</p>
      </div>
      <div class="nk-card">
        <h3>Leaks &amp; Fingerprints Caught</h3>
        <div class="nk-kpi">${leaksCount}</div>
        <p>Canvas, WebRTC, and background beacon attempts stopped locally.</p>
      </div>
      <div class="nk-card">
        <h3>Est. Ad Bloat Saved</h3>
        <div class="nk-kpi">${bytesSavedKb} KB</div>
        <p>Idle Tab Freeze: <strong>${cfg.idle_tab_freeze_minutes} min</strong> · Prefetch: <strong>OFF</strong></p>
      </div>
    `;
    root.appendChild(kpiSection);

    const heading = document.createElement('h2');
    heading.textContent = 'Installed NulKast Views';
    root.appendChild(heading);

    const cards = document.createElement('section');
    cards.className = 'nk-grid';
    for (const view of registry.filter((v) => v.id !== 'hub')) {
      const card = document.createElement('div');
      card.className = 'nk-card clickable';
      card.innerHTML = `
        <span class="nk-pill">chrome://nulkast/${view.id}</span>
        <h3 style="margin-top:0.6rem;">${view.title}</h3>
        <p>${view.description}</p>
      `;
      card.addEventListener('click', () => navigate(view.id));
      cards.appendChild(card);
    }
    root.appendChild(cards);
  }
};
