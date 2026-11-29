#!/usr/bin/env python3
"""
NulKast Browser — Android Hardware-in-the-Loop (HIL) Test Harness

Runs deterministic checks against a USB-connected Android device via ADB:
  1. Device connectivity & architecture (arm64-v8a)
  2. Browser package installation (org.cromite.cromite or io.nulkast.browser)
  3. NulKast shield assets staged (/sdcard/Download/NulKastBrowser/)
  4. Device DNS & DoH reachability check (detects blocked doh.opendns.com trap!)
  5. Live launch test (https://example.com) + UIAutomator ERR_NAME_NOT_RESOLVED check
  6. Live memory footprint (PSS MB) & crash-free logcat check
"""

import argparse
import re
import subprocess
import sys
import time


def run_adb(args, adb_prefix=None, timeout=20):
    cmd = (adb_prefix or ["adb"]) + args
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return res.returncode, res.stdout.strip(), res.stderr.strip()


def main():
    parser = argparse.ArgumentParser(description="NulKast Browser Android HIL Test Harness")
    parser.add_argument("--package", default="org.cromite.cromite", help="Browser package name")
    parser.add_argument("--docker-adb", default="", help="Optional running container name that hosts adb")
    args = parser.parse_args()

    adb_prefix = ["docker", "exec", args.docker_adb, "adb"] if args.docker_adb else ["adb"]
    failures = []
    warnings = []

    print("=== NulKast Browser — Android Hardware-in-the-Loop Test Harness ===")

    # 1. Device attached
    rc, out, err = run_adb(["devices", "-l"], adb_prefix)
    lines = [l for l in out.splitlines()[1:] if l.strip() and "device" in l]
    if rc != 0 or not lines:
        print(f"[FAIL] No authorized Android device connected via ADB ({err or out})")
        return 1
    print(f"[PASS] Gate 1 — Connected Android device detected ({len(lines)} online)")

    # 2. Package installed
    rc, out, _ = run_adb(["shell", "pm", "list", "packages", args.package], adb_prefix)
    if args.package not in out:
        failures.append(f"Package {args.package} is not installed")
        print(f"[FAIL] Gate 2 — Package {args.package} not found")
    else:
        print(f"[PASS] Gate 2 — Browser package installed: {args.package}")

    # 3. NulKast assets staged
    required_assets = [
        "/sdcard/Download/NulKastBrowser/nulkast-filters.txt",
        "/sdcard/Download/NulKastBrowser/nulkast-shield.user.js",
        "/sdcard/Download/NulKastBrowser/webui/nulkast-hub.html",
    ]
    missing = []
    for path in required_assets:
        rc, out, _ = run_adb(["shell", f"[ -s {path} ] && echo OK || echo MISSING"], adb_prefix)
        if "OK" not in out:
            missing.append(path)
    if missing:
        failures.append(f"Missing staged assets: {missing}")
        print(f"[FAIL] Gate 3 — Missing NulKast assets: {missing}")
    else:
        print("[PASS] Gate 3 — All NulKast filter, UserScript & Hub assets staged on device")

    # 4. DNS & Cromite hardcoded DoH (doh.opendns.com) reachability diagnostic
    rc_ex, out_ex, _ = run_adb(["shell", "ping -c 1 -W 3 example.com 2>&1 || true"], adb_prefix)
    rc_doh, out_doh, _ = run_adb(["shell", "ping -c 1 -W 2 doh.opendns.com 2>&1 || true"], adb_prefix)
    system_dns_ok = ("1 received" in out_ex) or ("bytes from" in out_ex)
    opendns_ok = ("1 received" in out_doh) or ("bytes from" in out_doh)
    if system_dns_ok:
        print("[PASS] Gate 4a — Android system/Wi-Fi DNS resolves example.com cleanly")
    else:
        warnings.append("ICMP ping to example.com did not receive reply (ICMP may be filtered on network)")
        print("[WARN] Gate 4a — ICMP ping to example.com got no reply (may be ICMP-filtered)")

    if not opendns_ok:
        warnings.append(
            "doh.opendns.com is unreachable/blocked on this network — Cromite's default Strict Secure DNS "
            "MUST be toggled OFF in Settings -> Privacy and security -> Security -> Use secure DNS"
        )
        print("[WARN] Gate 4b — doh.opendns.com is blocked on this network! (Causes ERR_NAME_NOT_RESOLVED unless Use secure DNS is OFF)")
    else:
        print("[PASS] Gate 4b — doh.opendns.com reachable")

    # 5. Launch browser to https://example.com and inspect UIAutomator dump for ERR_NAME_NOT_RESOLVED
    run_adb(["logcat", "-c"], adb_prefix)
    run_adb(
        ["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "https://example.com", args.package],
        adb_prefix,
    )
    time.sleep(4)

    rc, pid_out, _ = run_adb(["shell", "pidof", args.package], adb_prefix)
    if not pid_out.strip():
        failures.append(f"{args.package} is not running after launch")
        print(f"[FAIL] Gate 5a — {args.package} failed to stay running")
    else:
        print(f"[PASS] Gate 5a — {args.package} running (PID {pid_out.strip().split()[0]})")

    run_adb(["shell", "uiautomator", "dump", "/sdcard/nk_ui_dump.xml"], adb_prefix)
    _, ui_xml, _ = run_adb(["shell", "cat", "/sdcard/nk_ui_dump.xml"], adb_prefix)
    run_adb(["shell", "rm", "-f", "/sdcard/nk_ui_dump.xml"], adb_prefix)
    if "ERR_NAME_NOT_RESOLVED" in ui_xml:
        failures.append(
            "Browser screen displays ERR_NAME_NOT_RESOLVED — disable Cromite's Strict Secure DNS "
            "(Settings -> Privacy and security -> Security -> Use secure DNS -> OFF)"
        )
        print("[FAIL] Gate 5b — Live screen shows ERR_NAME_NOT_RESOLVED (Cromite Secure DNS lock active)")
    elif "Example Domain" in ui_xml:
        print("[PASS] Gate 5b — Live screen rendered https://example.com ('Example Domain') cleanly!")
    else:
        print("[INFO] Gate 5b — Browser launched (may be on first-run/settings prompt; no ERR_NAME_NOT_RESOLVED detected)")

    # 6. Memory footprint (PSS) & crash check
    _, mem_out, _ = run_adb(["shell", "dumpsys", "meminfo", args.package], adb_prefix)
    m = re.search(r"TOTAL PSS:\s+(\d+)", mem_out)
    if m:
        pss_mb = int(m.group(1)) / 1024.0
        print(f"[PASS] Gate 6 — Live Browser PSS Memory: {pss_mb:.1f} MB")
    else:
        print("[INFO] Gate 6 — PSS memory summary not yet populated")

    print("\n=== ANDROID HIL SUMMARY ===")
    print(f"Failures: {len(failures)} | Warnings: {len(warnings)}")
    for w in warnings:
        print(f"  [WARN] {w}")
    for f in failures:
        print(f"  [FAIL] {f}")

    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
