#!/usr/bin/env python3
"""An axis that changes the strength of an arrow in a PLS-SEM model: the form, the drawing, the tables, and both languages.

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
BRIDGE, UI = 15761, 15762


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

            # The second axis may change the arrow from the first to the third.
            names = page.locator(".da-construct .row-wrap > input.input:not([type=number])").evaluate_all("x => x.map((i) => i.value)")[:3]
            page.locator("summary", has_text="هل يوجد محور يغيّر قوة سهم؟").click()
            arrow = page.get_by_label("السهم الذي قد يتغير")
            arrow.select_option(label=f"{names[0]} \u200f←\u200f {names[2]}")
            by = page.get_by_label("المحور الذي يغيّره")
            by.select_option(label=names[1])
            button("أضف المعدِّل").click()
            settled()
            page.locator("details", has=arrow).screenshot(path=SHOTS / "1-form.png")
            page.get_by_role("heading", name="ما يغيّر قوة العلاقة (التفاعل)").wait_for()
            expect(result).to_contain_text("Two-stage approach")
            slopes = result.locator("h3", has_text="قوة العلاقة عند قيم مختلفة").first.locator("xpath=ancestor::*[contains(@class, 'report-table')]").locator("tbody tr")
            expect(slopes).to_have_count(3)
            page.set_viewport_size({"width": 1280, "height": 5600})
            result.screenshot(path=SHOTS / "2-tables.png")
            page.set_viewport_size({"width": 1280, "height": 860})

            # The drawing has a thin line to the middle of the arrow, with numbers of its own.
            shell.answer(page)
            change = result.locator(".xp-change")
            expect(change).to_have_count(1)
            page.screenshot(path=SHOTS / "3-drawing.png", full_page=True)
            change.focus()
            page.keyboard.press("Enter")
            expect(result.locator(".xp-inspector")).to_contain_text("انحرافًا معياريًا واحدًا")
            page.screenshot(path=SHOTS / "4-picked.png", full_page=True)
            result.locator(".xp-switch label").last.click()
            expect(change).to_have_count(1)
            assert not overflow()

            # In English on a small window, and then without the moderator.
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            shell.tables(page)
            page.get_by_role("heading", name="What changes the strength of an arrow (interaction)").wait_for()
            assert not overflow()
            page.get_by_role("button", name=f"Remove").and_(page.locator("details button")).first.click()
            page.wait_for_timeout(700)
            expect(result).to_have_attribute("aria-busy", "false", timeout=60_000)
            expect(page.get_by_role("heading", name="What changes the strength of an arrow (interaction)")).to_have_count(0)
            assert not errors, errors
        print("A moderator inside PLS-SEM: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
