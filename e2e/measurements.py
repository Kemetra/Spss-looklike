#!/usr/bin/env python3
"""The same people before and after, in two files or in two sheets: matched by a code that the person confirms, and compared.

The expected numbers are calculated here, from the answers, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14771, 14772
MAN, WOMAN = "ذكر", "أنثى"
ITEMS = [f"الرضا {i}" for i in range(1, 5)]
HEAD = ["الكود", "النوع", "سنوات الخبرة", *ITEMS]


def code(n):
    """Not the number of the row."""
    return f"M{100 + n * 37 % 101}"


def answers(n, after):
    """Made-up answers from 1 to 5; most people answer a little higher the second time."""
    return [min(5, 1 + (n * (i + 3) + i) % 4 + (after and (n + i) % 3 > 0)) for i in range(4)]


def row(n, after):
    return [code(n), WOMAN if n % 2 else MAN, 1 + n * 5 % 17, *answers(n, after)]


def write(path, sheets):
    book = openpyxl.Workbook()
    book.remove(book.active)
    for name, rows in sheets.items():
        sheet = book.create_sheet(name)
        for r in rows:
            sheet.append(r)
    book.save(path)


def second(missing):
    """The other order, some people missing, two new ones, one code in Arabic digits, one with another gender, and one who answered twice."""
    rows = [row(n, True) for n in range(26, 0, -1) if n not in missing]
    for r in rows:
        if r[0] == code(7):
            r[0] = r[0].translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))
        if r[0] == code(12):
            r[1] = WOMAN
    return [HEAD, *rows, [code(3), WOMAN, 16, 1, 1, 1, 1]]


def paired(people):
    """t and its degrees of freedom in the paired comparison of the two scores."""
    d = [statistics.mean(answers(n, True)) - statistics.mean(answers(n, False)) for n in people]
    t = statistics.mean(d) / (statistics.stdev(d) / len(d) ** 0.5)
    return f"{abs(t):.3f}", len(d) - 1


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    before, after, both = work / "القياس القبلي.xlsx", work / "القياس البعدي.xlsx", work / "قبل وبعد.xlsx"
    write(before, {"ردود": [HEAD, *[row(n, False) for n in range(1, 25)]]})
    write(after, {"ردود": second({4, 9})})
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
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            drop = lambda file: page.evaluate("(f) => window.dropped('drop', [f])", str(file))
            panel = page.locator(".ms-panel")
            said = lambda: clean(panel.inner_text())
            result = page.locator("section[aria-label='النتيجة']")
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. The first measurement, with its axis.
            drop(before)
            button("استخدم هذا الملف").click()
            button("كوّن المحاور").first.click()
            button("راجع «الرضا» (الفقرات: 4)").click()
            button("احفظ المحور").click()
            page.get_by_text("يمكنك الآن استخدام الدرجة").wait_for()

            # 2. The second file has the same questions, and the app sees that these are the same people again.
            shell.go(page, shell.DATA)
            drop(after)
            asked = page.locator(".newer-file")
            expect(asked).to_contain_text("نفس الأشخاص في قياس آخر")
            shot("1-question")
            again = asked.get_by_role("button", name="نفس الأشخاص في قياس آخر")
            assert "btn-primary" in again.get_attribute("class")
            again.click()

            # 3. Everybody who is not simply there twice is named, and nothing is written before the column is confirmed.
            expect(panel).to_contain_text("في كل القياسات: 21")
            for text in ("اقترح البرنامج «الكود»", "غير موجودين في «قبل»: 2", "غير موجودين في «بعد»: 2", "شخص واحد مكرر", "صفوف 23، 26", "«النوع» ليس نفسه في كل مرة عند 1 من 21", "محور واحد"):
                assert text in said(), f"{text}\n{said()}"
            table = panel.locator(".ms-apart tbody")
            assert {code(4), code(9), code(25), code(26)} == {clean(t) for t in table.locator("th").all_inner_texts()}
            save = button("احفظ الملف الجديد وافتحه")
            expect(save).to_be_disabled()
            shot("2-people")
            assert not wide()
            panel.get_by_label("أول إجابات لهم").check()
            expect(panel).to_contain_text("في كل القياسات: 22")
            panel.get_by_label("نعم، هذا العمود يعني نفس الشخص").check()
            shot("3-ready")

            # 4. The new file is written and opened, with the axis of the first measurement for both.
            pick(save=both)
            save.click()
            expect(page.locator(".thesis-notice")).to_contain_text("القياسات بجانب بعضها")
            assert both.exists()
            shot("4-done")
            sheet = openpyxl.load_workbook(both).active
            head = [c.value for c in sheet[1]]
            assert head[:3] == ["الكود", "سنوات الخبرة", "النوع (قبل)"], head
            rows = {r[0]: dict(zip(head, r)) for r in sheet.iter_rows(min_row=2, values_only=True)}
            people = [n for n in range(1, 25) if n not in (4, 9)]
            assert set(rows) == {code(n) for n in people}
            for n in people:
                own = rows[code(n)]
                assert [own[f"{i} (قبل)"] for i in ITEMS] == answers(n, False) and [own[f"{i} (بعد)"] for i in ITEMS] == answers(n, True), own

            # 5. One button compares the two scores, and the number is right.
            button("قارن بين القياسات").click()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            t, df = paired(people)
            words = clean(page.locator(".an-answer").inner_text())
            assert t in words and str(df) in words, f"{t} {df}\n{words}"
            shot("5-compared")

            # 6. One more person answers late, in the file of the second measurement. The app says it and makes the new file again.
            write(after, {"ردود": second({9})})
            page.wait_for_timeout(3500)
            page.evaluate("window.dispatchEvent(new Event('focus'))")
            notice = page.locator(".data-notice")
            expect(notice).to_contain_text("تغيّر «القياس البعدي.xlsx» بعد أن جمعت القياسات", timeout=15000)
            shot("6-notice")
            notice.get_by_role("button", name="اجمعها من جديد").click()
            expect(panel).to_contain_text("في كل القياسات: 23")
            button("اجمعها من جديد").click()
            expect(page.locator(".thesis-notice")).to_contain_text("القياسات بجانب بعضها")
            expect(notice).to_contain_text("نتيجة محفوظة واحدة من النسخة القديمة")
            assert openpyxl.load_workbook(both).active.max_row == 24
            notice.get_by_role("button", name="أعد الحساب").click()
            olds = page.locator("section[aria-label='أعد حساب النتائج القديمة']")
            olds.get_by_role("button", name=re.compile("^أعد حساب")).last.click()
            olds.get_by_text("انتهى حساب").wait_for(timeout=60000)
            t, df = paired([n for n in range(1, 25) if n != 9])
            assert t in clean(page.locator(".work-area").inner_text()), t
            shot("7-again")

            # 7. In English, two sheets of one file. Numbers of rows are no proof, and the app says so.
            page.locator("[data-language-switch]").click()
            sheets = work / "Clinic.xlsx"
            write(sheets, {"Pre": [["No", "Pain", "Sleep"], *[[i, 5 + i * 3 % 5, 4 + i % 4] for i in range(1, 13)]], "Post": [["No", "Pain", "Sleep"], *[[i, 2 + i * 7 % 5, 5 + i % 3] for i in range(1, 13)]]})
            shell.go(page, shell.DATA)
            drop(sheets)
            button("Put the sheets together").click()
            expect(panel).to_contain_text("Without it nobody can know")
            expect(button("Save the new file and open it")).to_be_disabled()
            panel.get_by_label("Who is who?").select_option("No")
            expect(panel).to_contain_text("This column only counts the rows")
            expect(panel).to_contain_text("In all measurements: 12")
            shot("8-counts-rows")
            panel.get_by_label("Name of measurement 1").fill("Week 1")
            panel.get_by_label("Name of measurement 2").fill("Week 8")
            panel.get_by_label("Yes, this column means").check()
            made = work / "Clinic both.xlsx"
            pick(save=made)
            button("Save the new file and open it").click()
            expect(page.locator(".thesis-notice")).to_contain_text("is ready")
            assert [c.value for c in openpyxl.load_workbook(made).active[1]] == ["No", "Pain (Week 1)", "Sleep (Week 1)", "Pain (Week 8)", "Sleep (Week 8)"]
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            assert not errors, errors
        print("ok: measurements")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
