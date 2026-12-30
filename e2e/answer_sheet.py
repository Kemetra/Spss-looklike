#!/usr/bin/env python3
"""From the study to the sheet for the answers, and back. Two made-up studies: mothers and fathers in pairs, in English as
an Excel file, and single people in Arabic as CSV. The empty sheet is saved, filled outside the app and compared. A whole
one opens without a word; in a second one planted mistakes are named with their rows, and the file is not changed.

Needs Playwright for Python, openpyxl, and a debug build of preview_bridge.
"""
import csv
import hashlib
import json
import os
import random
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, wait
from responses import DESKTOP

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15871, 15872
SCALES = {
    "en": ("Calm home", ["The house is calm", "We eat together", "We talk in the evening", "We quarrel"], ["never", "seldom", "at times", "often", "always"]),
    "ar": ("الثقة في الزملاء", ["أثق في زملائي", "يساعدني زملائي", "يستمع لي زملائي", "ينسى زملائي وعودهم"], ["أبدا", "نادرا", "أحيانا", "غالبا", "دائما"]),
}
WORDS = {
    "en": {
        "nav": "Plan", "tab": "Sheet for the answers", "person": re.compile("^Each person has a code"), "pair": re.compile("^People answer in pairs"),
        "first": "First, such as mother", "second": "Second, such as father", "pairs": "How many pairs get a code now (optional)", "add": "Another question",
        "question": "The question, in short", "answers": "Its answers", "none": re.compile("^Number for “no answer”"), "xlsx": "Save the sheet (Excel)", "json": "Save the meaning of the columns",
        "choose": "Choose the filled sheet", "fine": "Everything fits.", "mend": "Look at these before you calculate anything", "open": "Open these answers", "file": "a saved file of meanings", "choose file": "Choose the file of meanings", "code": "Name of its column",
        "nobody": "Nobody has answered yet", "holds": "This file already holds answers", "own file": "This is your original file",
    },
    "ar": {
        "nav": "قبل التوزيع", "tab": "ورقة الإجابات", "person": re.compile("^لكل شخص كود"), "people": re.compile("^كم شخصًا يأخذ كودًا"), "add": "سؤال آخر",
        "question": "السؤال باختصار", "answers": "إجاباته", "none": re.compile("^رقم"), "csv": "احفظ الورقة (CSV)", "choose": "اختر الورقة المملوءة",
        "fine": "كل شيء مناسب.", "mend": "راجع هذه قبل أن تحسب أي شيء",
    },
}
plain = lambda text: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", text)


def ask(cmd, args):
    request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": cmd, "args": args}).encode(), {"Content-Type": "application/json"})
    answer = json.load(urllib.request.urlopen(request))
    assert answer["ok"], answer
    return answer.get("data")


