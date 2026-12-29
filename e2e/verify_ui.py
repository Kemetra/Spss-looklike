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
        """() => [document.documentElement, document.querySelector('.main-content')]
            .some((el) => el && el.scrollWidth > el.clientWidth + 2)"""
    )


def main() -> int:
    if SANDBOX.exists():
        shutil.rmtree(SANDBOX)
    SANDBOX.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)

    garden_copy = SANDBOX / "garden_fictional"
    ew_copy = SANDBOX / "eduwell_fictional"
    custom_copy = SANDBOX / "custom_study_fictional"
    exports_dir = SANDBOX / "exports"
    relocated_dir = SANDBOX / "relocated"
    shutil.copytree(REPO / "fixtures" / "garden_fictional", garden_copy)
    shutil.copytree(REPO / "fixtures" / "eduwell_fictional", ew_copy)
    shutil.copytree(REPO / "fixtures" / "custom_study_fictional", custom_copy)
    exports_dir.mkdir(parents=True, exist_ok=True)

    db_path = SANDBOX / "thesis_studio_e2e.sqlite"
    bridge_bin = REPO / "src-tauri" / "target" / "debug" / "preview_bridge"
    if not bridge_bin.is_file():
        print("Building preview_bridge...")
        subprocess.run(
            ["cargo", "build", "--manifest-path", str(REPO / "src-tauri/Cargo.toml"), "-p", "preview_bridge"],
            check=True,
        )

    env = os.environ.copy()
    env["THESIS_STUDIO_BRIDGE_PORT"] = str(BRIDGE_PORT)
    env["THESIS_STUDIO_DB_PATH"] = str(db_path)
    env["THESIS_STUDIO_DEMO_FIXTURES"] = (
        f"Demo: Home Gardening={garden_copy};Demo: EduWell-2026={ew_copy};Demo: Custom R Study={custom_copy}"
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
            browser = p.chromium.launch(
                headless=True,
                args=["--no-sandbox"],
                executable_path=os.environ.get("THESIS_STUDIO_E2E_CHROMIUM") or None,
            )
            context = browser.new_context(viewport={"width": 1366, "height": 840})
            page = context.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )

            STUDY = ["Study", "Analyses", "Results", "Report"]

            def nav(name):
                """An entry of the menu, or a page of the study in a folder."""
                if name in STUDY:
                    page.locator('[data-menu="study"]').click()
                    page.wait_for_timeout(150)
                    if page.locator(".study-pages").count():
                        page.locator(".study-pages button").nth(STUDY.index(name)).click()
                else:
                    page.locator(".nav-item", has_text=name).click()

            def tab(name):
                page.get_by_role("tab", name=name, exact=True).click()

            def expand(name):
                page.locator(".disclosure-btn", has_text=name).click()

            def shot(name, full_page=True):
                page.screenshot(path=str(SHOTS / name), full_page=full_page)

            # 1. First launch is Arabic; the choice of English must survive a reload
            t_step = time.time()
            page.goto(f"http://127.0.0.1:{WEB_PORT}/", wait_until="domcontentloaded")
            nav("دراسة في مجلد")
            page.locator('[data-demo="Demo: Home Gardening"]').wait_for(timeout=10000)
            assert page.evaluate("() => document.documentElement.dir") == "rtl", "First launch must be Arabic"
            page.locator("[data-language-switch]").click()
            page.reload(wait_until="domcontentloaded")
            nav("Study")
            page.locator('[data-demo="Demo: Home Gardening"]').wait_for(timeout=10000)
            assert page.evaluate("() => document.documentElement.lang") == "en", "Language choice must be remembered"
            report["checks"]["arabic_first_and_language_remembered"] = True

            page.locator('[data-demo="Demo: Home Gardening"]').click()
            page.locator(".track").wait_for(timeout=10000)
            page.wait_for_timeout(400)
            report["timings_ms"]["open_first_overview"] = round((time.time() - t_step) * 1000)
            report["overflow"]["1366x840_overview"] = has_horiz_overflow(page)
            shot("01_study_en.png")
            expand("Study files and integrity")
            page.get_by_text("FRZ-GARDEN-2026-05").first.wait_for(timeout=5000)

            expand("Search the study")
            search_box = page.get_by_placeholder("A scale, hypothesis, warning or file")
            search_box.fill("Heywood")
            page.locator(".search-hit").first.wait_for(timeout=5000)
            report["checks"]["quick_evidence_search"] = True

            # The main model stays blocked
            nav("Analyses")
            page.locator(".data-table").get_by_role("button", name="Primary model", exact=True).click()
            page.get_by_text("approval_main_model").first.wait_for(timeout=5000)
            assert page.get_by_role("button", name="Cannot run yet").is_disabled(), "The main model must be blocked!"
            report["checks"]["main_model_blocked_no_bypass"] = True
            shot("02_gate_blocked_main_model.png")

            # 2. Run the permitted smoke job, leave the page, come back through the banner
            t_step = time.time()
            page.locator(".main-content").get_by_role("button", name="All analyses").click()
            page.get_by_role("button", name="Readiness check").click()
            page.get_by_role("button", name="Run analysis...").click()
            page.get_by_role("dialog").wait_for(timeout=5000)
            page.keyboard.press("Escape")
            page.get_by_role("dialog").wait_for(state="hidden", timeout=2000)
            report["checks"]["confirm_dialog_escape"] = True

            page.get_by_role("button", name="Run analysis...").click()
            page.get_by_role("dialog").get_by_role("checkbox").check()
            page.wait_for_timeout(900)
            assert page.get_by_role("dialog").get_by_role("checkbox").is_checked(), "Polling must not reset the dialog"
            page.get_by_role("button", name="Run now").click()
            page.wait_for_timeout(250)
            nav("Study")
            page.get_by_role("button", name="Follow the run").wait_for(timeout=5000)
            report["checks"]["persistent_active_job_banner"] = True
            shot("03_active_job_banner.png", full_page=False)
            page.get_by_role("button", name="Follow the run").click()
            page.get_by_text("Process Exited").first.wait_for(timeout=15000)
            assert page.get_by_text("Awaiting review").first.is_visible()
            expand("Run log") if page.locator(".log-viewer").count() == 0 else None
            page.get_by_text("COMPLETED_STAGE").first.wait_for(timeout=5000)
            report["checks"]["smoke_job_completed_not_auto_verified"] = True
            report["timings_ms"]["smoke_job_workflow"] = round((time.time() - t_step) * 1000)
            shot("04_monitor_smoke_complete.png")

            # 3. Results: figure, exact stored values, fit chart, inadmissible model, restricted file
            nav("Results")
            page.locator(".forest-plot").wait_for(timeout=8000)
            page.get_by_text("not reviewed yet").first.wait_for(timeout=5000)
            assert page.locator(".forest-plot circle").count() == 5
            assert page.locator(".forest-plot circle").first.get_attribute("fill") == "var(--surface-paper)", "Unreviewed estimates stay hollow"
            page.wait_for_timeout(300)
            shot("05_results_figure.png")
            expand("Chart to save, and the full table")
            with page.expect_download() as svg_download:
                page.get_by_role("button", name="Export SVG").click()
            saved_figure = Path(svg_download.value.path()).read_text(encoding="utf-8")
            ET.fromstring(saved_figure)
            assert "not reviewed yet" in saved_figure, "A saved figure must carry its review state"
            with page.expect_download():
                page.get_by_role("button", name="Export PNG (3×)").click()
            report["checks"]["saved_figure_states_review"] = True
            page.get_by_role("tab", name="Table View").click()
            page.get_by_role("button", name="Display: 4 decimals").click()
            page.get_by_text("0.1763402218").first.wait_for(timeout=5000)
            assert page.get_by_text("NA", exact=True).first.is_visible()
            report["checks"]["precision_toggle_and_na_preserved"] = True

            page.locator(".outline-item", has_text="Alternative models").click()
            page.get_by_text("scaled and robust shown apart").wait_for(timeout=6000)
            page.wait_for_timeout(300)
            shot("06_results_fit_chart.png")
            page.locator(".outline-item", has_text="Original factor model").click()
            page.get_by_text("Not acceptable: do not build on these numbers.").wait_for(timeout=6000)
            report["checks"]["inadmissible_model_visible"] = True
            shot("06b_inadmissible_cfa.png")

            tab("All files")
            page.get_by_role("button", name="person_influence_RESTRICTED.csv").click()
            page.get_by_role("button", name="Reveal restricted file").wait_for(timeout=5000)
            assert page.locator(".data-table").count() == 0
            report["checks"]["restricted_hidden_by_default"] = True

            # 4. Comparison: sequential/parallel drift, then SmartPLS as a different quantity
            page.locator(".page-tab[aria-selected=true]").focus()
            page.keyboard.press("ArrowRight")
            assert page.get_by_role("tab", name="All files").get_attribute("aria-selected") == "true"
            page.keyboard.press("ArrowRight")
            assert page.get_by_role("tab", name="Compare two sources").get_attribute("aria-selected") == "true"
            page.get_by_role("button", name="Compare", exact=True).click()
            page.locator(".data-table").get_by_text("Different", exact=True).first.wait_for(timeout=6000)
            page.locator(".data-table").get_by_text("Match", exact=True).first.wait_for(timeout=6000)
            assert page.get_by_role("button", name="Save comparison (Markdown)").is_visible()
            assert page.get_by_role("button", name="Export SVG").first.is_visible()
            assert page.get_by_role("button", name="Export PNG (3×)").first.is_visible()
            page.wait_for_timeout(300)
            report["checks"]["comparison_seq_par_drift_detected"] = True
            report["checks"]["comparison_sensitivity_chart"] = True
            shot("15_comparison_sensitivity_chart.png")
            page.get_by_role("button", name="R against SmartPLS").click()
            page.get_by_text("Different quantities (side by side only)").first.wait_for(timeout=6000)
            report["checks"]["comparison_smartpls_incompatible"] = True
            shot("07_comparison_smartpls.png")

            # 5. Report section: lineage, run records, report files, Word draft, explainer, archive
            nav("Report")
            tab("Where results come from")
            expand("From hypothesis to result file")
            page.locator(".lineage-canvas svg").wait_for(timeout=6000)
            page.wait_for_timeout(400)
            report["checks"]["visual_lineage_graph_rendered"] = True
            shot("14_lineage_graph_visual.png")
            page.locator("#lin-type").select_option("artifact")
            s06_opt = page.evaluate(
                """() => Array.from(document.querySelector('#lin-id').options)
                    .find((o) => o.text.includes('_main_seq') && o.text.endsWith('.csv'))?.value ?? ''"""
            )
            assert s06_opt, "The main model table must be traceable"
            page.locator("#lin-id").select_option(s06_opt)
            upstream = page.locator(".grid-wide > div").first
            upstream.get_by_text("H1").first.wait_for(timeout=5000)
            assert "H4" not in upstream.inner_text(), f"Unexpected upstream lineage: {upstream.inner_text()}"
            report["checks"]["bidirectional_lineage_verified"] = True
            expand("Run records")
            page.get_by_role("button", name="Compare the two records").click()
            page.get_by_text("do not prove the numbers are the same").wait_for(timeout=5000)
            shot("08_evidence_lineage_passport.png")

            tab("Report")
            preview = page.frame_locator("#printable-preview-frame")
            preview.get_by_text("Home Gardening and Evening Calm").first.wait_for(timeout=6000)
            assert preview.locator(".print-btn").count() == 0
            report["checks"]["printable_preview"] = True
            assert page.locator("#report-state").is_disabled(), "Unreviewed results keep the report a draft"
            page.locator("#report-dest").fill(str(exports_dir))
            expand("Plain text version")
            page.get_by_role("button", name="Save text and table (Markdown, CSV)").click()
            page.get_by_text("Saved:").wait_for(timeout=5000)
            assert list(exports_dir.glob("*.md")) and list(exports_dir.glob("*.csv"))
            report["checks"]["report_exported"] = True
            shot("09_report_preview.png")

            page.locator("#report-lang").select_option("ar")
            page.get_by_role("button", name="Save Word draft").click()
            page.locator(".callout-info", has_text=".docx").wait_for(timeout=8000)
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

            tab("Explain results")
            page.locator("#exp-locale").select_option("ar")
            page.get_by_role("button", name="Write explanation and draft").click()
            page.get_by_text("راجع مقابل مخرجات R").first.wait_for(timeout=6000)
            page.get_by_role("button", name="Save as a note").click()
            page.get_by_text("Saved with your notes on the report page.").wait_for(timeout=6000)
            report["checks"]["advisory_explainer_ar_verified"] = True
            shot("16_explainer_ar.png")

            tab("Backup or move")
            zip_out = exports_dir / "garden_fictional_bundle.zip"
            page.locator("#archive-dest").fill(str(zip_out))
            page.get_by_role("button", name="Save a compressed copy").click()
            page.get_by_text("Saved. Files in the copy:").wait_for(timeout=5000)
            page.locator("#archive-zip").fill(str(zip_out))
            page.locator("#archive-target").fill(str(relocated_dir))
            page.get_by_role("button", name="Open a saved copy").click()
            page.get_by_text("Opened. Files checked:").wait_for(timeout=5000)
            report["checks"]["archive_export_and_relocated_import"] = True

            nav("Settings")
            page.get_by_text("4.6.2").first.wait_for(timeout=6000)
            page.get_by_text("renv::restore(prompt = TRUE)").first.wait_for(timeout=6000)
            expand("All packages")
            page.locator(".data-table").get_by_text("lavaan").first.wait_for(timeout=6000)
            report["checks"]["env_doctor_renv_verified"] = True
            shot("13_settings.png")

            # Keyboard only: open a section, then the next one with Tab
            page.locator(".nav-item").first.focus()
            page.keyboard.press("Enter")
            for title in ("Start with your data file", "Give your plan and your data, and watch your thesis being drawn", "Before you collect", "My data", "Analysis", "Output", "Thesis", "R scripts"):
                page.get_by_role("heading", name=title, exact=True).wait_for(timeout=5000)
                page.keyboard.press("Tab")
                page.keyboard.press("Enter")
            page.locator(".track").wait_for(timeout=5000)
            # The box that finds pages, analyses and results.
            page.keyboard.press("Control+k")
            page.keyboard.type("report")
            page.keyboard.press("Escape")
            page.keyboard.type("plan")
            page.keyboard.press("Enter")
            page.get_by_role("heading", name="Before you collect", exact=True).wait_for(timeout=5000)
            report["checks"]["keyboard_nav_tabs"] = True

            # 6. Every section at each supported size, in both languages
            sections = page.locator(".nav-item:not([data-language-switch])")
            for lang in ("en", "ar"):
                assert page.evaluate("() => document.documentElement.lang") == lang
                for width, height in ((1366, 840), (1920, 1080), (1092, 614), (1024, 680)):
                    page.set_viewport_size({"width": width, "height": height})
                    for i in range(sections.count()):
                        sections.nth(i).click()
                        page.wait_for_timeout(250)
                        report["overflow"][f"{lang}_{width}x{height}_section{i + 1}"] = has_horiz_overflow(page)
                    page.locator('[data-menu="study"]').click()
                    for i in range(4):
                        page.locator(".study-pages button").nth(i).click()
                        page.wait_for_timeout(250)
                        report["overflow"][f"{lang}_{width}x{height}_study{i + 1}"] = has_horiz_overflow(page)
                page.set_viewport_size({"width": 1366, "height": 840})
                nav("Study" if lang == "en" else "دراسة في مجلد")
                shot(f"10_study_{lang}.png")
                page.locator("[data-language-switch]").click()
            report["checks"]["both_languages_every_section"] = True

            def open_demo(label, marker):
                nav("Study")
                page.get_by_role("button", name="Open another study").click()
                page.locator(f'[data-demo="{label}"]').click()
                expand("Hypotheses, scales and research plan")
                page.get_by_text(marker, exact=True).first.wait_for(timeout=10000)
                expand("Study files and integrity")
                assert page.get_by_text("FRZ-GARDEN-2026-05").count() == 0

            # 7. Second study type stays separate from the first
            open_demo("Demo: EduWell-2026", "EW-H1")
            page.get_by_text("FRZ-EDUWELL-2026-12").first.wait_for(timeout=5000)
            report["checks"]["eduwell_second_adapter_isolated"] = True
            shot("11_eduwell_second_study.png")
            nav("Analyses")
            expand("Methods this study does not use yet")
            page.get_by_text("Multilevel model", exact=True).first.wait_for(timeout=6000)
            assert page.get_by_text("Primary model", exact=True).count() == 0
            report["checks"]["eduwell_catalog_no_leak"] = True
            shot("12_eduwell_catalog.png")

            # 8. Generic study: diagnostics chart, then preparing a new folder
            open_demo("Demo: Custom R Study", "CH1")
            nav("Results")
            tab("All files")
            page.locator(".data-table").get_by_role("button", name="Missing values").click()
            page.get_by_role("heading", name="Missing values and diagnostics").wait_for(timeout=6000)
            report["checks"]["custom_study_diagnostic_chart"] = True

            nav("Study")
            page.get_by_role("button", name="Open another study").click()
            page.get_by_role("button", name="Prepare a new folder").click()
            page.get_by_label("Study folder path to scan").fill(str(custom_copy))
            page.get_by_role("button", name="Show files").click()
            page.locator("#wiz-adapter").wait_for(timeout=6000)
            assert page.locator("#wiz-adapter").input_value() == "custom_r_study"
            report["checks"]["manifest_wizard_scan_verified"] = True
            shot("17_custom_study_and_wizard.png")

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
