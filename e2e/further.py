#!/usr/bin/env python3
"""People inside places, change over time, missing answers and hidden groups, in both languages.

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
BRIDGE, UI = 14905, 14906
CHECKS = ROOT / "src-tauri/resources/checks"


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
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            errors = []

            def open_page():
                page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
                shell.reads_tables(page)
                page.set_default_timeout(15000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(url)
                page.locator(".nav-item", has_text="التحليل").click()
                return page


            def shot(name):
                # The page scrolls inside its frame, so a tall window shows all of it.
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 5200})
                page.locator("section[aria-label='النتيجة'], section[aria-label='Result']").screenshot(path=SHOTS / f"{name}.png")
                page.locator(".an-form").screenshot(path=SHOTS / f"{name}-form.png")
                page.set_viewport_size(size)

            button = lambda name: page.get_by_role("button", name=name, exact=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            answer = lambda: page.locator("section[aria-label='النتيجة']")
            tick = lambda name: page.locator(".da-columns").first.locator("label", has=page.get_by_text(name, exact=True)).locator("input").check()

            def open_file(name):
                forget = button("احذف الاختيارات المحفوظة")
                shell.go(page, shell.DATA)
                page.wait_for_timeout(500)
                if forget.count():
                    forget.click()
                page.get_by_label("مكان الملف").fill(str(CHECKS / name))
                button("افتح").click()
                button("استخدم هذا الملف").click()
                shell.go(page, shell.ANALYSIS)

            def run():
                button("شغّل التحليل").click()
                expect(answer()).to_have_attribute("aria-busy", "false", timeout=60000)
                expect(page.get_by_role("alert")).to_have_count(0)

            # 1. Measurements inside children.
            page = open_page()
            open_file("potthoff_long.csv")
            shell.pick(page, "nested")
            page.locator("#da-outcome").select_option(label="distance")
            page.locator("#da-group").select_option(label="child")
            run()
            tick("sex")
            tick("age")
            page.get_by_role("radio", name="مقدار أو درجة").check()
            run()
            expect(answer()).to_contain_text("43.2%")
            shot("1-places")
            page.get_by_role("checkbox", name="انظر إلى كل عامل بطريقتين").check()
            run()
            expect(answer()).to_contain_text("داخل المكان:")
            assert not overflow()
            # Errors by place stand in a table of their own, and the one of the model stays as it was.
            usual = answer().locator("table").all_inner_texts()
            page.get_by_role("checkbox", name="احسب الأخطاء المعيارية أيضًا باعتبار كل مكان").check()
            run()
            expect(answer()).to_contain_text("تقوم هذه القراءة على أخطاء معيارية تحسب كل مكان قطعة واحدة")
            both = answer().locator("table").all_inner_texts()
            assert len(both) == len(usual) + 1 and all(t in both for t in usual), both
            assert not overflow()
            shot("1-errors-by-place")
            page.close()

            # 2. The same children, one row each. The times are typed.
            page = open_page()
            open_file("potthoff_wide.csv")
            shell.pick(page, "growth")
            for i, age in enumerate((8, 10, 12, 14)):
                tick(f"age{age}")
                page.locator(".da-time input").nth(i).fill(str(age))
            page.locator(".da-time input").nth(1).fill("20")
            expect(button("شغّل التحليل")).to_be_disabled()
            page.locator(".da-time input").nth(1).fill("10")
            page.get_by_role("group", name="ما الذي قد يفسر").get_by_role("checkbox", name="sex").check()
            run()
            expect(answer().locator(".line-figure")).to_have_count(1)
            shot("2-change")
            before = answer().locator("table").all_inner_texts()
            page.wait_for_timeout(1000)
            page.goto(url)
            shell.resume(page)
            expect(answer()).to_have_attribute("aria-busy", "false", timeout=60000)
            assert answer().locator("table").all_inner_texts() == before
            page.close()

            # 3. Gaps.
            page = open_page()
            open_file("gaps.csv")
            shell.pick(page, "missing_answers")
            page.locator("#da-outcome").select_option(label="satisfaction")
            tick("stress")
            tick("support")
            page.get_by_role("group", name="أعمدة أخرى تساعد").get_by_role("checkbox", name="hours").check()
            run()
            expect(answer()).to_contain_text("استبعاد غير المكتملين كان سيغيّر")
            shot("3-gaps")
            page.close()

            # 4. Hidden groups, from the ready question, then in English in a small window.
            page = open_page()
            shell.go(page, shell.DATA)
            page.wait_for_timeout(500)
            if button("احذف الاختيارات المحفوظة").count():
                shell.forget(page)
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل يوجد أنواع من الطلاب تتشابه إجاباتهم؟")
            expect(answer().locator(".profile-figure")).to_have_count(1, timeout=60000)
            shot("4-groups")
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("heading", name="The size of each group").wait_for()
            assert not overflow()
            shot("5-english-small")
            assert not errors, errors
        print("Places, change, gaps and hidden groups: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
