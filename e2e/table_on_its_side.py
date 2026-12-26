#!/usr/bin/env python3
"""A table on its side: each question in a row and each person in a column, with the mean of each question behind the last person.

The expected numbers are calculated here, from the answers, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import csv
import os
import random
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from old_spss import welch
from two_languages import WINDOW

BRIDGE, UI = 14791, 14792
ITEMS = ["أشعر بالرضا عن عملي", "أحصل على راتب مناسب", "زملائي يتعاونون معي", "مديري يقدر جهدي"]
ENGLISH = ["I like my work", "My pay is fair", "My colleagues help me", "My manager values me"]


def people(count, seed):
    """Made-up people: an age, a gender, and four answers from 1 to 5."""
    rng = random.Random(seed)
    for n in range(count):
        level = rng.gauss(0.5 * (n % 2), 1)
        yield rng.randint(22, 58), n % 2, [max(1, min(5, round(2.8 + 0.8 * level + rng.gauss(0, 0.7)))) for _ in ITEMS]


def excel(path, those):
    """As a student writes it: a title, the headings of the parts, and a mean behind the last person."""
    book = openpyxl.Workbook()
    sheet = book.active
    ages = [p[0] for p in those]
    sheet.append(["نتائج استبيان الرضا"])
    sheet.append(["العبارة", *[f"مبحوث {i + 1}" for i in range(len(those))], "المتوسط"])
    sheet.append(["أولًا: البيانات الأولية"])
    sheet.append(["العمر", *ages, round(statistics.mean(ages), 2)])
    sheet.append(["النوع", *[("ذكر", "أنثى")[p[1]] for p in those]])
    sheet.append(["ثانيًا: الرضا"])
    for i, item in enumerate(ITEMS):
        said = [p[2][i] for p in those]
        sheet.append([item, *said, round(statistics.mean(said), 2)])
    book.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    file, form, usual, thesis = work / "الرضا.xlsx", work / "Staff.csv", work / "عادي.csv", work / "رسالتي.tsout"
    those, staff = list(people(40, 3)), list(people(30, 5))
    excel(file, those)
    with form.open("w", newline="", encoding="utf-8") as f:
        # Nothing in the first row says that these are people. Their answers do.
        rows = csv.writer(f)
        rows.writerow(["", *[f"{a}{b}" for a in ("Adam", "Mona", "Sara", "Omar", "Laila", "Hany") for b in ("A", "B", "C", "D", "E")]])
        rows.writerow(["Gender", *[("Male", "Female")[p[1]] for p in staff]])
        rows.writerow(["Age", *[p[0] for p in staff]])
        rows.writerows([item, *[p[2][i] for p in staff]] for i, item in enumerate(ENGLISH))
    with usual.open("w", newline="", encoding="utf-8") as f:
        rows = csv.writer(f)
        rows.writerow(["العمر", "النوع", "س1", "س2"])
        rows.writerows([p[0], ("ذكر", "أنثى")[p[1]], *p[2][:2]] for p in those)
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
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            drop = lambda path: page.evaluate("(f) => window.dropped('drop', [f])", str(path))
            area = page.locator(".work-area")
            said = lambda: clean(area.inner_text())
            looked = page.locator("section[aria-label='ألقِ نظرة على الملف أولًا']")

            def compared(outcome, group, label):
                """The t of a comparison as the tables show it."""
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option(label=outcome)
                page.locator("#da-group").select_option(label=group)
                page.locator("input[name=da-paired]").first.check()
                button(label[0]).click()
                result = page.locator(f"section[aria-label='{label[1]}']")
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                shell.tables(page)
                return clean(result.inner_text())

            t = lambda group, value: f"{welch(*[[value(p) for p in group if p[1] == sex] for sex in (0, 1)]):.3f}"

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. The app says what it sees, and asks nothing else before that.
            drop(file)
            expect(looked).to_contain_text("كل سؤال في هذا الملف مكتوب في صف")
            shot("1-seen")
            button("اقلب الجدول").click()

            # 2. A row for each person. The mean behind the last one is no person, and is called by its column in the file.
            expect(looked).to_contain_text("فكل عمود في ملفك صار شخصًا")
            for text in ("الصفوف: 40", "الشخص", "العمر", *ITEMS, "العمود AP"):
                assert text in said(), f"{text}\n{said()}"
            assert "البيانات الأولية" not in said()
            shot("2-turned")

            # 3. And back, as the file has it.
            button("اقرأ الجدول كما هو في الملف").click()
            expect(looked).to_contain_text("كل سؤال في هذا الملف مكتوب في صف")
            button("اقلب الجدول").click()
            expect(looked).to_contain_text("الصفوف: 40")
            button("استخدم هذا الملف").click()
            expect(area).to_contain_text("أعمدة بجانب الجدول")
            shot("3-opened")

            # 4. The numbers are those of the people.
            shown = compared("العمر", "النوع", ("شغّل التحليل", "النتيجة"))
            assert t(those, lambda p: p[0]) in shown, f"{t(those, lambda p: p[0])}\n{shown}"
            shot("4-compared")

            # 5. The thesis knows that the table was turned.
            page.evaluate("(p) => { window.pick.save = p; }", str(thesis))
            page.keyboard.press("Control+s")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            page.keyboard.press("Control+n")
            expect(page.locator(".top-thesis")).to_have_count(0)
            drop(thesis)
            shell.go(page, shell.DATA)
            expect(area).to_contain_text("الصفوف: 40")

            # 6. A usual table gets no advice. The person can still say that people stand in its columns, and go back.
            drop(usual)
            expect(looked).to_contain_text("الصفوف: 40")
            assert "مكتوب في صف" not in said()
            button("الأشخاص في الأعمدة؟ اقلب الجدول").click()
            expect(looked).to_contain_text("فكل عمود في ملفك صار شخصًا")
            button("اقرأ الجدول كما هو في الملف").click()
            expect(looked).to_contain_text("الصفوف: 40")
            button("إلغاء").click()

            # 7. In English, with the names of the people over the columns.
            page.locator("[data-language-switch]").click()
            drop(form)
            expect(area).to_contain_text("Each question of this file seems to stand in a row")
            shot("5-english")
            button("Turn the table round").click()
            expect(area).to_contain_text("30 rows")
            assert "Person" in said() and "AdamA" in said(), said()
            shot("6-english-turned")
            button("Use this file").click()
            shown = compared("Age", "Gender", ("Run the analysis", "Result"))
            assert t(staff, lambda p: p[0]).lstrip("0") in shown, f"{t(staff, lambda p: p[0])}\n{shown}"
            assert not errors, errors
        print("ok: table on its side")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
