#!/usr/bin/env python3
"""Written answers read by hand: ideas, words, a second reader, counts, a comparison and a repeat, in both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14537, 14538
# Invented answers: the words, whether they speak of the price, and whether they speak of the quality.
SAID = [
    ("السعر مرتفع جدًا", 1, 0), ("الأسعار غالية", 1, 0), ("جودة ممتازة", 0, 1), ("الجوده جيدة لكن السعر عالي", 1, 1),
    ("خدمة سريعة", 0, 0), ("سعر مناسب", 1, 0), ("لا أعرف", 0, 0), ("أحب الجودة", 0, 1), ("التوصيل متأخر", 0, 0), ("السعر", 1, 0),
]


def table(answers):
    return "\n".join(["الدرجة,النوع,لماذا؟"] + [f"{3 + i % 5 + i % 3},{'ذكر' if i % 2 else 'أنثى'},{text}" for i, text in enumerate(answers)] + ["4,ذكر,"]) + "\n"


def main():
    work = Path(tempfile.mkdtemp())
    texts = [t for t, _, _ in SAID]
    first, second = work / "الأول.csv", work / "الثاني.csv"
    first.write_text(table([texts[i % 10] for i in range(30)]), encoding="utf-8")
    second.write_text(table([texts[i % 9] for i in range(27)] + ["كلام جديد", "كلام آخر"]), encoding="utf-8")
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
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
            tab = lambda name: page.locator("[role=tab]", has_text=name).click()
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            panel = page.locator(".qn-join", has_text="اقرأ الإجابات المكتوبة")
            result = page.locator("section[aria-label='النتيجة']")
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            saved = lambda: panel.get_by_text("تم الحفظ").wait_for()

            def shot(name, what):
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 4200})
                what.screenshot(path=SHOTS / f"{name}.png")
                page.set_viewport_size(size)

            def settled():
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                expect(page.get_by_role("alert")).to_have_count(0)

            def tick(text, *names):
                row = panel.locator(".oa-list li", has=page.locator(".oa-text", has_text=re.compile(f"^{re.escape(text)}$")))
                for name in names:
                    row.locator("label", has_text=name).locator("input").check()

            # 1. Read every answer, and give two ideas.
            nav("التحليل")
            page.get_by_label("مكان الملف").fill(str(first))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            shell.side(page, "جهّز الاستبيان")
            panel.locator("summary").first.click()
            panel.get_by_label("السؤال الذي ستقرأ إجاباته").select_option("V3")
            for name in ("السعر", "الجودة"):
                panel.get_by_label("فكرة جديدة").fill(name)
                panel.get_by_role("button", name="أضف", exact=True).click()
            panel.get_by_label("فكرة جديدة").fill("السعر")
            panel.get_by_role("button", name="أضف", exact=True).click()
            expect(panel.get_by_role("alert")).to_have_text("اكتب اسمًا لا تحمله فكرة أخرى.")
            for text, price, quality in SAID:
                tick(text, *(["السعر"] if price else []), *(["الجودة"] if quality else []), *([] if price or quality else ["لا توجد أي من الأفكار"]))
            expect(panel.get_by_text("المقروء: 10 من 10")).to_be_visible()
            saved()
            panel.get_by_text("عدد من تركوا السؤال فارغًا: 1").wait_for()
            # A word finds its other spellings.
            panel.locator("button[aria-pressed]", has_text="السعر").click()
            expect(panel.locator(".oa-list li")).to_have_count(4)
            assert not overflow()
            shot("1-reading", panel)
            button("انتهيت").click()

            # 2. The counts, and the ideas as columns of an ordinary comparison.
            button("عدّ الأفكار").click()
            button("شغّل التحليل").click()
            settled()
            expect(result).to_contain_text(re.compile(r"من\s\W*30\W* إجابة مقروءة"))
            expect(result).to_contain_text(re.compile(r"«السعر» \W*15"))
            shot("2-counts", result)
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("T3x1")
            page.locator("input[name=da-paired]").first.check()
            page.get_by_role("radio", name="مقدار أو درجة").check()
            button("شغّل التحليل").click()
            settled()
            result.locator("td, th", has_text="لم يُذكر").first.wait_for()
            button("أضف إلى المخرجات").or_(button("اعرضها في المخرجات")).first.wait_for()

            # 3. A second reader, who misses one answer, does not see the first reader's ticks.
            shell.side(page, "جهّز الاستبيان")
            button("قارئ ثانٍ").click()
            expect(panel.locator(".oa-list input:checked")).to_have_count(0)
            for text, price, quality in SAID:
                price = price and text != "السعر"
                tick(text, *(["السعر"] if price else []), *(["الجودة"] if quality else []), *([] if price or quality else ["لا توجد أي من الأفكار"]))
            saved()
            button("انتهيت").click()
            button("قارن القارئين").click()
            button("شغّل التحليل").click()
            settled()
            expect(result).to_contain_text("90.0%")
            expect(result).to_contain_text("0.800")
            shot("3-readers", result)
            shot("3-readers-form", page.locator(".an-form"))

            # 4. After a restart everything is there.
            page.wait_for_timeout(1000)
            page.goto(url)
            shell.resume(page)
            settled()
            expect(result).to_contain_text("0.800")

            # 5. The same results on another file: what nobody has read yet is said.
            nav("المخرجات")
            total = page.locator(".sidepanel .outline-item:not(.out-table)").count()
            assert total >= 3, total
            shell.more(page, "كرّرها على ملف آخر")
            button("اقرأ نفس الملف من جديد").click()
            page.get_by_role("button", name="كرّر ").last.click()
            page.get_by_text("انتهى التكرار").wait_for(timeout=60000)
            expect(page.locator(".disclosure-hint", has_text="كل الأرقام هي نفسها بالضبط.")).to_have_count(total)
            button("إغلاق").click()
            shell.more(page, "كرّرها على ملف آخر")
            page.get_by_label("مكان الملف").fill(str(second))
            button("استخدم هذا الملف").click()
            page.get_by_role("button", name="كرّر ").last.click()
            page.get_by_text("انتهى التكرار").wait_for(timeout=60000)
            page.locator(".disclosure-btn").first.click()
            page.get_by_text("إجابات مكتوبة لم يقرأها أحد بعد (لماذا؟: 2)").first.wait_for()

            # 6. English, in a small window.
            nav("التحليل")
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(page.locator("section[aria-label='Result']")).to_contain_text("How far the two people agree")
            shot("4-english", page.locator("section[aria-label='Result']"))
            shell.side(page, "Prepare the questionnaire")
            button("Continue reading").click()
            page.get_by_label("Show").select_option("all")
            assert not overflow()
            shot("5-english-reading", page.locator(".qn-join", has_text="Read the written answers"))
            assert not errors, errors
        print("Open answers: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
