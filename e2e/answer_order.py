#!/usr/bin/env python3
"""The order of answers in words: their own order in a new file, another one by hand, the mark at older results, and a file that starts with a list of its results.

Needs R, Playwright for Python, python-docx, openpyxl, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import openpyxl
from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14791, 14792
DEGREES = ["دبلوم", "بكالوريوس", "ماجستير", "دكتوراه"]
AGES = ["أقل من 30 سنة", "من 30 إلى أقل من 40 سنة", "40 سنة فأكثر"]
MARKS = re.compile("[\u200e\u200f]")


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "العينة.csv"
    data.write_text("المؤهل,العمر,الدرجة\n" + "".join(f"{DEGREES[i * 3 % 4]},{AGES[i * 2 % 3]},{60 + i * 7 % 23}.5\n" for i in range(60)), encoding="utf-8")
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            choose = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            old = page.get_by_role("img", name="أرقامها قديمة. أعد حسابها.")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")

            def counted(columns):
                shell.pick(page, "descriptives")
                for name in ("المؤهل", "العمر", "الدرجة"):
                    page.get_by_label(name, exact=True).first.set_checked(name in columns)
                button("شغّل التحليل").click()
                expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            def rows(column):
                """The answers in the first column of the table of a column, as the page shows them."""
                table = page.locator(".report-table", has_text="التكرارات").filter(has_text=column).last
                names = [MARKS.sub("", x).strip() for x in table.locator("tbody tr > :first-child").all_inner_texts()]
                return [n for n in names if n != "المجموع"]

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            shell.go(page, "data")
            choose(open=data)
            page.keyboard.press("Control+o")
            button("استخدم هذا الملف").click()

            # 1. A new file: degrees and ages stand in their own order, not in that of the alphabet.
            counted(["المؤهل"])
            assert rows("المؤهل") == DEGREES, rows("المؤهل")
            counted(["العمر"])
            assert rows("العمر") == AGES, rows("العمر")
            counted(["المؤهل", "العمر"])
            counted(["الدرجة"])

            # 2. Another order, made with the keyboard. The button goes along with its answer.
            shell.side(page, "جهّز الاستبيان")
            part = page.locator("details", has=page.locator("summary", has_text="ترتيب الإجابات"))
            part.locator("summary").click()
            part.locator("select").select_option(label="المؤهل")
            shown = lambda: part.locator("li").evaluate_all("(all) => all.map((li) => li.dataset.answer)")
            assert shown() == DEGREES, shown()
            part.locator("li").last.get_by_role("button", name="ارفع").focus()
            page.keyboard.press("Enter")
            page.keyboard.press("Enter")
            page.keyboard.press("Enter")
            by_hand = ["دكتوراه", "دبلوم", "بكالوريوس", "ماجستير"]
            assert shown() == by_hand, shown()
            expect(part.locator("li").first.get_by_role("button", name="أنزل")).to_be_focused()
            shot("1-by-hand")
            part.get_by_role("button", name="احفظ الترتيب").click()
            expect(part.get_by_role("status")).to_contain_text("حُفظ الترتيب")

            # 3. The two results that show the column are marked, and the others are not.
            shell.go(page, "outputs")
            expect(entries).to_have_count(4)
            expect(old).to_have_count(2)
            entries.first.click()
            assert rows("المؤهل") == DEGREES, "a saved result keeps its order"
            shot("2-marked")
            page.locator(".old-numbers").get_by_role("button", name="أعد الحساب").click()
            page.locator(".main-content .btn-primary", has_text=re.compile("أعد|احسب")).last.click()
            expect(old).to_have_count(1, timeout=60000)
            entries.first.click()
            assert rows("المؤهل") == by_hand, rows("المؤهل")
            shot("3-again")

            # 4. Four results in one file: it starts with a list of them, and the tables keep the order.
            names = [MARKS.sub("", x).split("\n")[0].strip() for x in entries.locator("bdi").all_inner_texts()]
            for kind, name in (("Word", "all.docx"), ("Excel", "all.xlsx")):
                choose(save=work / name)
                shell.export_all(page, kind)
                expect(page.locator("body")).to_contain_text(name, timeout=60000)
                page.wait_for_timeout(300)
            doc = Document(work / "all.docx")
            listed = [MARKS.sub("", x.text) for x in doc.paragraphs[1:5]]
            assert MARKS.sub("", doc.paragraphs[0].text) == "المحتويات" and listed == names, (listed, names)
            first = next(t for t in doc.tables if MARKS.sub("", t.rows[1].cells[0].text) == "دكتوراه")
            assert [MARKS.sub("", r.cells[0].text) for r in first.rows[1:5]] == by_hand
            book = openpyxl.load_workbook(work / "all.xlsx")
            assert book.sheetnames[0] == "المحتويات" and len(book.sheetnames) == 5, book.sheetnames
            assert not errors, errors
        print("answer order ok")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
