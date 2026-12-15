# NulKast Browser — 100% Dockerized Build, Test, QA & Packaging Makefile
.PHONY: help docker-build build clippy ffi test lab-test harness-contrived harness-live harness test-android package-standalone sync-upstream phase3-dry-run pii-audit dev-status qa audit clean

COMPOSE := docker compose run --rm builder
HARNESS_IMAGE ?= mcr.microsoft.com/playwright:v1.49.1-noble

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

harness-contrived:
	docker run --rm --ipc=host -v $(CURDIR):/workspace -w /workspace $(HARNESS_IMAGE) node tests/browser_harness/run_browser_harness.mjs --suite contrived

harness-live:
	docker run --rm --ipc=host -v $(CURDIR):/workspace -w /workspace $(HARNESS_IMAGE) node tests/browser_harness/run_browser_harness.mjs --suite live

harness:
	docker run --rm --ipc=host -v $(CURDIR):/workspace -w /workspace $(HARNESS_IMAGE) node tests/browser_harness/run_browser_harness.mjs --suite all

pii-audit:
	python3 scripts/nk_dev.py pii-audit

dev-status:
	python3 scripts/nk_dev.py status

test-android:
	python3 tests/android/test_android_browser.py $(if $(DOCKER_ADB),--docker-adb $(DOCKER_ADB),)

test-android-gauntlet:
	python3 tests/android/run_device_browser_gauntlet.py --docker-adb $(or $(DOCKER_ADB),android-privacy-studio) $(if $(SERIAL),--serial $(SERIAL),) $(if $(PKG),--package $(PKG),)

package-standalone:
	$(COMPOSE) bash -c "cargo run --release -p nulkast-cli -- compile --out dist/standalone && cargo run --release -p nulkast-cli -- package-all --out dist"

sync-upstream:
	$(COMPOSE) python3 chromium/scripts/sync_upstream.py --check

phase3-dry-run:
	$(COMPOSE) bash -c "DRY_RUN=1 TARGET=android-arm64 bash chromium/scripts/build_chromium.sh"

qa: clippy build ffi test lab-test package-standalone phase3-dry-run pii-audit
	@echo "=== ALL NULKAST BROWSER DOCKER QA GATES PASSED ==="

audit:
	python3 ~/.gemini/config/scripts/audit_workspace_skills.py --project-dir . --touch

clean:
	rm -rf dist/
