#!/usr/bin/env python3
"""The thesis map without an assistant: the app reads the plan and the questionnaire by itself, in an Arabic and in an English thesis.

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
from thesis_map import HYPOTHESES, SIZE, write_answers, write_plan, write_questionnaire

BRIDGE, UI = 14785, 14786
SAID = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]
# The columns of this file have codes, and only the questionnaire says what they stand for.
SCALES = [
    ("Workload (WL)", "WL", ["I have too much work to finish in a shift", "I often work through my breaks", "I am asked to do several tasks at once"]),
    ("Perceived support (PS)", "PS", ["My supervisor listens to me", "My colleagues help me when I need it", "The hospital cares about my wellbeing"]),
    ("Burnout (BO)", "BO", ["I feel drained after a shift", "I dread the next shift", "I feel full of energy at work", "I have little patience left for patients"]),
]
ENGLISH = [
    "There is a positive relationship between workload and burnout",
    "Perceived support reduces burnout",
    "Perceived support moderates the relationship between workload and burnout",
    "Burnout differs between male and female nurses",
    "Burnout depends on sleep quality",
]


def write_english(plan, questionnaire, answers):
    doc = Document()
    doc.add_heading("An invented research plan", 0)
    doc.add_heading("Research problem", 1)
    doc.add_paragraph("Nurses in busy wards report burnout, and the part that support plays in it is not known.")
    doc.add_heading("Research hypotheses", 1)
    for n, h in enumerate(ENGLISH, 1):
        doc.add_paragraph(f"H{n}: {h}.")
    doc.save(plan)
    doc = Document()
    doc.add_heading("Questionnaire", 0)
    for name, _, statements in SCALES:
        doc.add_heading(name, 1)
        table = doc.add_table(rows=1, cols=2 + len(SAID))
        for cell, text in zip(table.rows[0].cells, ["No.", "Statement", *SAID]):
            cell.text = text
        for n, statement in enumerate(statements, 1):
            cells = table.add_row().cells
            cells[0].text, cells[1].text = str(n), statement
    doc.save(questionnaire)
    r = random.Random(5)
    lines = [",".join(["Gender", *(f"{code}{n}" for _, code, s in SCALES for n in range(1, len(s) + 1))])]
    for _ in range(170):
        load, support = r.gauss(0, 1), r.gauss(0, 1)
        burnout = 0.5 * load - 0.4 * support + r.gauss(0, 0.7)
        said = lambda f: str(max(1, min(5, round(f * 0.85 + 3.1 + r.gauss(0, 0.6)))))
        lines.append(",".join([r.choice(["Male", "Female"]), *(said(load) for _ in range(3)), *(said(support) for _ in range(3)), said(burnout), said(burnout), said(-burnout), said(burnout)]))
    answers.write_text("\n".join(lines), encoding="utf-8-sig")


def main():
    work = Path(tempfile.mkdtemp())
    ar = {"plan": work / "خطة البحث.docx", "questionnaire": work / "الاستبيان.docx", "answers": work / "إجابات المعلمين.csv"}
    en = {"plan": work / "Research plan.docx", "questionnaire": work / "Questionnaire.docx", "answers": work / "nurses.csv"}
    write_plan(ar["plan"])
    write_questionnaire(ar["questionnaire"])
    write_answers(ar["answers"])
    write_english(**en)
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []
            for lang, files in (("ar", ar), ("en", en)):
                # Each thesis is its own, on a computer that has seen nothing before.
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                sent = []
                page.on("request", lambda r: sent.append(r.post_data or "") if "/rpc" in r.url else None)
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang, files, work / f"{lang}.docx")
                assert not any('"ai_' in s for s in sent), "the assistant was asked"
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("Thesis map without an assistant: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, files, word):
    say = lambda ar, en: ar if lang == "ar" else en
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
    give = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(word), str(file)])

    def fits(name):
        """On a small window, with large text, and in the dark."""
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 100, "light"), (1024, 680, 130, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"alone-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    # 1. The three files. The page says that the app reads them by itself.
    shell.go(page, "map")
    give(files["plan"])
    button(say("خطة البحث", "Research plan")).click()
    page.get_by_role("heading", name=say("يقرأ البرنامج خطتك بنفسه", "The app reads your plan by itself")).wait_for()
    give(files["answers"])
    button(say("ملف البيانات", "Data file")).click()
    page.get_by_text(say("186 شخصًا", "170 people")).wait_for()

    # Whoever begins with the questionnaire items by hand is told of this page, and finds the open data here.
    shell.side(page, say("جهّز الاستبيان", "Prepare the questionnaire"))
    short = button(say("اقرأها في خريطة الرسالة", "Read them in the thesis map"))
    short.wait_for()
    fits("0-short-way")
    short.click()
    page.get_by_text(say("186 شخصًا", "170 people")).wait_for()
    give(files["questionnaire"])
    button(say("الاستبيان", "Questionnaire")).click()
    page.get_by_role("button", name=files["questionnaire"].name).wait_for()
    fits("1-start")

    # 2. The map has the axes of the questionnaire, and every hypothesis that names its columns has its analysis and the reason for it.
    button(say("ارسم الخريطة", "Draw the map")).click()
    page.get_by_text(say("5 فرضيات في خطتك", "5 hypotheses in your plan")).wait_for()
    board = page.locator(".work-area")
    approve = page.locator(".page-header .btn-primary")
    for words in say(
        ["المناخ المدرسي", "الالتزام التنظيمي", "الرضا الوظيفي", "تتكلم الفرضية عن علاقة.", "تتكلم الفرضية عن أثر يمر بمتغير وسيط.", "تقارن الفرضية بين مجموعات.", "لم نجد في ملفك عمودًا واضحًا لهذا: «مستوى الدخل»"],
        ["Workload", "Perceived support", "Burnout", "The hypothesis is about a relationship.", "The hypothesis is about an effect on the result.", "The hypothesis asks whether another variable changes this effect.", "The hypothesis compares groups.", "No clear column was found in your file for “sleep quality”"],
    ):
        expect(board).to_contain_text(words)
    expect(button(say("اختر", "Choose"))).to_have_count(1)

    # 3. It asks about the item that runs the other way, which only the answers show, and runs nothing before.
    turned = say("أفكر في ترك عملي", "BO3")
    question = page.locator(".tm-question", has_text=turned)
    expect(question).to_have_count(1)
    expect(approve).to_be_disabled()
    fits("2-map")
    for q in page.locator(".tm-question").all():
        q.locator("label").first.click()
    button(say("اختر", "Choose")).click()
    editor = page.locator(".tm-editor")
    expect(editor.locator("select").nth(0)).to_have_value("regression")
    fits("3-form")
    button(say("إلغاء", "Cancel"), editor).click()
    expect(approve).to_be_enabled()

    # 4. One approval runs it. The record says that the app proposed it, and the chapter answers the hypotheses.
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    rows = page.locator(".tm-results button")
    expect(rows).to_have_count(5)
    chapter = page.locator(".tm-chapter")
    rows.nth(3).click()
    expect(chapter).to_contain_text(re.compile(r"[tF]\s*\("))
    fits("4-results")
    button(say("احفظ الفصل في Word", "Save the chapter in Word")).click()
    page.get_by_text(say("تم الحفظ", "Saved")).first.wait_for()
    text = "\n".join(x.text for x in Document(word).paragraphs)
    assert all(h in text for h in say(HYPOTHESES, ENGLISH)), text
    shell.go(page, "outputs")
    page.locator(".sidepanel .outline-item").first.click()
    expect(board).to_contain_text(say("اقترح البرنامج التحليلات من كلمات الفرضيات وأسماء الأعمدة، ووافق عليها الباحث.", "The app proposed the analyses from the words of the hypotheses and the names of the columns. A person approved them."))


if __name__ == "__main__":
    sys.exit(main())
