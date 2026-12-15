---
name: nulkast-browser-qa-and-adversarial-lab
description: >-
  Use when running, extending, or debugging NulKast Browser's 100% Dockerized QA pipeline: Rust unit
  & FFI tests, adversarial anti-adblock & leak-radar tests, Windows 11/Linux/Android packaging checks,
  and public-repo PII hygiene audits.
---

# NulKast Browser — Dockerized QA & Adversarial Test Lab

## 1. Mandatory Pre-Flight QA Gates (`python3 scripts/nk_dev.py qa` / `make qa`)
Use the compact token-minimizing runner `python3 scripts/nk_dev.py {status,qa,test,lab,check-url,pii-audit,audit-skills}` for all routine checks. All compilation and tests run inside Docker (`docker compose run --rm builder`) with zero host toolchains:
1. **Rust Safety, Lint & Build (`make clippy && make build`):** Compiles workspace with `#![forbid(unsafe_code)]` enforced on `nulkast-core` and `-D warnings`.
2. **C FFI Contract (`make ffi`):** Regenerates `dist/ffi/nulkast_core.h` and `libnulkast_ffi.a` (covering cached config, `nk_evaluate_request_fast`, filter-list loader, and `nk_profile_*` SQLite bridge).
3. **Unit & SQLite WAL Tests (`make test`):** Validates 5-module config, parent-domain override precedence, host-scoped URL scrubbing, EasyList/ABP filter rules, 10 surrogates (non-document + no query spoofing), CLI dynamic view bundler, and SQLite WAL X-Ray analytics (`CookieConsentHandled` + batched pruning).
4. **Adversarial Anti-Adblock & Leak Lab (`make lab-test`):** Compiles `dist/standalone/nulkast-shield.user.js` and verifies:
   - `fetch()` & `XMLHttpRequest` ad-canary faking (`200 OK`, 0 outbound calls)
   - `adsbygoogle` / `ima3` / `googletag` / `admiral` / `BlockAdBlock` stubbing
   - Bait `<div class="adsbox">` `offsetHeight` / `clientHeight` / `getBoundingClientRect` / `getComputedStyle` spoofing
   - Class-matched & obfuscated Admiral fixed overlay + `overflow: hidden` scroll-lock removal
   - Auto Cookie-Consent (`reject_all` + GPC, per-site `accept_all`)
   - Canvas / WebGL / AudioContext / ClientRects / WebRTC / `sendBeacon` leak radar & deterministic farbling
   - Parent-domain Clean Compat Mode bypass & Google Vault (`drive.google.com`) fingerprint-noise relaxation
5. **Cross-Platform Packaging & Phase 3 Dry-Run (`make package-standalone && make phase3-dry-run`):** Stages distributable bundles for Windows 11, Linux, and Android and validates Chromium header/GN generation.
6. **Public Repo PII Gate (`python3 scripts/nk_dev.py pii-audit`):** Scans all `git ls-files` for personal usernames, local home paths, private LAN IPs, or tokens.
7. **Android Hardware-in-the-Loop Harness (`tests/android/test_android_browser.py` / `make test-android`):** Verifies live USB-connected Android installs via ADB (package present, NulKast assets staged, `doh.opendns.com` reachability trap check, live render check, and PSS RAM telemetry).
