#!/usr/bin/env python3
"""The thesis map when the file has other names than the plan: the person says once what each name is, and the app completes the hypotheses.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plans and the answers are invented.
"""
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

BRIDGE, UI = 14783, 14784
WORDS = {
    "ar": {
        "heading": "فرضيات البحث",
        "hypotheses": ["توجد علاقة عكسية بين ضغط الدراسة وجودة النوم", "توجد فروق في جودة النوم تبعًا للنوع", "يؤثر ضغط الدراسة في التحصيل الدراسي", "يرتبط التحصيل الدراسي بدخل الأسرة"],
        "names": ["ضغط الدراسة", "جودة النوم", "التحصيل الدراسي", "دخل الأسرة"],
        "gender": ("النوع", ["ذكر", "أنثى"]),
        "sleep": ["أنام بعمق", "أصحو نشيطًا", "أنام بسهولة", "أشرب القهوة صباحًا"],
        "said": ["لا أوافق بشدة", "لا أوافق", "محايد", "أوافق", "أوافق بشدة"],
    },
    "en": {
        "heading": "Research hypotheses",
        "hypotheses": ["There is a negative relationship between study pressure and sleep quality", "Sleep quality differs between male and female students", "Study pressure affects academic achievement", "Academic achievement is related to family income"],
        "names": ["study pressure", "sleep quality", "academic achievement", "family income"],
        "gender": ("Gender", ["Male", "Female"]),
        "sleep": ["I sleep deeply", "I wake up fresh", "I fall asleep easily", "I drink coffee in the morning"],
        "said": ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"],
    },
}


def write(lang, plan, answers):
    w = WORDS[lang]
    doc = Document()
    doc.add_heading(w["heading"], 1)
    for h in w["hypotheses"]:
        doc.add_paragraph(f"{h}.")
    doc.save(plan)
    r = random.Random(11)
    # The items of the pressure have codes only, those of the sleep are whole statements, and the achievement is called GPA.
    lines = [",".join([w["gender"][0], "x1_1", "x1_2", "x1_3", *w["sleep"], "GPA"])]
    for _ in range(160):
        pressure = r.gauss(0, 1)
        sleep = -0.5 * pressure + r.gauss(0, 0.8)
        five = lambda f: max(1, min(5, round(f * 0.9 + 3 + r.gauss(0, 0.6))))
        lines.append(",".join([r.choice(w["gender"][1]), *(str(five(pressure)) for _ in range(3)), *(w["said"][five(x) - 1] for x in (sleep, sleep, sleep, r.gauss(0, 1))), f"{max(1, min(4, 2.8 - 0.3 * pressure + r.gauss(0, 0.5))):.2f}"]))
    answers.write_text("\n".join(lines), encoding="utf-8-sig")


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
                files = (work / f"plan-{lang}.docx", work / f"students-{lang}.csv")
                write(lang, *files)
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang, *files, work / f"chapter-{lang}.docx")
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("The names of the plan: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, plan, answers, word):
    say = lambda ar, en: ar if lang == "ar" else en
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
    give = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(word), str(file)])
    # A name stands alone with a capital letter.
    pressure, sleep, achievement, income = (n[0].upper() + n[1:] for n in WORDS[lang]["names"])
    deep, _, _, coffee = WORDS[lang]["sleep"]

    def fits(name):
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 100, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"names-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    # 1. The plan and the data, without a questionnaire.
    shell.go(page, "map")
    give(plan)
    button(say("خطة البحث", "Research plan")).click()
    page.get_by_role("heading", name=say("يقرأ البرنامج خطتك بنفسه", "The app reads your plan by itself")).wait_for()
    give(answers)
    button(say("ملف البيانات", "Data file")).click()
    page.get_by_text(say("160 شخصًا", "160 people")).wait_for()
    button(say("ارسم الخريطة", "Draw the map")).click()

    # 2. Every name is asked about once, with the number of hypotheses that wait for it.
    names = page.locator(".tm-names")
    rows = names.locator("li")
    expect(rows).to_have_count(4)
    for n, (name, count) in enumerate([(pressure, 2), (sleep, 2), (achievement, 2), (income, 1)]):
        expect(rows.nth(n)).to_contain_text(name)
        expect(rows.nth(n)).to_contain_text(say("في فرضيتين", "In 2 hypotheses") if count == 2 else say("في فرضية واحدة", "In one hypothesis"))
    expect(page.locator(".page-header")).to_contain_text(say("حدد أولًا ما الذي يقيس الأسماء التالية.", "Say first what measures the names below."))
    approve = page.locator(".page-header .btn-primary")
    expect(approve).to_be_disabled()
    fits("1-asked")

    # 3. An axis that had only a code takes the name of the plan. Several items make an axis with their name.
    lanes = page.locator(".tm-row:not(.tm-before)")
    rows.nth(0).locator("select").select_option(label=say("x1 (3 فقرات)", "x1 (3 items)"))
    expect(rows.nth(0).locator("select option:checked")).to_have_text(say(f"{pressure} (3 فقرات)", f"{pressure} (3 items)"))
    rows.nth(1).locator("select").select_option("+")
    editor = names.locator(".tm-editor")
    editor.locator("select").nth(0).select_option(label=deep)
    editor.locator("select").nth(1).select_option(label=coffee)
    editor.get_by_label(coffee, exact=True).last.uncheck()
    fits("2-items")
    button(say(f"اجعلها محور «{sleep}»", f"Make the axis “{sleep}”"), editor).click()
    expect(editor).to_have_count(0)
    expect(lanes.nth(0)).to_contain_text(say("تتكلم الفرضية عن علاقة.", "The hypothesis is about a relationship."))
    expect(lanes.nth(0).locator(".tm-chips")).to_contain_text(pressure)
    expect(lanes.nth(1)).to_contain_text(say("تقارن الفرضية بين مجموعات.", "The hypothesis compares groups."))

    # 4. A column with another name, and a name that the file has nothing for.
    rows.nth(2).locator("select").select_option(label="GPA")
    expect(lanes.nth(2)).to_contain_text(say("تتكلم الفرضية عن أثر في النتيجة.", "The hypothesis is about an effect on the result."))
    rows.nth(3).locator("select").select_option("-")
    expect(lanes.nth(3)).to_contain_text(say("لا يوجد في ملفك ما يخص هذا", "Your file has nothing for this"))
    page.get_by_label(say("نعم", "Yes"), exact=True).check(force=True)
    expect(approve).to_be_enabled()
    fits("3-answered")

    # 5. The results and the chapter use the names of the plan, and the record says what measures them.
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    button(say("احفظ الفصل في Word", "Save the chapter in Word")).click()
    page.get_by_text(say("تم الحفظ", "Saved")).first.wait_for()
    doc = Document(word)
    text = "\n".join([*(x.text for x in doc.paragraphs), *(c.text for t in doc.tables for r in t.rows for c in r.cells)])
    assert pressure in text and sleep in text, text
    assert "x1" not in re.sub(r"x1_\d", "", text), text
    shell.go(page, "outputs")
    page.locator(".sidepanel .outline-item").first.click()
    board = page.locator(".work-area")
    expect(board).to_contain_text(say("ما يقيس أسماء الخطة:", "What measures the names of the plan:"))
    expect(board).to_contain_text(say(f"«{achievement}»: GPA.", f"“{achievement}”: GPA."))
    expect(board).to_contain_text(say(f"«{income}»: ليس في الملف.", f"“{income}”: not in the file."))


if __name__ == "__main__":
    sys.exit(main())
