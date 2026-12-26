#!/usr/bin/env python3
"""The tour of docs/TRY-IT-YOURSELF.md, in both languages: the names and the numbers that the page promises are those of the app.

Word, Excel and Windows are not here, so their part of the page is left to a person. Needs R, Playwright, python-docx and openpyxl
for Python, and a debug build of preview_bridge.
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
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14865, 14866
AR, EN = (ROOT / "docs/TRY-IT-YOURSELF.md").read_text(encoding="utf-8").split("\n## In English\n")
MARKS = r"[\u200e\u200f\u2066-\u2069]"


def main():
    work = Path(tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []
            for lang, guide in (("ar", AR), ("en", EN)):
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                tour(page, lang, guide, work)
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("Try it yourself: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def tour(page, lang, guide, work):
    def named(ar, en):
        """A name of the app, which the page has to write in the same words."""
        name = ar if lang == "ar" else en
        assert f"**{name}**" in guide, name
        return name

    button = lambda name: page.get_by_role("button", name=name, exact=True)
    chapter, sheets, thesis = work / f"{lang}.docx", work / f"{lang}.xlsx", work / f"{lang}.tsout"
    give = lambda open_, save: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(save), str(open_)])

    # 2 and 3. The example, the first answer of three questions, and the five results of the page.
    give("", chapter)
    page.locator('[data-menu="map"]', has_text=named("خريطة الرسالة", "Thesis map")).click()
    button(named("شاهدها بمثال جاهز", "See it with a ready example")).click()
    button(named("ارسم الخريطة", "Draw the map")).click()
    questions = page.locator(".tm-question")
    expect(questions).to_have_count(3)
    for i in range(3):
        questions.nth(i).locator("label").first.click()
    page.locator(".page-header .btn-primary").click()
    results = page.locator(".tm-results button")
    expect(results).to_have_count(5, timeout=180000)
    promised = re.findall(r"^\| [^`|]+ \| `([^`]+)` \|$", guide, re.M)
    said = [re.sub(MARKS, "", r).replace("\u00a0", " ") for r in results.all_inner_texts()]
    assert len(promised) == 5 and all(p in s for p, s in zip(promised, said)), (promised, said)
    unsure = "لا توجد أدلة كافية" if lang == "ar" else "No sufficient evidence"
    assert unsure in guide and sum(unsure in s for s in said) == 2, said

    # 4 and 6. The chapter in Word, with one number changed by hand: the app finds that one and nothing else.
    button(named("احفظ الفصل في Word", "Save the chapter in Word")).click()
    page.locator(".callout, [role=status]", has_text=chapter.name).first.wait_for()
    doc = Document(chapter)
    cell = next(c for t in doc.tables for r in t.rows for c in r.cells if c.text == "0.201")
    cell.paragraphs[0].runs[0].text = "0.210"
    doc.save(chapter)
    page.locator('[data-menu="writing"]', has_text=named("الرسالة", "Thesis")).click()
    page.locator(".writing-group button", has_text=named("راجع أرقام رسالتي", "Check the numbers in my thesis")).click()
    give(chapter, sheets)
    button(named("افتح ملف Word", "Open the Word file")).click()
    counts = page.locator(".work-area")
    expect(counts).to_contain_text(re.compile(("مختلف" if lang == "ar" else "Differs") + r"\s*1(?!\d)"))
    expect(counts).to_contain_text("0.210")
    expect(counts).to_contain_text("0.201")
    page.screenshot(path=SHOTS / f"try-{lang}-changed.png", full_page=True)

    # 7. Every result in a sheet, with numbers that Excel can count with.
    page.locator('[data-menu="outputs"]', has_text=named("المخرجات", "Output")).click()
    entries = page.locator(".sidepanel .outline-item:not(.out-table)")
    kept = entries.all_inner_texts()
    shell.export_all(page, "Excel")
    page.get_by_text(sheets.name).first.wait_for()
    book = openpyxl.load_workbook(sheets)
    cells = [c.value for w in book for r in w for c in r if c.value is not None]
    assert sum(isinstance(c, (int, float)) for c in cells) > 300
    assert not [c for c in cells if isinstance(c, str) and re.fullmatch(r"-?\d*\.\d+", c)], "a number that is text"

    # 8. The thesis as a file, which opens with the same results in an app that has begun another.
    give("", thesis)
    button(named("احفظ الرسالة", "Save the thesis")).click()
    page.locator(".top-thesis").get_by_text(re.compile("محفوظة|Saved")).wait_for()
    assert "**ملف**" in guide or "**File**" in guide
    shell.file_menu(page, "new")
    page.locator('[data-menu="outputs"]').click()
    expect(entries).to_have_count(0)
    give(thesis, "")
    shell.file_menu(page, "open")
    page.locator('[data-menu="outputs"]').click()
    expect(entries).to_have_count(len(kept))
    assert entries.all_inner_texts() == kept

    # The other names that the page sends the person to.
    page.locator('[data-menu="checks"]', has_text=named("كيف تأكدنا من الأرقام", "How we checked the numbers")).click()
    page.get_by_role("heading", name=named("قارن مع SPSS الموجود عندك", "Compare with your own SPSS")).wait_for()


if __name__ == "__main__":
    sys.exit(main())
