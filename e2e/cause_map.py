#!/usr/bin/env python3
"""The cause map on the sample questionnaire: drawing by mouse and keys, advice, result, saved work, both languages.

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
            shell.reads_tables(page)
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            result = page.locator("section[aria-label='النتيجة']")
            canvas = page.locator("svg.diagram-edit")
            box = lambda name: canvas.locator(".diagram-node", has=page.locator(f".diagram-text[title='{name}']"))
            arrows = canvas.locator(".diagram-grip")

            def centre(locator):
                b = locator.bounding_box()
                return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

            def drag(start, end):
                page.mouse.move(*start)
                page.mouse.down()
                page.mouse.move((start[0] + end[0]) / 2, (start[1] + end[1]) / 2)
                page.mouse.move(*end)
                page.mouse.up()

            def settled():
                page.wait_for_timeout(700)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            page.goto(url)
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()

            # 1. The ready question: the study year is held constant, the interaction is not.
            shell.example(page, "هل تزيد السهولة من الرضا؟ ارسمها")
            settled()
            expect(box("المستوى الدراسي")).to_contain_text("ثبّته")
            expect(box("متوسط التفاعل")).to_contain_text("لا تثبّته")
            expect(result).to_contain_text("إذا كانت خريطتك صحيحة")
            shot("1-example")

            # 2. A cause that is not in the file, drawn by dragging and by pressing two boxes.
            page.get_by_label("أضف شيئًا غير موجود في ملفك").fill("الدافعية")
            button("أضف").click()
            canvas.scroll_into_view_if_needed()
            hidden = box("الدافعية")
            before = arrows.count()
            drag(centre(hidden.locator(".diagram-dot")), centre(box("متوسط السهولة")))
            expect(arrows).to_have_count(before + 1)
            page.mouse.click(*centre(hidden))
            page.mouse.click(*centre(box("متوسط الرضا")))
            expect(arrows).to_have_count(before + 2)
            page.get_by_text("شغّل التحليل على أي حال").wait_for()
            settled()
            expect(result).to_contain_text("هذا الرقم غير مكتمل")
            shot("2-hidden")
            page.set_viewport_size({"width": 1280, "height": 1700})
            result.evaluate("e => e.scrollIntoView()")
            shot("2-result")
            page.set_viewport_size({"width": 1280, "height": 860})
            canvas.scroll_into_view_if_needed()

            # 3. Moving a box changes no number and starts no calculation.
            place = centre(hidden)
            drag(place, (place[0] + 40, place[1] + 90))
            assert abs(centre(hidden)[0] - place[0] - 40) < 3
            page.wait_for_timeout(100)
            expect(result).to_have_attribute("aria-busy", "false")

            # 4. An arrow that would make a circle is refused, and an arrow can be removed.
            page.mouse.click(*centre(box("متوسط الرضا")))
            page.mouse.click(*centre(box("متوسط السهولة")))
            expect(page.get_by_role("alert")).to_contain_text("دائرة")
            expect(arrows).to_have_count(before + 2)
            page.get_by_role("button", name="سهم من الدافعية إلى متوسط الرضا").focus()
            page.keyboard.press("Delete")
            expect(arrows).to_have_count(before + 1)

            # 5. Keys alone: choose a box, choose another, take it back.
            hidden.focus()
            page.keyboard.press("Enter")
            box("متوسط الرضا").focus()
            page.keyboard.press("Enter")
            expect(arrows).to_have_count(before + 2)
            hidden.focus()
            page.keyboard.press("Delete")
            expect(arrows).to_have_count(before)
            settled()

            # 6. The drawing comes back after a restart, with the same numbers.
            numbers = result.locator("table").all_inner_texts()
            page.wait_for_timeout(800)
            page.goto(url)
            shell.resume(page)
            settled()
            assert result.locator("table").all_inner_texts() == numbers

            # 7. From nothing, with a category as the cause.
            page.get_by_label("السبب الذي تسأل عنه").select_option("V1")
            settled()
            expect(result).to_contain_text("«النوع» يؤثر في «متوسط الرضا»")

            # 8. English, and a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("heading", name="Does the data agree with the map?").wait_for()
            assert not overflow()
            shot("3-english-small")
            assert not errors, errors
        print("Cause map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
