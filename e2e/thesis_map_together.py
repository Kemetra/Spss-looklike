#!/usr/bin/env python3
"""Three hypotheses with one outcome on the thesis map: each factor alone, or all of them together in one analysis.

Two of the factors go with each other, and only one of them goes with the outcome once the others are held constant. So the answer to the
question of the map changes what the data say, and nothing runs before it. Every number is compared with a regression that this script
calculates itself. Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plan and the answers are
invented.
"""
import csv
import math
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait
from thesis_map import SIZE

BRIDGE, UI = 14791, 14792
WORDS = {
    "ar": {
        "scales": [
            ("هدوء المكان", ["المكتبة هادئة في كل وقت", "أقرأ دون أن يقاطعني أحد", "الأبواب تُغلق بلا صوت"]),
            ("راحة المقاعد", ["المقعد مريح لساعات", "الطاولة في الارتفاع المناسب", "المسافة بين المقاعد كافية"]),
            ("وضوح اللافتات", ["أجد القسم من أول مرة", "اللافتات مكتوبة بخط واضح", "الخريطة عند المدخل مفهومة"]),
            ("عدد الزيارات", ["أزور المكتبة كل أسبوع", "أعود إليها بعد كل زيارة", "أفضّلها على القراءة في البيت"]),
        ],
        "plan": ["يؤثر هدوء المكان إيجابيًا في عدد الزيارات", "تؤثر راحة المقاعد إيجابيًا في عدد الزيارات", "يؤثر وضوح اللافتات إيجابيًا في عدد الزيارات"],
        "heading": "فرضيات البحث", "methods": "الأساليب الإحصائية", "said": "يستخدم الباحث الانحدار الخطي المتعدد لاختبار العوامل الثلاثة معًا.", "part": "المحور {}: ",
    },
    "en": {
        "scales": [
            ("Quiet rooms", ["The library is quiet at all hours", "I read without being disturbed", "The doors close without a sound"]),
            ("Seat comfort", ["The chair is comfortable for hours", "The desk has the right height", "There is enough space between seats"]),
            ("Clear signs", ["I find the right shelf at once", "The signs are easy to read", "The map at the door makes sense"]),
            ("Library visits", ["I come to the library every week", "I come back after each visit", "I would rather read here than at home"]),
        ],
        "plan": ["Quiet rooms have a positive effect on library visits", "Seat comfort has a positive effect on library visits", "Clear signs have a positive effect on library visits"],
        "heading": "Research hypotheses", "methods": None, "said": None, "part": "Section {}: ",
    },
}


def regression(ys, columns):
    """The coefficients of a least squares regression with their t values, by elimination."""
    rows = [[1.0, *x] for x in zip(*columns)]
    k = len(rows[0])
    a = [[sum(r[i] * r[j] for r in rows) for j in range(k)] + [float(i == j) for j in range(k)] for i in range(k)]
    for i in range(k):
        best = max(range(i, k), key=lambda j: abs(a[j][i]))
        a[i], a[best] = a[best], a[i]
        a[i] = [v / a[i][i] for v in a[i]]
        for j in range(k):
            if j != i:
                a[j] = [v - a[j][i] * w for v, w in zip(a[j], a[i])]
    inverse = [r[k:] for r in a]
    xy = [sum(r[i] * y for r, y in zip(rows, ys)) for i in range(k)]
    b = [sum(inverse[i][j] * xy[j] for j in range(k)) for i in range(k)]
    spare = len(ys) - k
    left = sum((y - sum(c * v for c, v in zip(b, r))) ** 2 for r, y in zip(rows, ys)) / spare
    return [(b[i], b[i] / math.sqrt(left * inverse[i][i]), spare) for i in range(1, k)]


