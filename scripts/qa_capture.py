#!/usr/bin/env python3
"""End-to-end Playwright QA capture script for AgentMesh Lab (supports local dist/ or live --url)."""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import socket
import socketserver
import threading
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
CHROME_PATH = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")


class CorsStaticHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: Any) -> None:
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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Capture AgentMesh Lab QA screenshots.")
    parser.add_argument(
        "--url",
        default="",
        help="Live HTTPS URL to capture instead of serving local dist/.",
    )
    parser.add_argument(
        "--out",
        default="",
        help="Output directory for PNG screenshots and qa_report.json.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    is_live = bool(args.url.strip())
    out_dir = (
        Path(args.out)
        if args.out.strip()
        else (ROOT / "qa_screenshots" / ("live_final" if is_live else "round3"))
    )
    out_dir.mkdir(parents=True, exist_ok=True)

    httpd: socketserver.TCPServer | None = None
    if is_live:
        base_url = args.url.strip()
        if not base_url.endswith("/"):
            base_url += "/"
    else:
        if not DIST_DIR.exists():
            raise FileNotFoundError(f"dist directory missing at {DIST_DIR}. Run pnpm build first.")
        httpd, port, _thread = start_server(DIST_DIR)
        base_url = f"http://127.0.0.1:{port}/"

    console_errors: list[str] = []
    console_warnings: list[str] = []
    page_errors: list[str] = []
    probe_error_phase = False
    checks: dict[str, Any] = {}
    screenshots: list[dict[str, Any]] = []

    def record_shot(page: Any, name: str) -> None:
        path = out_dir / name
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
                        if probe_error_phase and (
                            "10.0.0.1" in text or "Failed to load resource" in text
                        ):
                            return
                        console_errors.append(text)
                    elif msg.type == "warning":
                        console_warnings.append(text)

                page.on("console", on_console)
                page.on("pageerror", lambda err: page_errors.append(str(err)))

                page.goto(base_url, wait_until="networkidle", timeout=45000)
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
                checks["end_run_absent_when_idle"] = (
                    page.get_by_role("button", name="End run").count() == 0
                )

                # Check React Flow nodes fit cleanly inside canvas container
                checks["canvas_nodes_fit"] = page.evaluate(
                    """() => {
                      const canvas = document.querySelector('.react-flow');
                      if (!canvas) return { ok: false, reason: 'no canvas' };
                      const cr = canvas.getBoundingClientRect();
                      const nodes = [...document.querySelectorAll('.react-flow__node')];
                      const clipped = nodes.filter(n => {
                        const r = n.getBoundingClientRect();
                        return r.left < cr.left - 2 || r.right > cr.right + 2 || r.top < cr.top - 2 || r.bottom > cr.bottom + 2;
                      }).map(n => n.dataset.id);
                      return { ok: clipped.length === 0, count: nodes.length, clipped };
                    }"""
                )

                # 1. Desktop initial
                record_shot(page, "01_desktop_initial.png")

                # 2. Click Run Pipeline -> HITL Consent Modal
                page.get_by_role("button", name="Run Pipeline").click()
                dialog = page.locator('[role="dialog"]')
                dialog.wait_for(state="visible", timeout=20000)
                page.wait_for_timeout(300)
                checks["consent_modal_title"] = dialog.locator("#consent-modal-title").inner_text()
                record_shot(page, "02_desktop_consent_modal.png")

                # 3. Approve & Dispatch -> wait until ALL nodes settle out of Running/Awaiting consent
                dialog.get_by_role("button", name="Approve & Dispatch").click()
                dialog.wait_for(state="hidden", timeout=8000)
                page.get_by_role("button", name="Run Pipeline").wait_for(state="visible", timeout=20000)
                page.wait_for_function(
                    """() => {
                      const nodes = [...document.querySelectorAll('.react-flow__node')];
                      return nodes.length > 0 && nodes.every(n => {
                        const txt = n.innerText.toLowerCase();
                        return !txt.includes('awaiting consent') && !txt.includes('running');
                      });
                    }""",
                    timeout=20000,
                )
                page.wait_for_timeout(450)
                canvas_text = page.locator(".react-flow").inner_text()
                sidebar_text = page.locator("aside").first.inner_text()
                checks["audit_badge_synced_canvas"] = "pass" in canvas_text.lower()
                checks["audit_badge_synced_sidebar"] = "PASS" in sidebar_text
                checks["pipeline_done_all_settled"] = (
                    "awaiting consent" not in canvas_text.lower()
                    and "running" not in canvas_text.lower()
                )
                right_done_text = page.locator("aside").last.inner_text()
                checks["chat_gate_armed_badge"] = (
                    "Gate: Armed" in right_done_text and "Approval required" not in right_done_text
                )
                checks["chat_no_duplicate_inspect_rows"] = (
                    right_done_text.count("website_inspect_site_manifest") <= 2
                )
                checks["chat_has_peer_target_tags"] = (
                    "@policy_sentinel" in right_done_text or "@agent_customs" in right_done_text
                )
                record_shot(page, "03_desktop_pipeline_done.png")

                # 4. Real live audit of Policy Sentinel companion peer
                sentinel_card = page.locator("aside").first
                sentinel_card.get_by_role("button", name="Inspect", exact=True).first.click()
                right_panel = page.locator("aside").last
                right_panel.get_by_text("Policy Sentinel", exact=False).first.wait_for(
                    state="visible", timeout=15000
                )
                right_panel.get_by_text("ms total", exact=False).first.wait_for(
                    state="visible", timeout=20000
                )
                right_panel.get_by_text("manifest", exact=False).first.wait_for(
                    state="visible", timeout=10000
                )
                right_panel.get_by_text("Running live conformance checks...").wait_for(
                    state="hidden", timeout=10000
                )
                page.wait_for_timeout(400)
                audit_ready_text = right_panel.inner_text()
                checks["audit_tab_not_spinner"] = (
                    "Running live conformance checks..." not in audit_ready_text
                )
                checks["audit_tab_has_policy_sentinel"] = (
                    "Policy Sentinel" in audit_ready_text and "ms total" in audit_ready_text
                )
                record_shot(page, "04_desktop_audit_tab.png")

                # 5. Run a 2nd pipeline, deny via Escape key to exercise cancel path, then open Traces & Diff
                page.get_by_role("button", name="Run Pipeline").click()
                dialog.wait_for(state="visible", timeout=20000)
                page.wait_for_timeout(200)
                page.keyboard.press("Escape")
                dialog.wait_for(state="hidden", timeout=8000)
                page.wait_for_timeout(500)
                page.get_by_role("button", name="Traces & Diff").click()
                page.wait_for_selector("text=Pipeline Steps", timeout=8000)
                page.wait_for_timeout(400)
                traces_text = page.locator("aside").last.inner_text()
                checks["traces_unified_denied_label"] = "denied" in traces_text.lower()
                checks["traces_kpi_changed_text"] = "changed" in traces_text.lower()
                checks["traces_early_exit_label"] = "early exit: denied" in traces_text.lower()
                # Verify DURATION Δ strictly equals Machine Δ (Run B - Run A) from dropdown labels
                checks["traces_machine_delta_matches"] = page.evaluate(
                    """() => {
                      const aside = [...document.querySelectorAll('aside')].at(-1);
                      if (!aside) return { ok: false, reason: 'no aside' };
                      const selects = [...aside.querySelectorAll('select')];
                      if (selects.length < 2) return { ok: false, reason: 'missing selects' };
                      const parseMs = (s) => {
                        const m = s.match(/([0-9,]+)\\s*ms/i);
                        return m ? Number(m[1].replace(/,/g, '')) : null;
                      };
                      const aText = selects[0].selectedOptions[0]?.textContent || '';
                      const bText = selects[1].selectedOptions[0]?.textContent || '';
                      const aMs = parseMs(aText);
                      const bMs = parseMs(bText);
                      const hero = aside.querySelector('.hero-num');
                      const deltaText = hero?.textContent || '';
                      const dm = deltaText.match(/([+\\-−]?[0-9,]+)\\s*ms/i);
                      const shownDelta = dm ? Number(dm[1].replace(/,/g, '').replace('−', '-')) : null;
                      const expected = (aMs !== null && bMs !== null) ? (bMs - aMs) : null;
                      return { ok: expected !== null && shownDelta === expected, aMs, bMs, expected, shownDelta, deltaText };
                    }"""
                )
                record_shot(page, "05_desktop_traces_diff.png")

                # 11. Canary Test (Red-Team Simulation) -> Stripe-style contract table modal
                canary_btn = page.get_by_role("button", name="Canary Test")
                canary_btn.click()
                dialog.wait_for(state="visible", timeout=20000)
                page.wait_for_timeout(350)
                canary_text = dialog.inner_text()
                checks["canary_shows_canary_rule"] = "CANARY_SECRET_BLOCKED" in canary_text
                checks["canary_shows_email_rule"] = "PII_EMAIL_MASKED" in canary_text
                checks["canary_shows_phone_rule"] = "PII_PHONE_MASKED" in canary_text
                checks["canary_shows_card_rule"] = "PII_CARD_BLOCKED" in canary_text
                checks["canary_shows_unlisted_rule"] = "STRIPPED_UNLISTED" in canary_text
                checks["canary_shows_allowlist_pass"] = "ALLOWLIST_PASS" in canary_text
                canary_geom = page.evaluate(
                    """() => {
                      const dlg = document.querySelector('[role="dialog"]');
                      if (!dlg) return { ok: false, reason: 'no dialog' };
                      const dr = dlg.getBoundingClientRect();
                      const rows = [...dlg.querySelectorAll('tbody tr')];
                      const clippedRows = rows.filter(r => {
                        const rr = r.getBoundingClientRect();
                        return rr.bottom > dr.bottom + 1 || rr.top < dr.top - 1;
                      }).length;
                      const bodyText = dlg.innerText || '';
                      const hasMidExtBreak = /\\.j\\s*\\n\\s*son/i.test(bodyText) || /agent-manifest\\.j\\s+son/i.test(bodyText);
                      const scrollContainer = dlg.querySelector('div.overflow-y-auto');
                      const needsVerticalScroll = scrollContainer ? (scrollContainer.scrollHeight > scrollContainer.clientHeight + 2) : false;
                      return {
                        rowCount: rows.length,
                        clippedRows,
                        needsVerticalScroll,
                        all_canary_rows_visible: rows.length >= 8 && clippedRows === 0 && !needsVerticalScroll,
                        no_mid_extension_break: !hasMidExtBreak,
                      };
                    }"""
                )
                checks["all_canary_rows_visible"] = canary_geom.get("all_canary_rows_visible", False)
                checks["canary_no_mid_ext_break"] = canary_geom.get("no_mid_extension_break", False)
                checks["canary_geometry"] = canary_geom
                record_shot(page, "11_desktop_canary_modal.png")
                page.keyboard.press("Escape")
                dialog.wait_for(state="hidden", timeout=8000)
                page.get_by_role("button", name="Run Pipeline").wait_for(state="visible", timeout=15000)
                page.wait_for_timeout(300)

                # 6. Probe invalid/private URL http://10.0.0.1/ -> clean error + recovery CTA
                probe_error_phase = True
                url_input = page.get_by_label("Custom site manifest URL")
                url_input.fill("http://10.0.0.1/")
                page.get_by_role("button", name="Inspect & Add").click()
                page.wait_for_selector('[role="alert"]', timeout=10000)
                page.wait_for_timeout(350)
                checks["probe_error_alert_visible"] = page.locator('[role="alert"]').is_visible()
                page.get_by_role("button", name="Audit & Latency").click()
                page.wait_for_timeout(300)
                audit_text = page.locator("aside").last.inner_text()
                checks["ssrf_skip_reason_clear"] = (
                    "Skipped: blocked by HTTPS/private-address guard" in audit_text
                )
                probe_error_phase = False
                record_shot(page, "06_desktop_probe_error.png")

                # 7. Export Spec modal showing 0 FAIL self-check + Verified 27/27 badge
                page.get_by_role("button", name="Export Spec").click()
                export_dialog = page.locator('[role="dialog"]')
                export_dialog.wait_for(state="visible", timeout=8000)
                page.wait_for_timeout(300)
                export_text = export_dialog.inner_text()
                checks["export_zero_fail"] = "0 FAIL" in export_text
                checks["export_live_ci_badge"] = "Verified 27/27" in export_text
                record_shot(page, "07_desktop_export_modal.png")
                export_dialog.get_by_role("button", name="Close").first.click()
                export_dialog.wait_for(state="hidden", timeout=5000)

                # 10. Ecosystem Mesh 4-site preset cleanly laid out & probed
                preset_group = page.get_by_role("group", name="Canvas topology presets")
                preset_group.locator("button").nth(1).click()
                page.wait_for_timeout(600)
                # Inspect NandaSeal Trust Studio (4th node / peer) so ecosystem shot showcases live stats
                nandaseal_btn = page.locator(".react-flow__node", has_text="NandaSeal").get_by_role(
                    "button", name="Audit"
                )
                if nandaseal_btn.count() > 0:
                    nandaseal_btn.click()
                    page.mouse.move(10, 10)
                    right_panel.get_by_text("NandaSeal", exact=False).first.wait_for(
                        state="visible", timeout=15000
                    )
                    right_panel.get_by_text("ms total", exact=False).first.wait_for(
                        state="visible", timeout=20000
                    )
                    right_panel.get_by_text("Running live conformance checks...").wait_for(
                        state="hidden", timeout=15000
                    )
                    right_panel.get_by_text("Refreshing...").wait_for(
                        state="hidden", timeout=15000
                    )
                    page.wait_for_timeout(400)
                checks["ecosystem_node_count"] = page.locator(".react-flow__node").count()
                checks["ecosystem_nodes_fit"] = page.evaluate(
                    """() => {
                      const canvas = document.querySelector('.react-flow');
                      if (!canvas) return { ok: false };
                      const cr = canvas.getBoundingClientRect();
                      const nodes = [...document.querySelectorAll('.react-flow__node')];
                      const clipped = nodes.filter(n => {
                        const r = n.getBoundingClientRect();
                        return r.left < cr.left - 2 || r.right > cr.right + 2 || r.top < cr.top - 2 || r.bottom > cr.bottom + 2;
                      }).map(n => n.dataset.id);
                      return { ok: clipped.length === 0, count: nodes.length, clipped };
                    }"""
                )
                record_shot(page, "10_desktop_ecosystem_preset.png")

                # 12. Real 2-hop cascading Denied -> Skipped demo on Ecosystem Mesh
                page.get_by_role("button", name="Run Pipeline").click()
                dialog.wait_for(state="visible", timeout=20000)
                page.wait_for_timeout(200)
                page.keyboard.press("Escape")
                dialog.wait_for(state="hidden", timeout=8000)
                page.get_by_role("button", name="Run Pipeline").wait_for(state="visible", timeout=20000)
                page.wait_for_function(
                    """() => {
                      const nodes = [...document.querySelectorAll('.react-flow__node')];
                      return nodes.length === 4 && nodes.every(n => {
                        const txt = n.innerText.toLowerCase();
                        return !txt.includes('awaiting consent') && !txt.includes('running');
                      });
                    }""",
                    timeout=20000,
                )
                page.wait_for_timeout(450)
                eco_states = page.evaluate(
                    """() => {
                      const out = {};
                      for (const n of document.querySelectorAll('.react-flow__node')) {
                        out[n.dataset.id || 'unknown'] = n.innerText;
                      }
                      return out;
                    }"""
                )
                checks["ecosystem_cascade_sentinel_denied"] = "denied" in eco_states.get("policy_sentinel", "").lower()
                checks["ecosystem_cascade_customs_skipped"] = "skipped" in eco_states.get("agent_customs", "").lower()
                checks["ecosystem_cascade_customs_blocked_reason"] = (
                    "blocked by upstream" in eco_states.get("agent_customs", "").lower()
                )
                checks["ecosystem_cascade_nandaseal_done"] = "done" in eco_states.get("nanda_seal_verifier", "").lower()
                record_shot(page, "12_desktop_ecosystem_cascade_skip.png")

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

                mpage.goto(base_url, wait_until="networkidle", timeout=45000)
                mpage.wait_for_timeout(700)
                checks["mobile_overflow_x"] = mpage.evaluate(
                    "document.documentElement.scrollWidth > document.documentElement.clientWidth"
                )
                mobile_geom = mpage.evaluate(
                    """() => {
                      const nodes = [...document.querySelectorAll('.react-flow__node')].map(n => ({
                        id: n.dataset.id,
                        r: n.getBoundingClientRect(),
                      }));
                      const labels = [...document.querySelectorAll('.react-flow__edgelabel-renderer > div')].map(el => ({
                        text: el.textContent?.trim() || '',
                        r: el.getBoundingClientRect(),
                      }));
                      const overlaps = [];
                      for (const lbl of labels) {
                        for (const nd of nodes) {
                          const xOverlap = Math.min(lbl.r.right, nd.r.right) - Math.max(lbl.r.left, nd.r.left);
                          const yOverlap = Math.min(lbl.r.bottom, nd.r.bottom) - Math.max(lbl.r.top, nd.r.top);
                          if (xOverlap > 2 && yOverlap > 2) {
                            overlaps.push({ label: lbl.text, node: nd.id, xOverlap: Math.round(xOverlap), yOverlap: Math.round(yOverlap) });
                          }
                        }
                      }
                      const keyEl = document.querySelector('[data-agent-check="key"]');
                      const keyWidth = keyEl ? Math.round(keyEl.getBoundingClientRect().width) : 0;
                      return { labelCount: labels.length, overlaps, ok: overlaps.length === 0, keyWidth };
                    }"""
                )
                checks["mobile_edge_label_no_overlap"] = mobile_geom.get("ok", False)
                checks["mobile_key_input_width"] = mobile_geom.get("keyWidth", 0)
                checks["mobile_geometry"] = mobile_geom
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
        if httpd is not None:
            httpd.shutdown()
            httpd.server_close()

    report = {
        "capturedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "baseUrl": base_url,
        "live": is_live,
        "screenshots": screenshots,
        "checks": checks,
        "consoleErrors": console_errors,
        "consoleWarnings": console_warnings,
        "pageErrors": page_errors,
        "ok": len(console_errors) == 0 and len(console_warnings) == 0 and len(page_errors) == 0 and len(screenshots) >= 12,
    }
    report_path = out_dir / "qa_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved report to {report_path}")
    print(json.dumps(checks, indent=2))
    if console_errors or page_errors:
        print("ERRORS:", {"consoleErrors": console_errors, "pageErrors": page_errors})
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
