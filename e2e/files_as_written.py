#!/usr/bin/env python3
"""Codes, times, merged cells and what an SPSS file says of its columns: kept as they are written, or told. A file for SPSS takes them all along.

Needs R with its library foreign, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures. The files are made up (tests/data/files).
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14947, 14948
FILES = ROOT / "src-tauri/crates/core/tests/data/files"
# Both files, as R's own `foreign` reads them: the answers, their names, the questions and the codes for "no answer".
SAME = """r <- function(p) suppressWarnings(foreign::read.spss(p, use.missings = FALSE, reencode = 'UTF-8'))
f <- lapply(commandArgs(TRUE), r); about <- function(x) attributes(x)[c('variable.labels', 'missings')]
plain <- function(x) lapply(x, function(c) if (is.factor(c)) as.character(c) else { attributes(c) <- NULL; c })
cat(length(f[[1]]), identical(about(f[[1]]), about(f[[2]])), identical(plain(f[[1]]), plain(f[[2]])))"""


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "الدرجات.csv"
    data.write_text("رقم الجلوس,الدرجة,البلد\n" + "".join(f"{i + 1:04d},{f'{40 + i * 7 % 60:03d}'},{('مصر', 'NA', 'ليبيا')[i % 3]}\n" for i in range(30)), encoding="utf-8")
    new = work / "للبرنامج.sav"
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
            drop = lambda file: page.evaluate("(f) => window.dropped('drop', [f])", str(file))
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s)
            changes = page.locator(".callout li")
            check = page.locator("section[aria-label='ما وجدناه']")
            opened = page.locator(".sheet").filter(has=button("اعمل نسخة"))
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. Codes keep their zeros, and the page says so before the file is used.
            drop(data)
            expect(changes).to_have_count(2)
            said = clean(changes.nth(0).inner_text())
            assert "رقم الجلوس" in said and "0001" in said and "الدرجة" in said, said
            assert "عدد الخانات: 10" in clean(changes.nth(1).inner_text())
            shot("1-codes")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("الصفوف: 30")
            # What is not a code is still said under the open file, in one line.
            kept = opened.locator("details", has_text="أعمدة تختلف قراءتها عن المكتوب في الملف: 1")
            expect(kept.locator("li")).to_be_hidden()
            kept.locator("summary").click()
            expect(kept.locator("li")).to_contain_text("البلد")

            # 2. One of the two columns is an amount. The person says so, and can take it back.
            expect(check).to_contain_text("هذه الأعمدة تبقى كما هي مكتوبة")
            shot("2-check")
            button("استخدم عمود «الدرجة» كأرقام").click()
            expect(check).to_contain_text("أكواده أصبحت أرقامًا")
            expect(button("استخدم عمود «الدرجة» كأرقام")).to_have_count(0)
            expect(button("استخدم عمود «رقم الجلوس» كأرقام")).to_have_count(1)
            check.get_by_role("button", name=re.compile("^تراجع: الدرجة")).click()
            expect(button("استخدم عمود «الدرجة» كأرقام")).to_have_count(1)

            # 3. A table with merged cells and lengths of time.
            drop(FILES / "tables.xlsx")
            lost = page.locator(".callout-warn:has(li)")
            expect(lost).to_contain_text("K2:K4")
            expect(lost).to_contain_text("01:10:00")
            shot("3-table")
            assert not wide()
            button("إلغاء").click()

            # 4. An SPSS file says which codes are empty here. The one that is saved from it is the same to another program.
            drop(FILES / "study.sav")
            expect(changes.filter(has_text="97, 98, 99")).to_have_count(1)
            expect(changes.filter(has_text="Other (N)")).to_have_count(1)
            shot("4-spss")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("الصفوف: 6")
            page.evaluate("(p) => { window.pick.save = p; }", str(new))
            button("احفظ البيانات بصيغة SPSS").click()
            notice = page.locator(".thesis-notice")
            expect(notice).to_contain_text("تم الحفظ")
            expect(notice).to_contain_text("بالوزن")
            shot("5-saved")
            said = subprocess.run(["Rscript", "--vanilla", "-e", SAME, FILES / "study.sav", new], capture_output=True, text=True, check=True).stdout
            assert said == "22 TRUE TRUE", said

            # 5. In English, in a small window.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            drop(FILES / "tables.xls")
            expect(changes.first).to_contain_text("Some cells are merged")
            assert not wide()
            shot("6-english")
            assert not errors, errors
        print("Files as they are written: all checks passed. Screenshots:", shots)
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    sys.exit(main())
