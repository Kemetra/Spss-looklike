#!/usr/bin/env python3
"""The comments of a supervisor up to their replies: one reading of all, a change for each after its own approval,
the reply with the new numbers, the table in Word, the next round, and the way back.

Needs R, Node, Playwright and python-docx 1.2 for Python, and a debug build of preview_bridge. The plan, the answers and the comments are invented.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import urllib.request
from http.server import HTTPServer
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
import thesis_map as first
import thesis_requests as requests
from comments_studies import DIALOGS
from dark_theme import FAINT
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14799, 14800
AUTHOR, MARKED = "د. عاصم الخيالي", "شملت العينة كل المعلمين"
OUT, WORDING = "استبعد من خبرتهم أقل من سنة", "هذه الجملة طويلة فاختصرها"
MIXED, GENDER = "أضف الفروق في المناخ المدرسي حسب المؤهل، وكبّر خط الجداول", "أضف الفروق في المناخ المدرسي بين الذكور والإناث"
LATER = "أضف العلاقة بين المناخ المدرسي والالتزام التنظيمي"
NOTE = "تعليق عن الصياغة."
plain = lambda text: re.sub(r"\s+", " ", re.sub("[\u200e\u200f\u2066-\u2069]", "", text))


def write_thesis(path, texts):
    doc = Document()
    doc.add_heading("رسالة خيالية", 1)
    for i, text in enumerate(texts):
        run = doc.add_paragraph().add_run(MARKED if i == 0 else f"فقرة رقم {i + 1}.")
        doc.add_comment(run, text=text, author=AUTHOR, initials="ع")
    # python-docx stamps each comment with the time of writing. Word keeps the first one.
    for i, comment in enumerate(doc.comments):
        comment._comment_elm.set("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}date", f"2026-01-0{i + 1}T09:00:00Z")
    doc.save(path)


def said(content):
    """What a careful assistant would find in each comment."""
    study = json.loads(content)
    if "plan" in study:
        return requests.map_reply(content)
    axes = {s["name"]: s["key"] for s in study["scales"]}
    nothing = {"bring_back": [], "cannot": [], "join": [], "leave_out": [], "note": "", "scales": [], "steps": []}
    of, climate = requests.of, axes["المناخ المدرسي"]
    asked = {
        OUT: {"leave_out": [{"above": "", "answers": [], "below": "1", "column": requests.YEARS, "exact": "من خبرتهم أقل من سنة"}]},
        WORDING: {"note": NOTE},
        MIXED: {"steps": [of("compare_groups", climate, "المؤهل العلمي")], "cannot": ["كبّر خط الجداول"]},
        GENDER: {"steps": [of("compare_groups", climate, "النوع")]},
        LATER: {"steps": [{**of("correlation", "", ""), "variables": [climate, axes["الالتزام التنظيمي"]]}]},
    }
    return {"comments": [{"at": i, **nothing, **asked[c["text"]]} for i, c in enumerate(study["comments"], 1)]}


def main():
    first.said = said
    model = HTTPServer(("127.0.0.1", 0), first.Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    plan, answers, replies = work / "خطة البحث.docx", work / "إجابات المعلمين.csv", SHOTS / "comments-to-replies.docx"
    round_one, round_two = work / "رسالة خيالية.docx", work / "رسالة خيالية 2.docx"
    first.write_plan(plan)
    new = requests.write_answers(answers)
    write_thesis(round_one, [OUT, WORDING, MIXED, GENDER])
    write_thesis(round_two, [OUT, WORDING, MIXED, GENDER, LATER])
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
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            give = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(replies), str(file)])
            shot = lambda name: page.screenshot(path=SHOTS / f"replies-{name}.png", full_page=True)

            def draft():
                page.wait_for_timeout(900)
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(request))["data"]

            cards = lambda: {c["text"]: c for c in draft()["comments"]}

            def fits(name):
                """In both languages, on a small window, with large text, and in the dark."""
                for lang in ("ar", "en"):
                    for width, height, zoom in ((1366, 840, 100), (1024, 680, 100), (1024, 680, 150)):
                        page.set_viewport_size({"width": width, "height": height})
                        page.evaluate(first.SIZE, zoom)
                        page.wait_for_timeout(150)
                        area = "document.querySelector('.work-area')"
                        assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
                        shot(f"{name}-{lang}-{width}-{zoom}")
                    assert page.locator(".work-area .btn-primary").count() == 1, (name, lang, page.locator(".work-area .btn-primary").all_inner_texts())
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

            # 1. A study with results.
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

            # 2. The comments of the Word file go in one request, and only after a look and Send.
            give(round_one)
            shell.go(page, "outputs")
            shell.thesis(page, "تعليقات المشرف")
            button("افتح الملف الذي عليه التعليقات").click()
            card = lambda text: page.locator(".pick button", has_text=text)
            opened = page.locator("article.pick-open")
            expect(card("")).to_have_count(1 + 4)
            sent = len(first.seen)
            fits("1-comments")
            button("اعرف ماذا تطلب التعليقات المفتوحة (4)").click()
            fits("2-send")
            assert len(first.seen) == sent, "sent before Send"
            button("أرسل واعرض ما تطلبه").click()
            expect(page.get_by_text("3 تعليقات تطلب تغييرات يستطيع البرنامج حسابها.")).to_be_visible()
            asked = first.seen[-1]
            assert len(first.seen) == sent + 1 and all(t in asked for t in (OUT, WORDING, MIXED, GENDER, MARKED))
            assert AUTHOR not in asked and "بكالوريوس" not in asked and first.PRIVATE not in asked and not any(n in asked for n in at_first), "a name, an answer or a result was sent"
            expect(card(OUT)).to_contain_text("يطلب تغييرًا واحدًا")
            expect(card(WORDING)).to_contain_text("لا شيء يُحسب")
            card(WORDING).click()
            expect(opened).to_contain_text(NOTE)
            fits("3-read")

            # 3. The first one: people leave, all is calculated again, and the reply says so.
            button("ابدأ بأولها").click()
            expect(page.locator(".ch-request")).to_contain_text("تعليق المشرف")
            expect(page.locator(".ch-request")).to_contain_text(OUT)
            change = page.locator(".ch-list")
            expect(change).to_contain_text(f"العدد من 186 إلى {186 - new}")
            assert len(first.seen) == sent + 1, "a comment that was read was sent again"
            button("موافق، نفّذ التغييرات").click()
            following = page.get_by_role("button", name=re.compile("^التعليق التالي"))
            expect(following).to_have_text("التعليق التالي (الباقي 2)", timeout=120000)
            expect(page.locator(".callout-ok")).to_contain_text("علامة «تم»")
            fits("4-done")
            out = cards()[OUT]
            assert out["state"] == "done" and f"من 186 إلى {186 - new}" in plain(out["reply"]) and "أعيد حساب 9 تحليلات" in out["reply"], out

            # 4. The next one asks for something that is no change of the numbers, so it stays open.
            following.click()
            expect(page.locator(".ch-cannot")).to_contain_text("كبّر خط الجداول")
            # Other groups: whether they are different people is asked again, and nothing runs before the answer.
            expect(button("موافق، نفّذ التغييرات")).to_be_disabled()
            page.locator("label:has(input[name=ch-once])", has_text="نعم").click()
            button("موافق، نفّذ التغييرات").click()
            expect(following).to_have_text("التعليق التالي (وهو الأخير)", timeout=120000)
            expect(page.locator(".callout-warn")).to_contain_text("بقي التعليق مفتوحًا")
            following.click()
            page.locator("label:has(input[name=ch-once])", has_text="نعم").click()
            button("موافق، نفّذ التغييرات").click()
            button("اعرض الرد").click(timeout=120000)
            saved = draft()
            found = {i["id"]: i["result"] for i in saved["items"] if i["kind"] == "analysis"}
            by = {c["text"]: c for c in saved["comments"]}
            assert (by[MIXED]["state"], by[GENDER]["state"], by[WORDING]["state"]) == ("todo", "done", "todo")
            for text, table in ((MIXED, "welch_anova"), (GENDER, "t_test")):
                [link] = by[text]["links"]
                test = next(t for t in found[link]["tables"] if t["id"] == table)["rows"][0]["cells"]
                assert f"{abs(test[0]):.3f}" in by[text]["reply"], (by[text]["reply"], test)

            # 5. The page opens at the comment. The table for the supervisor has the replies as they stand.
            expect(card(GENDER)).to_have_attribute("aria-current", "true")
            expect(page.get_by_role("button", name=re.compile("^ابدأ ب"))).to_have_count(0)
            expect(opened.get_by_label("ردك")).to_have_value(by[GENDER]["reply"])
            fits("5-reply")
            replies.unlink(missing_ok=True)
            button("احفظ الجدول في Word").click()
            page.get_by_text("تم الحفظ").wait_for()
            table = [[plain(c.text) for c in r.cells] for t in Document(replies).tables for r in t.rows][1:]
            assert [(r[2], r[3]) for r in table] == [(plain(by[text]["reply"]) or "[لم يُكتب الرد بعد]", state) for text, state in ((OUT, "تم"), (WORDING, "لم أبدأ"), (MIXED, "لم يكتمل بعد"), (GENDER, "تم"))], table

            # 6. A second round brings one more. Only that one is read, and it is answered by the same road.
            give(round_two)
            button("أضف تعليقات ملف أحدث").click()
            expect(card("")).to_have_count(1 + 5)
            button("اعرف ماذا يطلب التعليق المفتوح").click()
            button("أرسل واعرض ما تطلبه").click()
            expect(button("ابدأ به")).to_be_visible()
            [content] = [m["content"] for m in json.loads(first.seen[-1])["messages"][1:]]
            assert [c["text"] for c in json.loads(content)["comments"]] == [LATER]
            card(LATER).click()
            opened.get_by_role("button", name="اعرض ما سيغيّره هذا التعليق").click()
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            expect(rows).to_have_count(8)
            reply = cards()[LATER]["reply"]
            assert "نتيجة جديدة: العلاقة بين الأعمدة" in reply, reply

            # 7. Back to before each change. Its comment is open again without what the app wrote, and the numbers are the first ones.
            back = button("ارجع إلى ما قبل هذا التعديل")
            for left in (7, 6, 5):
                back.click()
                expect(rows).to_have_count(left, timeout=60000)
            expect(page.locator(".ch-last")).to_contain_text(OUT)
            back.click()
            expect(page.locator(".ch-last")).to_have_count(0, timeout=60000)
            assert numbers() == at_first, (numbers(), at_first)
            assert all(c["state"] == "todo" and c["reply"] == "" and c["links"] == [] and "answers" not in c for c in cards().values()), cards()

            # 8. The reading is there after a restart, and without the assistant the same road is walked by hand.
            page.evaluate("localStorage.removeItem('thesis-studio-ai')")
            page.reload()
            shell.go(page, "outputs")
            shell.thesis(page, "تعليقات المشرف")
            expect(card("")).to_have_count(1 + 5)
            assert "read" in cards()[OUT]

            assert not errors, errors
        print("Comments to replies: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()
        model.shutdown()


if __name__ == "__main__":
    sys.exit(main())
