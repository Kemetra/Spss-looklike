#!/usr/bin/env python3
"""The steps of the work: each is kept with its time and reason, and returning to one deletes nothing.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14527, 14528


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
            page = browser.new_page(viewport={"width": 1280, "height": 900})
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            tab = lambda name: page.get_by_role("tab", name=name, exact=True).click()
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"history-{name}.png")
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            steps = page.locator(".hist-step")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل يرتبط الرضا بسهولة الاستخدام؟")
            settled()
            before = result.locator(".result-table").all_inner_texts()
            shell.example(page, "هل يختلف الرضا بين الذكور والإناث؟")
            settled()

            # 1. Two runs and the opening, the latest first, with a reason.
            shell.side(page, "ارجع بالزمن")
            expect(steps).to_have_count(3)
            expect(steps.first).to_contain_text("أنت هنا الآن")
            steps.nth(1).locator("input").fill("المشرف طلب العلاقة الأول")
            steps.nth(1).locator("input").press("Enter")
            shot("1-steps")

            # 2. Going back shows the same numbers; the later step and both results stay.
            steps.nth(1).get_by_role("button").click()
            settled()
            assert result.locator(".result-table").all_inner_texts() == before
            shell.side(page, "ارجع بالزمن")
            expect(steps).to_have_count(4)
            expect(steps.nth(1)).to_contain_text("المقارنة بين المجموعات")
            shot("2-back")

            # 3. The steps and the reason survive a restart.
            page.wait_for_timeout(1000)
            page.reload()
            nav("التحليل")
            button("أكمل من حيث توقفت").click()
            settled()
            shell.side(page, "ارجع بالزمن")
            expect(steps).to_have_count(4)
            expect(steps.nth(2).locator("input")).to_have_value("المشرف طلب العلاقة الأول")
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("heading", name="Every step you took").wait_for()
            shot("3-english")
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print(f"History: all checks passed. Screenshots: {SHOTS}")


if __name__ == "__main__":
    sys.exit(main())
