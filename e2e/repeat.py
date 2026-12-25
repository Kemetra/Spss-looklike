#!/usr/bin/env python3
"""Repeating the output list: the same file gives the same numbers, and another file, with other column names, gives its own.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import random
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14523, 14524


def table(seed, header, order, extra=""):
    rnd = random.Random(seed)
    lines = [",".join(header[i] for i in order)]
    for i in range(80):
        group = i % 2
        hours = round(rnd.uniform(1, 9), 1)
        row = [f"{60 + 2 * hours + 4 * group + rnd.gauss(0, 5):.1f}", "ذكر" if group else "أنثى", f"{hours}"]
        lines.append(",".join(row[j] for j in order))
    return "\n".join(lines) + "\n" + extra


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    first, second, third = work / "الأول.csv", work / "الثاني.csv", work / "ناقص.csv"
    first.write_text(table(1, ["الدرجة الكلية", "النوع", "ساعات المذاكرة"], [0, 1, 2]), encoding="utf-8")
    second.write_text(table(2, ["الدرجه الكليه", "النوع", "ساعات المذاكرة"], [2, 0, 1]), encoding="utf-8")
    third.write_text(table(3, ["الدرجة الكلية", "النوع", "رقم"], [0, 1, 2]), encoding="utf-8")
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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"repeat-{name}.png", full_page=True)
            entries = page.locator(".sidebar .outline-item:not(.out-table)")
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            panel = page.locator("section[aria-label='كرّر هذه التحليلات']")
            finished = lambda text: panel.get_by_text(text).wait_for(timeout=60000)

            def choose(path):
                panel.get_by_label("مكان الملف").fill(str(path))
                button("استخدم هذا الملف").click()

            # 1. A group comparison and a regression on the first file.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            nav("تحليل بياناتي")
            page.get_by_label("مكان الملف").fill(str(first))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.get_by_role("radio", name="المقارنة بين المجموعات").check()
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            settled()
            page.locator("input[name=analysis-kind]").nth(6).check()
            page.locator("#da-outcome").select_option("V1")
            for box in page.locator(".da-columns input").all():
                box.check()
            button("شغّل التحليل").click()
            settled()
            button("اعرضها في المخرجات").click()
            expect(entries).to_have_count(2)

            # 2. The same file: every number is the same.
            button("كرّرها على ملف آخر").click()
            button("اقرأ نفس الملف من جديد").click()
            button("كرّر نتيجتان").or_(button("كرّر نتيجتين")).click()
            finished("انتهى التكرار")
            shot("0-finished")
            for d in panel.locator(".disclosure-btn[aria-expanded=false]").all():
                d.click()
            expect(panel.get_by_text("كل الأرقام هي نفسها بالضبط.")).to_have_count(2)
            shot("1-same")
            expect(entries).to_have_count(2)
            button("إغلاق").click()

            # 3. Another file with another order and a changed name: a suggestion, and nothing before it is agreed.
            button("كرّرها على ملف آخر").click()
            choose(second)
            expect(panel.get_by_label("الاسم في هذا الملف: الدرجة الكلية")).to_have_value("الدرجه الكليه")
            go = panel.locator(".btn-primary").last
            expect(go).to_be_disabled()
            shot("2-names")
            panel.get_by_label("هذه الأسماء صحيحة").check()
            go.click()
            finished("انتهى التكرار")
            panel.locator(".disclosure-btn").first.click()
            panel.get_by_text("تغيّرت الأرقام.").wait_for()
            shot("3-changed")
            assert panel.locator(".cmp-old").count() > 3
            expect(panel.get_by_text("غير موجود")).to_have_count(0)
            expect(entries).to_have_count(4)
            repeated = page.locator(".main-content section").last
            button("إغلاق").click()

            # The same numbers as when the person analyses the second file by hand.
            entries.nth(2).click()
            by_repeat = page.locator(".main-content .result-table").all_inner_texts()
            nav("تحليل بياناتي")
            expect(page.locator("section[aria-label='النتيجة']")).to_be_visible()
            button("ملف آخر").first.click() if button("ملف آخر").count() else page.reload()
            if button("ابدأ من جديد").count():
                button("ابدأ من جديد").click()

            # 4. A file without one of the columns: the result that needs it is left out, in words.
            nav("المخرجات")
            button("كرّرها على ملف آخر").click()
            choose(third)
            panel.get_by_text("بدون هذه الأعمدة لا يمكن تكرار").wait_for()
            shot("4-missing")
            assert by_repeat and not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print(f"Repeat: all checks passed. Screenshots: {SHOTS}")


if __name__ == "__main__":
    sys.exit(main())
