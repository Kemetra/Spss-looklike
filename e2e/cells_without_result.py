#!/usr/bin/env python3
"""A file with formulas: some that Excel answered with an error, and a column that no program calculated yet.

The expected mean is calculated here, from the answers, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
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
from two_languages import WINDOW

BRIDGE, UI = 14801, 14802
# People who left both questions empty. Their mean divides by zero.
SILENT = {4, 9, 15, 21}


def people(count, seed):
    rng = random.Random(seed)
    for n in range(count):
        yield rng.randint(20, 60), None if n in SILENT else (rng.randint(1, 5), rng.randint(1, 5))


def excel(path, those, calculated):
    """`calculated`: as Excel saves it. Otherwise the total stands there as a formula alone, as a script writes it."""
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.append(["العمر", "س1", "س2", "المتوسط", "المجموع"])
    for row, (age, said) in enumerate(those, 2):
        mean = statistics.mean(said) if said else "#DIV/0!"
        total = sum(said or (0,)) if calculated else f"=SUM(B{row}:C{row})"
        sheet.append([age, *(said or (None, None)), mean, total])
    book.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    file = work / "الاستبيان.xlsx"
    those = list(people(30, 7))
    excel(file, those, calculated=False)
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

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. Both kinds are named, with the rows of the file.
            drop(file)
            expect(area).to_contain_text("كتب فيها Excel خطأ")
            for text in ("«المتوسط» (#DIV/0! في الصفوف 6، 11، 17 وصفوف أخرى عددها 1)", "«المجموع» (في الصفوف 2، 3، 4 وصفوف أخرى عددها 27)"):
                assert text in said(), f"{text}\n{said()}"
            shot("1-named")

            # 2. In English the same is said.
            page.locator("[data-language-switch]").click()
            for text in ("(#DIV/0! in rows 6, 11, 17 and 1 more)", "(in rows 2, 3, 4 and 27 more)"):
                assert text in said(), f"{text}\n{said()}"
            shot("2-english")
            page.locator("[data-language-switch]").click()

            # 3. After Excel saved the file, the app reads it again, and only what Excel cannot calculate is left.
            excel(file, those, calculated=True)
            button("اقرأ الملف من جديد").last.click()
            expect(area).not_to_contain_text("لم تُحسب نتيجتها")
            assert "«المجموع»" not in said() and "«المتوسط»" in said(), said()
            shot("3-read-again")
            button("استخدم هذا الملف").click()

            # 4. The people without a mean are left out of it, and nobody counts as zero.
            shell.pick(page, "descriptives")
            page.get_by_label("المتوسط", exact=True).check()
            button("شغّل التحليل").click()
            result = page.locator("section[aria-label='النتيجة']")
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            shell.tables(page)
            means = [statistics.mean(s) for _, s in those if s]
            shown = clean(result.inner_text())
            for number in (f"{statistics.mean(means):.2f}", str(len(means))):
                assert number in shown, f"{number}\n{shown}"
            shot("4-described")
            assert not errors, errors
        print("ok: cells without a result")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
