#!/usr/bin/env bash
# NulKast Browser — Android arm64-v8a Provisioner & Security Updater (via ADB)
# Zero Play Services required; keeps Google Drive/Photos/Gmail single web login working natively.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK_DIR="${NULKAST_ANDROID_DIR:-$SCRIPT_DIR}"

echo "=== NulKast Browser (Android arm64-v8a Provisioner) ==="

if [ "${NULKAST_SKIP_DOWNLOAD:-0}" != "1" ]; then
  echo "[1/3] Fetching latest official signed Cromite arm64-v8a APK..."
  DL_URL="$(curl -fsSL -H 'User-Agent: NulKast-Browser-Updater' https://api.github.com/repos/uazo/cromite/releases/latest \
    | python3 -c "import sys, json; assets=json.load(sys.stdin)['assets']; print(next(a['browser_download_url'] for a in assets if a['name'] == 'arm64_ChromePublic.apk'))")"
  curl -fL "$DL_URL" -o "$WORK_DIR/arm64_ChromePublic.apk"
fi

if command -v adb >/dev/null 2>&1; then
  echo "[2/3] Installing APK via ADB..."
  adb install -r "$WORK_DIR/arm64_ChromePublic.apk"
  echo "[3/3] Pushing NulKast filter list & Fake-Ad UserScript to /sdcard/Download/NulKastBrowser/..."
  adb shell mkdir -p /sdcard/Download/NulKastBrowser
  adb push "$SCRIPT_DIR/nulkast-filters.txt" /sdcard/Download/NulKastBrowser/
  adb push "$SCRIPT_DIR/nulkast-shield.user.js" /sdcard/Download/NulKastBrowser/
  echo "[OK] Android provisioning complete. Open Cromite -> Settings -> Adblock Plus & User Scripts to enable."
else
  echo "[INFO] adb not found in PATH. APK and NulKast assets are staged in: $WORK_DIR"
fi
