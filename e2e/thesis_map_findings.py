#!/usr/bin/env python3
"""The first page of the thesis map says what in the file would change the results, and one press settles each of them.

The file has hidden rows, a person who stands there twice, 99 for no answer, 44 in the place of 4, one answer in two spellings, and an age
in words. Drawn as it is, the map keeps the doubtful items out of their axes and says so. After the presses it has them all, and the
correlation is the one that this script calculates itself. Needs R, Node, Playwright, python-docx and openpyxl for Python, and a debug
build of preview_bridge. The plan and the answers are invented.
"""
import math
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from openpyxl import Workbook
from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait
from thesis_map import SIZE

BRIDGE, UI = 14789, 14790
WORDS = {
    "ar": {
        "gender": ("النوع", ["ذكر", "أنثى"], "أنثي"), "age": ("العمر", "أربعون"), "number": "رقم الاستمارة",
        "scales": [("ضوضاء المكتب", ["زملائي يتكلمون بصوت عالٍ", "أسمع الهاتف طوال اليوم", "يصعب عليّ أن أجد مكانًا هادئًا"]), ("التركيز", ["أنهي ما بدأته دون توقف", "أتذكر أين توقفت", "أقرأ صفحة كاملة دون أن أشرد"])],
        "plan": ["توجد علاقة سالبة بين ضوضاء المكتب والتركيز", "توجد فروق في التركيز بين الذكور والإناث"], "heading": "فرضيات البحث", "part": ["المحور الأول: ", "المحور الثاني: "],
    },
    "en": {
        "gender": ("Gender", ["Male", "Female"], "female"), "age": ("Age", "forty"), "number": "Form number",
        "scales": [("Office noise", ["My colleagues talk loudly", "I hear the telephone all day", "A quiet place is hard to find here"]), ("Focus", ["I finish what I began without a break", "I remember where I stopped", "I read a whole page with full attention"])],
        "plan": ["There is a negative relationship between office noise and focus", "Focus differs between male and female employees"], "heading": "Research hypotheses", "part": ["Section 1: ", "Section 2: "],
    },
}


def write(lang, plan, questionnaire, answers):
    """Writes the three files and returns the correlation of the two scores over the people who count."""
    w = WORDS[lang]
    doc = Document()
    doc.add_heading(w["heading"], 1)
    for h in w["plan"]:
        doc.add_paragraph(h + ".")
    doc.save(plan)
    doc = Document()
    for part, (name, statements) in zip(w["part"], w["scales"]):
        doc.add_heading(part + name, 1)
        for n, s in enumerate(statements, 1):
            doc.add_paragraph(f"{n}. {s}")
    doc.save(questionnaire)

    r = random.Random(11)
    people = []
    for _ in range(140):
        noise = r.gauss(0, 1)
        focus = -0.6 * noise + r.gauss(0, 0.7)
        said = lambda f: max(1, min(5, round(f * 0.9 + 3 + r.gauss(0, 0.5))))
        people.append([r.choice(w["gender"][1]), r.randint(22, 58), *(said(noise) for _ in range(3)), *(said(focus) for _ in range(3))])
    for row in (5, 31, 77, 90):
        people[row][3] = 99
    for row in (12, 31):
        people[row][5] = 99
    people[50][7] = 44
    people[20][1] = w["age"][1]
    for row in [i for i, p in enumerate(people) if p[0] == w["gender"][1][1]][:3]:
        people[row][0] = w["gender"][2]
    people.append(list(people[60]))
    book = Workbook()
    sheet = book.active
    sheet.append([w["gender"][0], w["age"][0], *(s for _, statements in w["scales"] for s in statements), w["number"]])
    for i, p in enumerate(people):
        # The same form twice has the same number.
        sheet.append([*p, 4001 + (60 if i == 140 else i)])
    # Rows that a filter left hidden, with answers that would move the result.
    for n in (15, 16, 17):
        for c, v in enumerate([5, 5, 5, 5, 5, 5], 3):
            sheet.cell(row=n, column=c, value=v)
        sheet.row_dimensions[n].hidden = True
    book.save(answers)

    real = [p for i, p in enumerate(people[:-1]) if i + 2 not in (15, 16, 17)]
    pairs = [(sum(p[2:5]) / 3, sum(p[5:8]) / 3) for p in real if max(p[2:8]) <= 5]
    mx, my = (sum(x[i] for x in pairs) / len(pairs) for i in (0, 1))
    cross = sum((a - mx) * (b - my) for a, b in pairs)
    return cross / math.sqrt(sum((a - mx) ** 2 for a, _ in pairs) * sum((b - my) ** 2 for _, b in pairs)), len(pairs)


