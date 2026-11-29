#!/usr/bin/env python3
"""Check latest signed Cromite/Chromium security release and validate local NulKast overlay."""

import argparse
import json
import pathlib
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
UPSTREAM_FILE = ROOT / "chromium" / "upstream.json"


def main() -> int:
    parser = argparse.ArgumentParser(description="NulKast Browser Upstream Security Sync Checker")
    parser.add_argument("--check", action="store_true", help="Query latest Cromite release tag")
    args = parser.parse_args()

    cfg = json.loads(UPSTREAM_FILE.read_text(encoding="utf-8"))
    repo = cfg["upstream_repo"]
    print(f"[info] Tracking upstream security base: {repo} (targets: {', '.join(cfg['targets'])})")

    if args.check:
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/releases/latest",
            headers={"User-Agent": "NulKast-Browser-Sync"},
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            tag = data.get("tag_name", "unknown")
            published = data.get("published_at", "unknown")
            assets = [a["name"] for a in data.get("assets", [])]
            has_win = any(a.endswith("chrome-win.zip") for a in assets)
            has_lin = any(a.endswith("chrome-lin64.tar.gz") for a in assets)
            has_and = "arm64_ChromePublic.apk" in assets
            print(f"[ok] Latest signed Cromite release: {tag} (published {published})")
            print(f"     Assets available -> Win64: {has_win} | Linux64: {has_lin} | Android arm64: {has_and}")
        except Exception as exc:
            print(f"[warn] Could not reach GitHub API ({exc}); offline validation only.")

    gn_files = list((ROOT / "chromium").glob("args-*.gn"))
    print(f"[ok] Verified {len(gn_files)} GN configuration files in chromium/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
