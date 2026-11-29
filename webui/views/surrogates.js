const BUILTIN_SURROGATES = [
  { id: 'adsbygoogle', label: 'Google AdSense (adsbygoogle.js)', match: 'googlesyndication.com/pagead/js/adsbygoogle.js', why: 'Fools AdSense load checks with a zero-network local stub.' },
  { id: 'googletag_gpt', label: 'Google Publisher Tags (gpt.js)', match: 'securepubads.g.doubleclick.net/tag/js/gpt.js', why: 'Emits synthetic slotRenderEnded so publisher articles never hang.' },
  { id: 'google_ima3', label: 'Google IMA3 Video Ad SDK (ima3.js)', match: 'imasdk.googleapis.com/js/sdkloader/ima3.js', why: 'Immediately emits ALL_ADS_COMPLETED so video players start without pre-roll ads.' },
  { id: 'google_analytics', label: 'Google Analytics / GTM Stub', match: 'google-analytics.com/analytics.js', why: 'Invokes hitCallback immediately so links never stall while sending zero analytics.' },
  { id: 'fbevents', label: 'Meta Pixel Stub (fbevents.js)', match: 'connect.facebook.net/en_US/fbevents.js', why: 'Prevents fbq() ReferenceErrors while dropping all Meta cross-site telemetry.' },
  { id: 'anti_adblock_defuser', label: 'Anti-Adblock Vendor Defuser', match: 'getadmiral.com / fundingchoicesmessages.google.com', why: 'Disarms Admiral, Funding Choices, and BlockAdBlock traps before modals can appear.' }
];

export const surrogatesView = {
  id: 'surrogates',
  navLabel: 'Surrogate Lab',
  title: 'Fake-Ad Surrogate & Defuser Catalog',
  description: 'Inspect the synthetic 200 OK local scripts that fool anti-adblock walls with zero outbound packets.',

  async render(root) {
    const card = document.createElement('section');
    card.className = 'nk-card';
    card.innerHTML = '<h2>Built-In Synthetic 200 OK Surrogates</h2><p>All surrogates execute locally from browser memory with zero network requests to ad servers.</p>';

    for (const s of BUILTIN_SURROGATES) {
      const row = document.createElement('div');
      row.className = 'nk-row';
      row.innerHTML = `
        <div>
          <strong>${s.label}</strong> <span class="nk-pill">${s.id}</span><br>
          <span style="color:var(--muted);font-size:0.84rem;">Matches: <code>${s.match}</code></span><br>
          <span style="color:var(--muted);font-size:0.84rem;">${s.why}</span>
        </div>
        <span class="nk-pill ok">0 bytes sent</span>
      `;
      card.appendChild(row);
    }
    root.appendChild(card);
  }
};