def library():
    def scale(key, language):
        name, items, answers = SCALES[language]
        return {"id": key, "name": name, "source": "", "min": 1, "max": 5, "answers": [{"value": i, "text": a} for i, a in enumerate(answers, 1)], "minAnswered": 0.8, "total": None,
                "axes": [{"name": name, "items": [{"text": t, "reversed": i == 3} for i, t in enumerate(items)]}]}
    return {"scales": [scale("en", "en"), scale("ar", "ar")]}


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        ask("save_plan", {"kind": "scales", "plan": library()})
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []

            def start(language):
                page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=1)
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.add_init_script(f"localStorage.setItem('thesis-studio-locale', '{language}')")
                page.add_init_script(f"({DESKTOP})('http://127.0.0.1:{BRIDGE}')")
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                t = WORDS[language]
                page.locator(".nav-item", has_text=t["nav"]).click()
                page.get_by_role("tab", name=t["tab"], exact=True).click()
                return page, t, lambda name: page.get_by_role("button", name=name, exact=True)

            def pick(page, path, press):
                page.evaluate("p => { window.pick = p; }", str(path))
                press.click()

            def question(page, t, n, name, answers):
                page.get_by_role("button", name=t["add"], exact=True).click()
                page.get_by_label(t["question"]).nth(n).fill(name)
                page.get_by_label(t["answers"]).nth(n).fill("\n".join(answers))

            narrow = lambda page: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            # 1. Pairs, in English: the sheet has a row and a code for each of the two.
            page, t, button = start("en")
            page.get_by_label(SCALES["en"][0]).check()
            page.get_by_label(t["person"]).check()
            page.get_by_label(t["pair"]).check()
            page.get_by_label(t["first"]).fill("mother")
            page.get_by_label(t["second"]).fill("father")
            page.get_by_label(t["pairs"]).fill("40")
            question(page, t, 0, "Work", ["public", "private"])
            page.get_by_label(t["none"]).fill("99")
            sheet, meanings = work / "sheet.xlsx", work / "meanings.json"
            pick(page, sheet, button(t["xlsx"]))
            page.locator(".sheet").get_by_text("sheet.xlsx").first.wait_for()
            pick(page, meanings, button(t["json"]))
            page.locator(".sheet").get_by_text("meanings.json").first.wait_for()
            page.locator("summary.pl-summary").click()
            assert not narrow(page)
            page.screenshot(path=SHOTS / "1-sheet.png")

            # The empty sheet holds codes only, and nothing is praised for that.
            pick(page, sheet, button(t["choose"]))
            page.get_by_text(t["nobody"]).wait_for()
            assert page.get_by_text(t["fine"]).count() == 0
            # A name that is cleared to be written again keeps its place on the page.
            name = page.get_by_label(t["code"]).first
            name.fill("")
            expect(page.get_by_label(t["person"])).to_be_checked()
            expect(button(t["xlsx"])).to_be_disabled()
            name.fill("Participant code")

            book = openpyxl.load_workbook(sheet)
            assert len(book.sheetnames) == 2, book.sheetnames
            answers = book.worksheets[0]
            head = [c.value for c in answers[1]]
            assert head == ["Participant code", "Pair code", "Role", "Work", *(f"A{i}: {x}" for i, x in enumerate(SCALES["en"][1], 1))], head
            assert [answers.cell(r, 3).value for r in (2, 3, 80, 81)] == ["mother", "father"] * 2
            rnd = random.Random(4)
            for r in range(2, 82):
                answers.cell(r, 4).value = rnd.choice(["public", "private"])
                for c in range(5, 9):
                    answers.cell(r, c).value = rnd.randint(1, 5)
            whole = work / "filled.xlsx"
            book.save(whole)
            # The planted mistakes: a father who is missing, a pair with two mothers, an answer and a number that nobody can give,
            # one code twice, and a code written in another way.
            answers.cell(4, 4).value = "farm"
            answers.cell(5, 5).value = 7
            answers.cell(6, 1).value = "S001"
            answers.cell(9, 3).value = "mother"
            answers.cell(11, 2).value = "p-05"
            # The last father only has the codes that the app gave him.
            for c in range(4, 9):
                answers.cell(81, c).value = None
            wrong = work / "wrong.xlsx"
            book.save(wrong)

            # A filled sheet is safe from the empty one, before the app has seen it and afterwards.
            before = whole.read_bytes()
            pick(page, whole, button(t["xlsx"]))
            page.get_by_text(t["holds"]).wait_for()
            assert whole.read_bytes() == before
            prints = {f: hashlib.sha256(f.read_bytes()).hexdigest() for f in (whole, wrong)}
            pick(page, whole, button(t["choose"]))
            page.get_by_text(t["fine"]).wait_for()
            assert "80 rows with answers, 40 pairs" in plain(page.locator(".work-area").inner_text())
            pick(page, whole, button(t["xlsx"]))
            page.get_by_text(t["own file"]).wait_for()
            pick(page, wrong, button(t["choose"]))
            page.get_by_text(t["mend"]).wait_for()
            said = plain("\n".join(page.locator(".callout-lines").all_inner_texts()))
            for words in ("“farm” (row 4)", "“7” (row 5)", "“S001” (rows 2, 6)", "“P004”", "“P040” (row 80)", "“p-05”"):
                assert words in said, (words, said)
            page.screenshot(path=SHOTS / "2-wrong.png", full_page=True)
            assert not narrow(page)

            # The file of meanings does the same without the study.
            page.get_by_label(SCALES["en"][0]).uncheck()
            page.get_by_label(t["file"]).check()
            pick(page, meanings, button(t["choose file"]))
            page.get_by_text(re.compile("meanings.json.*8 columns")).wait_for()
            pick(page, whole, button(t["choose"]))
            page.get_by_text(t["fine"]).wait_for()
            button(t["open"]).click()
            page.get_by_text("filled.xlsx").first.wait_for()
            assert prints == {f: hashlib.sha256(f.read_bytes()).hexdigest() for f in prints}, "a filled sheet was changed"
            page.close()

            # 2. Single people, in Arabic, as CSV. What the first study left in the form is cleared by hand.
            ask("save_plan", {"kind": "answer_sheet", "plan": {}})
            page, t, button = start("ar")
            page.get_by_label(SCALES["ar"][0]).check()
            page.get_by_label(t["person"]).check()
            page.get_by_label(t["people"]).fill("٣٠")
            question(page, t, 0, "النوع", ["ذكر", "أنثى"])
            question(page, t, 1, "العمر", [])
            sheet = work / "ورقة.csv"
            pick(page, sheet, button(t["csv"]))
            page.locator(".sheet").get_by_text("ورقة.csv").first.wait_for()
            rows = list(csv.reader(sheet.read_text(encoding="utf-8-sig").splitlines()))
            assert rows[0] == ["كود المشارك", "النوع", "العمر", *(f"A{i}: {x}" for i, x in enumerate(SCALES["ar"][1], 1))], rows[0]
            assert len(rows) == 31
            for r in rows[1:]:
                r[1:] = [rnd.choice(["ذكر", "أنثى"]), rnd.randint(20, 40), *(SCALES["ar"][2][rnd.randrange(5)] for _ in range(4))]
            whole = work / "مملوءة.csv"
            with whole.open("w", encoding="utf-8-sig", newline="") as f:
                csv.writer(f).writerows(rows)
            pick(page, whole, button(t["choose"]))
            page.get_by_text(t["fine"]).wait_for()
            # A question was worded in another way, and nobody but the person can say that it is the same.
            rows[0][3] = "A1: أثق بزملائي"
            rows[2][1] = "رجل"
            wrong = work / "ناقصة.csv"
            with wrong.open("w", encoding="utf-8-sig", newline="") as f:
                csv.writer(f).writerows(rows)
            pick(page, wrong, button(t["choose"]))
            page.get_by_text(t["mend"]).wait_for()
            said = plain("\n".join(page.locator(".callout-lines").all_inner_texts()))
            assert "«رجل»" in said and "«A1: أثق بزملائي»" in said and "(صف 3)" in said, said
            page.screenshot(path=SHOTS / "3-arabic.png", full_page=True)
            page.set_viewport_size({"width": 900, "height": 860})
            assert not narrow(page)
            # What the person chose is there after a restart.
            page.wait_for_timeout(900)
            page.close()
            page, t, button = start("ar")
            expect(page.get_by_label(t["question"]).nth(1)).to_have_value("العمر")
            expect(page.get_by_label(SCALES["ar"][0])).to_be_checked()
            assert not errors, errors
            browser.close()
        print("answer sheet: ok", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
