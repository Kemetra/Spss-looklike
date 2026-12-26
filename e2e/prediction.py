#!/usr/bin/env python3
"""How well a regression predicts new people, on the sample questionnaire: words, drawing, outputs, both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14497, 14498


def main():
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(Path(tempfile.mkdtemp()) / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            overflow = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()
            shell.pick(page, "regression")
            page.locator("#da-outcome").select_option("V19")
            columns = page.locator(".da-columns input")
            names = page.locator(".da-columns bdi").all_inner_texts()
            for name in ["متوسط السهولة", "المستوى الدراسي"]:
                columns.nth(names.index(name)).check()
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            button("شغّل التحليل").click()

            # 1. The words, the drawing and the tables.
            shell.about(page, "أشخاص جدد")
            panel = page.get_by_role("region", name="هل يتوقع نتائج أشخاص جدد؟", exact=True)
            button("اختبره").click()
            panel.locator(".line-figure circle").first.wait_for()
            expect(panel).to_contain_text("لشخص لم يره")
            expect(panel).to_contain_text("متوسط السهولة")
            expect(panel.locator("table")).to_have_count(3)
            assert not overflow()
            # The page scrolls inside the window, so a picture of all of it needs a tall one.
            page.set_viewport_size({"width": 1280, "height": 2600})
            panel.screenshot(path=SHOTS / "1-arabic.png")

            # 2. English and a small window. The test is kept in the outputs beside the regression.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            panel = page.get_by_role("region", name="How well does it predict new people?", exact=True)
            expect(panel).to_contain_text("a person it has not seen")
            assert not overflow()
            page.set_viewport_size({"width": 1024, "height": 2600})
            panel.screenshot(path=SHOTS / "2-english.png")
            button("Show all outputs").or_(page.locator(".nav-item", has_text="Output")).first.click()
            expect(page.get_by_text("Prediction for new people").first).to_be_visible()
            page.screenshot(path=SHOTS / "3-outputs.png")
            assert not errors, errors
        print("Prediction: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
