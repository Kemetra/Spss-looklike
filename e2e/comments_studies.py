#!/usr/bin/env python3
"""The supervisor's comments and the earlier studies: a Word file with comments, a second round, replies, links to results,
who agrees and who differs, sizes compared by R, the two Word files, what stays after a restart, both languages.

Needs R, Playwright for Python, python-docx 1.2 or later, and a debug build of preview_bridge. Every text in it is invented.
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14601, 14602
MARKS = re.compile("[\u200e\u200f]")
AUTHOR = "المشرف"
DIALOGS = DESKTOP.replace("([url, dest])", "([url, dest, file])").replace("if (command === 'plugin:dialog|save')", "if (command === 'plugin:dialog|open') return file; if (command === 'plugin:dialog|save')")


def write_thesis(path, stats, second_round):
    doc = Document()
    doc.add_heading("نتائج رسالة خيالية", 1)
    runs = {}
    for key, text in (("effect", "وُجدت علاقة بين سهولة الاستخدام والرضا."), ("caption", "جدول (1) المتوسطات"), ("source", "اختبار ولش لا يفترض تساوي التباين.")):
        runs[key] = doc.add_paragraph().add_run(text)
        if key == "caption":
            table = doc.add_table(rows=0, cols=4)
            for row in (["النوع", "العدد", "المتوسط", "الانحراف المعياري"], *stats):
                for cell, value in zip(table.add_row().cells, row):
                    cell.text = value
    said = [("effect", "أضف حجم الأثر"), ("caption", "هل هذه الأرقام صحيحة؟"), ("source", "اذكر المرجع")]
    if second_round:
        said.append(("effect", "وضّح العينة"))
    for key, text in said:
        doc.add_comment(runs[key], text=text, author=AUTHOR, initials="م")
    # python-docx stamps each comment with the time of writing. Word keeps the first one.
    for i, comment in enumerate(doc.comments):
        comment._comment_elm.set("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}date", f"2026-01-0{i + 1}T09:00:00Z")
    doc.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    replies, prior = SHOTS / "replies.docx", SHOTS / "earlier-studies.docx"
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
            page.set_default_timeout(10_000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name, full=False: page.screenshot(path=SHOTS / f"desk-{name}.png", full_page=full)
            dialogs = lambda save, file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(save), str(file)])

            def draft():
                page.wait_for_timeout(900)
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(request))["data"]

            def fits(name):
                for lang in ("ar", "en"):
                    for size in ((1024, 680), (1280, 860)):
                        page.set_viewport_size({"width": size[0], "height": size[1]})
                        assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), f"{name} {lang} {size}"
                        shot(f"{name}-{lang}-{size[0]}")
                    page.locator("[data-language-switch]").click()

            # 1. Results to link to.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            result = page.locator("section[aria-label='النتيجة']")
            for question in ("هل يختلف الرضا بين الذكور والإناث؟", "هل يرتبط الرضا بسهولة الاستخدام؟"):
                shell.example(page, question)
                page.wait_for_timeout(200)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            items = draft()["items"]
            part = lambda r, name: next(t for t in r["tables"] if t["id"] == name)
            groups, pair = (next(i["result"] for i in items if i["result"]["analysis"] == kind) for kind in ("compare_groups", "correlation"))
            stats = [[r["label"]["names"][0], f"{r['cells'][0]:.0f}", f"{r['cells'][1]:.2f}", f"{r['cells'][2]:.2f}"] for r in part(groups, "group_stats")["rows"]]
            first, second = work / "رسالة خيالية.docx", work / "رسالة خيالية 2.docx"
            write_thesis(first, stats, False)
            write_thesis(second, stats, True)
            before = first.read_bytes()

            # 2. Every comment is a card. The one on the title of a table is linked to the result behind its numbers.
            dialogs(replies, first)
            nav("المخرجات")
            shell.thesis(page, "تعليقات المشرف")
            button("افتح الملف الذي عليه التعليقات").click()
            cards = page.get_by_role("navigation", name="التعليقات", exact=True).get_by_role("button")
            expect(cards).to_have_count(3)
            card = lambda text: page.get_by_role("article", name=text)
            # The first one that needs work is open, and the others are one press away.
            expect(card("أضف حجم الأثر")).to_be_visible()
            pick = lambda text: cards.filter(has_text=text).click()
            pick("هل هذه الأرقام صحيحة؟")
            expect(card("هل هذه الأرقام صحيحة؟").get_by_text("ربطها البرنامج")).to_be_visible()
            expect(card("هل هذه الأرقام صحيحة؟").get_by_role("button", name=re.compile("^المقارنة بين المجموعات"))).to_be_visible()
            shot("1-linked")
            button("السابق").click()
            effect = card("أضف حجم الأثر")
            effect.get_by_role("button", name=re.compile("^اربط: العلاقة بين الأعمدة")).click()
            effect.get_by_role("button", name="ضع أرقامها في الرد").click()
            r = part(pair, "correlation_pairs")["rows"][0]["cells"][0]
            assert f"{r:.3f}" in effect.get_by_label("ردك").input_value()
            effect.get_by_label("الصفحة في النسخة الجديدة").fill("41")
            effect.get_by_label("ماذا حدث له").select_option("done")
            expect(page.get_by_text("انتهيت من 1 من 3")).to_be_visible()
            shot("2-reply")

            # 3. The next round adds only what is new.
            dialogs(replies, second)
            button("أضف تعليقات ملف أحدث").click()
            expect(cards).to_have_count(4)
            expect(page.get_by_text("انتهيت من 1 من 4")).to_be_visible()
            assert f"{r:.3f}" in effect.get_by_label("ردك").input_value()
            page.get_by_role("combobox", name=re.compile("^اعرض")).select_option("todo")
            expect(cards).to_have_count(4)
            button("التالي").click()
            expect(cards).to_have_count(3)
            page.get_by_role("combobox", name=re.compile("^اعرض")).select_option("all")

            # 4. A remark from a meeting, one deleted and brought back.
            page.get_by_role("button", name="تعليقات من لقاء أو ورقة أو رسالة").click()
            page.get_by_role("textbox", name="تعليقات من لقاء أو ورقة أو رسالة").fill("1- راجع العنوان\n2- قارن بالدراسات السابقة")
            button("أضف").click()
            expect(cards).to_have_count(6)
            pick("راجع العنوان")
            card("راجع العنوان").get_by_role("button", name="احذف", exact=True).click()
            expect(cards).to_have_count(5)
            button("تراجع").click()
            expect(cards).to_have_count(6)
            expect(card("راجع العنوان")).to_be_visible()
            shot("3-all")

            # 5. The table as it will be saved, then in Word.
            page.get_by_role("navigation", name="جدول التعليقات والردود").get_by_role("button").click()
            sheet = page.get_by_role("article", name="الصفحة كما ستُحفظ")
            expect(sheet.locator("tbody tr")).to_have_count(6)
            expect(sheet).to_contain_text(f"{r:.3f}")
            expect(page.get_by_text("تعليقات بلا رد حتى الآن: 5")).to_be_visible()
            shot("3-sheet")
            button("احفظ الجدول في Word").click()
            page.get_by_text("تم الحفظ: replies.docx").wait_for()
            tables = Document(replies).tables
            assert len(tables) == 1 and len(tables[0].rows) == 7, [len(t.rows) for t in tables]
            texts = [[MARKS.sub("", c.text) for c in row.cells] for row in tables[0].rows]
            assert texts[1][0] == "1. أضف حجم الأثر" and "41" in texts[1][1] and f"{r:.3f}" in texts[1][2] and texts[1][3] == "تم", texts[1]
            assert first.read_bytes() == before
            fits("4-comments")

            # 6. Earlier studies beside the relationship: one agrees, one differs.
            page.set_viewport_size({"width": 1280, "height": 860})
            nav("المخرجات")
            shell.thesis(page, "الدراسات السابقة")
            choose = page.get_by_label("أضف نتيجة من نتائجك")
            choose.select_option(index=[o.strip() for o in choose.locator("option").all_inner_texts()].index(next(o.strip() for o in choose.locator("option").all_inner_texts() if " و" in o and "مقابل" not in o)))
            question = page.locator("article.pick-open")
            for n, (name, people, found) in enumerate((("أحمد وسالم", "150", "up"), ("منى", "40", "none"))):
                question.get_by_role("button", name="أضف دراسة", exact=True).click()
                study = question.locator(".dk-study").nth(n)
                study.get_by_label("أسماء الباحثين").fill(name)
                study.get_by_label("السنة").fill("2020")
                study.get_by_label("عدد الأشخاص").first.fill(people)
                study.get_by_label("ماذا وجدت").select_option(found)
            # The first study is written, so it is one line that says what came of it.
            expect(question.locator(".dk-study").nth(0).get_by_label("أسماء الباحثين")).to_have_count(0)
            expect(question.get_by_text("تتفق مع نتيجتك")).to_be_visible()
            expect(question.get_by_text("تختلف: أنت وجدت أدلة كافية وهي لم تجد")).to_be_visible()
            expect(question.get_by_text("تتفق هذه النتيجة مع دراسة أحمد وسالم (2020)، وتختلف عن دراسة منى (2020).")).to_be_visible()

            # 7. R compares the sizes. For two correlations, Q is the square of the test of Fisher's z.
            study = question.locator(".dk-study").nth(1)
            study.get_by_role("button", name="قارن حجم الأثر أيضًا").click()
            study.get_by_label("معامل الارتباط فيها").fill("0.28")
            study.get_by_role("button", name="قارن الحجمين").click()
            study.get_by_text("لا توجد أدلة كافية على اختلاف الحجمين").wait_for(timeout=30000)
            n = part(pair, "correlation_pairs")["rows"][0]["cells"][4]
            z = (math.atanh(r) - math.atanh(0.28)) / math.sqrt(1 / (n - 3) + 1 / 37)
            compared = draft()["prior"]["questions"][0]["entries"][1]["compared"]
            assert math.isclose(compared["q"], z * z, rel_tol=1e-6), (compared, z * z)
            assert math.isclose(compared["p"], math.erfc(abs(z) / math.sqrt(2)), rel_tol=1e-6), compared
            expect(study.get_by_text("قد يكون سبب اختلاف الإجابتين هو عدد الأشخاص")).to_be_visible()
            shot("5-prior")
            study.scroll_into_view_if_needed()
            shot("6-sizes")
            study.get_by_label("معامل الارتباط فيها").fill("-0.28")
            expect(study.get_by_text("لا توجد أدلة كافية على اختلاف الحجمين")).to_have_count(0)
            study.get_by_label("معامل الارتباط فيها").fill("0.28")
            expect(study.get_by_text("لا توجد أدلة كافية على اختلاف الحجمين")).to_be_visible()

            # 8. Two groups: the size goes through Hedges' correction, calculated here a second time.
            choose.select_option(index=next(i for i, o in enumerate(choose.locator("option").all_inner_texts()) if "مقابل" in o))
            expect(question.get_by_role("heading", level=2)).to_contain_text("مقابل")
            question.get_by_label("أضف دراسة كتبتها من قبل").select_option(label="منى (2020)")
            question.get_by_role("button", name="قارن حجم الأثر أيضًا").click()
            study = question.locator(".dk-study")
            study.get_by_label("حجم الأثر فيها").fill("0.9")
            for box in study.get_by_label("عدد المجموعة المقابلة").all():
                box.fill("60")
            study.get_by_role("button", name="قارن الحجمين").click()
            study.get_by_text("يختلف الحجمان أكثر مما تفسره الصدفة").wait_for(timeout=30000)

            def hedges(m1, s1, n1, m2, s2, n2):
                df = n1 + n2 - 2
                d = (m1 - m2) / math.sqrt(((n1 - 1) * s1**2 + (n2 - 1) * s2**2) / df)
                exact = math.exp(math.lgamma(df / 2) - math.lgamma((df - 1) / 2)) / math.sqrt(df / 2)
                return d * exact, d

            a, b = ([row["cells"][i] for i in (1, 2, 0)] for row in part(groups, "group_stats")["rows"])
            compared = draft()["prior"]["questions"][1]["entries"][0]["compared"]
            for value, numbers in ((compared["mine"][0], (*a, *b)), (compared["theirs"][0], (0.9, 1, 60, 0, 1, 60))):
                assert math.isclose(value, hedges(*numbers)[0], abs_tol=2e-4), (value, hedges(*numbers))
            shot("7-groups")
            question.get_by_role("button", name=re.compile("^أخرج هذه الدراسة")).click()
            expect(study).to_have_count(0)
            button("تراجع").click()
            expect(study.get_by_role("button", name=re.compile("^منى"))).to_be_visible()
            assert draft()["prior"]["questions"][1]["entries"][0]["compared"] == compared

            # 9. The Word file, then everything again after a restart.
            dialogs(prior, first)
            page.get_by_role("button", name="الدراسات السابقة بجانب نتائج هذه الدراسة").click()
            expect(page.get_by_role("article", name="الصفحة كما ستُحفظ").locator("table")).to_have_count(2)
            shot("8-sheet")
            button("احفظ الجدول في Word").click()
            page.get_by_text("تم الحفظ: earlier-studies.docx").wait_for()
            doc = Document(prior)
            assert [len(t.rows) for t in doc.tables] == [4, 3], [len(t.rows) for t in doc.tables]
            text = MARKS.sub("", "\n".join(x.text for x in doc.paragraphs))
            assert "تتفق هذه النتيجة مع دراسة أحمد وسالم (2020)" in text and text.count("[اكتب هنا سبب") == 2, text
            fits("8-prior")
            page.wait_for_timeout(900)
            page.reload()
            nav("المخرجات")
            shell.thesis(page, "الدراسات السابقة")
            results = page.get_by_role("navigation", name="نتائجك").get_by_role("button")
            expect(results).to_have_count(3)
            results.nth(2).click()
            expect(page.get_by_text("يختلف الحجمان أكثر مما تفسره الصدفة")).to_have_count(1)
            nav("المخرجات")
            shell.thesis(page, "تعليقات المشرف")
            expect(cards).to_have_count(6)
            expect(page.get_by_text("انتهيت من 1 من 6")).to_be_visible()
            assert not errors, errors
        print("Comments and earlier studies: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
