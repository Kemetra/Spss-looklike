#!/usr/bin/env python3
"""Common-method bias: the sample's question, an item worded the other way round, and the warning, in both languages.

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
BRIDGE, UI = 15775, 15776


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

            # 1. The question about the sample. The two checks pass, and the page still promises nothing.
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل طريقة الإجابة الواحدة وراء المحاور الثلاثة؟")
            settled()
            expect(result).to_contain_text("لا يثبت أن الإجابات خالية من تحيز الطريقة المشتركة")
            for name in ("اختبار هارمان", "Full collinearity", "ما قوة التحيز"):
                expect(result.get_by_role("heading", name=name).first).to_be_visible()
            expect(page.locator(".an-form").get_by_text("الأسهم", exact=False)).to_have_count(0)
            assert not overflow()
            shot("1-sample", result)
            shot("1-form", page.locator(".an-form"))

            # 2. An item that is worded the other way round is named.
            first = page.locator(".da-construct").first
            first.locator("summary").click()
            first.locator("label", has=page.get_by_text("سهولة 4", exact=False)).locator("input").check()
            page.wait_for_timeout(700)
            settled()
            expect(result).to_contain_text("هذه الفقرات تسير عكس باقي فقرات محورها")
            shell.answer(page)
            page.screenshot(path=SHOTS / "2-answer.png", full_page=True)

            # 3. English, in a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(result).to_contain_text("does not show that the answers are free of common-method bias")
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
