#!/usr/bin/env python3
"""The thesis map: from a research plan in Word to the results chapter, with a pretend assistant and without one.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plan and the answers are invented.
"""
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14929, 14930
AGREE = ["لا أوافق بشدة", "لا أوافق", "محايد", "أوافق", "أوافق بشدة"]
CLIMATE = ["أجواء المدرسة تشجع على العمل", "تتعامل الإدارة معي باحترام", "تُحل الخلافات في المدرسة بالحوار", "أشارك في قرارات المدرسة"]
COMMITMENT = ["أشعر أنني جزء من مدرستي", "أفخر بعملي في هذه المدرسة", "تهمني سمعة المدرسة"]
SATISFACTION = ["أنا راضٍ عن عملي", "يمنحني عملي شعورًا بالإنجاز", "أفكر في ترك عملي", "أنصح غيري بهذه المهنة"]
HYPOTHESES = [
    "توجد علاقة موجبة بين المناخ المدرسي والرضا الوظيفي",
    "يتوسط الالتزام التنظيمي العلاقة بين المناخ المدرسي والرضا الوظيفي",
    "توجد فروق في الرضا الوظيفي بين الذكور والإناث",
    "توجد فروق في الرضا الوظيفي تبعًا للمؤهل العلمي",
    "يتأثر الرضا الوظيفي بمستوى الدخل",
]
# The size of the text, as Settings sets it.
SIZE = "z => { const root = document.documentElement; root.style.setProperty('--text-scale', String(z / 100)); root.toggleAttribute('data-large-text', z >= 130); }"
TAUGHT = [("المحور الأول: المناخ المدرسي", CLIMATE), ("المحور الثاني: الالتزام التنظيمي", COMMITMENT), ("المحور الثالث: الرضا الوظيفي", SATISFACTION)]
PRIVATE = "تكلفة البحث وأسماء المشاركين"
seen = []


def write_plan(path):
    doc = Document()
    doc.add_heading("خطة بحث خيالية", 0)
    doc.add_heading("مشكلة البحث", 1)
    doc.add_paragraph("يختلف رضا المعلمين عن عملهم من مدرسة إلى أخرى، ولا يُعرف دور المناخ المدرسي في ذلك.")
    doc.add_heading("فرضيات البحث", 1)
    for h in HYPOTHESES:
        doc.add_paragraph(h + ".", style="List Number")
    doc.add_heading("أداة البحث", 1)
    doc.add_paragraph("استبيان من ثلاثة محاور: المناخ المدرسي، والالتزام التنظيمي، والرضا الوظيفي.")
    doc.add_heading("ميزانية البحث", 1)
    doc.add_paragraph(PRIVATE + ".")
    doc.save(path)


def write_questionnaire(path):
    """As a supervisor would get it: a table for each axis, with a place to tick beside each statement."""
    doc = Document()
    doc.add_heading("استبيان", 0)
    doc.add_paragraph("البيانات الأولية")
    doc.add_paragraph("النوع: ذكر / أنثى")
    for title, statements in TAUGHT:
        doc.add_heading(title, 1)
        table = doc.add_table(rows=1, cols=2 + len(AGREE))
        for cell, text in zip(table.rows[0].cells, ["م", "العبارة", *AGREE]):
            cell.text = text
        for n, statement in enumerate(statements, 1):
            cells = table.add_row().cells
            cells[0].text, cells[1].text = str(n), statement
    doc.save(path)


def write_answers(path):
    r = random.Random(11)
    lines = [",".join(["النوع", "المؤهل العلمي", *CLIMATE, *COMMITMENT, *SATISFACTION])]
    for _ in range(186):
        level = r.choices(range(3), [40, 38, 22])[0]
        climate = r.gauss(0, 1)
        commitment = 0.5 * climate + r.gauss(0, 0.85)
        satisfaction = 0.3 * climate + 0.4 * commitment + 0.25 * (level - 1) + r.gauss(0, 0.75)
        said = lambda f, turned=False: AGREE[max(0, min(4, round((-1 if turned else 1) * f * 0.8 + 2.4 + r.gauss(0, 0.6))))]
        lines.append(",".join([
            r.choice(["ذكر", "أنثى"]), ["بكالوريوس", "ماجستير", "دكتوراه"][level],
            *(said(climate) for _ in CLIMATE), *(said(commitment) for _ in COMMITMENT), *(said(satisfaction, "ترك" in q) for q in SATISFACTION),
        ]))
    path.write_text("\n".join(lines), encoding="utf-8-sig")


