#!/usr/bin/env python3
"""An axis made of axes in a PLS-SEM model: the form, the drawing, the tables, and both languages.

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
BRIDGE, UI = 15751, 15752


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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            result = page.locator("section[aria-label='النتيجة']")

            def settled():
                page.wait_for_timeout(700)
                expect(result).to_have_attribute("aria-busy", "false", timeout=60_000)
                expect(page.get_by_role("alert")).to_have_count(0)

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟")
            settled()

            # The first two axes become the parts of a new one, which takes the place of their arrows.
            names = page.locator(".da-construct .row-wrap > input.input:not([type=number])").evaluate_all("x => x.map((i) => i.value)")[:3]
            button("أضف محورًا مكوَّنًا من محاور").click()
            page.get_by_role("textbox", name="اسم المحور 4").fill("التجربة")
            page.get_by_role("textbox", name="اسم المحور 4").press("Enter")
            parts = page.get_by_role("group", name="المحاور التي يتكوّن منها")
            for name in names[:2]:
                parts.get_by_role("checkbox", name=name, exact=True).check()
            to = page.get_by_role("group", name=f"يؤدي إلى «{names[2]}»")
            expect(to.get_by_role("checkbox")).to_have_count(1)
            to.get_by_role("checkbox", name="التجربة").check()
            settled()
            page.locator(".da-construct").last.screenshot(path=SHOTS / "1-form.png")
            page.get_by_role("heading", name="الصدق التمايزي للمحاور الداخلية: معيار فورنل-لاركر").wait_for()
            arrows = result.locator("h3", has_text="العلاقات المباشرة (").first.locator("..").locator("tbody tr")
            expect(arrows).to_have_count(1)
            expect(result).to_contain_text("محور مكوَّن من محاور")
            page.set_viewport_size({"width": 1280, "height": 5600})
            result.screenshot(path=SHOTS / "2-tables.png")
            page.set_viewport_size({"width": 1280, "height": 860})

            # The drawing has the two axes that stand in the model, and the parts as items of theirs.
            shell.answer(page)
            expect(result.locator(".xp-axis")).to_have_count(2)
            result.locator(".xp-switch label").last.click()
            expect(result.locator(".xp-item")).to_have_count(6)
            page.screenshot(path=SHOTS / "3-drawing.png", full_page=True)
            assert not overflow()

            # Made up of its axes, and in English on a small window.
            parts.get_by_role("checkbox", name="محاوره هي التي تكوّنه").check()
            settled()
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            shell.tables(page)
            page.get_by_role("heading", name="Discriminant validity of the inner axes: Fornell-Larcker").wait_for()
            expect(result).to_contain_text("is made of axes")
            assert not overflow()
            assert not errors, errors
        print("Axes made of axes: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
