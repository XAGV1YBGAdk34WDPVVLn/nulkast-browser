---
name: nulkast-browser-chromium-patches-and-hardening
description: >-
  Use when modifying Chromium/Cromite GN build arguments, minimal C++ FFI patches, chrome://nulkast
  single-host WebUI wiring, Windows 11/Linux/Android hardening policies, RAM/CPU optimization flags,
  Google Vault web-login preservation, or upstream Cromite security rebases.
---

# NulKast Browser — Chromium/Cromite Patching, Hardening & Performance

## 1. Security-First Patch Discipline
- **Upstream Base:** Track signed **Cromite** (`uazo/cromite`) security tags in `chromium/upstream.json` for Windows 11 (`x64`), Linux (`x64`), and Android (`arm64-v8a`).
- **Zero Unsafe C++ Surface:** Never modify V8, Blink memory internals, Skia, WebGPU, or Chromium Sandbox boundaries. Keep our overlay to a minimal ~5-patch footprint:
  1. `0001-nulkast-ffi-gn-wiring.patch` (links `libnulkast_ffi`)
  2. `0002-nulkast-urlloader-surrogate-hook.patch` (synthetic `200 OK` network surrogates & URL param scrubbing)
  3. `0003-nulkast-document-start-injector.patch` (privileged scriptlet & leak-radar injection)
  4. `0004-nulkast-webui-hub.patch` (registers single host `chrome://nulkast` -> `/`, `/config`, `/analytics`, `/surrogates`, extensible views)
  5. `0005-nulkast-branding-and-bloat-strip.patch` (strips remaining telemetry/AI/Sync defaults)

## 2. 7-Layer "Onion" Defense-in-Depth & Google Vault Invariants
- **Blend In, Don't Stand Out:** Avoid naive total API blocking or non-deterministic random noise (which trackers detect by calling APIs twice). Layer defenses:
  1. **Network & Protocol Hygiene:** 53+ tracking URL param stripping + bounce-redirect unwrapping (`l.facebook.com`, `google.com/url`, `out.reddit.com`) + Referer/Client-Hints hygiene.
  2. **Synthetic `200 OK` Surrogates:** Local mocks (`0` bytes sent) so sites never see `ERR_BLOCKED_BY_CLIENT`.
  3. **Deterministic Per-Site Seeded Farbling:** Consistent per-site/per-session noise so repeat calls on Site A match while Site A vs Site B hashes never correlate.
  4. **Crowd Hardware Bucketing & Timer Coarsening:** Bucket `hardwareConcurrency=8`, `deviceMemory=8`, normalize `getBattery()`, quantize `performance.now()` to `0.1ms`.
  5. **DOM & Anti-Adblock Camouflage:** Bait `<div>` `offsetHeight` spoofing + modal/scroll-lock removal.
  6. **State Partitioning & Google Vault:** Keep standard web cookies for `accounts.google.com`, `mail.google.com`, `drive.google.com`, `photos.google.com`, `docs.google.com`, and `youtube.com` seamlessly signed in with **zero Chrome Sync and zero Google Play Services** while partitioning third-party sites.
  7. **Process, Leak & RAM Containment:** WebRTC `disable_non_proxied_udp`/relay, `sendBeacon`/ping kill, no prefetch/prerender, aggressive idle tab freezing.

## 3. Single-Host `chrome://nulkast` Extensibility
- **Single-Host `chrome://nulkast` Extensibility & Native SQLite Bridge:**
  - New internal views MUST be added under `webui/views/` and registered in `webui/views/registry.js` — `nulkast-cli` dynamically parses `registry.js` to bundle `nulkast-hub.html` (with strict CSP meta tag), requiring zero Chromium C++ router changes.
  - `nulkast_ui.cc` registers `NulKastMessageHandler` (`nulkastGetConfig`, `nulkastSetConfig`, `nulkastGetSummary`, `nulkastClearEvents`) directly over `chrome.send` / `cr.webUIResponse` backed by the embedded Rust SQLite WAL store (`NulKastProfile.db`).
  - `patch_cromite_defaults.py` wires `NulKastURLLoaderThrottle` into `ChromeContentBrowserClient::CreateURLLoaderThrottles`; `nulkast_url_throttle.cc` uses `blink::mojom::ResourceType` directly and calls `EvaluateRequestFast` (`nk_evaluate_request_fast`).
  - `build_chromium.sh` exports all `nk_*` symbols via `llvm-objcopy --wildcard --keep-global-symbol='nk_*'` while localizing Rust `std` symbols for Android `arm64-v8a` BTI/link hygiene.
  - **Signed Cromite MV3 Live Telemetry & New Tab Bridge (`webui/`):** `webui/manifest.json` overrides `newtab` -> `index.html`, loads compiled `dnr-rules.json` (with `onRuleMatchedDebug` in `background.js`), injects `nulkast-shield.user.js` (MAIN world) + `bridge.js` (ISOLATED world) at `document_start`, and streams live network + in-page events into `chrome.storage.local` (`chromium-mv3-extension` transport) so **Threat Radar** and **X-Ray Analytics** update automatically on Windows 11 and Linux.
  - Installers (`packaging/linux/install-nulkast-browser.sh`, `packaging/windows/install-nulkast-browser.ps1`) verify SHA-256 release digests when published by upstream Cromite and stage `webui/nulkast-hub.html` + `--load-extension`.
