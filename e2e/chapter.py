#!/usr/bin/env python3
"""The results chapter: hypotheses, linked results, decisions, the Word file, saved work, both languages.

Needs R, Playwright for Python, python-docx, and a debug build of preview_bridge.
"""
import json
import os
import random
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

BRIDGE, UI = 14531, 14532
MARKS = re.compile("[\u200e\u200f]")


def decisions(doc):
    """The table of decisions, which the supporting tables may follow."""
    return next(t for t in doc.tables if MARKS.sub("", t.rows[0].cells[-1].text) == "القرار")


def rpc(cmd, **args):
    request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": cmd, "args": args}).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(request))["data"]


def one_person_decides(work):
    """A regression on two made-up columns that have nothing to do with each other, and one person far out in both."""
    some = random.Random(5)
    rows = [[round(some.gauss(0, 1), 2), round(some.gauss(0, 1), 2)] for _ in range(100)] + [[8, 8]]
    file = work / "one-person.csv"
    file.write_text("Trust,Loyalty\n" + "".join(f"{a},{b}\n" for a, b in rows), encoding="utf-8")
    data = rpc("open_dataset", path=str(file))
    trust, loyalty = (c["key"] for c in data["columns"])
    return rpc("run_data_analysis", request={"token": data["token"], "analysis": "regression", "outcome": loyalty, "variables": [trust]})


