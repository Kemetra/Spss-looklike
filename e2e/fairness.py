#!/usr/bin/env python3
"""Is the comparison fair? The sample's question, an item that works differently in one school, and a repeat, in both languages.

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
CHECKS = ROOT / "src-tauri/resources/checks"
BRIDGE, UI = 14539, 14540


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

            # 1. The question about the sample.
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل مقارنة الذكور والإناث في المحاور الثلاثة عادلة؟")
            settled()
            expect(result).to_contain_text("تساوي التشبعات:")
            assert not overflow()
            shot("1-sample", result)

            # 2. Two schools; one item works differently in one of them.
            page.wait_for_timeout(700)
            page.goto(url)
            shell.forget(page)
            page.get_by_label("مكان الملف").fill(str(CHECKS / "two_schools.csv"))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            shell.go(page, shell.ANALYSIS)
            shell.pick(page, "fairness")
            for i, (axis, word) in enumerate((("الانتماء", "belong"), ("الجهد", "effort"))):
                button("أضف محورًا").click()
                box = page.locator(".da-construct").nth(i)
                box.locator("input.input").fill(axis)
                box.locator("input.input").blur()
                for n in range(1, 5):
                    box.locator("label", has=page.get_by_text(f"{word}{n}", exact=True)).locator("input").check()
            expect(button("شغّل التحليل")).to_be_disabled()
            page.locator("#da-fair-group").select_option(label="school")
            button("شغّل التحليل").click()
            settled()
            expect(result).to_contain_text("المقارنة عادلة جزئيًا")
            expect(result).to_contain_text("أكثر الفقرات اختلافًا: «belong3»")
            expect(result).to_contain_text("لا تستنتج منه شيئًا")
            shot("2-not-fair", result)

            # 3. That item may differ; the averages can then be compared.
            released = page.locator("details", has_text="فقرات مسموح لها بالاختلاف")
            released.locator("summary").click()
            for name in ("belong1", "belong2", "belong3"):
                released.get_by_role("checkbox", name=name, exact=True).check()
            page.get_by_text("يحتاج كل محور إلى فقرتين على الأقل متساويتين").wait_for()
            expect(button("شغّل التحليل")).to_be_disabled()
            for name in ("belong1", "belong2"):
                released.get_by_role("checkbox", name=name, exact=True).uncheck()
            button("شغّل التحليل").click()
            settled()
            expect(result).to_contain_text("المقارنة عادلة: الفقرات تعمل")
            expect(result).to_contain_text("«الانتماء»: «South» أعلى من «North»")
            assert not overflow()
            shot("3-fair", result)
            shot("3-form", page.locator(".an-form"))
            button("أضف إلى المخرجات").or_(button("اعرضها في المخرجات")).first.wait_for()

            # 4. After a restart everything is there, and a repeat gives the same numbers.
            before = result.locator("table").all_inner_texts()
            page.wait_for_timeout(1000)
            page.goto(url)
            shell.resume(page)
            settled()
            assert result.locator("table").all_inner_texts() == before
            nav("المخرجات")
            total = page.locator(".sidepanel .outline-item:not(.out-table)").count()
            assert total >= 3, total
            nav("التحليل")

            # 5. English, in a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(result).to_contain_text("the comparison is fair: the items work alike")
            assert not overflow()
            shot("4-english", result)
            assert not errors, errors
            browser.close()
    finally:
        for process in started:
            process.terminate()
    print("ok", SHOTS)


if __name__ == "__main__":
    sys.exit(main())
