# NulKast Browser — 100% Dockerized Build, Test, QA & Packaging Makefile
.PHONY: help docker-build build clippy ffi test lab-test test-android package-standalone sync-upstream phase3-dry-run qa audit clean

COMPOSE := docker compose run --rm builder

help:
	@echo "NulKast Browser (100% Dockerized Factory)"
	@echo "  make docker-build        Build the Docker factory image (Rust + cbindgen + Node + Python)"
	@echo "  make build               Compile Rust workspace (nulkast-core, nulkast-ffi, nulkast-cli)"
	@echo "  make ffi                 Generate C FFI header (dist/ffi/nulkast_core.h) + static library"
	@echo "  make test                Run Rust unit & integration tests inside Docker"
	@echo "  make lab-test            Run adversarial anti-adblock, fake-ad & leak test suite inside Docker"
	@echo "  make package-standalone  Compile distributable Win11 / Linux / Android filter + UserScript + policy bundles"
	@echo "  make sync-upstream       Check latest signed Cromite/Chromium security release & validate patchset"
	@echo "  make qa                  Run full deterministic QA (build + ffi + test + lab-test + package)"
	@echo "  make audit               Audit workspace skills & specialist subagents"
	@echo "  make clean               Remove dist/ build artifacts"

docker-build:
	docker compose build builder

build:
	$(COMPOSE) cargo build --release --workspace

clippy:
	$(COMPOSE) cargo clippy --workspace --all-targets -- -D warnings

ffi:
	$(COMPOSE) bash -c "mkdir -p dist/ffi && cbindgen --config crates/nulkast-ffi/cbindgen.toml --crate nulkast-ffi --output dist/ffi/nulkast_core.h && cargo build --release -p nulkast-ffi && cp target/release/libnulkast_ffi.a dist/ffi/"

test:
	$(COMPOSE) cargo test --workspace -- --nocapture

lab-test:
	$(COMPOSE) bash -c "cargo run --release -p nulkast-cli -- compile --out dist/standalone && node tests/adversarial/run_adversarial_tests.mjs"

test-android:
	python3 tests/android/test_android_browser.py $(if $(DOCKER_ADB),--docker-adb $(DOCKER_ADB),)

package-standalone:
	$(COMPOSE) bash -c "cargo run --release -p nulkast-cli -- compile --out dist/standalone && cargo run --release -p nulkast-cli -- package-all --out dist"

sync-upstream:
	$(COMPOSE) python3 chromium/scripts/sync_upstream.py --check

phase3-dry-run:
	$(COMPOSE) bash -c "DRY_RUN=1 TARGET=android-arm64 bash chromium/scripts/build_chromium.sh"

qa: clippy build ffi test lab-test package-standalone phase3-dry-run
	@echo "=== ALL NULKAST BROWSER DOCKER QA GATES PASSED ==="

audit:
	python3 ~/.gemini/config/scripts/audit_workspace_skills.py --project-dir . --touch

clean:
	rm -rf dist/
