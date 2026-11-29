---
name: nulkast-browser-anti-adblock-and-surrogates
description: >-
  Use when designing, debugging, or expanding NulKast Browser's toggleable Fake-Ad Surrogate Engine,
  fetch/XHR canary fakers, bait-div dimension spoofers, scroll-lock/overlay killers, or plain-English
  X-Ray analytics explanations for anti-adblock walls.
---

# NulKast Browser — Anti-Adblock, Fake-Ad Surrogates & X-Ray Explainer

## 1. 5-Layer Anti-Adblock Defeat Architecture
1. **Network Ad & Tracker Blocking:** Blocks programmatic RTB exchanges, tracking pixels, session-replay recorders, and anti-adblock vendor domains (`getadmiral.com`, `fundingchoicesmessages.google.com`, `blockthrough.com`, `pagefair.com`, `adrecover.com`).
2. **Synthetic `200 OK` Surrogates (0 Bytes Sent):** Local inert mocks for `adsbygoogle.js`, `ima3.js` (IMA3 video SDK), `gpt.js` (Google Publisher Tags), `prebid.js`, `google_analytics.js` (`hitCallback`), `fbevents.js`, and `anti_adblock_noop.js` (`window.admiral`, `window.googlefc`, `BlockAdBlock`).
3. **`fetch()` / `XMLHttpRequest` Canary Faking:** At `document-start`, intercepts canary probes to known ad-network URLs and resolves synthetic `200 OK` opaque responses with zero outbound packets.
4. **Bait Element & Layout Spoofing:** Neutralizes bait `<div class="adsbox pub_300x250">` traps by defusing detector globals/timers and spoofing non-zero `offsetHeight`/`clientHeight` when inspected by anti-adblock scripts while keeping visual paint hidden.
5. **Overlay, Scroll-Lock & Blur Killer:** Removes injected anti-adblock modals and restores `overflow` / `filter` on `<html>` and `<body>`.

## 2. Mandatory Toggle & Compatibility Rules
- Every anti-adblock & fake-ad capability MUST obey both global config and per-site overrides (`chrome://nulkast/config`).
- When a user toggles Fake-Ad or Shield **OFF** for a domain, zero hooks or surrogates execute on that origin.
- Every interception emits a structured local X-Ray event containing **what** the site attempted, **how** NulKast responded, and **why** the site used that technique (plain English).

## 3. Self-Learning Catalog (Grows With Real-World Testing)
Whenever a real website triggers *"Turn off your ad blocker"* or breaks under a surrogate:
1. Capture the exact detection vector (script URL, canary `fetch`, bait selector, or global check).
2. Add the minimal surgical surrogate/defuser or per-site compatibility rule to `crates/nulkast-core/src/surrogates.rs`.
3. Add a deterministic reproduction test in `tests/adversarial/run_adversarial_tests.mjs` and verify with `make lab-test`.
4. Record the vendor pattern and fix here.
