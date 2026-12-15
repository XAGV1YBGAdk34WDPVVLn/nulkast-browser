#!/usr/bin/env bash
# NulKast Browser — Linux x64 Hardened Provisioner & Security Updater
# Zero Docker required on end-user Linux desktops.
set -euo pipefail

INSTALL_DIR="${1:-$HOME/.local/share/nulkast-browser}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== NulKast Browser (Linux x64 Provisioner) ==="
mkdir -p "$INSTALL_DIR/nulkast-assets" "$INSTALL_DIR/bin" "$INSTALL_DIR/profile" "$HOME/.local/bin"

# Ensure Local State disables Cromite's hardcoded strict DoH (doh.opendns.com) even on existing profiles
LOCAL_STATE="$INSTALL_DIR/profile/Local State"
if [ ! -f "$LOCAL_STATE" ]; then
  printf '{"dns_over_https":{"mode":"off","templates":""}}\n' > "$LOCAL_STATE"
else
  python3 - "$LOCAL_STATE" <<'PY'
import json, pathlib, sys
p = pathlib.Path(sys.argv[1])
try:
    d = json.loads(p.read_text(encoding="utf-8", errors="ignore"))
except Exception:
    d = {}
doh = d.get("dns_over_https")
if not isinstance(doh, dict) or "doh.opendns.com" in str(doh.get("templates", "")):
    d["dns_over_https"] = {"mode": "off", "templates": ""}
    p.write_text(json.dumps(d, separators=(",", ":")), encoding="utf-8")
PY
fi

for f in nulkast-filters.txt nulkast-shield.user.js nulkast-default-config.json nulkast_managed_policy.json; do
  if [ -f "$SCRIPT_DIR/$f" ]; then
    cp -f "$SCRIPT_DIR/$f" "$INSTALL_DIR/nulkast-assets/$f"
  fi
done

if [ -d "$SCRIPT_DIR/webui" ]; then
  rm -rf "$INSTALL_DIR/webui"
  cp -r "$SCRIPT_DIR/webui" "$INSTALL_DIR/webui"
fi

if [ "${NULKAST_SKIP_DOWNLOAD:-0}" != "1" ]; then
  echo "[1/2] Fetching latest official Cromite Linux x64 security release..."
  RELEASE_JSON="$(curl -fsSL -H 'User-Agent: NulKast-Browser-Updater' https://api.github.com/repos/uazo/cromite/releases/latest)"
  DL_URL="$(printf '%s' "$RELEASE_JSON" | python3 -c "import sys, json; assets=json.load(sys.stdin)['assets']; print(next(a['browser_download_url'] for a in assets if a['name'].endswith('chrome-lin64.tar.gz')))")"
  EXPECTED_SHA="$(printf '%s' "$RELEASE_JSON" | python3 -c "import sys, json; assets=json.load(sys.stdin)['assets']; a=next(a for a in assets if a['name'].endswith('chrome-lin64.tar.gz')); d=a.get('digest') or ''; print(d.split(':',1)[1] if d.startswith('sha256:') else '')")"

  TARBALL="$INSTALL_DIR/cromite-lin64.tar.gz"
  curl -fL "$DL_URL" -o "$TARBALL"

  if [ -n "$EXPECTED_SHA" ] && command -v sha256sum >/dev/null 2>&1; then
    ACTUAL_SHA="$(sha256sum "$TARBALL" | awk '{print $1}')"
    if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
      echo "[error] SHA-256 mismatch for Cromite archive! expected=$EXPECTED_SHA actual=$ACTUAL_SHA" >&2
      rm -f "$TARBALL"
      exit 1
    fi
    echo "      SHA-256 verified: $ACTUAL_SHA"
  else
    echo "      [warn] Upstream release digest unavailable; proceeding with HTTPS-verified archive."
  fi

  tar -xzf "$TARBALL" -C "$INSTALL_DIR/bin"
  rm -f "$TARBALL"
fi

HUB_URL=""
if [ -f "$INSTALL_DIR/webui/nulkast-hub.html" ]; then
  HUB_URL="file://$INSTALL_DIR/webui/nulkast-hub.html"
fi

cat > "$HOME/.local/bin/nulkast-browser" <<EOF
#!/usr/bin/env bash
set -euo pipefail
NK_DIR="$INSTALL_DIR"
exec "\$NK_DIR/bin/chrome-lin/chrome" \\
  --user-data-dir="\$NK_DIR/profile" \\
  --load-extension="\$NK_DIR/webui" \\
  --disable-background-networking \\
  --disable-sync \\
  --disable-features=PrivacySandboxSettings4,InterestFeedContentSuggestions,OptimizationHints,MediaRouter \\
  --enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable \\
  --force-webrtc-ip-handling-policy=disable_non_proxied_udp \\
  --no-first-run \\
  "\$@"
EOF
chmod +x "$HOME/.local/bin/nulkast-browser"

echo "[OK] Installed launcher: $HOME/.local/bin/nulkast-browser (install_dir=$INSTALL_DIR)"
echo "     Filter list:  $INSTALL_DIR/nulkast-assets/nulkast-filters.txt"
echo "     UserScript:   $INSTALL_DIR/nulkast-assets/nulkast-shield.user.js"
if [ -n "$HUB_URL" ]; then
  echo "     Local Hub UI: $HUB_URL"
fi
