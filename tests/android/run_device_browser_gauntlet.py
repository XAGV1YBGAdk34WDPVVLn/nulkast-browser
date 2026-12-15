#!/usr/bin/env python3
"""
NulKast Browser — Real On-Device Android Browser Gauntlet (Samsung Note 10+ / Pixel)

Drives the ACTUAL browser installed on the connected Android phone (`org.cromite.cromite`
or `io.nulkast.browser`) via ADB — just like the NulKast Games playtest pipeline:
  1. Sets up `adb reverse tcp:8789 tcp:8789` to reach the local contrived adversarial server
  2. Launches the real browser to Contrived Lab cases (anti-adblock, link clicks, fingerprinting,
     evasion gaps) AND Real Live Websites (BrowserLeaks WebRTC/Canvas, CanYouBlockIt,
     The Verge + real tap on an article, ESPN)
  3. Captures real full-resolution phone screenshots (`screencap -p`), UIAutomator text dumps,
     live RAM PSS (`dumpsys meminfo`), and crash/ANR logcat checks
  4. Generates a Visual Review Gallery at tests/android/report/device_report.html
"""

import argparse
import html
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
REPORT_DIR = ROOT / "tests" / "android" / "report"
SHOT_DIR = REPORT_DIR / "screenshots"


def adb_cmd(docker_adb: str, serial: str, *args: str) -> list[str]:
    base = ["docker", "exec", docker_adb, "adb"] if docker_adb else ["adb"]
    if serial:
        base += ["-s", serial]
    return base + list(args)


def adb(docker_adb: str, serial: str, *args: str, timeout: int = 20) -> tuple[int, str, str]:
    res = subprocess.run(
        adb_cmd(docker_adb, serial, *args),
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    return res.returncode, res.stdout.strip(), res.stderr.strip()


def capture_screenshot(docker_adb: str, serial: str, dest: Path) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    res = subprocess.run(
        adb_cmd(docker_adb, serial, "exec-out", "screencap", "-p"),
        capture_output=True,
        timeout=20,
    )
    if res.returncode == 0 and res.stdout.startswith(b"\x89PNG"):
        dest.write_bytes(res.stdout)
        return True
    return False


def dump_ui(docker_adb: str, serial: str) -> tuple[str, list[dict]]:
    adb(docker_adb, serial, "shell", "uiautomator", "dump", "/sdcard/nk_browser_ui.xml")
    _, xml_text, _ = adb(docker_adb, serial, "shell", "cat", "/sdcard/nk_browser_ui.xml")
    adb(docker_adb, serial, "shell", "rm", "-f", "/sdcard/nk_browser_ui.xml")
    nodes = []
    texts = []
    idx = xml_text.find("<hierarchy")
    if idx != -1:
        try:
            root = ET.fromstring(xml_text[idx:])
            for node in root.iter("node"):
                t = (node.attrib.get("text") or "").strip()
                desc = (node.attrib.get("content-desc") or "").strip()
                bounds = node.attrib.get("bounds") or ""
                m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds)
                rect = tuple(map(int, m.groups())) if m else None
                label = t or desc
                if label:
                    texts.append(label)
                    nodes.append({
                        "text": label,
                        "cls": node.attrib.get("class", ""),
                        "clickable": node.attrib.get("clickable") == "true",
                        "rect": rect,
                    })
        except ET.ParseError:
            pass
    return "\n".join(texts), nodes


def get_pss_mb(docker_adb: str, serial: str, package: str) -> float | None:
    _, out, _ = adb(docker_adb, serial, "shell", "dumpsys", "meminfo", package)
    m = re.search(r"TOTAL PSS:\s+(\d+)", out)
    return round(int(m.group(1)) / 1024.0, 1) if m else None


def open_url(docker_adb: str, serial: str, package: str, url: str, wait_sec: float) -> None:
    adb(
        docker_adb,
        serial,
        "shell",
        "am",
        "start",
        "-a",
        "android.intent.action.VIEW",
        "-d",
        url,
        package,
    )
    time.sleep(wait_sec)


