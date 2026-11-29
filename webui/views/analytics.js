export const analyticsView = {
  id: 'analytics',
  navLabel: 'X-Ray Analytics',
  title: 'Site X-Ray Analytics (What, How & Why)',
  description: 'Plain-English inspector showing what sites tried to track, fake-ad traps defeated, and data leaks stopped.',

  async render(root, { store }) {
    const events = await store.loadEvents();

    const header = document.createElement('section');
    header.className = 'nk-card';
    header.style.marginBottom = '1rem';
    header.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem;">
        <div>
          <h2 style="margin-bottom:0.2rem;">Local X-Ray Event Feed</h2>
          <p style="margin:0;">100% stored in your browser profile — never leaves your device.</p>
        </div>
        <button id="nk-clear-events" class="nk-btn danger">Clear Local History</button>
      </div>
    `;
    header.querySelector('#nk-clear-events').addEventListener('click', async () => {
      await store.clearEvents();
      root.innerHTML = '';
      await analyticsView.render(root, { store });
    });
    root.appendChild(header);

    const feed = document.createElement('section');
    if (events.length === 0) {
      feed.className = 'nk-card';
      feed.innerHTML = '<p>No intercepted events recorded yet. Browse a site with NulKast Shield enabled to see live plain-English explanations of trackers, anti-adblock probes, and fingerprint attempts.</p>';
      root.appendChild(feed);
      return;
    }

    for (const ev of events) {
      const card = document.createElement('div');
      card.className = 'nk-event';
      const ts = new Date(ev.ts_ms || Date.now()).toLocaleTimeString();
      card.innerHTML = `
        <div class="nk-event-meta">
          <span><strong>${ev.page_host || 'unknown-site'}</strong> · <span class="nk-pill ok">${ev.category}</span></span>
          <span>${ts}</span>
        </div>
        <div class="nk-event-line"><strong>What the site tried:</strong> ${ev.what}</div>
        <div class="nk-event-line"><strong>How NulKast handled it:</strong> ${ev.how}</div>
        <div class="nk-event-line"><strong>Why sites do this:</strong> ${ev.why}</div>
      `;
      feed.appendChild(card);
    }
    root.appendChild(feed);
  }
};
