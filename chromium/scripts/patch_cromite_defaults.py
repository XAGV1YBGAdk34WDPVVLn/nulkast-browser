#!/usr/bin/env python3
"""
NulKast Browser — Phase 3 Cromite Patchset Sanitizer & NulKast Overlay Applicator

1. Filters out Cromite patches that hardcode Strict DoH (`doh.opendns.com`), which breaks
   DNS resolution on networks/firewalls that block third-party DoH endpoints.
2. Enforces `prefs::kDnsOverHttpsMode = "off"` (system/LAN/VPN DNS by default) and applies
   NulKast Browser's thin C++ FFI bridge (`//chrome/browser/nulkast`) + `chrome://nulkast` Hub.
"""

import argparse
import pathlib
import shutil
import sys

BLOCKED_CROMITE_PATCH_PATTERNS = (
    "doh",
    "opendns",
    "dns-over-https",
    "secure-dns",
)


def sanitize_patch_list(cromite_patch_dir: pathlib.Path, out_list: pathlib.Path) -> tuple[int, int]:
    kept = []
    skipped = []
    for p in sorted(cromite_patch_dir.rglob("*.patch")):
        name_lower = p.name.lower()
        body_lower = p.read_text(encoding="utf-8", errors="ignore").lower()
        if any(pat in name_lower for pat in BLOCKED_CROMITE_PATCH_PATTERNS) or "doh.opendns.com" in body_lower:
            skipped.append(p.name)
        else:
            kept.append(str(p))

    out_list.parent.mkdir(parents=True, exist_ok=True)
    out_list.write_text("\n".join(kept) + ("\n" if kept else ""), encoding="utf-8")
    print(f"[ok] Cromite patchset sanitized: {len(kept)} kept, {len(skipped)} skipped (removed hardcoded DoH/opendns traps)")
    for s in skipped:
        print(f"     [skip] {s}")
    return len(kept), len(skipped)


def stage_nulkast_overlay(repo_root: pathlib.Path, chromium_src: pathlib.Path) -> None:
    src_overlay = repo_root / "chromium" / "src_overlay"
    if src_overlay.exists():
        shutil.copytree(src_overlay, chromium_src, dirs_exist_ok=True)
        print(f"[ok] Staged NulKast C++ bridge & chrome://nulkast WebUI into {chromium_src}")

    ffi_dst_inc = chromium_src / "third_party" / "nulkast" / "include"
    ffi_dst_lib = chromium_src / "third_party" / "nulkast" / "lib"
    ffi_dst_inc.mkdir(parents=True, exist_ok=True)
    ffi_dst_lib.mkdir(parents=True, exist_ok=True)

    header = repo_root / "dist" / "ffi" / "nulkast_core.h"
    static_lib = repo_root / "dist" / "ffi" / "libnulkast_ffi.a"
    if header.exists():
        shutil.copy2(header, ffi_dst_inc / "nulkast_core.h")
    if static_lib.exists():
        shutil.copy2(static_lib, ffi_dst_lib / "libnulkast_ffi.a")

    # Enforce safe DNS default in Chromium's stub_resolver_config_reader.cc if present
    stub_cc = chromium_src / "chrome" / "browser" / "net" / "stub_resolver_config_reader.cc"
    if stub_cc.exists():
        text = stub_cc.read_text(encoding="utf-8", errors="ignore")
        if "doh.opendns.com" in text:
            text = text.replace("https://doh.opendns.com/dns-query{?dns}", "")
            stub_cc.write_text(text, encoding="utf-8")
            print("[ok] Neutralized hardcoded doh.opendns.com inside stub_resolver_config_reader.cc")


def main() -> int:
    parser = argparse.ArgumentParser(description="Sanitize Cromite patchset and apply NulKast overlay")
    parser.add_argument("--cromite-patches", type=pathlib.Path, help="Path to cloned Cromite build/patches dir")
    parser.add_argument("--out-list", type=pathlib.Path, default=pathlib.Path("dist/chromium/filtered_patches.txt"))
    parser.add_argument("--chromium-src", type=pathlib.Path, help="Path to Chromium src/ checkout")
    args = parser.parse_args()

    repo_root = pathlib.Path(__file__).resolve().parents[2]
    if args.cromite_patches and args.cromite_patches.exists():
        sanitize_patch_list(args.cromite_patches, args.out_list)
    if args.chromium_src and args.chromium_src.exists():
        stage_nulkast_overlay(repo_root, args.chromium_src)
    return 0


if __name__ == "__main__":
    sys.exit(main())
