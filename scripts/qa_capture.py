#!/usr/bin/env python3
"""End-to-end Playwright QA capture script for AgentMesh Lab (Stage S3)."""

from __future__ import annotations

import functools
import http.server
import json
import os
import socket
import socketserver
import threading
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
OUT_DIR = ROOT / "qa_screenshots" / "round2"
CHROME_PATH = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


class CorsStaticHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
        # Quiet HTTP server logs
        pass


def get_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def start_server(directory: Path) -> tuple[socketserver.TCPServer, int, threading.Thread]:
    port = get_free_port()
    handler = functools.partial(CorsStaticHandler, directory=str(directory))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port, thread


def main() -> int:
    if not DIST_DIR.exists():
        raise FileNotFoundError(f"dist directory missing at {DIST_DIR}. Run pnpm build first.")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    httpd, port, _thread = start_server(DIST_DIR)
    base_url = f"http://127.0.0.1:{port}/"

    console_errors: list[str] = []
    console_warnings: list[str] = []
    page_errors: list[str] = []
    probe_error_phase = False
    checks: dict[str, Any] = {}
    screenshots: list[dict[str, Any]] = []

    def record_shot(page: Any, name: str) -> None:
        path = OUT_DIR / name
        page.screenshot(path=str(path), full_page=False)
        size = path.stat().st_size if path.exists() else 0
        screenshots.append({"name": name, "path": str(path), "bytes": size})
        print(f"Captured {name} ({size} bytes)")

    try:
        with sync_playwright() as p:
            launch_kwargs: dict[str, Any] = {"headless": True}
            if CHROME_PATH.exists():
                launch_kwargs["executable_path"] = str(CHROME_PATH)

            browser = p.chromium.launch(**launch_kwargs)
            try:
                # Desktop 1440x900
                context = browser.new_context(
                    viewport={"width": 1440, "height": 900},
                    device_scale_factor=2,
                )
                page = context.new_page()

                def on_console(msg: Any) -> None:
                    text = msg.text
                    if msg.type == "error":
                        if probe_error_phase and ("10.0.0.1" in text or "Failed to load resource" in text):
                            return
                        console_errors.append(text)
                    elif msg.type == "warning":
                        console_warnings.append(text)

                page.on("console", on_console)
                page.on("pageerror", lambda err: page_errors.append(str(err)))

                page.goto(base_url, wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(900)

                # Verify conformance marks & zero overflow on desktop
                mark_visibility = {}
                for mark in ("key", "key-save", "input", "send"):
                    loc = page.locator(f'[data-agent-check="{mark}"]')
                    mark_visibility[mark] = loc.count() > 0 and loc.first.is_visible()
                checks["desktop_marks_visible"] = mark_visibility
                checks["desktop_overflow_x"] = page.evaluate(
                    "document.documentElement.scrollWidth > document.documentElement.clientWidth"
                )
                checks["state_hook_present"] = page.evaluate(
                    "Boolean(globalThis.__AGENTMESH_STATE__ && Array.isArray(globalThis.__AGENTMESH_STATE__.nodes))"
                )

                # 1. Desktop initial
                record_shot(page, "01_desktop_initial.png")

                # 2. Click Run Pipeline -> HITL Consent Modal
                page.get_by_role("button", name="Run Pipeline").click()
                dialog = page.locator('[role="dialog"]')
                dialog.wait_for(state="visible", timeout=15000)
                page.wait_for_timeout(300)
                checks["consent_modal_title"] = dialog.locator("#consent-modal-title").inner_text()
                record_shot(page, "02_desktop_consent_modal.png")

                # 3. Approve & Dispatch -> pipeline completes
                dialog.get_by_role("button", name="Approve & Dispatch").click()
                dialog.wait_for(state="hidden", timeout=8000)
                page.wait_for_timeout(600)
                record_shot(page, "03_desktop_pipeline_done.png")

                # 4. Real live audit of Policy Sentinel companion peer
                sentinel_card = page.locator("aside").first
                sentinel_card.get_by_role("button", name="Inspect", exact=True).first.click()
                page.wait_for_selector("text=PASS", timeout=12000)
                page.wait_for_timeout(500)
                record_shot(page, "04_desktop_audit_tab.png")

                # 5. Run a 2nd pipeline, deny via Escape key to exercise cancel path, then open Traces & Diff
                page.get_by_role("button", name="Run Pipeline").click()
                dialog.wait_for(state="visible", timeout=15000)
                page.wait_for_timeout(200)
                page.keyboard.press("Escape")
                dialog.wait_for(state="hidden", timeout=8000)
                page.wait_for_timeout(450)
                page.get_by_role("button", name="Traces & Diff").click()
                page.wait_for_selector("text=Pipeline Steps (5)", timeout=8000)
                page.wait_for_timeout(400)
                record_shot(page, "05_desktop_traces_diff.png")

                # 6. Probe invalid/private URL http://10.0.0.1/ -> clean error + recovery CTA
                probe_error_phase = True
                url_input = page.get_by_label("Custom site manifest URL")
                url_input.fill("http://10.0.0.1/")
                page.get_by_role("button", name="Inspect & Add").click()
                page.wait_for_selector('[role="alert"]', timeout=8000)
                page.wait_for_timeout(350)
                checks["probe_error_alert_visible"] = page.locator('[role="alert"]').is_visible()
                probe_error_phase = False
                record_shot(page, "06_desktop_probe_error.png")

                # 7. Export Spec modal showing 0 FAIL self-check
                page.get_by_role("button", name="Export Spec").click()
                export_dialog = page.locator('[role="dialog"]')
                export_dialog.wait_for(state="visible", timeout=8000)
                page.wait_for_timeout(300)
                checks["export_zero_fail"] = "0 FAIL" in export_dialog.inner_text()
                record_shot(page, "07_desktop_export_modal.png")
                export_dialog.get_by_role("button", name="Close").first.click()
                export_dialog.wait_for(state="hidden", timeout=5000)

                context.close()

                # Mobile 390x844
                mobile_ctx = browser.new_context(
                    viewport={"width": 390, "height": 844},
                    device_scale_factor=2,
                )
                mpage = mobile_ctx.new_page()
                mpage.on(
                    "console",
                    lambda msg: console_errors.append(f"[mobile] {msg.text}")
                    if msg.type == "error"
                    else None,
                )
                mpage.on("pageerror", lambda err: page_errors.append(f"[mobile] {err}"))

                mpage.goto(base_url, wait_until="networkidle", timeout=30000)
                mpage.wait_for_timeout(700)
                checks["mobile_overflow_x"] = mpage.evaluate(
                    "document.documentElement.scrollWidth > document.documentElement.clientWidth"
                )
                # 8. Mobile canvas
                record_shot(mpage, "08_mobile_390x844_canvas.png")

                # 9. Mobile chat
                mpage.get_by_role("button", name="Chat", exact=True).click()
                mpage.wait_for_timeout(400)
                checks["mobile_chat_input_visible"] = mpage.locator(
                    '[data-agent-check="input"]'
                ).is_visible()
                record_shot(mpage, "09_mobile_390x844_chat.png")

                mobile_ctx.close()
            finally:
                browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()

    report = {
        "capturedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "baseUrl": base_url,
        "screenshots": screenshots,
        "checks": checks,
        "consoleErrors": console_errors,
        "consoleWarnings": console_warnings,
        "pageErrors": page_errors,
        "ok": len(console_errors) == 0 and len(page_errors) == 0 and len(screenshots) == 9,
    }
    report_path = OUT_DIR / "qa_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved report to {report_path}")
    print(json.dumps(checks, indent=2))
    if console_errors or page_errors:
        print("ERRORS:", {"consoleErrors": console_errors, "pageErrors": page_errors})
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
