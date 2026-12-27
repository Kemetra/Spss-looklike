#!/usr/bin/env python3
"""The first use on a computer without R: the steps to get it, an Excel file, R arriving while the app is open, a result.

Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. The whole journey with the
installer and Word is checked on Windows by e2e/windows/first_journey.cjs.
"""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14591, 14592


def main():
    work = Path(tempfile.mkdtemp())
    excel = work / "ردود الاستبيان.xlsx"
    book = openpyxl.Workbook()
    book.active.append(["النوع", "الرضا"])
    for i in range(40):
        book.active.append(["أنثى" if i % 2 else "ذكر", 3 + (i % 5) * 0.25 + (0.5 if i % 2 else 0)])
    book.save(excel)

    # The app sees only this folder, so R is missing until a door to it appears here.
    programs = work / "bin"
    programs.mkdir()
    real_r = shutil.which("Rscript")
    env = {**os.environ, "PATH": str(programs), "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            page = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_page(viewport={"width": 1024, "height": 860})
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")

            page.locator(".r-setup li").nth(3).wait_for()
            button("ابحث مرة أخرى").click()
            page.get_by_text("لم نجد R بعد").wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            shot("1-without-r")

            # The file can be opened and the analysis chosen before R is there.
            page.locator(".home-file .btn-primary").click()
            page.get_by_label("مكان الملف").fill(str(excel))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            button("اختر التحليل").click()
            page.locator('.cat-entry[data-kind="compare_groups"]').click()
            shell.choices(page)
            page.locator("#da-outcome").select_option("V2")
            page.locator("#da-group").select_option("V1")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            page.locator(".an-answer .r-setup").wait_for()
            expect(page.get_by_role("alert")).to_have_count(0)
            shot("2-analysis-without-r")

            # An R that does not answer is not called ready.
            door = programs / "Rscript"
            door.write_text("#!/bin/sh\n[ \"$1\" = --version ] && echo 'Rscript (R) version 4.6.2'\nexit 0\n")
            door.chmod(0o755)
            page.get_by_role("heading", name="برنامج R لا يعمل").wait_for(timeout=15000)

            door.write_text(f"#!/bin/sh\nPATH=/usr/bin:/bin exec '{real_r}' \"$@\"\n")
            page.get_by_text("جاهز، ويمكنك الآن").wait_for(timeout=20000)
            expect(page.locator(".r-setup")).to_have_count(0)
            button("شغّل التحليل").click()
            result = page.locator("section[aria-label='النتيجة']")
            result.wait_for(timeout=30000)
            shot("3-answer")
            shell.tables(page)
            result.locator("table").first.wait_for()
            expect(result).to_contain_text("4.000")
            expect(page.get_by_text("جاهز، ويمكنك الآن")).to_have_count(0)
            shot("3-result")

            page.locator("[data-language-switch]").click()
            shell.go(page, "settings")
            page.locator(".main-content").get_by_text("is ready.").wait_for()
        print("PASS", SHOTS)
    finally:
        for s in started:
            s.kill()


if __name__ == "__main__":
    main()
