---
name: nulkast-browser-rust-core-and-ffi
description: >-
  Use when designing, modifying, or auditing the memory-safe Rust core (crates/nulkast-core), C FFI
  bridge (crates/nulkast-ffi + cbindgen), CLI compiler (crates/nulkast-cli), embedded profile SQLite
  WAL store, or Dockerized build factory inside nulkast-browser.
---

# NulKast Browser — Rust Core, C FFI & Profile Store

## 1. Core Security & Architecture Invariants
- **Strict Memory Safety:** `crates/nulkast-core` MUST carry `#![forbid(unsafe_code)]`. All URL parsing, rule matching, surrogate synthesis, and analytics explanation run in safe Rust.
- **Minimal FFI Surface & Fast-Path Caching:** Only `crates/nulkast-ffi` contains `unsafe` `extern "C"` glue, strictly validated for null pointers, valid UTF-8, and explicit free functions (`nk_free_string`), with `cbindgen.toml` generating `dist/ffi/nulkast_core.h`. Use `nk_evaluate_request_fast` (returns `NULL` on `Allow`, zero JSON allocation) + `RwLock<Arc<ModuleConfig>>` cache (`nk_set_config_json` / `nk_get_config_json`) + `nk_load_filter_list` + embedded SQLite profile bridge (`nk_profile_open`, `nk_profile_save_config_json`, `nk_profile_record_event`, `nk_profile_summary_json`, `nk_profile_clear_events`).
- **100% Self-Contained Browser Profile:** End users NEVER run Docker or a localhost HTTP daemon. Config and X-Ray analytics persist inside the user's own browser profile (SQLite WAL `PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;` with batched O(log N) primary-key `OFFSET` ring-buffer pruning and `EventCategory::CookieConsentHandled`).
- **Host-Scoped Params & Dynamic Filter Lists:** `shield.rs` separates safe global `TRACKING_QUERY_PARAMS` from `HOST_SCOPED_TRACKING_PARAMS` (`si`/`pp`/`feature` on YouTube, `ved`/`ei`/`oq`/`gs_lcrp`/`sca_esv`/`sxsrf` on Google, `spm` on AliExpress/Alibaba) and supports dynamic ABP/EasyList rules (`||domain^`, `||domain^$third-party`, `@@||allow^`).
- **Repeatable Token-Minimizing Foundation:** Always start with `python3 scripts/nk_dev.py status` and verify with `python3 scripts/nk_dev.py qa` (compact single-command Docker QA + PII audit) instead of verbose shell chains.
- **Zero-Bloat Dependencies:** Keep `Cargo.toml` lean (`serde`, `serde_json`, `rusqlite` bundled). Never pull heavy web frameworks or Node/npm runtime dependencies into end-user binaries.
- **100% Dockerized Build Factory:** All `cargo build`, `cargo test`, `cbindgen`, and packaging commands run inside the Docker container (`make build`, `make ffi`, `make test`, `make qa`). Base image MUST stay on `rust:1-bookworm` (Rust >= 1.85) to support transitive `edition2024` crates (e.g., `getrandom >= 0.4`).

## 2. Self-Learning Update Protocol
Whenever a Rust FFI signature changes, a new module toggle is added to `config.rs`, or a SQLite schema migration is introduced:
1. Update `crates/nulkast-core` and regenerate `dist/ffi/nulkast_core.h` via `make ffi`.
2. Add unit tests covering both default and per-site override behavior.
3. Document any new FFI contract or invariant in this skill file and run `make audit`.
