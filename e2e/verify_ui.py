#!/usr/bin/env python3
"""Playwright E2E + Visual Inspection Suite for Thesis Studio (R3 E5 Proofs 1-7).
Uses ONLY isolated sandbox copies of fictional synthetic fixtures.
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
SANDBOX = REPO / "e2e" / "sandbox"
SHOTS = Path(os.environ.get("THESIS_STUDIO_E2E_SHOTS", SANDBOX / "screenshots"))
BRIDGE_PORT = 1421
WEB_PORT = 4173


def wait_http(url: str, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Timed out waiting for {url}")


def use_smoke_runner() -> None:
    """Point the app at a missing Rscript so the suite behaves the same with or without R."""
    body = json.dumps({"cmd": "set_rscript_path", "args": {"path": "/nonexistent/Rscript"}}).encode()
    req = urllib.request.Request(
        f"http://127.0.0.1:{BRIDGE_PORT}/rpc", data=body, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        if not json.load(r)["ok"]:
            raise RuntimeError("Could not select the smoke runner")


def has_horiz_overflow(page) -> bool:
    return page.evaluate(
        "() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2"
    )


def main() -> int:
    if SANDBOX.exists():
        shutil.rmtree(SANDBOX)
    SANDBOX.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)

    v38_copy = SANDBOX / "v38_fictional"
    ew_copy = SANDBOX / "eduwell_fictional"
    custom_copy = SANDBOX / "custom_study_fictional"
    exports_dir = SANDBOX / "exports"
    relocated_dir = SANDBOX / "relocated"
    shutil.copytree(REPO / "fixtures" / "v38_fictional", v38_copy)
    shutil.copytree(REPO / "fixtures" / "eduwell_fictional", ew_copy)
    shutil.copytree(REPO / "fixtures" / "custom_study_fictional", custom_copy)
    exports_dir.mkdir(parents=True, exist_ok=True)

    db_path = SANDBOX / "thesis_studio_e2e.sqlite"
    bridge_bin = REPO / "src-tauri" / "target" / "debug" / "preview_bridge"
    if not bridge_bin.is_file():
        print("Building preview_bridge...")
        subprocess.run(
            ["cargo", "build", "--manifest-path", str(REPO / "src-tauri/Cargo.toml"), "--bin", "preview_bridge"],
            check=True,
        )

    env = os.environ.copy()
    env["THESIS_STUDIO_BRIDGE_PORT"] = str(BRIDGE_PORT)
    env["THESIS_STUDIO_DB_PATH"] = str(db_path)
    env["THESIS_STUDIO_DEMO_FIXTURES"] = (
        f"Demo: V38 Fictional={v38_copy};Demo: EduWell-2026={ew_copy};Demo: Custom R Study={custom_copy}"
    )

    bridge_proc = subprocess.Popen([str(bridge_bin)], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    web_proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(WEB_PORT), "--bind", "127.0.0.1", "--directory", str(REPO / "dist")],
        cwd=str(REPO),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    console_errors = []
    report = {"checks": {}, "overflow": {}, "timings_ms": {}}
    t0 = time.time()

    try:
        wait_http(f"http://127.0.0.1:{BRIDGE_PORT}/health")
        wait_http(f"http://127.0.0.1:{WEB_PORT}/")
        use_smoke_runner()

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
            context = browser.new_context(viewport={"width": 1366, "height": 840})
            page = context.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )

            # 1. Open V38 Fictional Demo & verify Overview + Gate
            t_step = time.time()
            page.goto(f"http://127.0.0.1:{WEB_PORT}/", wait_until="domcontentloaded")
            page.get_by_role("button", name="Demo: V38 Fictional").wait_for(timeout=10000)
            page.get_by_role("button", name="Demo: V38 Fictional").click()
            page.get_by_text("FRZ-SYNTH-2026-12-01").wait_for(timeout=10000)
            page.wait_for_timeout(400)
            report["timings_ms"]["open_v38_overview"] = round((time.time() - t_step) * 1000)
            report["overflow"]["1366x840_overview"] = has_horiz_overflow(page)
            page.screenshot(path=str(SHOTS / "01_research_overview_en.png"), full_page=True)

            # V2.2 Quick Evidence Search check
            search_box = page.get_by_label("Quick Evidence Search")
            search_box.fill("Heywood")
            page.locator(".search-hit").first.wait_for(timeout=5000)
            assert "Heywood" in page.locator(".search-results").inner_text()
            search_box.fill("")
            report["checks"]["quick_evidence_search"] = True

            # Verify Stage 06 blocked gate
            page.get_by_role("button", name="Analysis & Monitor").click()
            page.get_by_role("button", name="Primary Structural Model & Bootstrap").click()
            page.wait_for_timeout(300)
            launch_btn = page.get_by_role("button", name="Launch Blocked by Gate")
            assert launch_btn.is_disabled(), "Stage 06 must be blocked!"
            assert page.get_by_text("approval_stage06").first.is_visible()
            report["checks"]["stage_06_blocked_no_bypass"] = True
            page.screenshot(path=str(SHOTS / "02_gate_blocked_stage06.png"), full_page=True)

            # 2. Launch permitted smoke job, navigate away to check persistent banner, return to Monitor
            t_step = time.time()
            page.get_by_role("button", name="Parallel Preflight Smoke Test").click()
            page.get_by_role("button", name="Request Launch...").click()
            # Keyboard Escape cancels dialog safely
            page.keyboard.press("Escape")
            assert not page.get_by_role("dialog").is_visible(), "Escape must close ConfirmDialog"
            report["checks"]["confirm_dialog_escape"] = True

            page.get_by_role("button", name="Request Launch...").click()
            page.get_by_role("checkbox").check()
            page.get_by_role("button", name="Confirm & Launch").click()

            # Immediately navigate to Research to verify persistent banner!
            page.wait_for_timeout(250)
            page.get_by_role("button", name="Research").click()
            page.get_by_role("status").get_by_text("Active study job in progress").wait_for(timeout=5000)
            report["checks"]["persistent_active_job_banner"] = True
            page.screenshot(path=str(SHOTS / "03_active_job_banner.png"), full_page=False)

            page.get_by_role("button", name="Open Monitor").click()
            # Wait until smoke job exits
            page.get_by_text("COMPLETED_STAGE").first.wait_for(timeout=15000)
            page.wait_for_timeout(600)
            assert page.get_by_text("Process Exited").first.is_visible()
            assert page.get_by_text("Review Required").first.is_visible()
            report["checks"]["smoke_job_completed_not_auto_verified"] = True
            report["timings_ms"]["smoke_job_workflow"] = round((time.time() - t_step) * 1000)
            page.screenshot(path=str(SHOTS / "04_monitor_smoke_complete.png"), full_page=True)

            # 3. Results Explorer: Forest plot + Fit chart + precision toggle + restricted hidden
            page.get_by_role("button", name="Results & Compare").click()
            page.get_by_text("Coefficient & Confidence Interval Forest Plot").wait_for(timeout=8000)
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS / "05_results_forest_plot.png"), full_page=True)

            # Toggle precision on source table and check exact raw stored float + NA
            page.get_by_role("button", name="Display: 4 decimals").click()
            assert page.get_by_text("0.2841920144").first.is_visible()
            assert page.get_by_text("NA").first.is_visible()
            report["checks"]["precision_toggle_and_na_preserved"] = True

            # Open MD01 Fit chart
            page.get_by_role("button", name="20261205_160000_md01_diagnostics/md01_fit_comparison.csv").click()
            page.get_by_text("Measurement Model Fit Profile").wait_for(timeout=6000)
            page.wait_for_timeout(400)
            page.screenshot(path=str(SHOTS / "06_results_fit_chart.png"), full_page=True)

            # Open Stage 05 inadmissible CFA view (Heywood warning + INADMISSIBLE chart label)
            page.get_by_role("button", name="20261204_140000_stage05_cfa_inadmissible/cfa_fit_summary.csv").click()
            page.get_by_text("Heywood case").first.wait_for(timeout=6000)
            page.wait_for_timeout(400)
            report["checks"]["stage05_inadmissible_visible"] = True
            page.screenshot(path=str(SHOTS / "06b_stage05_inadmissible_cfa.png"), full_page=True)

            # Verify restricted artifact hidden by default
            page.get_by_role("button", name="branch_influence_cv_RESTRICTED.csv").click()
            page.get_by_text("Reveal Restricted Artifact").wait_for(timeout=5000)
            report["checks"]["restricted_hidden_by_default"] = True

            # 4. Comparison Studio: Compatible SPSS match + Drift + Incompatible SmartPLS + Export button
            page.get_by_role("tab", name="Comparison Studio").click()
            page.get_by_role("button", name="Reconcile Sources").click()
            page.get_by_text("Out of Tolerance").first.wait_for(timeout=6000)
            page.get_by_text("Within Tolerance").first.wait_for(timeout=6000)
            assert page.get_by_role("button", name="Export Comparison Record (Markdown)").is_visible()
            page.get_by_text("Comparison Sensitivity & Parity Chart").wait_for(timeout=5000)
            assert page.get_by_role("button", name="Export SVG").first.is_visible()
            assert page.get_by_role("button", name="Export PNG (3×)").first.is_visible()
            page.wait_for_timeout(400)
            report["checks"]["comparison_seq_par_drift_detected"] = True
            report["checks"]["comparison_sensitivity_chart"] = True
            page.screenshot(path=str(SHOTS / "15_comparison_sensitivity_chart.png"), full_page=True)

            page.get_by_role("button", name="Preset: R OLS vs SmartPLS").click()
            page.get_by_role("button", name="Reconcile Sources").click()
            page.get_by_text("Different Estimands (Side-by-Side)").first.wait_for(timeout=6000)
            page.wait_for_timeout(300)
            report["checks"]["comparison_smartpls_incompatible"] = True
            page.screenshot(path=str(SHOTS / "07_comparison_studio.png"), full_page=True)

            # 5. Evidence & Reports: Visual Lineage Graph + Bidirectional Lineage + Passport diff + Report + Academic Bundle + Advisory Explainer + Archive
            page.get_by_role("button", name="Evidence & Reports").click()
            page.get_by_text("Bidirectional Evidence Lineage Explorer").wait_for(timeout=6000)
            page.get_by_text("Visual Lineage Graph").wait_for(timeout=6000)
            assert page.locator(".lineage-canvas svg").count() >= 1
            page.wait_for_timeout(400)
            report["checks"]["visual_lineage_graph_rendered"] = True
            page.screenshot(path=str(SHOTS / "14_lineage_graph_visual.png"), full_page=True)

            page.get_by_text("stage_06").first.wait_for(timeout=5000)
            # Switch root type to artifact (stage06_seq) and verify reverse trace reaches H1
            page.locator("#lin-type").select_option("artifact")
            s06_opt = page.evaluate(
                """() => {
                    const sel = document.querySelector('#lin-id');
                    const opt = Array.from(sel.options).find(o => o.text.includes('stage06_seq') && o.text.endsWith('.csv'));
                    return opt ? opt.value : '';
                }"""
            )
            if s06_opt:
                page.locator("#lin-id").select_option(s06_opt)
                page.get_by_text("H1").first.wait_for(timeout=5000)
                upstream_text = page.locator(".gate-item").first.inner_text()
                assert "H1" in upstream_text and "H4" not in upstream_text, f"Unexpected upstream lineage: {upstream_text}"
                report["checks"]["bidirectional_lineage_verified"] = True
            page.get_by_role("button", name="Diff Selected Passports").click()
            page.get_by_text("do NOT prove identical numeric results").wait_for(timeout=5000)
            page.screenshot(path=str(SHOTS / "08_evidence_lineage_passport.png"), full_page=True)

            page.get_by_role("tab", name="Reports & Annotations").click()
            page.get_by_text("Thesis Studio Evidence Summary").wait_for(timeout=5000)
            page.get_by_placeholder("Local export directory (e.g., /path/to/exports)").fill(str(exports_dir))
            page.get_by_role("button", name="Export Report Files").click()
            page.get_by_text("Exported Markdown to").wait_for(timeout=5000)
            report["checks"]["report_exported"] = True
            page.screenshot(path=str(SHOTS / "09_report_preview.png"), full_page=True)

            # V2.1 Academic Bundle Export (AR DOCX + HTML/PDF + MD + CSV) + strict XML validation
            page.get_by_label("Export language").select_option("ar")
            page.get_by_role("button", name="Export Academic Bundle (DOCX + HTML/PDF + MD + CSV)").click()
            page.get_by_text("Academic bundle exported (AR)").wait_for(timeout=8000)
            docx_files = list(exports_dir.glob("thesis_studio_apa7_ar_*.docx"))
            html_files = list(exports_dir.glob("thesis_studio_printable_ar_*.html"))
            assert len(docx_files) == 1 and len(html_files) == 1, f"Expected AR DOCX/HTML, found {docx_files}, {html_files}"
            with zipfile.ZipFile(docx_files[0], "r") as zf:
                names = set(zf.namelist())
                required_xml = {
                    "[Content_Types].xml",
                    "_rels/.rels",
                    "word/_rels/document.xml.rels",
                    "word/styles.xml",
                    "word/document.xml",
                }
                assert required_xml.issubset(names), f"Missing DOCX entries: {required_xml - names}"
                for entry in required_xml:
                    data = zf.read(entry)
                    ET.fromstring(data)
                    assert b"RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT" not in data
            report["checks"]["academic_bundle_docx_xml_valid"] = True

            # Printable preview modal open & close
            page.get_by_role("button", name="Printable Preview (PDF)").click()
            page.get_by_role("dialog", name="Printable APA 7 Report Preview").wait_for(timeout=5000)
            page.get_by_role("dialog", name="Printable APA 7 Report Preview").get_by_role("button", name="Close").click()
            report["checks"]["printable_preview_modal"] = True

            # V3 Advisory Explainer (AR draft + save annotation)
            page.get_by_role("tab", name="Advisory Explainer").click()
            page.locator("#exp-locale").select_option("ar")
            page.get_by_role("button", name="Generate Explanation & Draft").click()
            page.get_by_text("راجع مقابل مخرجات R").first.wait_for(timeout=6000)
            page.get_by_role("button", name="Save Draft as Human Annotation").click()
            page.get_by_text("Saved draft paragraph as a separate human-authored annotation.").wait_for(timeout=6000)
            page.wait_for_timeout(300)
            report["checks"]["advisory_explainer_ar_verified"] = True
            page.screenshot(path=str(SHOTS / "16_academic_export_and_explainer_ar.png"), full_page=True)

            page.get_by_role("tab", name="Portable Archive").click()
            zip_out = exports_dir / "v38_fictional_bundle.zip"
            page.get_by_placeholder("Destination .zip path").fill(str(zip_out))
            page.get_by_role("button", name="Export Portable Evidence Archive (.zip)").click()
            page.get_by_text("aggregate_non_sensitive").wait_for(timeout=5000)
            page.get_by_placeholder("Source archive .zip path").fill(str(zip_out))
            page.get_by_placeholder("Empty target directory").fill(str(relocated_dir))
            page.get_by_role("button", name="Validate & Import Archive (.zip)").click()
            page.get_by_text("source_data_unavailable").first.wait_for(timeout=5000)
            report["checks"]["archive_export_and_relocated_import"] = True

            # V2.1 Environment Doctor in Settings
            page.get_by_role("button", name="Settings").click()
            page.get_by_text("R & renv.lock Environment Doctor (Read-Only)").wait_for(timeout=6000)
            page.get_by_text("4.6.2").first.wait_for(timeout=6000)
            page.get_by_text("lavaan").first.wait_for(timeout=6000)
            page.get_by_text("renv::restore(prompt = TRUE)").first.wait_for(timeout=6000)
            page.wait_for_timeout(300)
            report["checks"]["env_doctor_renv_verified"] = True
            page.screenshot(path=str(SHOTS / "13_env_doctor_settings.png"), full_page=True)

            # Keyboard-only navigation across primary nav tabs
            research_nav = page.get_by_role("button", name="Research", exact=True)
            research_nav.focus()
            page.keyboard.press("Enter")
            page.get_by_text("FRZ-SYNTH-2026-12-01").wait_for(timeout=5000)
            page.keyboard.press("Tab")
            # Next focusable nav item is Analysis & Monitor
            page.get_by_role("button", name="Analysis & Monitor").focus()
            page.keyboard.press("Enter")
            page.get_by_text("Approved Analysis Catalog").wait_for(timeout=5000)
            page.get_by_role("button", name="Results & Compare").focus()
            page.keyboard.press("Enter")
            page.get_by_text("Registered Workspace Artifacts").wait_for(timeout=5000)
            report["checks"]["keyboard_nav_tabs"] = True

            # 6. Arabic RTL check + 1920x1080 + 125% (1092x614) + min window (1024x680)
            page.get_by_role("button", name="Research", exact=True).click()
            page.get_by_role("button", name="Switch interface language").click()
            page.wait_for_timeout(300)
            dir_attr = page.evaluate("() => document.documentElement.dir")
            assert dir_attr == "rtl", f"Expected RTL dir, got {dir_attr}"
            report["checks"]["arabic_rtl_active"] = True
            report["overflow"]["1366x840_rtl"] = has_horiz_overflow(page)
            page.screenshot(path=str(SHOTS / "10_arabic_rtl_overview.png"), full_page=True)

            # Switch back to EN and check responsive viewports
            page.get_by_role("button", name="Switch interface language").click()
            page.set_viewport_size({"width": 1920, "height": 1080})
            page.wait_for_timeout(200)
            report["overflow"]["1920x1080_overview"] = has_horiz_overflow(page)
            page.set_viewport_size({"width": 1092, "height": 614})
            page.wait_for_timeout(200)
            report["overflow"]["1092x614_125pct_scale"] = has_horiz_overflow(page)
            page.set_viewport_size({"width": 1024, "height": 680})
            page.wait_for_timeout(200)
            report["overflow"]["1024x680_min_window"] = has_horiz_overflow(page)
            page.set_viewport_size({"width": 1366, "height": 840})

            # 7. Second distinct fictional adapter: EduWell-2026 (overview + catalog)
            page.get_by_role("button", name="Demo: EduWell-2026").click()
            page.get_by_text("FRZ-EDUWELL-2026-12").wait_for(timeout=10000)
            page.wait_for_timeout(300)
            assert page.get_by_text("EW-H1").first.is_visible()
            assert not page.get_by_text("FRZ-SYNTH-2026-12-01").is_visible()
            report["checks"]["eduwell_second_adapter_isolated"] = True
            page.screenshot(path=str(SHOTS / "11_eduwell_second_study.png"), full_page=True)

            page.get_by_role("button", name="Analysis & Monitor").click()
            page.get_by_text("ew03_multilevel").wait_for(timeout=6000) if page.get_by_text("EW-03").count() == 0 else page.get_by_text("EW-03").first.wait_for(timeout=6000)
            assert page.get_by_text("Multilevel Campus-Nested Model").first.is_visible()
            assert page.get_by_text("stage_06").count() == 0
            page.wait_for_timeout(300)
            report["checks"]["eduwell_catalog_no_v38_leak"] = True
            page.screenshot(path=str(SHOTS / "12_eduwell_catalog.png"), full_page=True)

            # 8. Generic Adapter (custom_study_fictional) + Diagnostics chart + Manifest Wizard scan
            page.get_by_role("button", name="Research", exact=True).click()
            page.get_by_role("button", name="Demo: Custom R Study").click()
            page.get_by_text("FRZ-CUSTOM-2026-12").wait_for(timeout=10000)
            assert page.get_by_text("CH1").first.is_visible()
            assert page.get_by_text("FRZ-SYNTH-2026-12-01").count() == 0
            page.get_by_role("button", name="Results & Compare").click()
            page.get_by_text("missingness_diagnostics.csv").first.click()
            page.get_by_text("Missingness & Diagnostic Profile").wait_for(timeout=6000)
            report["checks"]["custom_study_diagnostic_chart"] = True

            page.get_by_role("button", name="Research", exact=True).click()
            page.get_by_role("button", name="Manifest Wizard").click()
            page.get_by_label("Study folder path to scan").fill(str(custom_copy))
            page.get_by_role("button", name="Scan Folder (Read-Only)").click()
            page.get_by_text("Suggested: custom_r_study").wait_for(timeout=6000)
            page.get_by_text("renv.lock detected").wait_for(timeout=6000)
            page.wait_for_timeout(300)
            report["checks"]["manifest_wizard_scan_verified"] = True
            page.screenshot(path=str(SHOTS / "17_custom_study_and_wizard.png"), full_page=True)

            browser.close()

        report["console_errors"] = console_errors
        report["total_duration_s"] = round(time.time() - t0, 2)
        report["all_passed"] = (
            (len(console_errors) == 0)
            and all(report["checks"].values())
            and not any(report["overflow"].values())
        )
        print(json.dumps(report, indent=2))
        return 0 if report["all_passed"] else 1
    finally:
        bridge_proc.terminate()
        web_proc.terminate()
        try:
            bridge_proc.wait(timeout=5)
            web_proc.wait(timeout=5)
        except Exception:
            bridge_proc.kill()
            web_proc.kill()


if __name__ == "__main__":
    sys.exit(main())
