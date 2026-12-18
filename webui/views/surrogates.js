const BUILTIN_SURROGATES = [
  { id: 'adsbygoogle', label: 'Google AdSense (adsbygoogle.js)', match: 'googlesyndication.com/pagead/js/adsbygoogle.js', tokens: ['adsbygoogle', 'googlesyndication'], why: 'Fools AdSense load checks with a zero-network local stub.' },
  { id: 'googletag_gpt', label: 'Google Publisher Tags (gpt.js)', match: 'securepubads.g.doubleclick.net/tag/js/gpt.js', tokens: ['gpt.js', 'googletag', 'doubleclick.net/tag/js/gpt', 'doubleclick.net/pagead'], why: 'Emits synthetic slotRenderEnded so publisher articles never hang.' },
  { id: 'google_ima3', label: 'Google IMA3 Video Ad SDK (ima3.js)', match: 'imasdk.googleapis.com/js/sdkloader/ima3.js', tokens: ['ima3', 'imasdk.googleapis.com'], why: 'Immediately emits ALL_ADS_COMPLETED so video players start without pre-roll ads.' },
  { id: 'google_analytics', label: 'Google Analytics / GTM Stub', match: 'google-analytics.com/analytics.js', tokens: ['google-analytics.com', 'googletagmanager.com', 'analytics.google.com'], why: 'Invokes hitCallback immediately so links never stall while sending zero analytics.' },
  { id: 'google_clearcut_log', label: 'Google Clearcut Telemetry Stub (play.google.com/log)', match: 'play.google.com/log', tokens: ['play.google.com/log'], why: 'Returns synthetic 200 OK Clearcut JSON locally so Gmail/Chat UI handlers never stall while leaking zero telemetry.' },
  { id: 'fbevents', label: 'Meta Pixel Stub (fbevents.js)', match: 'connect.facebook.net/en_US/fbevents.js', tokens: ['fbevents', 'connect.facebook.net', 'pixel.facebook.com'], why: 'Prevents fbq() ReferenceErrors while dropping all Meta cross-site telemetry.' },
  { id: 'anti_adblock_defuser', label: 'Anti-Adblock Vendor Defuser', match: 'getadmiral.com / fundingchoicesmessages.google.com', tokens: ['admiral', 'fundingchoices', 'blockadblock', 'fuckadblock', 'blockthrough', 'pagefair', 'adrecover', 'detectadblock', 'bait element', 'adblock'], why: 'Disarms Admiral, Funding Choices, and BlockAdBlock traps before modals can appear.' },
  { id: 'prebid_js', label: 'Prebid.js Header Bidding Stub (pbjs)', match: 'cdn.jsdelivr.net/npm/prebid / acdn.adnxs.com/prebid/', tokens: ['prebid', 'pbjs', 'adnxs.com'], why: 'Resolves bidsBackHandler immediately with zero RTB auction traffic.' },
  { id: 'amazon_apstag', label: 'Amazon Publisher Services (apstag.js)', match: 'c.amazon-adsystem.com/aax2/apstag.js', tokens: ['apstag', 'amazon-adsystem.com'], why: 'Completes fetchBids() callbacks locally so news sites render without delay.' },
  { id: 'taboola_outbrain', label: 'Taboola / Outbrain Native-Ad Stub', match: 'cdn.taboola.com/libtrc/ / widgets.outbrain.com/outbrain.js', tokens: ['taboola', 'outbrain'], why: 'Neutralizes clickbait recommendation widgets while keeping page scripts error-free.' },
  { id: 'scorecard_research', label: 'Comscore / ScorecardResearch Stub', match: 'sb.scorecardresearch.com/beacon.js', tokens: ['scorecardresearch', 'comscore'], why: 'Provides inert COMSCORE.beacon() stub with zero audience telemetry.' }
];

function countSurrogateHits(events, surrogate) {
  let count = 0;
  for (const ev of events) {
    const hay = `${ev.what || ''} ${ev.how || ''} ${ev.category || ''}`.toLowerCase();
    if (surrogate.tokens.some((tok) => hay.includes(tok))) {
      count += 1;
    }
  }
  return count;
}

export const surrogatesView = {
  id: 'surrogates',
  navLabel: 'Surrogate Lab',
  title: 'Fake-Ad Surrogate & Defuser Catalog',
  description: 'Inspect the synthetic 200 OK local scripts that fool anti-adblock walls with zero outbound packets.',

  async render(root, { store } = {}) {
    const events = store && typeof store.loadEvents === 'function' ? await store.loadEvents() : [];
    const totalHits = BUILTIN_SURROGATES.reduce((acc, s) => acc + countSurrogateHits(events, s), 0);

    const card = document.createElement('section');
    card.className = 'nk-card';
    const h2 = document.createElement('h2');
    h2.textContent = `Built-In Synthetic 200 OK Surrogates (${BUILTIN_SURROGATES.length})`;
    const p = document.createElement('p');
    p.textContent = `All surrogates execute locally from browser memory with 0 bytes leaked to ad/telemetry servers · ${totalHits} live interception(s) recorded in your profile.`;
    card.appendChild(h2);
    card.appendChild(p);

    for (const s of BUILTIN_SURROGATES) {
      const hits = countSurrogateHits(events, s);
      const row = document.createElement('div');
      row.className = 'nk-row';

      const left = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = s.label;
      const idPill = document.createElement('span');
      idPill.className = 'nk-pill';
      idPill.textContent = s.id;

      const matchLine = document.createElement('span');
      matchLine.style.color = 'var(--muted)';
      matchLine.style.fontSize = '0.84rem';
      matchLine.appendChild(document.createTextNode('Matches: '));
      const code = document.createElement('code');
      code.textContent = s.match;
      matchLine.appendChild(code);

      const whyLine = document.createElement('span');
      whyLine.style.color = 'var(--muted)';
      whyLine.style.fontSize = '0.84rem';
      whyLine.textContent = s.why;

      left.appendChild(strong);
      left.appendChild(document.createTextNode(' '));
      left.appendChild(idPill);
      left.appendChild(document.createElement('br'));
      left.appendChild(matchLine);
      left.appendChild(document.createElement('br'));
      left.appendChild(whyLine);

      const badge = document.createElement('span');
      badge.className = 'nk-pill ok';
      badge.textContent = hits > 0 ? `${hits} hit${hits === 1 ? '' : 's'} · 0 B leaked` : 'Armed · 0 B leaked';

      row.appendChild(left);
      row.appendChild(badge);
      card.appendChild(row);
    }
    root.appendChild(card);
  }
};