def main():
    work = Path(tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []
            for lang in ("ar", "en"):
                files = {"plan": work / f"plan-{lang}.docx", "questionnaire": work / f"questions-{lang}.docx", "answers": work / f"answers-{lang}.xlsx"}
                expected = write(lang, **files)
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang, files, expected)
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("What stands out in the file, on the thesis map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, files, expected):
    say = lambda ar, en: ar if lang == "ar" else en
    w = WORDS[lang]
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)

    def give(label, file):
        page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(file), str(file)])
        button(label).click()
        button(f"{label}: {file.name}").wait_for()

    def fits(name):
        """On a small window, with large text, and in the dark."""
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 100, "light"), (1024, 680, 130, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"findings-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    # 1. The page says what stands out, with the five that matter most first.
    shell.go(page, "map")
    give(say("خطة البحث", "Research plan"), files["plan"])
    give(say("ملف البيانات", "Data file"), files["answers"])
    give(say("الاستبيان", "Questionnaire"), files["questionnaire"])
    found = page.locator(".tm-findings")
    found.wait_for()
    lines = found.locator("li")
    expect(lines).to_have_count(5)
    expect(found).to_contain_text(say("وغيرها: 1.", "And 1 more."))
    fits("1-start")

    # 2. A map drawn as the file is keeps the three doubtful items apart, and says so.
    draw = button(say("ارسم الخريطة", "Draw the map"))
    draw.click()
    apart = page.locator(".callout", has_text=say("أسئلة بقيت خارج محاورها حتى الآن", "Kept out of their axes for now"))
    apart.wait_for()
    for item in (w["scales"][0][1][1], w["scales"][1][1][0], w["scales"][1][1][2]):
        expect(apart).to_contain_text(item)
    expect(apart).not_to_contain_text(w["scales"][0][1][0])
    fits("2-apart")
    button(say("راجع الإجابات", "Look at the answers"), apart).click()
    page.get_by_role("heading", name=say("قيم تحتاج إلى مراجعة", "Values that need a look")).wait_for()
    shell.go(page, "map")
    if lang == "ar":
        # One press on the map itself takes the numbers for what they are, and the axes are whole.
        button("احسب هذه الأرقام بلا إجابة، وارسم من جديد").click()
        expect(apart).to_have_count(0)
        expect(page.get_by_text("لم نجد في ملفك عمودًا واضحًا")).to_have_count(0)

    # 3. Each press settles one of them, and the next one takes its place.
    button(say("ابدأ من جديد", "Start again")).click()
    presses = [(say("اتركها خارج التحليل", "Leave them out"), 1), (say("أبقِ الأول فقط", "Keep the first of each"), 1), (re.compile(say("^اجعلها كلها", "^Make them all")), 1)]
    if lang == "en":
        presses.append(("Count it as no answer", 2))
    for name, times in presses:
        for _ in range(times):
            before = lines.count()
            shown = found.inner_text()
            press = found.get_by_role("button", name=name, exact=True).first if isinstance(name, str) else found.get_by_role("button", name=name).first
            press.click()
            page.wait_for_function("([before, shown]) => { const s = document.querySelector('.tm-findings'); return !s || (s.innerText !== shown && !s.querySelector('li button:disabled')); }", arg=[before, shown])
    # Only the person can say which number the word stands for, so this one leads to the answers.
    expect(lines).to_have_count(1)
    expect(lines).to_contain_text(w["age"][0])
    decided = page.get_by_text(say("قراراتك في هذا الملف:", "What you decided about this file:"))
    expect(decided).to_contain_text(say("4 صفوف خارج التحليل", "4 rows left out"))
    expect(decided).to_contain_text(say("3 قيم بلا إجابة", "3 values counted as no answer"))
    fits("3-settled")

    # 4. The axes are whole now, and the result is the one of the people who count.
    draw.click()
    approve = page.locator(".page-header .btn-primary")
    approve.wait_for()
    expect(apart).to_have_count(0)
    for q in page.locator(".tm-question").all():
        q.locator("label").first.click()
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    page.locator(".tm-results button").first.click()
    text = page.locator(".tm-chapter").inner_text()
    r, n = expected
    numbers = [abs(float(x.replace("−", "-"))) for x in re.findall(r"[-−]?\d*\.\d+", text)]
    assert any(abs(x - abs(r)) < 0.0051 for x in numbers), (r, n, text)
    fits("4-results")


if __name__ == "__main__":
    sys.exit(main())
