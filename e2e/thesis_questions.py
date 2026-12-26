#!/usr/bin/env python3
"""A question in the field of the map: what is sent for it, the answer with the road of its numbers, and the request that comes out of it.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plan and the answers are invented.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
from http.server import HTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
import thesis_map as first
import thesis_requests as requests
from comments_studies import DIALOGS
from dark_theme import FAINT
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14771, 14772
QUESTION = "ليه الفرضية الثالثة مش مدعومة؟"
WANTED = "قارن المناخ المدرسي بين الذكور والإناث"
WHY = "لماذا يختلف الذكور عن الإناث؟"
FEWER = "استبعد من خبرتهم أقل من سنة"
number = {}


def said(content):
    """What a careful assistant would say, with one number that it made up."""
    study = json.loads(content)
    if "plan" in study:
        return map_reply(content)
    if "question" in study:
        [place] = study["hypotheses"][2]["results"]
        result = study["results"][place - 1]
        cells = [c for t in result["tables"] for r in t["rows"] for c in r["cells"] if re.fullmatch(r"-?0?\.\d{3}|-?\d\.\d{2,3}", c)]
        number["told"] = cells[-1]
        return {
            "sentences": [
                {"results": [place], "text": f"لا يوجد دليل كافٍ على فرق بين الذكور والإناث في الرضا الوظيفي، ومن أرقام المقارنة {cells[-1]}."},
                {"results": [place], "text": "والرقم 98.76 ليس في أي جدول."},
                {"results": [], "text": "لا تقارن نتائجك المناخ المدرسي بين الذكور والإناث."},
            ],
            "suggestion": WANTED,
        }
    empty = {"bring_back": [], "cannot": [], "join": [], "leave_out": [], "note": "", "scales": [], "steps": []}
    if study["request"].startswith(WANTED):
        [climate] = [s["key"] for s in study["scales"] if s["name"] == "المناخ المدرسي"]
        return {**empty, "steps": [requests.of("compare_groups", climate, "النوع")], "cannot": [WHY]}
    return {**empty, "leave_out": [{"above": "", "answers": [], "below": "1", "column": requests.YEARS, "exact": "من خبرتهم أقل من سنة"}]}


map_reply, first.said = requests.map_reply, said


def main():
    model = HTTPServer(("127.0.0.1", 0), first.Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    plan, answers = work / "خطة البحث.docx", work / "إجابات المعلمين.csv"
    first.write_plan(plan)
    requests.write_answers(answers)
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
            give = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(work / "x"), str(file)])
            shot = lambda name: page.screenshot(path=SHOTS / f"question-{name}.png", full_page=True)

            def fits(name):
                """In both languages, on a small window, with large text, and in the dark."""
                for lang in ("ar", "en"):
                    for width, height, zoom in ((1366, 840, 100), (1024, 680, 100), (1024, 680, 150)):
                        page.set_viewport_size({"width": width, "height": height})
                        page.evaluate(first.SIZE, zoom)
                        page.wait_for_timeout(150)
                        area = "document.querySelector('.work-area')"
                        assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
                        assert (over := page.evaluate(requests.CLEAR)) == [], f"{name} {lang} {width} {zoom}: {over}"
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

            # 2. A question from another page. It is shown before it is sent, with the study and without a person's answers.
            shell.go(page, "outputs")
            button("اسأل أو اطلب").click()
            box = page.locator(".rq-pop textarea")
            box.fill(QUESTION)
            shot("0-anywhere")
            box.press("Enter")
            page.get_by_role("heading", name="اسأل نتائجي").wait_for()
            expect(page.locator(".as-question")).to_have_text(QUESTION)
            # The app knows the hypothesis itself, and says what it decided without the assistant.
            known = page.locator(".as-known")
            expect(known).to_contain_text(f"الفرضية الثالثة: {first.HYPOTHESES[2]}")
            expect(known).to_contain_text("لا توجد أدلة كافية")
            send = button("أرسل")
            expect(send).to_be_enabled()
            sent = len(first.seen)
            fits("1-send")
            assert len(first.seen) == sent, "sent before Send"
            send.click()
            answer = page.locator("article").first
            expect(answer.locator("mark")).to_have_text("98.76")
            asked = json.loads(json.loads(first.seen[-1])["messages"][1]["content"])
            assert [h["text"] for h in asked["hypotheses"]] == first.HYPOTHESES and asked["hypotheses"][2]["decision"], asked["hypotheses"]
            assert asked["columns"] and asked["analyses"] and answers.name not in first.seen[-1] and first.PRIVATE not in first.seen[-1]

            # 3. The road of a number: its hypothesis, its data, its analysis and its table. An invented number has none.
            pressable = answer.locator(".tm-press")
            expect(pressable).to_have_count(1)
            pressable.click()
            road = answer.locator(".tm-trace")
            expect(road).to_contain_text("الفرضية الثالثة")
            expect(road.locator("li")).to_have_count(4)
            expect(answer.get_by_text("لم تُذكر نتيجة لهذه الجملة")).to_be_visible()
            fits("2-answer")
            answer.screenshot(path=SHOTS / "question-2-whole.png")
            button("افتح الجدول", road).click()
            page.locator(".out-title").wait_for()
            shell.go(page, "map")
            button("إجابات أسئلتك (1)").click()
            expect(answer).to_contain_text(QUESTION)

            # 4. What the results do not have becomes a request, with its look and its yes.
            expect(answer.locator(".as-next")).to_contain_text(WANTED)
            button("اعرض ما سيتغير", answer).click()
            expect(page.locator(".ch-request textarea")).to_have_value(WANTED)
            page.locator(".ch-request textarea").fill(f"{WANTED}. {WHY}")
            button("أرسل واعرض ما سيتغير").click()
            expect(page.locator(".ch-list")).to_contain_text("توجد فروق في المناخ المدرسي حسب النوع")
            # A part of the request that asks, while the changes wait on the map.
            button("اسأل عنه").click()
            expect(page.locator(".as-question")).to_have_text(WHY.rstrip("؟"))
            page.locator(".th-back").click()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            expect(rows).to_have_count(6)

            # 5. The numbers behind the answer change, and it says so. Asked again, the question goes with what changed.
            bar = page.locator(".rq-foot textarea")
            bar.fill(FEWER)
            bar.press("Enter")
            button("أرسل واعرض ما سيتغير").click()
            button("موافق، نفّذ التغييرات").click()
            button("شاهد النتائج").click(timeout=120000)
            button("إجابات أسئلتك (1)").click()
            expect(answer).to_contain_text("تغيّرت نتيجة تعتمد عليها هذه الإجابة")
            expect(pressable).to_have_count(0)
            fits("3-old")
            button("اسأل مرة أخرى").click()
            send.click()
            expect(page.locator("article")).to_have_count(2)
            asked = json.loads(json.loads(first.seen[-1])["messages"][1]["content"])
            assert "186" in asked["changes"][0], asked["changes"]
            expect(pressable).to_have_count(1)

            # 6. The app guessed wrong: each page leads to the other, with the words.
            shell.go(page, "map")
            bar.fill("الفروق في الرضا حسب المؤهل")
            bar.press("Enter")
            button("هذا سؤال عن نتائجي، وليس طلبًا").click()
            expect(page.locator(".as-question")).to_have_text("الفروق في الرضا حسب المؤهل")
            button("هذا طلب تعديل، وليس سؤالًا").click()
            expect(page.locator(".ch-request textarea")).to_have_value("الفروق في الرضا حسب المؤهل")
            button("لا تغيّر شيئًا").click()
            expect(rows).to_have_count(6)

            # 7. A person who does not know what to ask, and one without the assistant.
            shell.thesis(page, "اسأل نتائجي")
            button("امسح الإجابات").click()
            offers = page.locator(".as-offers button")
            expect(offers).to_have_count(3)
            fits("4-offers")
            offers.first.click()
            expect(send).to_be_enabled()
            page.locator(".th-back").click()
            page.get_by_role("heading", name="الرسالة", exact=True).wait_for()
            page.evaluate("localStorage.removeItem('thesis-studio-ai')")
            sent = len(first.seen)
            shell.go(page, "map")
            bar.fill(QUESTION)
            bar.press("Enter")
            expect(page.get_by_text("هذه الصفحة تحتاج إلى المساعد")).to_be_visible()
            expect(known).to_contain_text("لا توجد أدلة كافية")
            fits("5-off")
            button("افتحها في فصل النتائج").click()
            expect(page.locator(".ch-comment").first).to_be_visible()
            assert len(first.seen) == sent, "the assistant is off"

            assert not errors, errors
        print("Questions: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()
        model.shutdown()


if __name__ == "__main__":
    sys.exit(main())
