---
name: nulkast-browser-qa-and-adversarial-lab
description: >-
  Use when running, extending, or debugging NulKast Browser's 100% Dockerized QA pipeline: Rust unit
  & FFI tests, adversarial anti-adblock & leak-radar tests, Windows 11/Linux/Android packaging checks,
  and public-repo PII hygiene audits.
---

# NulKast Browser — Dockerized QA & Adversarial Test Lab

## 1. Mandatory Pre-Flight QA Gates (`make qa`)
All checks run inside Docker (`docker compose run --rm builder`) with zero host toolchains:
1. **Rust Safety & Build (`make build`):** Compiles workspace with `#![forbid(unsafe_code)]` enforced on `nulkast-core`.
2. **C FFI Contract (`make ffi`):** Regenerates `dist/ffi/nulkast_core.h` and `libnulkast_ffi.a`.
3. **Unit & SQLite WAL Tests (`make test`):** Validates 5-module config, per-site override precedence, 53-param URL scrubbing, surrogate resolution, and plain-English X-Ray analytics persistence.
4. **Adversarial Anti-Adblock & Leak Lab (`make lab-test`):** Compiles `dist/standalone/nulkast-shield.user.js` and executes adversarial tests covering:
   - `fetch()` / `XHR` ad-canary faking (`200 OK`, 0 outbound calls)
   - `adsbygoogle` / `ima3` / `googletag` / `admiral` / `BlockAdBlock` stubbing
   - Bait `<div class="adsbox">` `offsetHeight` spoofing
   - Anti-adblock overlay & `overflow: hidden` scroll-lock removal
   - Canvas / WebGL / Audio / WebRTC / `sendBeacon` leak radar detection
   - Per-site **OFF** toggle clean bypass verification
5. **Cross-Platform Packaging (`make package-standalone`):** Stages distributable bundles for Windows 11, Linux, and Android.
6. **Android Hardware-in-the-Loop Harness (`tests/android/test_android_browser.py` / `make test-android`):** Verifies live USB-connected Android installs via ADB (package present, NulKast assets staged, `doh.opendns.com` reachability trap check, live `https://example.com` UIAutomator render check for `ERR_NAME_NOT_RESOLVED`, and live PSS RAM telemetry).
7. **Public Repo PII Gate:** Ensures zero personal usernames, local home paths, private IPs, or secrets exist in tracked files.
