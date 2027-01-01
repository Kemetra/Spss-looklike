#!/usr/bin/env python3
"""A request that changes a study with results: what it would change, the approval, the chapter that tells it, and the way back.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plan and the answers are invented.
"""
import json
import os
import random
import subprocess
import sys
import tempfile
import threading
from http.server import HTTPServer
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
import thesis_map as first
from comments_studies import DIALOGS
from dark_theme import FAINT
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14933, 14934
YEARS = "سنوات الخبرة"
REQUEST = "استبعد من خبرتهم أقل من سنة، وأضف الفروق في المناخ المدرسي حسب المؤهل، وكبّر خط الجداول"
COMMENT = "احذف فقرة ترك العمل من محور الرضا الوظيفي"
GROUPS = "ادمج الماجستير والدكتوراه في فئة واحدة اسمها دراسات عليا"
of = lambda analysis, outcome, group: {"hypothesis": 0, "analysis": analysis, "outcome": outcome, "group": group, "variables": [], "aim": "تقارن متوسطات ثلاث مجموعات."}


# What in the top bar lies on something else, and a window that would scroll as a whole.
CLEAR = """() => {
  const parts = [...document.querySelectorAll('.topbar button, .topbar input, .topbar .top-state')].filter((e) => !e.closest('[role=menu], .rq-pop') && e.offsetWidth);
  const boxes = parts.map((e) => e.getBoundingClientRect());
  const over = parts.filter((_, i) => boxes.some((b, k) => k > i && boxes[i].left < b.right - 1 && b.left < boxes[i].right - 1 && boxes[i].top < b.bottom - 1 && b.top < boxes[i].bottom - 1));
  const page = document.documentElement.scrollHeight;
  return [...over.map((e) => e.className + ' ' + Math.round(e.getBoundingClientRect().left) + ' ' + Math.round(e.getBoundingClientRect().width)), ...(page > innerHeight ? ['page ' + page] : [])];
}"""


def write_answers(path):
    """The answers of the first script, with the years that each person has worked."""
    first.write_answers(path)
    r = random.Random(5)
    head, *rows = path.read_text(encoding="utf-8-sig").split("\n")
    years = [r.choice([0, 0.5]) if i % 9 == 0 else r.randint(1, 30) for i in range(len(rows))]
    path.write_text("\n".join([f"{head},{YEARS}", *(f"{row},{y}" for row, y in zip(rows, years))]), encoding="utf-8-sig")
    return sum(y < 1 for y in years)


def said(content):
    """What a careful assistant would say. The requests are told apart by their words."""
    study = json.loads(content)
    if "plan" in study:
        return map_reply(content)
    axes = {s["name"]: s["key"] for s in study["scales"]}
    items = {c["key"]: c["name"] for c in study["columns"]}
    empty = {"bring_back": [], "cannot": [], "join": [], "leave_out": [], "note": "", "scales": [], "steps": []}
    if study["request"] == COMMENT:
        [scale] = [s for s in study["scales"] if s["name"] == "الرضا الوظيفي"]
        return {**empty, "scales": [{"add": [], "remove": [k for k in scale["items"] if "ترك" in items[k]], "scale": scale["key"]}]}
    if study["request"] == GROUPS:
        return {**empty, "join": [{"answers": ["الماجستير", "الدكتوراه"], "column": "المؤهل العلمي", "name": "دراسات عليا"}]}
    out = {"above": "", "answers": [], "below": "1", "column": YEARS, "exact": "من خبرتهم أقل من سنة"}
    return {**empty, "leave_out": [out], "cannot": ["كبّر خط الجداول"], "steps": [of("compare_groups", axes["المناخ المدرسي"], "المؤهل العلمي")]}


map_reply, first.said = first.said, said


