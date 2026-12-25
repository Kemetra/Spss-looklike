#!/usr/bin/env python3
"""Two theories on the sample questionnaire: both questions, choices, words, saved work, both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import DESKTOP, ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14499, 14500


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
            page.set_default_timeout(15000)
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

            # 1. Factors, from the ready question.
            button("أيهما أهم للرضا: السهولة أم التفاعل؟").click()
            settled()
            expect(result.locator(".share-value")).to_have_count(3)
            shot("1-factors")

            # 2. Groups. Nothing runs until both theories say something different.
            page.get_by_role("radio", name="ترتيب مجموعات").check()
            page.locator("#da-group").select_option("V3")
            page.get_by_role("radio", name="لا، أشخاص مختلفون").check()
            run = button("شغّل التحليل")
            expect(run).to_be_disabled()
            theory = lambda i: page.locator(".theory").nth(i)

            def places(i, *values):
                for select, value in zip(theory(i).locator("select").all(), values):
                    select.select_option(value)

            places(0, "1", "2", "3")
            places(1, "1", "2", "3")
            page.get_by_text("النظريتان تقولان نفس الكلام").wait_for()
            expect(run).to_be_disabled()
            places(1, "1", "1", "1")
            theory(1).get_by_text("متساوية", exact=True).wait_for()
            theory(0).get_by_label("اسمها").fill("الخبرة تفرق")
            theory(1).get_by_label("اسمها").fill("كلهم زي بعض")
            settled()
            result.get_by_role("heading", name="هل تثبت الإجابة").wait_for()
            shot("2-groups")
            theory(1).get_by_label("لا تحدد أيها أعلى").check()
            expect(run).to_be_disabled()
            theory(1).get_by_label("متساوية").check()
            settled()

            # 3. The choices come back after a restart.
            numbers = result.locator("table").all_inner_texts()
            page.wait_for_timeout(800)
            page.goto(url)
            button("أكمل من حيث توقفت").click()
            settled()
            assert result.locator("table").all_inner_texts() == numbers

            # 4. The answer in Word and Excel.
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            saved = Path(tempfile.mkdtemp())
            desktop = lambda target: page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
            desktop(saved)
            nav("المخرجات")
            page.locator(".sidebar .outline-item:not(.out-table)").last.click()
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = saved / f"theories.{ending}"
                desktop(target)
                page.get_by_role("group", name="ضع هذه وحدها في:").get_by_role("button", name=name).click()
                page.locator("[role=status]", has_text=f".{ending}").wait_for()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                assert all(x in inside for x in ("كل نظرية مقابل الأخرى", "الخبرة تفرق", "كلهم زي بعض"))
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            nav("تحليل بياناتي")

            # 5. English, and a small window.
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            result.get_by_role("heading", name="How well each explanation fits").wait_for()
            assert not overflow()
            shot("3-english-small")
            assert not errors, errors
        print("Theories: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
