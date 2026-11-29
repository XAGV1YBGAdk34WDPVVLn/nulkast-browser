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

## 2. Google Vault & Bloat-Removal Invariants
- **Keep Google Web Sessions Working:** NEVER strip standard web cookies for `accounts.google.com`, `mail.google.com`, `drive.google.com`, `photos.google.com`, `docs.google.com`, or `youtube.com`. Single web login works seamlessly with **zero Chrome Sync and zero Google Play Services**.
- **Strip Bloat & Leaks:** Disable UMA/UKM metrics, Safe Browsing cloud pings, speculative prefetch/prerender, Privacy Sandbox/Topics/FLEDGE, AI/Lens sidebars, background updaters, WebRTC non-proxied UDP local-IP leaks, and idle tab waste.

## 3. Single-Host `chrome://nulkast` Extensibility
- New internal views MUST be added under `webui/views/` and registered in `webui/views/registry.js` — never add extra Chromium C++ WebUI hosts unless strictly required.