def said(content):
    """What a careful assistant would say, and one hypothesis that it made up."""
    plan = json.loads(content)
    at = {p["text"].rstrip("."): p["number"] for s in plan["plan"] for p in s["paragraphs"]}
    asked = [{"at": at[h], "exact": h, "lacks": "عمود لمستوى الدخل" if "الدخل" in h else ""} for h in HYPOTHESES]
    of = lambda n, analysis, outcome, group, variables, aim: {"hypothesis": n, "analysis": analysis, "outcome": outcome, "group": group, "variables": variables, "aim": aim}
    return {
        "asked": [*asked, {"at": 1, "exact": "توجد فروق في الالتزام تبعًا للعمر", "lacks": ""}],
        "axes": [
            {"name": "المناخ المدرسي", "items": CLIMATE, "reversed": []},
            {"name": "الالتزام التنظيمي", "items": COMMITMENT, "reversed": []},
            {"name": "الرضا الوظيفي", "items": SATISFACTION, "reversed": ["أفكر في ترك عملي"]},
        ],
        "steps": [
            of(1, "correlation", "", "", ["A1", "A3"], "تصف العلاقة بين متوسطين."),
            of(2, "mediation", "A3", "A1", ["A2"], "تفحص الطريق الذي يمر بالالتزام."),
            of(3, "compare_groups", "A3", "النوع", [], "تقارن متوسطي مجموعتين."),
            of(4, "compare_groups", "A3", "المؤهل العلمي", [], "تقارن متوسطات ثلاث مجموعات."),
        ],
        "note": "",
    }