def write(lang, plan, questionnaire, answers):
    """Writes the three files and returns what both ways give for each factor: (B, t, df)."""
    w = WORDS[lang]
    doc = Document()
    doc.add_heading(w["heading"], 1)
    for h in w["plan"]:
        doc.add_paragraph(h + ".")
    if w["methods"]:
        doc.add_heading(w["methods"], 1)
        doc.add_paragraph(w["said"])
    doc.save(plan)
    doc = Document()
    for part, (name, statements) in enumerate(w["scales"], 1):
        doc.add_heading(w["part"].format(part) + name, 1)
        for n, s in enumerate(statements, 1):
            doc.add_paragraph(f"{n}. {s}")
    doc.save(questionnaire)

    r = random.Random(23)
    people = []
    for _ in range(180):
        quiet = r.gauss(0, 1)
        seat = 0.85 * quiet + r.gauss(0, 0.5)
        signs = r.gauss(0, 1)
        visits = 0.6 * quiet + 0.35 * signs + r.gauss(0, 0.8)
        people.append([max(1, min(5, round(f * 0.9 + 3 + r.gauss(0, 0.35)))) for f in (quiet, seat, signs, visits) for _ in range(3)])
    with open(answers, "w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f)
        out.writerow([s for _, statements in w["scales"] for s in statements])
        out.writerows(people)
    scores = [[sum(p[i : i + 3]) / 3 for p in people] for i in (0, 3, 6, 9)]
    factors, visits = scores[:3], scores[3]
    return {"alone": [regression(visits, [x])[0] for x in factors], "together": regression(visits, factors)}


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
                files = {"plan": work / f"plan-{lang}.docx", "questionnaire": work / f"questions-{lang}.docx", "answers": work / f"answers-{lang}.csv"}
                expected = write(lang, **files)
                # The second factor is what the question is about: clear alone, and not beside the first.
                assert expected["alone"][1][1] > 3 and abs(expected["together"][1][1]) < 1.8, expected
                # Two studies: in one chapter, both analyses would stand beside each hypothesis.
                for way in ("alone", "together"):
                    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}-{way}.sqlite")}
                    bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                    wait(f"http://127.0.0.1:{BRIDGE}/health")
                    page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                    page.set_default_timeout(20000)
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                    if lang == "en":
                        page.locator("[data-language-switch]").click()
                    walk(page, lang, way, files, expected[way], work / f"chapter-{lang}-{way}.docx")
                    page.context.close()
                    bridge.terminate()
                    bridge.wait()
            assert not errors, errors
        print("Hypotheses with one outcome, on the thesis map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, way, files, expected, chapter):
    say = lambda ar, en: ar if lang == "ar" else en
    w = WORDS[lang]
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
    outcome = w["scales"][3][0]

    def give(label, file):
        page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(chapter), str(file)])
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
            page.screenshot(path=SHOTS / f"together-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    shell.go(page, "map")
    give(say("خطة البحث", "Research plan"), files["plan"])
    give(say("ملف البيانات", "Data file"), files["answers"])
    give(say("الاستبيان", "Questionnaire"), files["questionnaire"])

    # 1. Nothing runs before the person has said which way, and the plan has a word in it.
    button(say("ارسم الخريطة", "Draw the map")).click()
    question = page.get_by_role("group", name=re.compile(re.escape(outcome)))
    question.wait_for()
    approve = page.locator(".page-header .btn-primary")
    expect(approve).to_be_disabled()
    if w["said"]:
        expect(question.locator("blockquote")).to_have_text(w["said"])
    else:
        expect(question).to_contain_text("ask your supervisor before you see the results")
    if way == "alone":
        fits("1-question")
    ways = {"alone": say("كل فرضية وحدها", "Each one alone"), "together": say("معًا في تحليل واحد", "Together in one analysis")}
    # The answer can change until the approval.
    for name in (ways["together"], ways["alone"], ways[way]):
        question.locator("label", has_text=name).click()
    held = page.locator(".tm-map").get_by_text(say("مع عوامل الفرضيات الأخرى في تحليل واحد", "Together with the factors of the other hypotheses"))
    expect(held).to_have_count(3 if way == "together" else 0)
    # The map shows each hypothesis with its own two columns, whichever way.
    for i in range(3):
        chips = page.locator(".tm-row:not(.tm-before) .tm-chips").nth(i).locator("li")
        expect(chips).to_have_count(2)
        expect(chips.filter(has_text=w["scales"][i][0])).to_have_count(1)
    if way == "together":
        fits("2-together")

    # 2. One analysis answers the three hypotheses, or each has its own. The numbers are those of this script.
    page.locator(".tm-before input").uncheck()
    expect(approve).to_have_text(re.compile("3" if way == "alone" else say("شغّل التحليل$", "run the analysis$")))
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    results = page.locator(".tm-results button")
    expect(results).to_have_count(3)
    for i, (b, t, spare) in enumerate(expected):
        text = re.sub(r"[\u200e\u200f\u2066-\u2069\u00a0]", " ", results.nth(i).inner_text())
        found = re.search(r"B\s*=\s*(-?[\d.]+),\s*t\((\d+)\)\s*=\s*(-?[\d.]+)", text)
        assert found and abs(float(found[1]) - b) < 0.00051 and int(found[2]) == spare and abs(float(found[3]) - t) < 0.00051, (way, i, b, t, spare, text)
        assert (say("تدعمها البيانات", "The data support it") in text) == (t > 1.98), (way, i, t, text)
        # The drawing has the factor of this hypothesis alone.
        expect(results.nth(i).locator(".tm-point")).to_have_count(1)
        results.nth(i).click()
        said = page.locator(".tm-chapter").inner_text()
        assert (say("بتثبيت باقي", "held constant") in said) == (way == "together"), said
    fits(f"3-{way}")

    # 3. The chapter has the table of a shared analysis once.
    button(say("احفظ الفصل في Word", "Save the chapter in Word")).click()
    page.get_by_role("status").filter(has_text=chapter.name).wait_for(timeout=60000)
    # Each factor stands once in the coefficients: in one table for all, or in a table of its own.
    coefficients = [[r.cells[0].text for r in t.rows] for t in Document(chapter).tables if any("B" in c.text and "S" not in c.text for c in t.rows[0].cells)]
    names = [name for name, _ in w["scales"][:3]]
    assert [sum(names[i] in t for t in coefficients) for i in range(3)] == [1, 1, 1], coefficients
    assert len([t for t in coefficients if any(n in t for n in names)]) == (1 if way == "together" else 3), coefficients


if __name__ == "__main__":
    sys.exit(main())
