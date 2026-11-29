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

# 1. Sync upstream Cromite patchset & read pinned Chromium release tag
echo "[1/6] Syncing upstream Cromite patchset & reading pinned Chromium tag..."
if [ ! -d "$WORK_DIR/cromite" ]; then
  git clone --depth=1 https://github.com/uazo/cromite.git "$WORK_DIR/cromite"
else
  git -C "$WORK_DIR/cromite" pull --ff-only || true
fi
CROMITE_RELEASE="$(tr -d '[:space:]' < "$WORK_DIR/cromite/build/RELEASE")"
echo "      Pinned Chromium/Cromite security tag: $CROMITE_RELEASE"

# 2. Sanitize Cromite patches (strip hardcoded doh.opendns.com & enterprise-DNS-ignore traps)
echo "[2/6] Sanitizing Cromite patchset & generating embedded chrome://nulkast Hub header..."
cargo run --release -p nulkast-cli --manifest-path "$REPO_ROOT/Cargo.toml" -- package-all --out "$REPO_ROOT/dist" >/dev/null
python3 "$REPO_ROOT/chromium/scripts/patch_cromite_defaults.py" \
  --cromite-patches "$WORK_DIR/cromite/build/patches" \
  --out-list "$WORK_DIR/filtered_patches.txt" \
  --emit-hub-header "$REPO_ROOT/dist/ffi/nulkast_hub_embedded.h"

# 3. Generate C FFI header (nulkast_core.h)
echo "[3/6] Generating C FFI header (dist/ffi/nulkast_core.h)..."
cbindgen --config "$REPO_ROOT/crates/nulkast-ffi/cbindgen.toml" \
  --crate nulkast-ffi \
  --output "$REPO_ROOT/dist/ffi/nulkast_core.h"

case "$TARGET" in
  linux-x64)
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-linux64.gn"
    BUILD_TARGET="chrome"
    ;;
  android-arm64)
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-android-arm64.gn"
    BUILD_TARGET="chrome_public_apk"
    ;;
  win-x64)
    GN_ARGS_FILE="$REPO_ROOT/chromium/args-win64.gn"
    BUILD_TARGET="chrome"
    ;;
  *)
    echo "[error] Unsupported TARGET=$TARGET (use android-arm64, linux-x64, or win-x64)"
    exit 1
    ;;
esac

if [ "${DRY_RUN:-0}" = "1" ]; then
  cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
  cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
  echo "[DRY_RUN=1] Pre-flight PASSED: tag=$CROMITE_RELEASE, FFI header + embedded Hub header ready, GN args=$GN_ARGS_FILE."
  exit 0
fi

# 4. Sync exact pinned Chromium source tag
echo "[4/6] Fetching Chromium source tag $CROMITE_RELEASE..."
mkdir -p "$WORK_DIR/chromium"
cd "$WORK_DIR/chromium"
if [ ! -d "src" ]; then
  fetch --nohooks --no-history chromium
fi
cd "$WORK_DIR/chromium/src"
git fetch origin "refs/tags/$CROMITE_RELEASE:refs/tags/$CROMITE_RELEASE" --depth=1 || true
git checkout -f "tags/$CROMITE_RELEASE"
gclient sync --with_branch_heads --with_tags --no-history --reset

# 5. Cross-compile libnulkast_ffi.a for the exact target ABI & wire NulKast overlay
echo "[5/6] Compiling libnulkast_ffi.a for $TARGET & wiring NulKast overlay..."
if [ "$TARGET" = "android-arm64" ]; then
  NDK_CLANG="$WORK_DIR/chromium/src/third_party/android_toolchain/ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android29-clang"
  if [ ! -x "$NDK_CLANG" ]; then
    echo "[error] Expected Android NDK clang linker at $NDK_CLANG"
    exit 1
  fi
  CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$NDK_CLANG" \
    cargo build --release --target aarch64-linux-android -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
  cp "$REPO_ROOT/target/aarch64-linux-android/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
else
  cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
  cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
fi

python3 "$REPO_ROOT/chromium/scripts/patch_cromite_defaults.py" --chromium-src "$WORK_DIR/chromium/src"

# 6. Generate Ninja files & compile
echo "[6/6] Running gn gen & autoninja -j $NINJA_JOBS $BUILD_TARGET..."
mkdir -p "out/NulKast-$TARGET"
cp "$REPO_ROOT/chromium/args-common.gn" "out/NulKast-$TARGET/args-common.gn"
sed 's|import("//nulkast/args-common.gn")|import("args-common.gn")|' "$GN_ARGS_FILE" > "out/NulKast-$TARGET/args.gn"
gn gen "out/NulKast-$TARGET"
autoninja -j "$NINJA_JOBS" -C "out/NulKast-$TARGET" "$BUILD_TARGET"

echo "[OK] Phase 3 build finished for $TARGET (Chromium $CROMITE_RELEASE)!"
