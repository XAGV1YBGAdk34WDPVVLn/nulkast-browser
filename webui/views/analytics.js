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
      const empty = document.createElement('p');
      empty.textContent = 'No intercepted events recorded yet. Browse a site with NulKast Shield enabled to see live plain-English explanations of trackers, anti-adblock probes, and fingerprint attempts.';
      feed.appendChild(empty);
      root.appendChild(feed);
      return;
    }

    const addLine = (parent, label, value) => {
      const line = document.createElement('div');
      line.className = 'nk-event-line';
      const strong = document.createElement('strong');
      strong.textContent = label;
      line.appendChild(strong);
      line.appendChild(document.createTextNode(' ' + String(value || '')));
      parent.appendChild(line);
    };

    // Strict DOM textContent rendering (100% immune to XSS from hostile site URLs/hostnames)
    for (const ev of events) {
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
    root.appendChild(feed);
  }
};
