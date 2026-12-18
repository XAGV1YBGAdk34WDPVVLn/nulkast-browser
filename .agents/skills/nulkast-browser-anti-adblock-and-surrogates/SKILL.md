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
2. **Synthetic `200 OK` Surrogates (0 Bytes Sent):** 10 built-in local inert mocks (`adsbygoogle.js`, `ima3.js`, `gpt.js`, `prebid.js`, `amazon_apstag`, `taboola_outbrain`, `scorecard_research`, `google_analytics.js`, `fbevents.js`, `anti_adblock_defuser`). Matching MUST use strict host-boundary + path-prefix checks and MUST reject `document`/`main_frame`/`sub_frame` navigations (never raw query-string substring matching).
3. **`fetch()` & `XMLHttpRequest` Canary Faking:** At `document-start`, intercepts both `window.fetch` and `XMLHttpRequest.prototype.{open,send}` canary probes to known ad-network URLs and resolves synthetic `200 OK` responses with zero outbound packets.
4. **Bait Element & Layout Spoofing:** Neutralizes bait `<div class="adsbox pub_300x250">` traps by spoofing `offsetHeight`, `clientHeight`, `getBoundingClientRect()`, and `getComputedStyle()` while keeping visual paint hidden.
5. **Overlay, Scroll-Lock & Cookie-Consent Killer:** Removes class-matched and obfuscated Admiral fixed overlays (checking `textContent` before `getComputedStyle` to avoid forced layout reflows), auto-handles GDPR/CCPA cookie popups (`reject_all` / `minimum` / `accept_all` / `off`) with auto-disconnecting `MutationObserver`, and exposes `window.__NULKAST_RUNTIME__.toggleCompatMode()` / `setCookieMode()` for 1-click breakage rescue.
6. **Consistent Farbling & Policy Parity:** `compiler.rs` UserScript MUST walk parent domains, relax fingerprint farbling on `GOOGLE_VAULT_DOMAINS`, and apply deterministic per-site farbling across Canvas, WebGL, AudioContext (`AudioBuffer.getChannelData`), and `Element.getClientRects`.
7. **Repeatable Verification:** Always verify surrogate/defuser changes via `python3 scripts/nk_dev.py lab` and `python3 scripts/nk_dev.py check-url <url>`.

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

### Recorded Real-World Fixes
- **Gmail Integrated Google Chat (`mail.google.com` / `chat.google.com`):**
  - *Root causes:* (1) Cromite's default `badblock_lite.txt` hard-blocks `clients4.google.com` and `peoplestack-pa.{clients6,googleapis}.com` (contact/roster resolution) plus `play.google.com/log` (`ERR_BLOCKED_BY_CLIENT`); (2) `nulkast-shield.user.js`'s `sendBeacon` cross-origin check dropped `signaler-pa.clients6.google.com/punctual/multi-watch/channel` (real-time Chat/Mail watch channel); (3) `chat.google.com` was missing from `GOOGLE_VAULT_DOMAINS` and `CookiesAllowedForUrls`.
  - *Zero-leak fix:* Added `chat.google.com` to `GOOGLE_VAULT_DOMAINS` + `CookiesAllowedForUrls`; intercepted `fetch`/`XHR` to `play.google.com/log` with a synthetic `200 OK` Clearcut JSON stub (`{"nextRequestWaitMillis":"-1"}`, 0 bytes leaked) while keeping `sendBeacon` to `play.google.com/log` blocked; allowed `signaler-pa.clients6.google.com` in `sendBeacon` on Google Vault origins only; added domain-scoped ABP exceptions (`@@||clients4.google.com^$domain=mail.google.com|chat.google.com`, `@@||peoplestack-pa.{clients6,googleapis}.com^$domain=mail.google.com|chat.google.com`).
