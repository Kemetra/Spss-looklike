#!/usr/bin/env python3
"""Two people answer about one garden, and the thesis map asks for it before anything runs.

Every garden stands in two rows, one of its gardener and one of its neighbour. Counted as they stand, each garden counts twice. The map asks
what these rows are, puts the two in one row with the mean of their scores, and leaves out the gardens of one person. Every number is
compared with a regression that this script calculates itself. Needs R, Node, Playwright and python-docx for Python, and a debug build of
preview_bridge. The plan and the answers are invented.
"""
import csv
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
from thesis_map_together import regression

BRIDGE, UI = 16071, 16072
WORDS = {
    "ar": {
        "scales": [
            ("عناية الري", ["تُروى الأحواض في موعدها", "لا يضيع الماء في الممرات", "يكفي الماء كل النباتات"]),
            ("تنوع النباتات", ["في الحديقة أنواع كثيرة", "تزهر الأنواع في فصول مختلفة", "تُزرع أنواع جديدة كل عام"]),
            ("جمال الحديقة", ["الحديقة جميلة طوال العام", "ألوان الحديقة متناسقة", "يحب المارة النظر إليها"]),
        ],
        "plan": ["تؤثر عناية الري إيجابيًا في جمال الحديقة", "يؤثر تنوع النباتات إيجابيًا في جمال الحديقة"],
        "heading": "فرضيات البحث", "part": "المحور {}: ",
        "unit": "رقم الحديقة", "role": "صفة المجيب", "people": ["بستاني", "جار"], "area": ("الحي", ["الشرقي", "الغربي"]),
    },
    "en": {
        "scales": [
            ("Watering care", ["The beds are watered on time", "No water is lost on the paths", "The water is enough for all plants"]),
            ("Plant variety", ["The garden has many kinds of plants", "The kinds flower in different seasons", "New kinds are planted every year"]),
            ("Garden beauty", ["The garden is beautiful all year", "The colours of the garden go together", "People stop to look at it"]),
        ],
        "plan": ["Watering care has a positive effect on garden beauty", "Plant variety has a positive effect on garden beauty"],
        "heading": "Research hypotheses", "part": "Section {}: ",
        "unit": "Garden number", "role": "Who answers", "people": ["Gardener", "Neighbour"], "area": ("Quarter", ["East", "West"]),
    },
}
GARDENS, ALONE = 90, 7


def write(lang, plan, questionnaire, answers):
    """Writes the three files and returns (B, t, df) of each factor with the gardens, and with the rows."""
    w = WORDS[lang]
    doc = Document()
    doc.add_heading(w["heading"], 1)
    for h in w["plan"]:
        doc.add_paragraph(h + ".")
    doc.save(plan)
    doc = Document()
    for part, (name, statements) in enumerate(w["scales"], 1):
        doc.add_heading(w["part"].format(part) + name, 1)
        for n, s in enumerate(statements, 1):
            doc.add_paragraph(f"{n}. {s}")
    doc.save(questionnaire)

    r = random.Random(41)
    rows, scores = [], {}
    for garden in range(1, GARDENS + ALONE + 1):
        water, kinds = r.gauss(0, 1), r.gauss(0, 1)
        beauty = 0.5 * water + 0.3 * kinds + r.gauss(0, 0.7)
        area = r.choice(w["area"][1])
        for person in w["people"][: 1 if garden > GARDENS else 2]:
            own = r.gauss(0, 0.3)
            items = [max(1, min(5, round(f * 0.9 + 3 + own + r.gauss(0, 0.4)))) for f in (water, kinds, beauty) for _ in range(3)]
            rows.append([garden, person, area, *items])
            scores.setdefault(garden, []).append([sum(items[i : i + 3]) / 3 for i in (0, 3, 6)])
    r.shuffle(rows)
    with open(answers, "w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f)
        out.writerow([w["unit"], w["role"], w["area"][0], *(s for _, statements in w["scales"] for s in statements)])
        out.writerows(rows)
    both = [[sum(x) / 2 for x in zip(*people)] for people in scores.values() if len(people) == 2]
    every = [s for people in scores.values() for s in people]
    fit = lambda table: regression([s[2] for s in table], [[s[i] for s in table] for i in (0, 1)])
    return {"mean": fit(both), "apart": fit(every)}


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
                for way in ("mean", "apart"):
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
        print("Two people for one unit, on the thesis map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, way, files, expected, chapter):
    say = lambda ar, en: ar if lang == "ar" else en
    w = WORDS[lang]
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)

    def give(label, file):
        page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(chapter), str(file)])
        button(label).click()
        button(f"{label}: {file.name}").wait_for()

    def fits(name):
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"pairs-map-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    shell.go(page, "map")
    give(say("خطة البحث", "Research plan"), files["plan"])
    give(say("ملف البيانات", "Data file"), files["answers"])
    give(say("الاستبيان", "Questionnaire"), files["questionnaire"])
    button(say("ارسم الخريطة", "Draw the map")).click()

    # 1. Nothing runs before somebody says what the rows are. The app names the two people itself.
    question = page.get_by_role("group", name=re.compile(re.escape(w["unit"])))
    question.wait_for()
    approve = page.locator(".page-header .btn-primary")
    page.get_by_role("group", name=re.compile(re.escape(w["scales"][2][0]))).locator("label", has_text=say("معًا في تحليل واحد", "Together in one analysis")).click()
    expect(approve).to_be_disabled()
    if way == "apart":
        # The way to the other designs leads to their question, and back to the same map.
        button(say("اذكر ذلك في «بياناتي»", "Say it in My data")).click()
        expect(page.locator("#qn-design")).to_be_focused()
        shell.go(page, "map")
        question.wait_for()
    question.get_by_role("radio").nth(0 if way == "mean" else 1).check()
    if way == "mean":
        expect(question.get_by_role("combobox")).to_have_value(re.compile("."))
        for person in w["people"]:
            expect(question).to_contain_text(person)
        fits("1-question")
    expect(approve).to_be_enabled()

    # 2. Each hypothesis has its own line of the one analysis, with the numbers of this script.
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    results = page.locator(".tm-results button")
    expect(results).to_have_count(2)
    for i, (b, t, spare) in enumerate(expected):
        text = re.sub(r"[\u200e\u200f\u2066-\u2069\u00a0]", " ", results.nth(i).inner_text())
        found = re.search(r"B\s*=\s*(-?[\d.]+),\s*t\((\d+)\)\s*=\s*(-?[\d.]+)", text)
        assert found and abs(float(found[1]) - b) < 0.00051 and int(found[2]) == spare and abs(float(found[3]) - t) < 0.00051, (way, i, b, t, spare, text)
        assert say("تدعمها البيانات", "The data support it") in text, (way, i, text)
    fits(f"2-{way}")

    # 3. The chapter says how many are counted.
    button(say("احفظ الفصل في Word", "Save the chapter in Word")).click()
    page.get_by_role("status").filter(has_text=chapter.name).wait_for(timeout=60000)
    doc = Document(chapter)
    text = "\n".join([*(p.text for p in doc.paragraphs), *(c.text for t in doc.tables for r in t.rows for c in r.cells)])
    (SHOTS / f"pairs-map-{lang}-{way}.txt").write_text(text, encoding="utf-8")
    assert str(GARDENS if way == "mean" else 2 * GARDENS + ALONE) in text, text
    if way == "mean":
        assert str(ALONE) in text and w["unit"] in text, text


if __name__ == "__main__":
    sys.exit(main())
