#!/usr/bin/env python3
"""The way of somebody who opens the app for the first time, from an ordinary survey file to the first result.

The file has what such files have: a cover sheet, sums under the table, rows that a filter hides, a person who
answered twice, ages with their unit, several choices in one cell, and an item that runs against the others.
The expected numbers are calculated here, from the file, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import re
import statistics
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14751, 14752
AXIS = "الرضا عن التدريب"
ITEMS = ["المدرب واضح", "الوقت مناسب", "أضاع وقتي", "أوصي به زملائي"]
WAYS = ["فيديو", "ورشة", "كتاب"]
HIDDEN, TWICE, OLD = {9, 17, 30}, 5, 22


def people():
    """Made-up answers. The last person is number 5 again, with other answers."""
    rows = []
    for i in range(44):
        mood = 1 + i * 7 % 5
        near = lambda k: min(5, max(1, mood + (i * k // 3) % 3 - 1))
        items = [near(2), near(5), 6 - near(4), near(7)]
        rows.append([f"p{i}@mail.com", f"{75 if i == OLD else 24 + i * 5 % 21} سنة", ["ذكر", "أنثى"][i % 2], ", ".join(w for k, w in enumerate(WAYS) if (i + k) % 3 or i % 4 == 0), *items])
    again = list(rows[TWICE])
    return [*rows, [again[0].upper(), *again[1:4], 1, 2, 5, 1]]


def write(path, rows):
    book = openpyxl.Workbook()
    cover = book.active
    cover.title = "الغلاف"
    cover.append(["استبيان عن التدريب"])
    cover.append(["إعداد: باحث"])
    sheet = book.create_sheet("الردود")
    sheet.append(["البريد", "العمر", "النوع", "وسائل التدريب", *[f"{AXIS} [{item}]" for item in ITEMS]])
    for row in rows:
        sheet.append(row)
    for name, f in (("المجموع", sum), ("المتوسط", statistics.mean)):
        sheet.append([name, None, None, None, *[round(f([r[k] for r in rows]), 2) for k in range(4, 8)]])
    for i in HIDDEN:
        sheet.row_dimensions[i + 2].hidden = True
    book.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    rows, data = people(), work / "ردود الاستبيان.xlsx"
    write(data, rows)
    before = data.read_bytes()
    stay = [r for i, r in enumerate(rows) if i not in HIDDEN | {TWICE, OLD}]
    ages = [int(r[1].split()[0]) for r in stay]
    scores = [statistics.mean([r[4], r[5], 6 - r[6], r[7]]) for r in stay]
    ways = Counter(w for r in stay for w in r[3].split(", ") if w)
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
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            opened = page.locator(".sheet").filter(has=button("اعمل نسخة"))
            check = page.locator("section[aria-label='ما وجدناه']")
            out = check.get_by_role("group", name="اترك أشخاصًا خارج التحليل")
            result = page.locator("section[aria-label='النتيجة']")

            def part(title):
                """One finding of the check, with its button."""
                return check.locator("div").filter(has=page.get_by_role("heading", name=title, exact=True)).last

            def run():
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                said = result.inner_text()
                shell.tables(page)  # what was done to the answers stands with the notes on the method
                return clean(said + result.inner_text())

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))

            # 1. The answers and not the cover, and the sums are no people, unless the person says so.
            look = page.locator("section[aria-label='ألقِ نظرة على الملف أولًا']")
            expect(look).to_contain_text("عدد الصفوف: 45")
            expect(look).to_contain_text("آخر صفوف الملف ليست أشخاصًا")
            assert "الصف 47 (المجموع" in clean(look.inner_text()), look.inner_text()
            shot("1-look")
            button("هي أشخاص، احسبها").click()
            expect(look).to_contain_text("عدد الصفوف: 47")
            button("اتركها").click()
            expect(look).to_contain_text("عدد الصفوف: 45")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("صفوف تحت الجدول تركها البرنامج لأنها ليست أشخاصًا: 47، 48.")

            # 2. What the check found: the rows that a filter hides, and who answered twice.
            check.wait_for()
            shot("2-check")
            hidden = part("صفوف مخفية في Excel")
            expect(hidden).to_contain_text("وعددها 3")
            expect(hidden).to_contain_text("11، 19، 32")
            hidden.get_by_role("button").click()
            expect(out).to_contain_text("خارج التحليل: 3، وداخله: 42")
            expect(hidden).to_have_count(0)
            twice = part("شخص مسجّل أكثر من مرة")
            expect(twice).to_contain_text("الصفوف 7 و46: العنوان نفسه في عمود «البريد»")
            twice.get_by_role("button", name="أبقِ الأخير واترك ما قبله").click()
            expect(out).to_contain_text("خارج التحليل: 4، وداخله: 41")

            # 3. The ages have their unit. The app read the numbers, and the person only agrees.
            button("حدّد معناها: العمر").click()
            expect(check).to_contain_text("قرأ البرنامج الرقم من كل خلية")
            button("استخدم عمود «العمر» كأرقام").click()
            expect(check).to_contain_text("إجابات صحّحتها")
            out.locator("select").first.select_option(label="العمر")
            out.get_by_label("أي إجابات").select_option(label="أكثر من")
            out.get_by_label("الرقم", exact=True).fill("60")
            out.get_by_role("button", name="اتركهم خارج التحليل").first.click()
            expect(out).to_contain_text("خارج التحليل: 5، وداخله: 40")
            expect(out).to_contain_text("العمر أكثر من 60")
            shot("3-people")

            # 4. The next step stands under the check: the axis that the names of the columns speak of.
            page.locator(".da-next button").click()
            page.get_by_role("button", name=f"راجع «{AXIS}»").click()
            button("احفظ المحور").click()
            shot("4-against")
            page.get_by_role("button", name="اقلبها واحفظ").click()
            expect(page.get_by_role("button", name="اقلبها واحفظ")).to_have_count(0)
            page.locator(".da-next button", has_text="اختر التحليل").click()

            # 5. The first result has the people who stayed, and says who did not.
            shell.pick(page, "descriptives")
            for column in ("العمر", AXIS):
                page.get_by_label(column, exact=True).check()
            said = run()
            for numbers in (ages, scores):
                assert f"{statistics.mean(numbers):.3f}" in said and f"{statistics.stdev(numbers):.3f}" in said, (statistics.mean(numbers), said)
            assert "في «العمر» كلام بجانب الأرقام، مثل «24 سنة»، وقُرئ الرقم وحده." in said, said
            shot("5-result")

            # 6. From the cells with several choices straight to their analysis.
            shell.go(page, "data")
            shell.side(page, "راجع البيانات")
            button("افتح هذا التحليل: وسائل التدريب").click()
            said = run()
            for way, count in ways.items():
                assert re.search(rf"{way}\s+{count}\s", said), (way, count, said)
            shot("6-choices")

            # 7. A hypothesis that no result fits yet leads to the questions that find its analysis.
            shell.thesis(page, "اكتب فصل النتائج")
            page.get_by_label("أضف فروضك").fill("تختلف الدافعية باختلاف القسم")
            button("أضف").click()
            shell.part(page, 0).get_by_role("button", name="أي تحليل أحتاج؟").click()
            page.get_by_role("region", name="أي تحليل أحتاج؟").wait_for()
            shot("7-which-analysis")
            assert data.read_bytes() == before
            assert not errors, errors
        print("passed", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
