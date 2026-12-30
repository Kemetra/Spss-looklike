#!/usr/bin/env python3
"""Files as people have them: titles above the names, a zip from a form, no names, numbers with a comma, files that cannot be used, a thesis that was moved with its data.

Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14711, 14712
PEOPLE = [[20 + i * 5 % 17, "ذكر" if i % 2 else "أنثى", f"{60 + i * 7 % 11 + 8 * (i % 2)},5", 1 + i % 5] for i in range(30)]
NAMES = ["العمر", "النوع", "المعدل", "الرضا"]


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    first = work / "old"
    first.mkdir()
    titled = first / "نتائج الاستبيان.xlsx"
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = "الردود"
    sheet.append(["جامعة النيل - كلية التربية"])
    sheet.append(["نتائج استبيان المعلمين", None, None, 2026])
    sheet.append([])
    sheet.append(NAMES)
    for person in PEOPLE:
        sheet.append(person)
    bare = book.create_sheet("بلا أسماء")
    for person in PEOPLE:
        bare.append(person)
    book.create_sheet("فارغة")
    plain = book.create_sheet("عادية")
    plain.append(["أ", "ب"])
    for i in range(12):
        plain.append([i, i % 3])
    other = book.create_sheet("ثانية")
    other.append(["أ", "ب"])
    for i in range(7):
        other.append([i, i % 3])
    book.save(titled)
    text = "\n".join(",".join(str(c).replace(",", ".") for c in row) for row in [NAMES, *PEOPLE])
    form = work / "استبيان.csv.zip"
    with zipfile.ZipFile(form, "w") as z:
        z.writestr("استبيان.csv", text)
    renamed = work / "really excel.csv"
    shutil.copy(titled, renamed)
    pdf, damaged, unknown = work / "خطة.pdf", work / "ناقص.xlsx", work / "صوت.mp3"
    pdf.write_bytes(b"%PDF-1.7")
    damaged.write_bytes(titled.read_bytes()[:3000])
    unknown.write_bytes(b"x")
    thesis = first / "رسالتي.tsout"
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
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            main_part = page.locator(".main-content")
            looked = page.locator("section[aria-label='ألقِ نظرة على الملف أولًا']")
            opened = page.locator(".sheet").filter(has=button("اعمل نسخة"))
            names = page.locator(".da-names")

            def drop(file):
                page.evaluate("(f) => window.dropped('drop', [f])", str(file))

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. Practice first, as a new person does.
            shell.go(page, "data")
            button("جرّب استبيانًا جاهزًا").click()
            shell.example(page, "هل يختلف الرضا بين السنوات الدراسية؟")
            expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            # 2. The titles above the table are not its names, and the page says where it starts.
            drop(titled)
            expect(looked).to_contain_text("أسماء الأعمدة في الصف 4")
            expect(looked).to_contain_text("الصفوف: 30")
            expect(names).to_have_value("4")
            expect(looked).to_contain_text("60.5")
            shot("1-titles")
            button("نعم، اقرأها أرقامًا").click()
            expect(looked).to_contain_text("60,5 تعني 60.5")
            expect(names).to_have_value("4")
            names.select_option("1")
            expect(looked).to_contain_text("جامعة النيل")
            names.select_option("4")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("الأعمدة: 4")

            # 3. The practice result is offered to be taken out, and comes back with one press.
            expect(opened).to_contain_text("نتائج تدريب")
            shot("2-opened")
            opened.get_by_role("button", name="احذفها").click()
            expect(opened.get_by_role("button", name="احذفها")).to_have_count(0)

            # 4. A sheet without names is shown first. A plain one opens at once, and an empty one says so.
            pages = opened.get_by_label("الورقة")
            pages.select_option("بلا أسماء")
            expect(looked).to_contain_text("الصف الأول يبدو إجابات شخص")
            shot("3-no-names")
            looked.get_by_role("button", name="الملف بلا أسماء أعمدة").click()
            expect(looked).to_contain_text("الصفوف: 30")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("الصفوف: 30")
            pages.select_option("عادية")
            expect(opened).to_contain_text("الصفوف: 12")
            # Going through the sheets leaves nothing behind, apart from the ones that something was decided about.
            pages.select_option("ثانية")
            expect(opened).to_contain_text("الصفوف: 7")
            expect(page.locator(".recent li")).to_have_count(3)
            pages.select_option("فارغة")
            expect(page.get_by_role("alert")).to_contain_text("لا توجد بيانات في هذه الورقة")
            pages.select_option("الردود")
            expect(opened).to_contain_text("الأعمدة: 4")
            expect(page.locator(".recent li")).to_have_count(2)

            # 5. A result from the right rows, and a thesis that keeps how the file was read.
            shell.pick(page, "descriptives")
            page.get_by_label("المعدل").check()
            button("شغّل التحليل").click()
            expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            page.evaluate("(p) => { window.pick.save = p; }", str(thesis))
            page.keyboard.press("Control+s")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")

            # 6. Files that cannot be used say why, also while others are open.
            for file, words in ((pdf, "ليس في هذا الملف جدول بيانات"), (damaged, "الملف تالف أو لم يكتمل تنزيله")):
                drop(file)
                expect(page.get_by_role("alert")).to_contain_text(words)
            drop(unknown)
            expect(page.locator(".callout").filter(has_text="صوت.mp3")).to_be_visible()

            # 7. The zip of a form, and an Excel file under another name.
            drop(form)
            expect(looked).to_contain_text("الصفوف: 30")
            expect(names).to_have_value("1")
            # The same table is in the thesis already, so the app asks what this file is.
            expect(looked.locator(".newer-file")).to_contain_text("والإجابات هي نفسها تمامًا")
            button("إلغاء").click()
            drop(renamed)
            expect(looked).to_contain_text("أسماء الأعمدة في الصف 4")
            button("إلغاء").click()

            # 8. The folder with the thesis and its data was moved. The app finds the data there.
            page.keyboard.press("Control+n")
            expect(page.locator(".top-thesis")).to_have_count(0)
            second = work / "new"
            shutil.move(first, second)
            page.evaluate("(p) => { window.pick.open = p; }", str(second / thesis.name))
            page.keyboard.press("Control+o")
            expect(page.locator(".top-thesis")).to_contain_text("رسالتي")
            shell.go(page, "data")
            expect(main_part).to_contain_text("وجده البرنامج بجانب ملف الرسالة")
            expect(opened).to_contain_text("الأعمدة: 4")
            shot("4-moved")
            page.keyboard.press("Control+s")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            saved = (second / thesis.name).read_text(encoding="utf-8")
            assert str(first) not in saved, "an old place stayed in the thesis"
            assert '"header":4' in saved.replace(" ", "") and '"decimalComma":true' in saved.replace(" ", "")

            # 9. In English, in a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            drop(renamed)
            page.get_by_text("so the table starts there").wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            shot("5-english")
            assert not errors, errors
            print("ok")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    main()