class Model(BaseHTTPRequestHandler):
    def reply(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply({"data": [{"id": "pretend-model"}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if "messages" not in body:
            return self.reply({})
        seen.append(json.dumps(body, ensure_ascii=False))
        text = json.dumps(said(body["messages"][1]["content"]), ensure_ascii=False)
        self.reply({"choices": [{"finish_reason": "stop", "message": {"content": text}}]})

    def log_message(self, *_):
        pass


def main():
    model = HTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    plan, answers, word, questionnaire = work / "خطة البحث.docx", work / "إجابات المعلمين.csv", work / "الفصل.docx", work / "الاستبيان.docx"
    write_plan(plan)
    write_questionnaire(questionnaire)
    write_answers(answers)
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
            shot = lambda name: page.screenshot(path=SHOTS / f"map-{name}.png", full_page=True)

            def fits(name):
                """In both languages, on a small window, and with large text."""
                for lang in ("ar", "en"):
                    for width, height, zoom in ((1366, 840, 100), (1024, 680, 100), (1024, 680, 150)):
                        page.set_viewport_size({"width": width, "height": height})
                        page.evaluate(SIZE, zoom)
                        page.wait_for_timeout(150)
                        area = "document.querySelector('.work-area')"
                        assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
                        shot(f"{name}-{lang}-{width}-{zoom}")
                    page.locator("[data-language-switch]").click()
                page.set_viewport_size({"width": 1366, "height": 840})
                page.evaluate(SIZE, 100)

            page.evaluate(
                """port => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: port }))""",
                model.server_port,
            )
            page.reload()

            # 1. The two files. Nothing is sent before Send, and what is sent has no answers and only the ticked sections.
            shell.go(page, "map")
            fits("0-empty")
            give(plan)
            button("خطة البحث").click()
            page.get_by_text("من الخطة: «فرضيات البحث»").wait_for()
            give(answers)
            button("ملف البيانات").click()
            page.get_by_text("186 شخصًا").wait_for()
            send = button("أرسل وارسم الخريطة")
            expect(send).to_be_enabled()
            fits("1-start")
            assert not seen, "sent before Send"

            # 2. The map: a question that only the person can answer, and a hypothesis without a column.
            send.click()
            page.get_by_text("5 فرضيات في خطتك").wait_for()
            assert len(seen) == 1 and PRIVATE not in seen[0] and "بكالوريوس" not in seen[0] and "أفكر في ترك عملي" in seen[0]
            expect(page.get_by_text("عمود لمستوى الدخل")).to_be_visible()
            expect(page.get_by_text("الالتزام تبعًا للعمر")).to_have_count(0)
            approve = page.locator(".page-header .btn-primary")
            expect(approve).to_be_disabled()
            # What describes the study is on the map without a word of the assistant, and asks nothing.
            lane = page.locator(".tm-before")
            for words in ("النوع", "المؤهل العلمي", "المناخ المدرسي", "وصف العينة", "مستوى كل محور", "ثبات كل محور"):
                expect(lane).to_contain_text(words)
            fits("2-map")
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            expect(approve).to_be_enabled()
            # Four hypotheses, the sample, the level of the axes and the reliability of three.
            expect(approve).to_contain_text("9 تحليلات")
            fits("3-answered")

            # 3. One approval runs all of it, and the results stand beside the chapter.
            approve.click()
            page.wait_for_timeout(600)
            shot("4-running")
            page.locator(".tm-results").wait_for(timeout=90000)
            rows = page.locator(".tm-results button")
            expect(rows).to_have_count(5)
            expect(rows.nth(4)).to_contain_text("عمود لمستوى الدخل")
            chapter = page.locator(".tm-chapter")
            trace = page.locator(".tm-trace")
            expect(chapter).to_contain_text("الفرضية الأولى")
            expect(trace).to_contain_text("خطة البحث.docx")
            fits("5-results")

            # 4. Any number says where it came from, down to the table and the code.
            rows.nth(1).click()
            expect(chapter).to_contain_text("الفرضية الثانية")
            number = chapter.locator(".tm-press").last
            text = number.inner_text()
            number.click()
            expect(number).to_have_attribute("aria-pressed", "true")
            expect(trace.get_by_role("heading")).to_contain_text(text)
            expect(trace.locator("li")).to_have_count(5)
            expect(trace).to_contain_text("خطة التحليل: كما في الخطة")
            shot("6-trace")
            button("احفظ الفصل في Word").click()
            page.get_by_text("تم الحفظ").wait_for()
            text = "\n".join(p.text for p in Document(word).paragraphs)
            assert all(h in text for h in HYPOTHESES), text
            tables = "\n".join(c.text for t in Document(word).tables for r in t.rows for c in r.cells)
            assert all(w in tables for w in ("ذكر", "دكتوراه", "أفخر بعملي في هذه المدرسة")), tables[:2000]
            trace.get_by_role("button").last.click()
            page.locator("pre.rs-output").wait_for()
            order = page.locator(".sidepanel .outline-item:not(.out-table)").all_inner_texts()
            assert "خطة" in order[0] and len(order) == 10, order

            # 5. The same without the assistant: the app reads the plan and the questionnaire by itself.
            page.evaluate("localStorage.removeItem('thesis-studio-ai')")
            shell.go(page, "map")
            button("ارسم خريطة جديدة").click()
            expect(page.get_by_role("heading", name="يقرأ البرنامج خطتك بنفسه")).to_be_visible()
            fits("7-alone-start")
            give(questionnaire)
            button("الاستبيان").click()
            page.get_by_role("button", name="الاستبيان: الاستبيان.docx").wait_for()
            button("ارسم الخريطة").click()
            page.get_by_text("5 فرضيات في خطتك").wait_for()
            assert len(seen) == 1, "the assistant is off"
            # The axes of the first map are in the data already, so it asks nothing about them again.
            expect(page.get_by_text("تتكلم الفرضية عن أثر يمر بمتغير وسيط.")).to_be_visible()
            expect(page.get_by_text("تقارن الفرضية بين مجموعات.")).to_have_count(2)
            expect(page.get_by_text("لم نجد في ملفك عمودًا واضحًا لهذا: «مستوى الدخل»")).to_be_visible()
            # The chapter has its descriptions, so the map offers none again.
            expect(page.locator(".tm-before")).to_have_count(0)
            # What was understood of the last one waits in its form.
            button("اختر").click()
            editor = page.locator(".tm-editor")
            expect(editor.locator("select").nth(0)).to_have_value("regression")
            fits("8-alone")
            button("إلغاء", editor).click()
            page.locator(".tm-question label").first.click()
            approve.click()
            page.locator(".tm-results").wait_for(timeout=60000)
            expect(rows).to_have_count(5)
            rows.nth(3).click()
            expect(chapter).to_contain_text("F(2,")

            assert not errors, errors
        print("Thesis map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()
        model.shutdown()


if __name__ == "__main__":
    sys.exit(main())
