#!/usr/bin/env python3
"""Mediation whose strength changes with a moderator: the form, the drawing, the tables, and both languages.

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
BRIDGE, UI = 15771, 15772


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
            shell.example(page, "هل ترتبط السهولة بالرضا من خلال التفاعل؟")
            settled()

            # Another column may change the way through the mediator.
            page.locator("summary", has_text="هل يوجد ما يغيّر قوة هذا المسار؟").click()
            by = page.get_by_label("ما يغيّره", exact=True)
            by.select_option("V2")
            page.locator("input[name^=da-role]").first.wait_for()
            page.locator(".da-role").last.locator("input").first.check()
            settled()
            form = page.locator("details", has=by)
            form.screenshot(path=SHOTS / "1-form.png")
            page.get_by_role("heading", name="هل تتغير العلاقة غير المباشرة؟ (مؤشر الوساطة المشروطة)").wait_for()
            page.set_viewport_size({"width": 1280, "height": 4200})
            result.screenshot(path=SHOTS / "2-tables.png")
            page.set_viewport_size({"width": 1280, "height": 860})
            shell.answer(page)
            expect(result.locator(".path-box")).to_have_count(4)
            page.screenshot(path=SHOTS / "3-first.png", full_page=True)

            # The direct arrow alone does not change the way, and the form says so.
            changed = page.get_by_role("group", name="أي الأسهم قد يتغير؟")
            changed.get_by_label("من العامل إلى الوسيط").uncheck()
            changed.get_by_label("من العامل إلى النتيجة مباشرة").check()
            expect(form).to_contain_text("اختر واحدًا على الأقل من السهمين الأولين")
            changed.get_by_label("من العامل إلى الوسيط").check()
            changed.get_by_label("من الوسيط إلى النتيجة").check()
            settled()
            page.screenshot(path=SHOTS / "4-all.png", full_page=True)
            assert not overflow()

            # Words with two answers, in English on a small window.
            by.select_option("V1")
            settled()
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            page.screenshot(path=SHOTS / "5-groups.png", full_page=True)
            shell.tables(page)
            page.get_by_role("heading", name="Does the indirect relationship change? (index of moderated mediation)").wait_for()
            assert not overflow()

            # Without the moderator the usual mediation is back.
            page.get_by_label("What changes it").select_option("")
            page.wait_for_timeout(700)
            expect(result).to_have_attribute("aria-busy", "false", timeout=60_000)
            page.get_by_role("heading", name="Indirect relationships (indirect effects)").first.wait_for()
            assert not errors, errors
        print("Moderated mediation: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