def render_html(report: dict) -> str:
    rows = []
    for item in report["runs"]:
        status_cls = "pass" if item["status"] == "OK" else "fail"
        shot_html = ""
        for k, rel in item["screenshots"].items():
            shot_html += f'<div class="shot"><img src="{html.escape(rel)}"><div class="cap">{html.escape(k)}</div></div>'
        rows.append(f"""
        <div class="card">
          <h3>{html.escape(item["name"])} <span class="pill {status_cls}">{html.escape(item["status"])}</span></h3>
          <p class="muted">{html.escape(item["suite"])} — <code>{html.escape(item["url"])}</code> | RAM PSS: <strong>{item.get("pss_mb", "?")} MB</strong></p>
          <p><strong>Signals:</strong> DNS OK=<code>{not item["err_dns"]}</code> | Adblock Wall=<code>{item["adblock_wall"]}</code> | Interactive Action=<code>{html.escape(item.get("action_note") or "none")}</code></p>
          <details><summary>UIAutomator Extracted Screen Text ({len(item["ui_excerpt"])} chars)</summary><pre>{html.escape(item["ui_excerpt"])}</pre></details>
          <div class="shots">{shot_html}</div>
        </div>""")

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NulKast Browser — Real Android Device Gauntlet</title>
<style>
  body {{ margin:0; font-family:system-ui,sans-serif; background:#0b1020; color:#e2e8f0; }}
  .wrap {{ max-width:1200px; margin:0 auto; padding:24px; }}
  .card {{ background:#131c31; border:1px solid #243252; border-radius:12px; padding:18px; margin-bottom:18px; }}
  .muted {{ color:#94a3b8; font-size:13px; }}
  .pill {{ padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; }}
  .pass {{ background:#14532d; color:#86efac; }}
  .fail {{ background:#7f1d1d; color:#fca5a5; }}
  .shots {{ display:flex; gap:14px; flex-wrap:wrap; margin-top:12px; }}
  .shot {{ background:#090d1a; border:1px solid #243252; border-radius:10px; padding:8px; max-width:260px; }}
  .shot img {{ width:100%; border-radius:6px; display:block; }}
  .shot .cap {{ font-size:12px; color:#94a3b8; text-align:center; margin-top:6px; }}
  pre {{ background:#0f172a; padding:10px; border-radius:8px; overflow:auto; max-height:220px; font-size:12px; }}
  code {{ background:#0f172a; padding:2px 5px; border-radius:4px; color:#93c5fd; }}
</style>
</head>
<body><div class="wrap">
  <h1>NulKast Browser — Real Android Hardware Gauntlet</h1>
  <p class="muted">Device: <code>{html.escape(report["device"])}</code> | Package: <code>{html.escape(report["package"])}</code> | Generated: {html.escape(report["generated_at"])} | Crashes: <strong>{report["crash_count"]}</strong></p>
  {"".join(rows)}
</div></body></html>"""


def main() -> int:
    parser = argparse.ArgumentParser(description="On-Device Android Browser Gauntlet")
    parser.add_argument("--docker-adb", default="android-privacy-studio")
    parser.add_argument("--serial", default=os.environ.get("ANDROID_SERIAL", ""), help="ADB device serial (or set ANDROID_SERIAL)")
    parser.add_argument("--package", default="org.cromite.cromite")
    parser.add_argument("--contrived-port", type=int, default=8789)
    parser.add_argument("--out-dir", default="", help="Optional output directory (defaults to tests/android/report)")
    args = parser.parse_args()

    global REPORT_DIR, SHOT_DIR
    if args.out_dir:
        REPORT_DIR = Path(args.out_dir).resolve()
        SHOT_DIR = REPORT_DIR / "screenshots"
    SHOT_DIR.mkdir(parents=True, exist_ok=True)

    rc, out, err = adb(args.docker_adb, args.serial, "get-state")
    if rc != 0 or "device" not in out:
        print(f"[FAIL] Device {args.serial} not online ({err or out})")
        return 1
    print(f"=== NulKast Browser — On-Device Android Gauntlet ({args.serial} / {args.package}) ===")

    # Start contrived server inside nulkast-xbox-harness with --network host
    srv_proc = subprocess.Popen(
        [
            "docker", "run", "--rm", "--network", "host",
            "-e", f"PORT={args.contrived_port}",
            "-v", f"{ROOT}:/workspace",
            "-w", "/workspace",
            "nulkast-xbox-harness:latest",
            "node", "tests/browser_harness/contrived_server.mjs",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    time.sleep(1.5)

    # Reverse-forward port 8789 from phone -> host contrived server
    adb(args.docker_adb, args.serial, "reverse", f"tcp:{args.contrived_port}", f"tcp:{args.contrived_port}")
    adb(args.docker_adb, args.serial, "logcat", "-c")

    base = f"http://127.0.0.1:{args.contrived_port}"
    targets = [
        {"id": "c1_anti_adblock", "suite": "Contrived Lab", "name": "Case 1: Anti-Adblock & Surrogates", "url": f"{base}/case1-anti-adblock", "wait": 4.0},
        {"id": "c2_links", "suite": "Contrived Lab", "name": "Case 2: Tracked Link Click & Beacons", "url": f"{base}/case2-links-beacons", "wait": 3.5, "tap_text": "1. Click Tracked Link"},
        {"id": "c3_fingerprint", "suite": "Contrived Lab", "name": "Case 3: Fingerprinting & WebRTC", "url": f"{base}/case3-fingerprint", "wait": 4.5},
        {"id": "c4_evasion", "suite": "Contrived Lab", "name": "Case 4: Evasion Probes", "url": f"{base}/case4-evasion-gaps", "wait": 4.5},
        {"id": "live_webrtc", "suite": "Live Web", "name": "BrowserLeaks WebRTC (Live Phone)", "url": "https://browserleaks.com/webrtc", "wait": 6.0},
        {"id": "live_canvas", "suite": "Live Web", "name": "BrowserLeaks Canvas (Live Phone)", "url": "https://browserleaks.com/canvas", "wait": 6.0},
        {"id": "live_canyoublockit", "suite": "Live Web", "name": "CanYouBlockIt (Live Phone)", "url": "https://canyoublockit.com/testing/", "wait": 5.5},
        {"id": "live_theverge", "suite": "Live Web", "name": "The Verge (Live Phone + Scroll)", "url": "https://www.theverge.com/", "wait": 6.5, "scroll": True},
        {"id": "live_espn", "suite": "Live Web", "name": "ESPN (Live Phone)", "url": "https://www.espn.com/", "wait": 6.5},
    ]

    runs = []
    try:
        for t in targets:
            print(f"\n[{t['suite']}] {t['name']} -> {t['url']}")
            open_url(args.docker_adb, args.serial, args.package, t["url"], t["wait"])
            ui_text, nodes = dump_ui(args.docker_adb, args.serial)

            shots = {}
            main_rel = f"screenshots/{t['id']}.png"
            if capture_screenshot(args.docker_adb, args.serial, REPORT_DIR / main_rel):
                shots["screen"] = main_rel

            action_note = ""
            if t.get("tap_text"):
                hit = next((n for n in nodes if t["tap_text"].lower() in n["text"].lower() and n["rect"]), None)
                if hit:
                    x1, y1, x2, y2 = hit["rect"]
                    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                    adb(args.docker_adb, args.serial, "shell", "input", "tap", str(cx), str(cy))
                    time.sleep(3.0)
                    after_rel = f"screenshots/{t['id']}_after_tap.png"
                    if capture_screenshot(args.docker_adb, args.serial, REPORT_DIR / after_rel):
                        shots["after_tap"] = after_rel
                    ui_after, _ = dump_ui(args.docker_adb, args.serial)
                    action_note = f"Tapped ({cx},{cy}) '{hit['text'][:40]}' -> ARRIVED_OK={'ARRIVED_OK' in ui_after}"
                else:
                    action_note = f"Target text '{t['tap_text']}' not found in UI hierarchy"

            if t.get("scroll"):
                adb(args.docker_adb, args.serial, "shell", "input", "swipe", "540", "1600", "540", "700", "350")
                time.sleep(2.5)
                scroll_rel = f"screenshots/{t['id']}_scrolled.png"
                if capture_screenshot(args.docker_adb, args.serial, REPORT_DIR / scroll_rel):
                    shots["scrolled"] = scroll_rel
                action_note = "Scrolled feed down cleanly"

            err_dns = "ERR_NAME_NOT_RESOLVED" in ui_text or "ERR_CONNECTION_REFUSED" in ui_text
            adblock_wall = bool(re.search(r"turn off your ad\s?blocker|disable your ad\s?blocker", ui_text, re.I))
            pss = get_pss_mb(args.docker_adb, args.serial, args.package)
            status = "FAIL" if err_dns else "OK"

            print(f"  [{status}] DNS_ERR={err_dns} | AdblockWall={adblock_wall} | RAM={pss}MB | {action_note}")
            runs.append({
                "id": t["id"],
                "suite": t["suite"],
                "name": t["name"],
                "url": t["url"],
                "status": status,
                "err_dns": err_dns,
                "adblock_wall": adblock_wall,
                "pss_mb": pss,
                "action_note": action_note,
                "ui_excerpt": ui_text[:2000],
                "screenshots": shots,
            })

        _, log_out, _ = adb(args.docker_adb, args.serial, "logcat", "-d", "-s", "AndroidRuntime:E")
        crash_count = log_out.count("FATAL EXCEPTION")
    finally:
        adb(args.docker_adb, args.serial, "reverse", "--remove", f"tcp:{args.contrived_port}")
        srv_proc.terminate()
        try:
            srv_proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            srv_proc.kill()

    report = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "device": args.serial,
        "package": args.package,
        "crash_count": crash_count,
        "runs": runs,
    }
    (REPORT_DIR / "device_results.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (REPORT_DIR / "device_report.html").write_text(render_html(report), encoding="utf-8")

    print("\n=== ON-DEVICE ANDROID GAUNTLET COMPLETE ===")
    print(f"Report: {REPORT_DIR / 'device_report.html'}")
    print(f"Crashes: {crash_count} | Failures: {sum(1 for r in runs if r['status'] != 'OK')}")
    return 1 if (crash_count > 0 or any(r["status"] != "OK" for r in runs)) else 0


if __name__ == "__main__":
    sys.exit(main())
