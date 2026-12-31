#!/usr/bin/env python3
"""Before collecting: a saved scale used in a file, the number of people, and a rehearsal on invented answers.

The sample sizes are published values; the reliability is calculated here, from the file.
Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import re
import sqlite3
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from prepare_questionnaire import SATISFACTION, USE, WORDS, alpha, questionnaire

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14515, 14516


def main():
    work = Path(tempfile.mkdtemp())
    db = work / "db.sqlite"
    rows = questionnaire()
    # The questions stand in another order than in the scale, under other names, and one is worded a little differently.
    heading = ["الوقت", "النوع", "العمر", *(f"رأيك [{x}]" for x in SATISFACTION), *USE]
    order = [0, 1, 2, *range(11, 2, -1)]
    heading[8] = "الدخول إليه سهل جدا"
    text = lambda cell, j: "" if cell is None else WORDS[cell] if j > 2 and isinstance(cell, int) else str(cell)
    lines = [[heading[j] for j in order], *([text(r[j], j) for j in order] for r in rows)]
    data = work / "استبيان.csv"
    data.write_text("\ufeff" + "\n".join(",".join(line) for line in lines) + "\n", encoding="utf-8")
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(db)}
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
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            tab = lambda name: page.get_by_role("tab", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()

            def shot(name):
                """The whole page: the window grows for the picture, because only its middle scrolls."""
                size = page.viewport_size
                more = page.evaluate("Math.max(...[...document.querySelectorAll('.work-area, .work-area > *')].map(e => e.scrollHeight - e.clientHeight))")
                page.set_viewport_size({"width": size["width"], "height": size["height"] + more})
                page.screenshot(path=SHOTS / f"{name}.png")
                page.set_viewport_size(size)

            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s)
            report = lambda title: page.locator(f"section[aria-label='{title}']")
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            # 1. A scale is written once and is still there after a restart.
            page.goto(url)
            nav("قبل التوزيع")
            button("مقياس جديد").click()
            button("احفظ في المكتبة").click()
            page.get_by_text("اكتب اسم المقياس.").wait_for()
            page.get_by_label("اسم المقياس").fill("تقييم موقع")
            page.get_by_label("المرجع (اختياري)").fill("مرجع للتجربة (2020)")
            page.get_by_label("الناس تجيب بالكلام").check()
            button("املأ كلمات الموافقة").click()
            button("محور آخر").click()
            for i, (name, items) in enumerate((("الرضا", SATISFACTION), ("سهولة الاستخدام", USE))):
                page.get_by_label("اسم المحور").nth(i).fill(name)
                page.get_by_label("فقراته، كل فقرة في سطر").nth(i).fill("\n".join(f"{n}. {x}" for n, x in enumerate(items, 1)))
            page.get_by_text("ما الفقرات التي صياغتها عكسية؟").first.click()
            page.get_by_role("checkbox", name="أجد الموقع مربكًا").check()
            page.get_by_label("للمقياس درجة كلية").check()
            page.get_by_label("اسم الدرجة الكلية").fill("التقييم")
            shot("1-scale-form")
            button("احفظ في المكتبة").click()
            page.get_by_text("المحاور: 2، والفقرات: 9").wait_for()
            page.goto(url)
            nav("قبل التوزيع")
            page.get_by_text("المحاور: 2، والفقرات: 9").wait_for()
            shot("2-library")

            # 2. The number of people, against published values (Cohen 1988; G*Power).
            tab("كم شخصًا أحتاج؟").click()
            button("احسب").click()
            sample = report("حجم العينة: مقارنة مجموعتين")
            sample.wait_for(timeout=30000)
            cells = [[clean(c) for c in r.locator("td, th").all_inner_texts()] for r in sample.locator("tbody tr").all()]
            assert [r[2] for r in cells[:3]] == ["788", "128", "52"], cells
            shot("3-sample")
            page.get_by_role("radio", name=re.compile("^مقارنة مجموعتين قبل وبعد")).check()
            page.get_by_label(re.compile("^معامل الارتباط بين درجتي")).fill("0.6")
            button("احسب").click()
            twice = report("حجم العينة: مقارنة مجموعتين قبل وبعد")
            twice.wait_for(timeout=30000)
            middle = lambda: [clean(c) for c in twice.locator("tbody tr").nth(1).locator("td, th").all_inner_texts()][2:]
            assert middle() == ["104", "52"], middle()
            expect(button("جرّب الدراسة بهذا العدد")).to_have_count(0)
            shot("3-sample-twice")
            page.get_by_role("radio", name=re.compile("^بالدرجات البعدية")).check()
            expect(twice).to_have_count(0)
            button("احسب").click()
            twice.wait_for(timeout=30000)
            assert middle() == ["84", "42"], middle()
            page.get_by_role("radio", name=re.compile("^وصف مجتمع كامل")).check()
            expect(sample).to_have_count(0)
            page.get_by_label("عدد المجتمع كله (اختياري)").fill("٥٠٠")
            button("احسب").click()
            described = report("حجم العينة: وصف مجتمع كامل")
            described.wait_for(timeout=30000)
            assert "218" in described.inner_text()
            page.get_by_role("radio", name=re.compile("^علاقة بين شيئين")).check()
            page.get_by_label(re.compile("^حجم الأثر الذي تتوقعه")).fill("0.3")
            page.get_by_label(re.compile("^من كل 100 شخص")).fill("80")
            page.get_by_label(re.compile("^أقصى عدد")).fill("60")
            button("احسب").click()
            related = report("حجم العينة: علاقة بين شيئين")
            related.wait_for(timeout=30000)
            seen = clean(related.inner_text())
            assert "84" in seen and "105" in seen and "العدد 60" in seen, seen
            shot("4-sample-own")
            button("جرّب الدراسة بهذا العدد").click()

            # 3. A rehearsal: stamped, without a way out, and only the design is stored.
            assert page.get_by_label("4. كم شخصًا سيجيب؟").input_value() == "84"
            button("املأ مثالًا").click()
            shot("5-study")
            button("ابدأ البروفة").click()
            invented = report("بروفة على إجابات وهمية")
            expect(invented).to_be_visible(timeout=60000)
            for heading_text in invented.locator("h2, h3, h4").all_inner_texts():
                assert "وهمية" in heading_text, heading_text
            assert invented.evaluate("e => getComputedStyle(e, '::after').content").count("إجابات وهمية") > 3
            assert invented.get_by_role("button").count() == 0
            shot("6-rehearsal")
            page.get_by_label("4. كم شخصًا سيجيب؟").fill("300")
            page.get_by_text("غيّرت الدراسة بعد هذه البروفة").wait_for()
            button("ابدأ من جديد").click()
            page.get_by_label("أضف من مكتبة المقاييس").select_option(label="تقييم موقع")
            assert [page.get_by_label(f"عدد الفقرات {n}").input_value() for n in (1, 2)] == ["5", "4"]
            button("علاقة").click()
            button("ابدأ البروفة").click()
            expect(page.get_by_text("غيّرت الدراسة بعد هذه البروفة")).to_have_count(0, timeout=60000)
            expect(invented).to_be_visible(timeout=60000)

            # 3b. Two designs side by side, beside the exact power of a t test on the averages of the classes: 68.0% and 44.7%.
            button("ابدأ من جديد").click()
            button("املأ مثالًا").click()
            page.get_by_label("عدد الفقرات 1").fill("1")
            page.get_by_role("button", name=re.compile("^احذف الفرض 1$")).click()
            page.get_by_label("الحقيقة 2").select_option(label="متوسط")
            button("قارن بين طرق جمع الإجابات").click()
            first, second = ("التصميم أ", "التصميم ب")
            cell = lambda design, name: page.get_by_label(f"{design}: {name}", exact=True)
            for design, places, each in ((first, "20", "10"), (second, "١٠", "20")):
                cell(design, "كيف تصل إلى الناس").select_option("places")
                cell(design, "عدد الأماكن").fill(places)
                cell(design, "الناس في كل مكان").fill(each)
                cell(design, "«النوع» يقسم").select_option("whole")
            shot("6b-designs")
            cell(second, "عدد الأماكن").fill("3")
            button("ابدأ البروفة").click()
            page.get_by_text(re.compile("التصميم يحتاج إلى عدد من 10 إلى 5000.*التصميم ب")).wait_for()
            cell(second, "عدد الأماكن").fill("10")
            button("ابدأ البروفة").click()
            expect(invented).to_be_visible(timeout=90000)
            expect(invented).to_have_attribute("aria-busy", "false", timeout=90000)
            line = lambda: [clean(c) for c in invented.locator("table").first.locator("tbody tr").last.locator("td").all_inner_texts()]
            seen = line()
            shares = [tuple(map(int, re.search(r"(\d+)% \(±(\d+)\)", c).groups())) for c in seen[1:]]
            # Three times the error and the rounding, because every run starts elsewhere.
            assert all(abs(share - exact) <= 3 * error + 0.5 for (share, error), exact in zip(shares, (68.0, 44.7))), seen
            assert "أوضح فرق" in invented.inner_text()
            for heading_text in invented.locator("h2, h3, h4").all_inner_texts():
                assert "وهمية" in heading_text, heading_text
            assert invented.get_by_role("button").count() == 0
            shot("6c-compared")
            # A change in the second design leaves the first as it was, and the way back gives the same numbers again.
            for each in ("40", "20"):
                cell(second, "الناس في كل مكان").fill(each)
                page.get_by_text("غيّرت الدراسة بعد هذه البروفة").wait_for()
                button("ابدأ البروفة").click()
                expect(page.get_by_text("غيّرت الدراسة بعد هذه البروفة")).to_have_count(0, timeout=90000)
                assert line()[1] == seen[1], (line(), seen)
            assert line() == seen, (line(), seen)
            # The paper for the decision: a choice does not make the rehearsal old, a change of the study makes the choice old.
            paper = page.get_by_role("region", name="ورقة القرار")
            paper.get_by_label("التصميم المختار").select_option(label=first)
            paper.get_by_label("السبب، ومن وافق عليه").fill("وافقت المدارس على عشرين فصلًا")
            expect(page.get_by_text("غيّرت الدراسة بعد هذه البروفة")).to_have_count(0)
            expect(paper).to_contain_text("كل التصميمات داخل الأماكن تفترض نفس قيمة ICC")
            shot("6d-paper")
            page.context.grant_permissions(["clipboard-read", "clipboard-write"])
            button("انسخ الورقة").click()
            paper.get_by_role("status").wait_for()
            copied = clean(page.evaluate("navigator.clipboard.readText()"))
            assert "من إجابات وهمية" in copied.split("\n")[1] and "القرار: التصميم أ" in copied and "وافقت المدارس" in copied and seen[1] in copied and seen[2] in copied, copied
            cell(second, "الناس في كل مكان").fill("30")
            expect(paper).to_have_count(0)
            page.get_by_text("كان قبل تغيير في الدراسة").wait_for()
            button("ابدأ البروفة").click()
            expect(paper).to_contain_text("تغيّرت الدراسة بعد اختيارك", timeout=90000)
            expect(paper.get_by_label("التصميم المختار")).to_have_value("")
            expect(paper).to_contain_text("كُتب هذا السبب قبل أن تتغيّر الدراسة")
            cell(second, "الناس في كل مكان").fill("20")
            button("ابدأ البروفة").click()
            expect(paper.get_by_label("التصميم المختار")).not_to_have_value("", timeout=90000)
            # Opened again, the store gives the parts of the study back in another order.
            page.wait_for_timeout(700)
            page.reload()
            nav("قبل التوزيع")
            tab("بروفة الدراسة").click()
            page.get_by_text("ما كتبته عن الاختيار بين التصميمات محفوظ").wait_for()
            button("ابدأ البروفة").click()
            expect(paper.get_by_label("التصميم المختار")).not_to_have_value("", timeout=90000)
            expect(paper).not_to_contain_text("تغيّرت الدراسة")
            expect(paper.get_by_label("السبب، ومن وافق عليه")).to_have_value("وافقت المدارس على عشرين فصلًا")
            nav("المخرجات")
            expect(page.get_by_text("وهمية")).to_have_count(0)

            # 4. A file with the same questions: found, numbered, turned and scored in one step.
            nav("التحليل")
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.get_by_text("إجابات مكتوبة بالكلام").wait_for()
            shell.side(page, "جهّز الاستبيان")
            page.get_by_text("وجدنا «تقييم موقع» في هذا الملف: 9 من فقراته وعددها 9.").wait_for()
            shot("7-found")
            button("راجعه واستخدمه").click()
            expect(page.get_by_text("الصياغة متشابهة، راجعها")).to_have_count(1)
            expect(button("استخدم المقياس")).to_be_enabled()
            shot("8-match")
            button("استخدم المقياس").click()
            page.get_by_text("«تقييم موقع» جاهز").wait_for()
            page.get_by_text("داخل في «التقييم»").first.wait_for()
            shot("9-used")
            result = page.locator("section[aria-label='النتيجة']")
            button("الثبات").first.click()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            assert f"{alpha(rows, 3, 5, {4}):.3f}" in clean(result.text_content()), clean(result.text_content())

            # 5. The axes of the file go back to the library under another name.
            shell.side(page, "جهّز الاستبيان")
            button("احفظ هذه المحاور في مكتبة المقاييس").click()
            page.get_by_role("group", name="محاور المقياس").get_by_label("الرضا").uncheck()
            button("أكمل").click()
            shot("10-keep")
            button("احفظ في المكتبة").click()
            page.get_by_text("اكتب اسم المقياس.").wait_for()
            page.get_by_label("اسم المقياس").fill("السهولة وحدها")
            button("احفظ في المكتبة").click()
            page.get_by_text("«السهولة وحدها» الآن في المكتبة").wait_for()
            nav("قبل التوزيع")
            tab("مكتبة المقاييس").click()
            page.get_by_text("المحاور: 1، والفقرات: 4").wait_for()
            button("احذف").last.click()
            page.get_by_text("هل تحذف «السهولة وحدها»").wait_for()
            shot("11-remove")
            page.get_by_role("dialog").or_(page.get_by_role("alertdialog")).get_by_role("button", name="احذف", exact=True).click()
            expect(page.get_by_text("المحاور: 1، والفقرات: 4")).to_have_count(0)

            # 6. No invented or real answers of anyone were stored.
            page.wait_for_timeout(700)
            stored = "".join(str(r) for r in sqlite3.connect(db).iterdump())
            assert "تقييم موقع" in stored and "2026-01-01 10:5" not in stored and "once_p" not in stored
            # Of a comparison only the designs are kept, and where its chance starts.
            kept = stored.replace('\\"', '"')
            assert '"alike":"0.10"' in kept and '"seed":' in kept and "found_error" not in kept, kept[-3000:]

            # 7. English, in the smallest window.
            page.set_viewport_size({"width": 1024, "height": 680})
            page.locator("[data-language-switch]").click()
            for name in ("Scale library", "How many people?", "Rehearse the study"):
                tab(name).click()
                page.wait_for_timeout(300)
                assert not overflow(), name
            button("Start again").click()
            button("Fill in an example").click()
            page.get_by_role("button", name=re.compile("rehearsal|rehearse", re.I)).last.click()
            page.locator(".pl-invented:not(.da-stale)").wait_for(timeout=60000)
            assert not overflow()
            shot("12-english")
            button("Compare ways to collect").click()
            button("Another design").click()
            assert not overflow()
            page.get_by_role("button", name=re.compile("rehears", re.I)).last.click()
            page.locator(".pl-invented:not(.da-stale)").wait_for(timeout=90000)
            page.get_by_text("Invented answers: the designs").wait_for()
            assert not overflow()
            shot("12b-english-designs")
            # With one design left there is nothing to choose, and what was written is not lost without a word.
            page.get_by_label("Why, and who agreed").fill("The schools agreed")
            alone = page.get_by_text("It shows again when the rehearsal compares two designs or more.")
            taken = page.get_by_role("button", name=re.compile("^Delete Design [A-Z]$"))
            for left in (2, 1, 0):
                taken.last.click()
                expect(taken).to_have_count(left)
                expect(alone).to_have_count(0 if left > 1 else 1)
            button("Compare ways to collect").click()
            expect(alone).to_have_count(0)
            page.get_by_role("button", name=re.compile("rehears", re.I)).last.click()
            expect(page.get_by_label("Why, and who agreed")).to_have_value("The schools agreed", timeout=90000)
            tab("How many people?").click()
            page.get_by_role("radio", name=re.compile("^Several factors|regression", re.I)).first.check()
            page.get_by_role("button", name="Calculate", exact=True).click()
            page.locator("section[aria-label^='Sample size']").wait_for(timeout=30000)
            shot("13-english-sample")
            tab("Scale library").click()
            page.get_by_role("button", name="Edit", exact=True).click()
            assert not overflow()
            shot("14-english-form")
            assert not errors, errors
            browser.close()
    finally:
        for process in started:
            process.terminate()
    print("planning: fine")


if __name__ == "__main__":
    main()
