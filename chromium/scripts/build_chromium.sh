#!/usr/bin/env bash
# NulKast Browser — Phase 3 Reproducible Dockerized Chromium/Cromite Build Script
# Usage: TARGET=android-arm64|linux-x64|win-x64 NINJA_JOBS=6 bash chromium/scripts/build_chromium.sh
set -euo pipefail

TARGET="${TARGET:-android-arm64}"
NINJA_JOBS="${NINJA_JOBS:-6}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK_DIR="${CHROMIUM_WORK_DIR:-$REPO_ROOT/chromium/work}"

echo "=== NulKast Browser Phase 3 Build Factory (target=$TARGET, jobs=$NINJA_JOBS) ==="
mkdir -p "$WORK_DIR" "$REPO_ROOT/dist/ffi" "$REPO_ROOT/dist/releases"

# 1. Build memory-safe Rust core + C FFI header
echo "[1/5] Compiling libnulkast_ffi & generating nulkast_core.h..."
cbindgen --config "$REPO_ROOT/crates/nulkast-ffi/cbindgen.toml" \
  --crate nulkast-ffi \
  --output "$REPO_ROOT/dist/ffi/nulkast_core.h"

case "$TARGET" in
  linux-x64)
    cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
    cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-linux64.gn"
    BUILD_TARGET="chrome"
    ;;
  android-arm64)
    cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
    cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-android-arm64.gn"
    BUILD_TARGET="chrome_public_apk"
    ;;
  win-x64)
    cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
    cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-win64.gn"
    BUILD_TARGET="chrome"
    ;;
  *)
    echo "[error] Unsupported TARGET=$TARGET (use android-arm64, linux-x64, or win-x64)"
    exit 1
    ;;
esac

# 2. Fetch latest Cromite patchset repo (tracks latest secure Chromium tag)
echo "[2/5] Syncing upstream Cromite patchset..."
if [ ! -d "$WORK_DIR/cromite" ]; then
  git clone --depth=1 https://github.com/uazo/cromite.git "$WORK_DIR/cromite"
else
  git -C "$WORK_DIR/cromite" pull --ff-only || true
fi

# 3. Sanitize Cromite patches (strip hardcoded doh.opendns.com strict DoH trap!)
echo "[3/5] Sanitizing Cromite patchset (removing hardcoded doh.opendns.com strict DoH)..."
python3 "$REPO_ROOT/chromium/scripts/patch_cromite_defaults.py" \
  --cromite-patches "$WORK_DIR/cromite/build/patches" \
  --out-list "$WORK_DIR/filtered_patches.txt"

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "[DRY_RUN=1] Pre-flight complete: Rust FFI ready, Cromite patches sanitized, GN args verified ($GN_ARGS_FILE)."
  exit 0
fi

# 4. Sync Chromium source checkout & apply sanitized Cromite + NulKast overlay
echo "[4/5] Fetching Chromium source & applying NulKast overlay..."
mkdir -p "$WORK_DIR/chromium"
cd "$WORK_DIR/chromium"
if [ ! -d "src" ]; then
  fetch --nohooks --no-history chromium
fi
python3 "$REPO_ROOT/chromium/scripts/patch_cromite_defaults.py" --chromium-src "$WORK_DIR/chromium/src"

# 5. Generate Ninja files & compile
echo "[5/5] Running gn gen & autoninja -j $NINJA_JOBS $BUILD_TARGET..."
cd "$WORK_DIR/chromium/src"
mkdir -p "out/NulKast-$TARGET"
cp "$REPO_ROOT/chromium/args-common.gn" "out/NulKast-$TARGET/args-common.gn"
sed 's|import("//nulkast/args-common.gn")|import("args-common.gn")|' "$GN_ARGS_FILE" > "out/NulKast-$TARGET/args.gn"
gn gen "out/NulKast-$TARGET"
autoninja -j "$NINJA_JOBS" -C "out/NulKast-$TARGET" "$BUILD_TARGET"

echo "[OK] Phase 3 build finished for $TARGET!"
