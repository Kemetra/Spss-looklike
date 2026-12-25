#!/usr/bin/env python3
"""Mediation and moderation on the sample questionnaire: choices, drawing, words, saved work, both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14493, 14494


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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            result = page.locator("section[aria-label='النتيجة']")

            def settled():
                page.wait_for_timeout(700)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
                expect(page.get_by_role("alert")).to_have_count(0)

            page.goto(url)
            page.locator(".nav-item", has_text="تحليل بياناتي").click()
            button("جرّب استبيانًا جاهزًا").click()

            # 1. One route, from the ready question.
            button("هل ترتبط السهولة بالرضا من خلال التفاعل؟").click()
            settled()
            page.get_by_text("لا توجد أدلة كافية على وجود علاقة غير مباشرة").wait_for()
            expect(result.locator(".path-box")).to_have_count(3)
            shot("1-mediation")

            # 2. Two mediators, side by side and then in sequence, with another column held constant.
            page.get_by_role("group", name="ما قد يكون بينهما").get_by_role("checkbox", name="Age").or_(page.get_by_role("group", name="ما قد يكون بينهما").get_by_role("checkbox", name="العمر")).check()
            page.get_by_text("ثبّت أعمدة أخرى").click()
            page.locator("details", has_text="ثبّت أعمدة أخرى").get_by_role("checkbox").first.check()
            page.locator("input[name^=da-role]").first.wait_for()
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            settled()
            expect(result.locator(".path-box")).to_have_count(4)
            shot("2-parallel")
            page.get_by_label("بعضها يؤدي إلى بعض").check()
            settled()
            routes = result.locator("h3", has_text="العلاقات غير المباشرة").locator("..").locator("tbody tr")
            expect(routes).to_have_count(4)
            shot("3-serial")

            # 3. A text moderator, then a number.
            button("هل تختلف هذه العلاقة بين الذكور والإناث؟").click()
            settled()
            expect(result.locator(".line-figure")).to_have_count(1)
            shot("4-moderation-groups")
            page.locator("#da-moderator").select_option("V18")
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            settled()
            page.get_by_role("heading", name="أين تكون العلاقة واضحة").wait_for()
            shot("5-moderation-number")

            # 4. The choices come back after a restart.
            numbers = result.locator("table").all_inner_texts()
            page.wait_for_timeout(800)
            page.goto(url)
            button("أكمل من حيث توقفت").click()
            settled()
            assert result.locator("table").all_inner_texts() == numbers

            # 5. English, and a small window.
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("heading", name="Johnson-Neyman").wait_for()
            assert not overflow()
            shot("6-english-small")
            page.get_by_role("radio", name="Through what?").check()
            page.get_by_role("group", name="What may lie between them").get_by_role("checkbox").last.check()
            button("Run the analysis").click()
            settled()
            assert not overflow()
            shot("7-english-mediation")
            assert not errors, errors
        print("Models: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
