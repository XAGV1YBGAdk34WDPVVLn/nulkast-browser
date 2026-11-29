# NulKast Browser

**Modular, zero-bloat, privacy-first Chromium-based browser architecture for Windows 11, Linux, and Android (`arm64-v8a`) — built 100% inside Docker containers.**

NulKast Browser focuses on **removing Chromium bloat**, **stopping silent data & fingerprint leaks**, **defeating *"Turn off your ad blocker"* walls with toggleable synthetic `200 OK` fake-ad surrogates**, and **keeping Google web logins (Gmail, Drive, Photos, Docs, YouTube) working seamlessly without Chrome Sync or Google telemetry**.

---

## Core Design Principles

1. **100% Self-Contained for End Users (Zero Host Lock-In):** End users never run Docker or a localhost server. Configuration (`chrome://nulkast/config`), plain-English X-Ray Analytics (`chrome://nulkast/analytics`), and the Fake-Ad Surrogate Lab (`chrome://nulkast/surrogates`) live directly inside the browser profile.
2. **Security-First Minimal C++ Footprint:** Built on top of signed **Cromite** security releases. All URL scrubbing, tracker matching, fake-ad surrogate synthesis, and analytics live in **memory-safe Rust (`#![forbid(unsafe_code)]`)** bridged via a tiny C FFI header (`dist/ffi/nulkast_core.h`). V8, Blink memory internals, Skia, WebGPU, and Chromium's Sandbox remain untouched.
3. **Single-Host Modular Hub (`chrome://nulkast`):** One internal landing page routes to `/config`, `/analytics`, `/surrogates`, and any future NulKast views dropped into `webui/views/registry.js` — with zero extra Chromium C++ patches.
4. **Everything Is Toggleable (Global + Per-Site):** Every module (including Fake-Ad Surrogates, Bait Spoofing, Fetch Canary Faking, Fingerprint Guard, and Ad/Tracker Shield) can be toggled globally or overridden per-domain with 1-click **Clean Compatibility Mode**.
5. **100% Dockerized Build & QA Factory:** Zero host toolchains required. Every build, FFI header generation, Rust unit test, adversarial anti-adblock test, and cross-platform packaging step runs inside Docker.

---

## The 5 Modular Subsystems

| Module | Capabilities | Per-Site Toggle |
| :--- | :--- | :---: |
| **1. Ad & Tracker Shield** | Programmatic ad exchanges, behavioral trackers, session-replay recorders, 53+ tracking URL params (`fbclid`, `gclid`, `utm_*`, `si`), invisible `sendBeacon`/`ping` killer. | Yes |
| **2. Fake-Ad & Anti-Adblock Engine** | Synthetic `200 OK` surrogates (`adsbygoogle`, `gpt.js`, `ima3.js`, `analytics.js`, `fbevents.js`, `admiral`/`BlockAdBlock`), `fetch()` canary faking (**0 bytes sent**), bait `<div>` `offsetHeight` spoofing, overlay & scroll-lock killer. | Yes |
| **3. Leak & Fingerprint Guard** | WebRTC local LAN IP leak blocking (`disable_non_proxied_udp` / relay), Canvas/WebGL/Audio fingerprint detection & radar, Referer & Client Hints hygiene, Privacy Sandbox/Topics disabled. | Yes |
| **4. Site Profiles & Google Vault** | Single web login works seamlessly across **Gmail, Drive, Photos, Docs, Calendar & YouTube** with zero Chrome Sync and zero Google Play Services, while blocking third-party trackers everywhere else. | Yes |
| **5. Bloat, RAM & CPU Optimizer** | Strips AI/Lens/Shopping/Sync/Background Updater bloat, disables speculative prefetching/prerendering, enforces idle tab freezing (`HighEfficiencyMode`), and blocks autoplay media. | Yes |

---

## Quick Start (100% Dockerized Build & QA)

Requires only **Docker** and **Docker Compose**:

```bash
# 1. Build the reproducible Docker factory image (Rust + cbindgen + Node + Python)
make docker-build

# 2. Run the full deterministic QA suite (Rust build + C FFI + unit tests + adversarial anti-adblock lab + Win11/Linux/Android packaging)
make qa

# 3. Check latest signed upstream Cromite security release
make sync-upstream
```

### Staged Distributable Outputs (`dist/`)
- `dist/windows/` — Windows 11 hardened Cromite provisioner (`install-nulkast-browser.ps1`), Enterprise Policy pack, native filter list, and `DocumentStart` Fake-Ad UserScript.
- `dist/linux/` — Linux x64 hardened provisioner (`install-nulkast-browser.sh`), Enterprise Policy pack, filter list, and UserScript.
- `dist/android/` — Android `arm64-v8a` APK provisioner (`provision-android.sh`), filter list, and UserScript.
- `dist/ffi/` — `nulkast_core.h` (C/C++ header) and `libnulkast_ffi.a` for Chromium thin-hook builds.

---

## License

MIT — provided as-is for privacy research and open-source browser engineering.
