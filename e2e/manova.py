#!/usr/bin/env python3
"""MANOVA: the sample's question, a second grouping with something held constant, and one grouping too many, in both languages.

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
BRIDGE, UI = 15777, 15778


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
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            page.goto(url)

            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            result = page.locator("section[aria-label='النتيجة'], section[aria-label='Result']")
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def shot(name, what):
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 5200})
                what.screenshot(path=SHOTS / f"{name}.png")
                page.set_viewport_size(size)

            def settled():
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                expect(page.get_by_role("alert")).to_have_count(0)

            # 1. The question about the sample: one test of the three axes together, then each of them.
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل تختلف السنوات الدراسية الثلاث في المحاور الثلاثة معًا؟")
            settled()
            expect(result).to_contain_text("أثر بيلاي")
            for name in ("متوسط كل نتيجة في كل مجموعة", "الاختبارات المتعددة المتغيرات"):
                expect(result.get_by_role("heading", name=name).first).to_be_visible()
            assert not overflow()
            shot("1-sample", result)
            shot("1-form", page.locator(".an-form"))

            # 2. A second grouping, and an amount that is held constant.
            others = page.locator("fieldset", has=page.get_by_text("عمود آخر للمجموعات، أو ما نثبته", exact=False))
            others.locator("label", has_text="النوع").locator("input").check()
            others.locator("label", has_text="العمر").locator("input").check()
            expect(page.locator(".an-form").get_by_role("status").or_(page.get_by_text("بقي أن تجيب", exact=False)).first).to_be_visible()
            page.get_by_role("radio", name="مقدار أو درجة").check()
            page.locator("label", has_text="بلا إجابة").locator("input").check()
            page.wait_for_timeout(700)
            settled()
            expect(result).to_contain_text("بتثبيت «العمر»")
            shot("2-two", result)
            shell.answer(page)
            page.screenshot(path=SHOTS / "2-answer.png", full_page=True)

            # 3. English, in a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(result).to_contain_text("held constant")
            assert not overflow()
            shell.tables(page)
            shot("3-english", result)
            assert not errors, errors
            browser.close()
    finally:
        for process in started:
            process.terminate()
    print("ok", SHOTS)


if __name__ == "__main__":
    sys.exit(main())
