#!/usr/bin/env bash
# NulKast Browser — Phase 3 Reproducible Dockerized Chromium/Cromite Build Script
# Usage: TARGET=android-arm64|linux-x64|win-x64 NINJA_JOBS=6 bash chromium/scripts/build_chromium.sh
set -euo pipefail

NK_TARGET="${NK_TARGET:-${TARGET:-android-arm64}}"
# Chromium's internal Rust bindgen rejects an exported TARGET env var; unset immediately.
unset TARGET
TARGET="$NK_TARGET"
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

# 4. Sync exact pinned Chromium source tag (skippable via SKIP_SYNC=1 once synced)
mkdir -p "$WORK_DIR/chromium"
cd "$WORK_DIR/chromium"
if [ "${SKIP_SYNC:-0}" != "1" ]; then
  echo "[4/6] Fetching Chromium source tag $CROMITE_RELEASE..."
  if [ ! -d "src" ]; then
    if [ "$TARGET" = "android-arm64" ]; then
      fetch --nohooks --no-history android
    else
      fetch --nohooks --no-history chromium
    fi
  fi
  cd "$WORK_DIR/chromium/src"
  git fetch origin "refs/tags/$CROMITE_RELEASE:refs/tags/$CROMITE_RELEASE" --depth=1 || true
  git checkout -f "tags/$CROMITE_RELEASE"
  # Use -j 4 + retry to avoid googlesource.com HTTP 429 rate-limits on parallel third_party fetches
  for attempt in 1 2 3; do
    if gclient sync -j 4 --with_branch_heads --with_tags --no-history --reset; then
      break
    fi
    echo "[warn] gclient sync hit transient error (attempt $attempt/3); retrying in 20s..."
    sleep 20
  done
else
  echo "[4/6] SKIP_SYNC=1 — reusing already-synced Chromium $CROMITE_RELEASE checkout."
  cd "$WORK_DIR/chromium/src"
fi

# 5. Cross-compile libnulkast_ffi.a for the exact target ABI & wire NulKast overlay
echo "[5/6] Compiling libnulkast_ffi.a for $TARGET & wiring NulKast overlay..."
if [ "$TARGET" = "android-arm64" ]; then
  LLVM_BIN="$WORK_DIR/chromium/src/third_party/llvm-build/Release+Asserts/bin"
  NDK_SYSROOT="$WORK_DIR/chromium/src/third_party/android_toolchain/ndk/toolchains/llvm/prebuilt/linux-x86_64/sysroot"
  WRAPPER="/tmp/nk-android-arm64-clang"
  cat > "$WRAPPER" <<EOF
#!/usr/bin/env bash
exec "$LLVM_BIN/clang" --target=aarch64-linux-android29 --sysroot="$NDK_SYSROOT" "\$@"
EOF
  chmod +x "$WRAPPER"
  CC_aarch64_linux_android="$WRAPPER" \
  AR_aarch64_linux_android="$LLVM_BIN/llvm-ar" \
  CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$WRAPPER" \
  RUSTFLAGS="-C panic=abort" \
    cargo build --release --target aarch64-linux-android -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
  # Localize internal Rust std symbols & stamp AArch64 BTI note so libnulkast_ffi.a
  # links cleanly with Chromium's libstd_std.rlib and -Wl,-z,force-bti
  "$LLVM_BIN/ld.lld" -r -z force-bti --whole-archive \
    "$REPO_ROOT/target/aarch64-linux-android/release/libnulkast_ffi.a" \
    -o /tmp/libnulkast_ffi_merged.o 2>/dev/null
  "$LLVM_BIN/llvm-objcopy" \
    --keep-global-symbol=nk_evaluate_request \
    --keep-global-symbol=nk_default_config_json \
    --keep-global-symbol=nk_free_string \
    /tmp/libnulkast_ffi_merged.o
  rm -f "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
  "$LLVM_BIN/llvm-ar" rcs "$REPO_ROOT/dist/ffi/libnulkast_ffi.a" /tmp/libnulkast_ffi_merged.o
  rm -f /tmp/libnulkast_ffi_merged.o
else
  cargo build --release -p nulkast-ffi --manifest-path "$REPO_ROOT/Cargo.toml"
  cp "$REPO_ROOT/target/release/libnulkast_ffi.a" "$REPO_ROOT/dist/ffi/libnulkast_ffi.a"
fi

python3 "$REPO_ROOT/chromium/scripts/patch_cromite_defaults.py" --chromium-src "$WORK_DIR/chromium/src"

# 6. Generate Ninja files & compile
echo "[6/6] Running ensure_bootstrap, gn gen & autoninja -j $NINJA_JOBS $BUILD_TARGET..."
/opt/depot_tools/ensure_bootstrap
mkdir -p "out/NulKast-$TARGET"
cp "$REPO_ROOT/chromium/args-common.gn" "out/NulKast-$TARGET/args-common.gn"
sed 's|import("//nulkast/args-common.gn")|import("args-common.gn")|' "$GN_ARGS_FILE" > "out/NulKast-$TARGET/args.gn"
gn gen "out/NulKast-$TARGET"
env -u TARGET autoninja -j "$NINJA_JOBS" -C "out/NulKast-$TARGET" "$BUILD_TARGET"

echo "[OK] Phase 3 build finished for $TARGET (Chromium $CROMITE_RELEASE)!"
