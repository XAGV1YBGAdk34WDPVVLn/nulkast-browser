#!/usr/bin/env bash
# NulKast Browser — Linux x64 Hardened Provisioner & Security Updater
# Zero Docker required on end-user Linux desktops.
set -euo pipefail

INSTALL_DIR="${1:-$HOME/.local/share/nulkast-browser}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== NulKast Browser (Linux x64 Provisioner) ==="
mkdir -p "$INSTALL_DIR/nulkast-assets" "$INSTALL_DIR/bin" "$INSTALL_DIR/profile" "$HOME/.local/bin"

# Pre-seed Local State so Cromite uses system/LAN DNS instead of failing on hardcoded strict DoH (doh.opendns.com)
if [ ! -f "$INSTALL_DIR/profile/Local State" ]; then
  printf '{"dns_over_https":{"mode":"off","templates":""}}\n' > "$INSTALL_DIR/profile/Local State"
fi

for f in nulkast-filters.txt nulkast-shield.user.js nulkast-default-config.json nulkast_managed_policy.json; do
  if [ -f "$SCRIPT_DIR/$f" ]; then
    cp -f "$SCRIPT_DIR/$f" "$INSTALL_DIR/nulkast-assets/$f"
  fi
done

if [ "${NULKAST_SKIP_DOWNLOAD:-0}" != "1" ]; then
  echo "[1/2] Fetching latest official Cromite Linux x64 security release..."
  DL_URL="$(curl -fsSL -H 'User-Agent: NulKast-Browser-Updater' https://api.github.com/repos/uazo/cromite/releases/latest \
    | python3 -c "import sys, json; assets=json.load(sys.stdin)['assets']; print(next(a['browser_download_url'] for a in assets if a['name'].endswith('chrome-lin64.tar.gz')))")"
  curl -fL "$DL_URL" -o "$INSTALL_DIR/cromite-lin64.tar.gz"
  tar -xzf "$INSTALL_DIR/cromite-lin64.tar.gz" -C "$INSTALL_DIR/bin"
  rm -f "$INSTALL_DIR/cromite-lin64.tar.gz"
fi

cat > "$HOME/.local/bin/nulkast-browser" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
NK_DIR="$HOME/.local/share/nulkast-browser"
exec "$NK_DIR/bin/chrome-lin/chrome" \
  --user-data-dir="$NK_DIR/profile" \
  --disable-background-networking \
  --disable-sync \
  --disable-features=PrivacySandboxSettings4,InterestFeedContentSuggestions,OptimizationHints,MediaRouter \
  --enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable \
  --force-webrtc-ip-handling-policy=disable_non_proxied_udp \
  --no-first-run \
  "$@"
EOF
chmod +x "$HOME/.local/bin/nulkast-browser"

echo "[OK] Installed launcher: $HOME/.local/bin/nulkast-browser"
echo "     Filter list:  $INSTALL_DIR/nulkast-assets/nulkast-filters.txt"
echo "     UserScript:   $INSTALL_DIR/nulkast-assets/nulkast-shield.user.js"
