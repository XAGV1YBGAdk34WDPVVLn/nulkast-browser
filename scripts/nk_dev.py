#!/usr/bin/env python3
"""
NulKast Browser — Token-Minimizing Repeatable Dev, QA & Audit CLI (`scripts/nk_dev.py`)

Provides concise, deterministic one-command summaries for humans, skills, and subagents
so routine builds, tests, adversarial checks, FFI verification, and PII audits never
waste tokens on verbose shell chains.

Usage:
  python3 scripts/nk_dev.py status
  python3 scripts/nk_dev.py qa
  python3 scripts/nk_dev.py test
  python3 scripts/nk_dev.py lab
  python3 scripts/nk_dev.py check-url <url> [--host H] [--type T]
  python3 scripts/nk_dev.py pii-audit
  python3 scripts/nk_dev.py audit-skills
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import subprocess
import sys
import time

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]

PII_PATTERNS = [
    (re.compile(r"/home/[a-zA-Z0-9_.-]+/"), "Linux home path"),
    (re.compile(r"C:\\\\Users\\\\[a-zA-Z0-9_.-]+\\\\", re.IGNORECASE), "Windows user path"),
    (re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b"), "Private LAN IPv4 (192.168.x.x)"),
    (re.compile(r"\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b"), "Private LAN IPv4 (10.x.x.x)"),
    (re.compile(r"ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}"), "GitHub token"),
]

PII_IGNORE_PREFIXES = (
    ".git/",
    "dist/",
    "target/",
    "chromium/work/",
    "tests/android/report",
    "tests/browser_harness/report",
    "scripts/nk_dev.py",
)

PII_IGNORE_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".webp", ".ico", ".apk", ".a", ".o", ".so", ".exe", ".zip", ".gz",
}


def run_cmd(cmd: list[str], capture: bool = True) -> tuple[int, str, float]:
    t0 = time.monotonic()
    proc = subprocess.run(
        cmd,
        cwd=REPO_ROOT,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.STDOUT if capture else None,
    )
    dt = time.monotonic() - t0
    return proc.returncode, (proc.stdout or ""), dt


def cmd_status(_args: argparse.Namespace) -> int:
    rc_git, out_git, _ = run_cmd(["git", "status", "-sb"])
    lines = out_git.strip().splitlines() if rc_git == 0 else ["git unavailable"]
    branch = lines[0] if lines else "unknown"
    dirty = len(lines) - 1 if len(lines) > 1 else 0

    crates = sorted(p.name for p in (REPO_ROOT / "crates").iterdir() if p.is_dir())
    skills = sorted(p.name for p in (REPO_ROOT / ".agents" / "skills").iterdir() if p.is_dir())
    agents = sorted(p.stem for p in (REPO_ROOT / ".agents" / "agents").glob("*.md"))
    ffi_hdr = (REPO_ROOT / "dist" / "ffi" / "nulkast_core.h").exists()
    ffi_lib = (REPO_ROOT / "dist" / "ffi" / "libnulkast_ffi.a").exists()
    hub_html = (REPO_ROOT / "dist" / "android" / "webui" / "nulkast-hub.html").exists()

    summary = {
        "repo": "nulkast-browser",
        "branch": branch,
        "dirty_files": dirty,
        "crates": crates,
        "skills": skills,
        "agents": agents,
        "artifacts": {
            "ffi_header": ffi_hdr,
            "ffi_staticlib": ffi_lib,
            "single_file_hub_html": hub_html,
        },
    }
    print(json.dumps(summary, indent=2))
    return 0


def cmd_pii_audit(_args: argparse.Namespace) -> int:
    rc, out, _ = run_cmd(["git", "ls-files"])
    if rc != 0:
        print("[error] git ls-files failed")
        return 1

    findings: list[str] = []
    for rel in out.splitlines():
        if not rel or any(rel.startswith(p) for p in PII_IGNORE_PREFIXES):
            continue
        p = REPO_ROOT / rel
        if not p.is_file() or p.suffix.lower() in PII_IGNORE_EXTENSIONS:
            continue
        try:
            text = p.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for lineno, line in enumerate(text.splitlines(), 1):
            # Ignore documentation examples with placeholder paths
            if "/home/user/" in line and rel.endswith(".md"):
                continue
            for rx, label in PII_PATTERNS:
                m = rx.search(line)
                if m:
                    val = m.group(0)
                    # Allow standard RFC documentation/placeholder or local test examples
                    if val in ("/home/user/", "10.0.0.1", "10.100.0.1"):
                        continue
                    findings.append(f"{rel}:{lineno}: {label} ({val})")

    if findings:
        print(f"[FAIL] PII audit found {len(findings)} issue(s):")
        for f in findings[:30]:
            print(f"  - {f}")
        return 1

    print("[PASS] Public-repo PII hygiene audit: 0 leaks in tracked files.")
    return 0


def run_gate(name: str, cmd: list[str]) -> tuple[bool, float, str]:
    rc, out, dt = run_cmd(cmd)
    if rc == 0:
        print(f"  [PASS] {name:<20} ({dt:.2f}s)")
        return True, dt, ""
    tail = "\n".join(out.strip().splitlines()[-25:])
    print(f"  [FAIL] {name:<20} ({dt:.2f}s)\n{tail}")
    return False, dt, tail


def cmd_test(_args: argparse.Namespace) -> int:
    ok, _, _ = run_gate("cargo-test", ["make", "test"])
    return 0 if ok else 1


def cmd_lab(_args: argparse.Namespace) -> int:
    ok, _, _ = run_gate("adversarial-lab", ["make", "lab-test"])
    return 0 if ok else 1


def cmd_qa(_args: argparse.Namespace) -> int:
    print("=== NulKast Browser Compact QA Pipeline ===")
    gates = [
        ("clippy", ["make", "clippy"]),
        ("build", ["make", "build"]),
        ("ffi", ["make", "ffi"]),
        ("unit-tests", ["make", "test"]),
        ("adversarial-lab", ["make", "lab-test"]),
        ("package-standalone", ["make", "package-standalone"]),
        ("phase3-dry-run", ["make", "phase3-dry-run"]),
    ]
    all_ok = True
    total_s = 0.0
    for name, cmd in gates:
        ok, dt, _ = run_gate(name, cmd)
        total_s += dt
        if not ok:
            all_ok = False
            break

    if all_ok:
        pii_rc = cmd_pii_audit(_args)
        if pii_rc != 0:
            all_ok = False

    status = "PASS" if all_ok else "FAIL"
    print(f"=== QA RESULT: {status} ({total_s:.2f}s) ===")
    return 0 if all_ok else 1


def cmd_check_url(args: argparse.Namespace) -> int:
    cmd = [
        "docker", "compose", "run", "--rm", "builder",
        "cargo", "run", "--quiet", "--release", "-p", "nulkast-cli", "--",
        "check-url", args.url, "--host", args.host, "--type", args.type,
    ]
    rc, out, _ = run_cmd(cmd)
    print(out.strip())
    return rc


def cmd_audit_skills(_args: argparse.Namespace) -> int:
    ok, _, _ = run_gate("audit-skills", ["make", "audit"])
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="NulKast Browser compact dev/QA runner")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="Compact JSON repo & artifact status")
    sub.add_parser("qa", help="Run full Dockerized QA + PII hygiene audit")
    sub.add_parser("test", help="Run Rust workspace tests in Docker")
    sub.add_parser("lab", help="Run adversarial JS anti-adblock & leak test lab")
    sub.add_parser("pii-audit", help="Scan tracked files for PII/secrets/LAN IPs")
    sub.add_parser("audit-skills", help="Audit workspace skills and subagents")

    p_url = sub.add_parser("check-url", help="Evaluate URL via nulkast-cli in Docker")
    p_url.add_argument("url")
    p_url.add_argument("--host", default="example.com")
    p_url.add_argument("--type", default="script")

    args = parser.parse_args()
    handlers = {
        "status": cmd_status,
        "qa": cmd_qa,
        "test": cmd_test,
        "lab": cmd_lab,
        "pii-audit": cmd_pii_audit,
        "audit-skills": cmd_audit_skills,
        "check-url": cmd_check_url,
    }
    return handlers[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