def main():
    work = Path(tempfile.mkdtemp())
    saved = SHOTS / "chapter.docx"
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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"chapter-{name}.png")

            def whole(name):
                """The chapter scrolls inside its pane, so the window grows for the picture."""
                size = page.viewport_size
                tall = page.evaluate("Math.max(...[...document.querySelectorAll('.pane-setup, .pane-main')].map((e) => e.scrollHeight))") + 120
                page.set_viewport_size({"width": size["width"], "height": tall})
                shot(name)
                page.set_viewport_size(size)

            result = page.locator("section[aria-label='النتيجة']")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")

            # 1. Real results from the sample questionnaire, and the reason for one of them.
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            for question in ("صف الطلاب", "هل فقرات محور التفاعل ثابتة؟", "هل يختلف الرضا بين الذكور والإناث؟", "هل يختلف الرضا بين السنوات الدراسية؟", "هل يرتبط الرضا بسهولة الاستخدام؟"):
                shell.example(page, question)
                page.wait_for_timeout(200)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            nav("المخرجات")
            page.get_by_label("لماذا اخترت هذا التحليل؟ (اختياري)").fill("العلاقة بين الدرجتين خطية")
            shot("1-why")

            # 2. Hypotheses are pasted, and each is linked to the result that is suggested for it.
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(saved)])
            nav("التحليل")
            nav("المخرجات")
            shell.thesis(page, "اكتب فصل النتائج")
            page.get_by_label("أضف فروضك").fill(
                "الفرض الأول: توجد علاقة بين سهولة الاستخدام والرضا\n"
                "٢) لا توجد فروق في الرضا بين الذكور والإناث\n"
                "3- توجد فروق في الرضا بين السنوات الدراسية\n"
                "هل يختلف الرضا حسب مكان السكن؟"
            )
            button("أضف").click()
            cards = page.locator("article.cw-part")
            expect(cards).to_have_count(4)
            expect(shell.part(page, 1).locator("select").first).to_have_value("null")
            expect(shell.part(page, 3).locator("select").first).to_have_value("question")
            # One part is open at a time.
            expect(cards.locator("[aria-expanded=true]")).to_have_count(1)
            for n in range(3):
                shell.part(page, n).get_by_role("button", name=re.compile("^اربط: ")).first.click()
                expect(cards.nth(n).get_by_role("status")).to_contain_text("القرار: ")
                # The page beside it says the same, and stands at the same hypothesis.
                expect(page.locator(".ch-part[data-current]")).to_contain_text("القرار: ")
            expect(cards.nth(0)).to_contain_text("مدعوم")
            expect(cards.nth(1)).to_contain_text("لم يُرفض الفرض الصفري")
            expect(shell.part(page, 0).get_by_role("status")).to_have_text(re.compile("تدعم النتائج الفرض"))
            expect(shell.part(page, 1).get_by_role("status")).to_contain_text("لا يمكن رفض الفرض الصفري")
            whole("2-linked")
            # The stated direction counts.
            direction = shell.part(page, 0).get_by_label("الاتجاه المذكور في الفرض")
            direction.select_option("-1")
            expect(cards.nth(0).get_by_role("status")).to_contain_text("عكس الاتجاه المتوقع")
            direction.select_option("1")
            cards.nth(0).get_by_label("تفسيرك").fill("كلام الباحث هنا.")
            expect(page.locator(".publish-page")).to_contain_text("كلام الباحث هنا.")
            # Deleting can be undone, in the place where the hypothesis was.
            shell.part(page, 3).get_by_role("button", name="احذف").click()
            expect(cards).to_have_count(3)
            button("تراجع").click()
            expect(cards).to_have_count(4)
            # From the page to the part that it shows, also while the parts are folded away.
            button("أخفِ أجزاء الفصل").click()
            button("عدّل: الفرض الثاني").click()
            expect(cards.nth(1).locator("h2 > button")).to_have_attribute("aria-expanded", "true")
            shell.alone(page, "الفصل فقط", "أظهر كل شيء")

            # 3. The Word file has the same words and numbers as the results.
            page.get_by_role("heading", name="ملخص القرارات").wait_for()
            expect(page.locator(".title-term")).to_have_count(0)
            whole("3-preview")
            button("احفظه في Word").click()
            page.get_by_text("تم الحفظ: chapter.docx").wait_for()
            doc = Document(saved)
            text = [MARKS.sub("", x.text) for x in doc.paragraphs]
            heads = [MARKS.sub("", x.text) for x in doc.paragraphs if x.style.name.startswith("Heading")]
            assert heads[0] == "نتائج الدراسة" and [h for h in heads if h.startswith(("الفرض ", "السؤال "))] == ["الفرض الأول", "الفرض الثاني", "الفرض الثالث", "السؤال الأول"], heads
            captions = [MARKS.sub("", x.text) for x in doc.paragraphs if x.style.name.lower() == "caption"]
            named = lambda word: [c.split(":")[0] for c in captions if c.startswith(word)]
            assert named("جدول") == [f"جدول (4-{i + 1})" for i in range(len(doc.tables))], captions
            assert named("شكل") == [f"شكل (4-{i + 1})" for i in range(len(doc.inline_shapes))] and len(doc.inline_shapes) > 0, captions
            assert "سبب اختياره: العلاقة بين الدرجتين خطية" in text and "كلام الباحث هنا." in text
            assert "[لم تُربط نتيجة بهذا الجزء بعد]" in text
            page.wait_for_timeout(900)
            draft = rpc("load_outputs_draft")
            by = lambda kind: [i["result"] for i in draft["items"] if i["result"]["analysis"] == kind]
            cell = lambda r, table, column: next(t["rows"][0]["cells"][[c["key"] for c in t["columns"]].index(column)] for t in r["tables"] if t["id"] == table)
            r = cell(by("correlation")[0], "correlation_pairs", "r")
            t = cell(by("compare_groups")[0], "t_test", "t")
            f = cell(by("compare_groups")[1], "welch_anova", "f")
            rows = [[MARKS.sub("", c.text).replace("\u00a0", " ") for c in row.cells] for row in decisions(doc).rows]
            assert f") = {r:.3f}" in rows[1][2] and f"= {t:.3f}" in rows[2][2] and f"= {f:.3f}" in rows[3][2], rows
            assert [row[3] for row in rows[1:]] == ["مدعوم", "لم يُرفض الفرض الصفري", "مدعوم"], rows

            # The supporting tables stand at the end, and no row of a chapter with every table in its place is missing.
            assert heads.index("الجداول التفصيلية") > heads.index("ملخص القرارات"), heads
            cells = lambda d: sorted("|".join(MARKS.sub("", c.text) for c in row.cells) for t in d.tables for row in t.rows)
            shell.part(page, "العنوان")
            page.get_by_role("combobox", name="الجداول التفصيلية").select_option(label="كل جدول مع نتيجته")
            page.get_by_role("heading", name="الجداول التفصيلية").wait_for(state="detached")
            os.remove(saved)
            button("احفظه في Word").click()
            for _ in range(50):
                if os.path.exists(saved) and os.path.getsize(saved):
                    break
                page.wait_for_timeout(200)
            beside = Document(saved)
            assert "الجداول التفصيلية" not in [MARKS.sub("", x.text) for x in beside.paragraphs]
            assert set(cells(beside)) <= set(cells(doc)), set(cells(beside)) - set(cells(doc))
            page.get_by_role("combobox", name="الجداول التفصيلية").select_option(label="في آخر الفصل")
            page.get_by_role("heading", name="الجداول التفصيلية").wait_for()
            page.wait_for_timeout(900)

            # 4. The chapter comes back after a restart.
            page.reload()
            nav("المخرجات")
            shell.thesis(page, "اكتب فصل النتائج")
            expect(cards).to_have_count(4)
            expect(shell.part(page, 0).get_by_label("تفسيرك")).to_have_value("كلام الباحث هنا.")
            shell.part(page, "العنوان")
            expect(page.get_by_role("combobox", name="الجداول التفصيلية")).to_have_value("end")

            # 5. A deleted result is named, and nothing breaks.
            shell.part(page, 0).locator(".ch-link .link").first.click()
            shell.result_menu(page, "remove")
            shell.thesis(page, "اكتب فصل النتائج")
            expect(shell.part(page, 0)).to_contain_text("نتيجة مرتبطة حُذفت من القائمة")

            # 6. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('.work-area, .pane-setup, .pane-main')].some((e) => e.scrollWidth > e.clientWidth)"), f"{lang} {size}"
                    shot(f"6-{lang}-{size[0]}")
                if lang == "en":
                    whole("6-en-whole")
                page.locator("[data-language-switch]").click()

            # 7. One person decides a regression: nothing is settled, and the decision says why where it stands, on the page, in the editor, in the table and in Word.
            draft = rpc("load_outputs_draft")
            regression = one_person_decides(work)
            assert "one_person_turns" in [n["code"] for n in regression["notes"]], regression["notes"]
            factor = next(r["label"]["key"] for t in regression["tables"] if t["id"] == "coefficients" for r in t["rows"] if r["label"]["names"] == ["Trust"])
            item = {**draft["items"][0], "id": "alone", "title": None, "result": regression}
            asked = {"id": "h", "text": "تؤثر الثقة في الولاء", "kind": "research", "comment": "", "source": None,
                     "results": [{"itemId": "alone", "findings": [f"factor:{factor}"], "expected": None, "skip": []}]}
            page.goto(f"http://127.0.0.1:{BRIDGE}/health")  # what the page keeps by itself would come after this
            rpc("save_outputs_draft", draft={**draft, "items": [item], "chapter": {**draft["chapter"], "hypotheses": [asked]}})
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(saved)])
            shell.go(page, "outputs")
            shell.thesis(page, "اكتب فصل النتائج")
            reason = "يحسم هذه الإجابة شخص واحد وحده"
            expect(shell.part(page, 0).get_by_role("status")).to_contain_text(reason)
            expect(page.locator(".publish-page")).to_contain_text(f"السبب: {reason}.")
            expect(page.locator(".publish-page")).to_contain_text("فلا يصح القول إنه مدعوم ولا إنه غير مدعوم")
            whole("7-one-person")
            os.remove(saved)
            button("احفظه في Word").click()
            for _ in range(50):
                if os.path.exists(saved) and os.path.getsize(saved):
                    break
                page.wait_for_timeout(200)
            word = Document(saved)
            assert MARKS.sub("", decisions(word).rows[1].cells[3].text).replace("\u00a0", " ") == f"لم يُحسم: {reason} *"
            assert any(reason in x.text and "القرار: " in x.text for x in word.paragraphs)
            # The same result, saved by the rules of before: its verdict stays, and beside it stands what the newer rules would give.
            older = {**item, "result": {**regression, "engine": 14}}
            page.goto(f"http://127.0.0.1:{BRIDGE}/health")
            rpc("save_outputs_draft", draft={**draft, "items": [older], "chapter": {**draft["chapter"], "hypotheses": [asked]}})
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            shell.go(page, "outputs")
            shell.thesis(page, "اكتب فصل النتائج")
            expect(page.locator(".publish-page")).to_contain_text(f"، لكن {reason}.")
            expect(page.locator(".publish-page")).to_contain_text("وحسب القواعد الأحدث يكون القرار: لم يُحسم")
            whole("8-older-rules")
            assert not errors, errors
        print("Chapter: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