- **Zero-CORS `file://` Fallback Rule:** Unmodified signed Cromite builds cannot resolve custom `chrome://nulkast` URLs (returns `ERR_INVALID_URL`), and Chromium blocks ES module `import` statements over `file://`. Therefore `nulkast-cli package-all` MUST also emit a single-file, zero-CORS `webui/nulkast-hub.html` (inlined CSS + JS) for signed Cromite launches on Windows 11, Linux, and Android.
- **Windows LPAC Network Service Sandbox ACL Rule:** Portable Chromium/Cromite binaries staged onto NTFS (especially from WSL2/Docker) MUST have `ALL APPLICATION PACKAGES` (`*S-1-15-2-1:(OI)(CI)RX`) granted via `icacls.exe` — otherwise Chromium's LPAC Network Service crashes (`network_service_failed_launch_major_version` in `Local State`) and every lookup fails with `ERR_NAME_NOT_RESOLVED`.
- **Cromite Hardcoded DoH (`doh.opendns.com`) Trap:** Cromite defaults to strict `secure_dns_mode=2` (`https://doh.opendns.com/dns-query{?dns}` with no fallback). On networks/firewalls that block third-party DoH endpoints (like `NulKast-FW`), EVERY site fails with `ERR_NAME_NOT_RESOLVED`. Always pre-seed `profile/Local State` with `{"dns_over_https":{"mode":"off","templates":""}}` (and `"DnsOverHttpsMode": "off"` in managed policy) so the browser cleanly uses system/LAN DNS (and users can still toggle Secure DNS back on in Settings anytime).

## 4. Phase 3 Chromium 153 Android `arm64-v8a` Build Invariants
- **No `TARGET` Env Var:** Never export `TARGET` into `autoninja` — Chromium's internal Rust `bindgen` fails if `TARGET` is set in the environment. Use `NK_TARGET` and run `env -u TARGET autoninja`.
- **Rust `libnulkast_ffi.a` Link Hygiene:** Chromium 153 links its own Rust `libstd_std.rlib` and enforces `-Wl,-z,force-bti` on `aarch64-linux-android`. Always:
  1. Keep `crates/nulkast-ffi` `crate-type = ["staticlib", "rlib"]` (no `cdylib`).
  2. Compile with Chromium's bundled Clang + NDK sysroot (`--target=aarch64-linux-android29`) and `RUSTFLAGS="-C panic=abort"`.
  3. Merge via `ld.lld -r -z force-bti --whole-archive` (stamps `GNU_PROPERTY_AARCH64_FEATURE_1_BTI`) and localize all internal symbols via `llvm-objcopy --keep-global-symbol=nk_evaluate_request --keep-global-symbol=nk_default_config_json --keep-global-symbol=nk_free_string` so zero Rust `std` symbols (`rust_eh_personality`, etc.) collide with Chromium's `libstd_std.rlib`.
- **C++23 & Chromium 153 APIs:** Embedded raw string delimiters must be <= 16 chars (`NK_HUB_EOF`); `GURL::host()` returns `std::string_view`; `base::JSONReader::ReadDict` requires `base::JSON_PARSE_CHROMIUM_EXTENSIONS`.
- **Upstream `safe_browsing_mode = 0` & `enable_widevine = false` Guards:** Maintained idempotently in `chromium/scripts/patch_cromite_defaults.py` plus guarded no-op stubs in `chromium/src_overlay/chrome/browser/nulkast/nulkast_sb_stubs.cc` (`#if !BUILDFLAG(SAFE_BROWSING_AVAILABLE)`).
- **15 GiB WSL2 RAM Budget:** Run with `NINJA_JOBS=4` (`SKIP_SYNC=1` for incremental resumes) — compiles and links `libchrome.so` cleanly inside `15 GiB RAM + 4 GiB swap` without OOM.