def main():
    model = HTTPServer(("127.0.0.1", 0), first.Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    plan, answers, word = work / "خطة البحث.docx", work / "إجابات المعلمين.csv", work / "الفصل.docx"
    first.write_plan(plan)
    new = write_answers(answers)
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
            page = browser.new_page(viewport={"width": 1366, "height": 840}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            give = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(word), str(file)])
            shot = lambda name: page.screenshot(path=SHOTS / f"request-{name}.png", full_page=True)

            def fits(name):
                """In both languages, on a small window, with large text, and in the dark."""
                for lang in ("ar", "en"):
                    for width, height, zoom in ((1366, 840, 100), (1024, 680, 100), (1024, 680, 150)):
                        page.set_viewport_size({"width": width, "height": height})
                        page.evaluate(first.SIZE, zoom)
                        page.wait_for_timeout(150)
                        area = "document.querySelector('.work-area')"
                        assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
                        assert (over := page.evaluate(CLEAR)) == [], f"{name} {lang} {width} {zoom}: {over}"
                        shot(f"{name}-{lang}-{width}-{zoom}")
                    page.locator("[data-language-switch]").click()
                page.set_viewport_size({"width": 1366, "height": 840})
                page.evaluate(first.SIZE, 100)
                page.evaluate("document.documentElement.dataset.theme = 'dark'")
                page.wait_for_timeout(350)
                assert (faint := page.evaluate(FAINT)) == [], (name, faint)
                shot(f"{name}-dark")
                page.evaluate("delete document.documentElement.dataset.theme")

            page.evaluate(
                """port => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: port }))""",
                model.server_port,
            )
            page.reload()

            # 1. A study with results, as the first script makes it.
            shell.go(page, "map")
            give(plan)
            button("خطة البحث").click()
            page.get_by_text("من الخطة: «فرضيات البحث»").wait_for()
            give(answers)
            button("ملف البيانات").click()
            page.get_by_text("186 شخصًا").wait_for()
            button("أرسل وارسم الخريطة").click()
            page.get_by_text("5 فرضيات في خطتك").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            rows = page.locator(".tm-results button")
            expect(rows).to_have_count(5, timeout=90000)
            numbers = lambda: page.locator(".tm-results .tm-verdict small[dir=ltr]").all_inner_texts()
            at_first = numbers()
            needs = page.locator("#chapter-needs")
            leaving = "أفكر في ترك عملي"

            def in_word():
                """The chapter as it is saved now: its text, and what stands in its tables."""
                word.unlink(missing_ok=True)
                button("احفظ الفصل في Word").click()
                # The message of an earlier save can still be there, so the file itself is what is waited for.
                for _ in range(100):
                    if word.exists():
                        break
                    page.wait_for_timeout(200)
                page.wait_for_timeout(300)
                doc = Document(word)
                return "\n".join(x.text for x in doc.paragraphs), [c.text for t in doc.tables for r in t.rows for c in r.cells]

            of_leaving = lambda: sum(leaving in c for c in in_word()[1])
            described = of_leaving()
            assert described >= 2, "the level and the reliability of the axis"

            # 2. A request from another page. It is shown before it is sent, and what is sent has no answer and no result.
            shell.go(page, "outputs")
            button("اسأل أو اطلب").click()
            box = page.locator(".rq-pop textarea")
            expect(box).to_be_focused()
            box.fill(REQUEST)
            shot("0-anywhere")
            box.press("Enter")
            send = button("أرسل واعرض ما سيتغير")
            expect(send).to_be_enabled()
            sent = len(first.seen)
            fits("1-send")
            assert len(first.seen) == sent, "sent before Send"
            send.click()
            page.get_by_role("heading", name="ما الذي سيتغير؟").wait_for()
            asked = first.seen[-1]
            assert "بكالوريوس" not in asked and first.PRIVATE not in asked and not any(n in asked for n in at_first), "an answer or a result was sent"

            # 3. All that would change, before anything does.
            change = page.locator(".ch-list")
            expect(change).to_contain_text(f"{YEARS} أقل من 1")
            expect(change).to_contain_text(f"العدد من 186 إلى {186 - new}")
            expect(change).to_contain_text("فرضية جديدة: توجد فروق في المناخ المدرسي حسب المؤهل العلمي")
            # Four hypotheses, the sample, the level of the axes and three reliabilities.
            expect(change).to_contain_text("يُعاد حساب 9 تحليلات")
            expect(page.locator(".ch-cannot")).to_contain_text("كبّر خط الجداول")
            expect(page.locator(".ch-honest")).to_contain_text("بعد رؤية النتائج")
            page.get_by_label("السبب كما يظهر في الفصل").fill("من لم يكمل سنة لا يعرف مدرسته بعد")
            fits("2-change")
            button("عدّل: فرضية جديدة: توجد فروق في المناخ المدرسي حسب المؤهل العلمي").click()
            shot("3-editor")
            button("إلغاء").click()

            # Other groups: whether they are different people is asked again, and nothing runs before the answer.
            approve = button("موافق، نفّذ التغييرات")
            expect(approve).to_be_disabled()
            page.locator("label:has(input[name=ch-once])", has_text="نعم").click()
            expect(approve).to_be_enabled()

            # 4. One approval does it. Every result has its new number, and the chapter tells the change with its reason.
            button("موافق، نفّذ التغييرات").click()
            page.wait_for_timeout(500)
            shot("4-running")
            button("شاهد النتائج").click(timeout=120000)
            expect(rows).to_have_count(6)
            expect(rows.nth(5)).to_contain_text("أُضيفت بعد رؤية النتائج")
            last = page.locator(".ch-last")
            expect(last).to_contain_text(f"العدد من 186 إلى {186 - new}")
            assert len(numbers()) == 5 and not set(at_first) & set(numbers()), (at_first, numbers())
            fits("5-results")
            text, _ = in_word()
            for words in ("تعديلات بعد الاطلاع على النتائج الأولى", f"من 186 إلى {186 - new}", "وسبب ذلك: من لم يكمل سنة لا يعرف مدرسته بعد", "لذلك تُعد نتيجتها استكشافية"):
                assert words in text, (words, text)

            # 5. A comment of the supervisor goes the same road. An axis touches only the results that use it.
            shell.go(page, "writing")
            page.get_by_role("button", name="تعليقات المشرف").first.click()
            field = page.get_by_label("تعليقات من لقاء أو ورقة أو رسالة")
            if not field.is_visible():
                page.get_by_text("تعليقات من لقاء أو ورقة أو رسالة").click()
            field.fill(COMMENT)
            button("أضف").click()
            button("اعرض ما سيغيّره هذا التعليق").click()
            expect(page.locator(".ch-request")).to_contain_text("تعليق المشرف")
            send.click()
            expect(change).to_contain_text("تتغير فقرات محور «الرضا الوظيفي»")
            expect(change).to_contain_text("يُعاد حساب 5 تحليلات")
            # The reliability of the axis is one of its new items, and the two others stay.
            expect(change).to_contain_text("يُحسب ثبات «الرضا الوظيفي» من فقراته الجديدة")
            shot("6-comment")
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            second = numbers()
            assert of_leaving() == 0, "an old reliability stayed in the chapter"

            # 6. Back to before each change, one after the other.
            button("ارجع إلى ما قبل هذا التعديل").click()
            expect(last).to_contain_text(REQUEST, timeout=60000)
            assert numbers() != second and len(numbers()) == 5, second
            button("ارجع إلى ما قبل هذا التعديل").click()
            expect(last).to_have_count(0, timeout=60000)
            expect(rows).to_have_count(5)
            assert numbers() == at_first, (numbers(), at_first)
            assert of_leaving() == described, "the first reliability did not come back"
            shot("7-back")

            # 7. Two answers become one group. Only the results that use the column are made again, and the way back is open.
            bar = page.locator(".rq-foot textarea")
            bar.fill(GROUPS)
            bar.press("Enter")
            send.click()
            expect(change).to_contain_text("في «المؤهل العلمي» تصبح «ماجستير»، «دكتوراه» فئة واحدة: «دراسات عليا»")
            expect(change).to_contain_text("مجموعات «المؤهل العلمي» تصبح 2 بدلًا من 3")
            expect(change).to_contain_text("يُعاد حساب تحليلين")
            expect(button("موافق، نفّذ التغييرات")).to_be_enabled()
            fits("8-groups")
            page.get_by_role("button", name="عدّل: في «المؤهل العلمي»").click()
            shot("9-groups-editor")
            page.get_by_role("button", name="تم: في «المؤهل العلمي»").click()
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            third = numbers()
            assert len(third) == len(at_first) and sum(a != b for a, b in zip(third, at_first)) == 1, (at_first, third)
            # The chapter tells this change without a reason, and only the person has it.
            page.locator(".page-header .link").click()
            page.wait_for_timeout(600)
            expect(needs).to_contain_text("سبب أحد التعديلات")
            shot("11-needs")
            needs.get_by_label("السبب كما سيُكتب في الفصل").fill("عدد حملة الدكتوراه قليل")
            button("احفظ السبب").click()
            expect(needs).not_to_contain_text("سبب أحد التعديلات")
            text, _ = in_word()
            for words in ("وسبب ذلك: عدد حملة الدكتوراه قليل", "جُمعت في «المؤهل العلمي» هذه الإجابات وتُحسب إجابة واحدة باسم «دراسات عليا»: «ماجستير»، «دكتوراه»",):
                assert words in text, (words, text)
            button("ارجع إلى ما قبل هذا التعديل").click()
            expect(last).to_have_count(0, timeout=60000)
            assert numbers() == at_first, (numbers(), at_first)

            # 8. Without the assistant, from lists.
            page.evaluate("localStorage.removeItem('thesis-studio-ai')")
            sent = len(first.seen)
            bar.fill("استبعد حملة الدكتوراه")
            bar.press("Enter")
            button("اختر التغييرات").click()
            button("استبعد أشخاصًا").click()
            page.locator(".ch-editor select").first.select_option(label="المؤهل العلمي")
            page.get_by_label("دكتوراه", exact=False).check()
            expect(change).to_contain_text("المؤهل العلمي = دكتوراه")
            expect(change).to_contain_text("مجموعات «المؤهل العلمي» تصبح 2 بدلًا من 3")
            expect(button("موافق، نفّذ التغييرات")).to_be_enabled()
            fits("10-alone")
            button("لا تغيّر شيئًا").click()
            expect(rows).to_have_count(5)
            assert len(first.seen) == sent, "the assistant is off"

            # 9. What the chapter lacks is found without the assistant, and added after a look and a yes.
            button("افتح الفصل كاملًا").click()
            before = shell.part(page, "قبل الفروض").locator(".ch-before")
            expect(before.locator("input:checked")).to_have_count(5)
            before.locator("label").first.locator("input").uncheck()
            before.locator("label").nth(2).locator("input").uncheck()
            lacks = shell.part(page, "ما ينقص فصل").locator(".cn")
            expect(lacks).to_contain_text("وصف العينة")
            lacks.scroll_into_view_if_needed()
            fits("12-lacks")
            button("أضفه إلى الفصل").click()
            page.get_by_role("heading", name="ما الذي سيتغير؟").wait_for()
            expect(page.locator(".ch-honest")).to_have_count(0)
            fits("13-adding")
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            expect(needs).not_to_contain_text("أضفه إلى الفصل")
            assert numbers() == at_first and len(first.seen) == sent, "a description changed a result, or something was sent"
            needs.scroll_into_view_if_needed()
            fits("14-added")
            button("اختر التحليل: الفرضية الخامسة").click()
            expect(page.locator(".ch-words")).to_contain_text(first.HYPOTHESES[4])
            fits("15-first-analysis")
            button("لا تغيّر شيئًا").click()
            button("اكتبه في الفصل").click()
            expect(page.locator(".ch-comment").first).to_be_focused()

            assert not errors, errors
        print("Requests: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()
        model.shutdown()


if __name__ == "__main__":
    sys.exit(main())
