# Minimal Thin-Hook Cromite Patch Overlay (`chromium/patches/`)

To stay current with Chromium security fixes without introducing C++ memory-safety bugs, NulKast Browser keeps its Chromium C++ delta to **5 surgical patches max**. All rule matching, fake-ad surrogate synthesis, and X-Ray analytics logic live in memory-safe Rust (`crates/nulkast-core`, `#![forbid(unsafe_code)]`) linked via `dist/ffi/nulkast_core.h`.

## Planned 5-Patch Delta (Layered on Official Cromite Security Tags)
1. `0001-nulkast-ffi-gn-wiring.patch` — Links prebuilt `libnulkast_ffi.a` and `nulkast_core.h` into Chromium's `chrome/browser` target.
2. `0002-nulkast-urlloader-surrogate-hook.patch` — Calls `nk_evaluate_request()` inside Chromium's network `URLLoader` to return synthetic `200 OK` local surrogates and strip tracking query parameters with 0 outbound packets.
3. `0003-nulkast-document-start-injector.patch` — Injects the active per-site NulKast `DocumentStart` defuser & leak-radar scriptlet into matching frames.
4. `0004-nulkast-webui-hub.patch` — Registers the single internal WebUI host **`chrome://nulkast`** serving `webui/` (Hub -> `/config`, `/analytics`, `/surrogates`, and any future pluggable view in `webui/views/registry.js`).
5. `0005-nulkast-defaults-and-bloat-strip.patch` — Applies zero-sync, zero-prefetch, and RAM-saver defaults, overrides `prefs::kDnsOverHttpsMode` to `"off"` (removing Cromite's hardcoded `doh.opendns.com` lock across Windows 11, Linux & Android), and keeps standard Google web sessions (`accounts.google.com`, Drive, Photos, Gmail, YouTube) intact.

> **Security Rule:** Never patch V8, Blink memory internals, Skia, WebGPU, or Chromium Sandbox boundaries.
