#!/usr/bin/env python3
"""The app reads the chapter that it wrote itself from the ready example: every number has its result, and one that was changed by hand is found.

The changed numbers stand in tables whose headings no list of statistics has: the shape of the answers, and a wide table whose
columns are numbered with a key under it. Needs R, Playwright and python-docx for Python, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14867, 14868


def main():
    work = Path(tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []
            for lang in ("ar", "en"):
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang, work)
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("The chapter of the app beside its own results: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, work):
    say = lambda ar, en: ar if lang == "ar" else en
    button = lambda ar, en: page.get_by_role("button", name=say(ar, en), exact=True)
    chapter = work / f"{lang}.docx"
    give = lambda open_, save: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(save), str(open_)])

    give("", chapter)
    page.locator('[data-menu="map"]').click()
    button("شاهدها بمثال جاهز", "See it with a ready example").click()
    button("ارسم الخريطة", "Draw the map").click()
    questions = page.locator(".tm-question")
    expect(questions).to_have_count(3)
    for i in range(3):
        questions.nth(i).locator("label").first.click()
    page.locator(".page-header .btn-primary").click()
    expect(page.locator(".tm-results button")).to_have_count(5, timeout=180000)
    button("احفظ الفصل في Word", "Save the chapter in Word").click()
    page.locator(".callout, [role=status]", has_text=chapter.name).first.wait_for()

    page.locator('[data-menu="writing"]').click()
    page.locator(".writing-group button", has_text=say("راجع أرقام رسالتي", "Check the numbers in my thesis")).click()
    give(chapter, "")
    button("افتح ملف Word", "Open the Word file").click()
    states = page.locator(".th-totals").first.locator("li")
    counts = lambda: [int(re.search(r"\d+", s)[0]) for s in states.all_inner_texts()]
    expect(states).to_have_count(4)
    differs, old, fits, unknown = counts()
    page.screenshot(path=SHOTS / f"own-chapter-{lang}.png", full_page=True)
    assert (differs, old, unknown) == (0, 0, 0) and fits > 550, (lang, counts())
    print(lang, "numbers that fit:", fits)

    doc = Document(chapter)
    tables = [t for t in doc.tables if t.rows[0].cells[1].text == "1" or re.search("الالتواء|Skewness", t.rows[0].cells[1].text)]
    assert len(tables) >= 2, len(tables)
    for table in tables:
        cell = next(c for c in table.rows[1].cells[1:] if re.fullmatch(r"\W*-?\d+\.\d{3}\W*", c.text))
        run = next(r for r in cell.paragraphs[0].runs if re.search(r"\d", r.text))
        run.text = re.sub(r"\d(?=\D*$)", lambda m: str((int(m[0]) + 5) % 10), re.sub(r"\.\d", ".6", run.text))
    doc.save(chapter)
    button("اقرأ الملف من جديد", "Read the file again").click()
    expect(states.first).to_contain_text(str(len(tables)))
    assert counts() == [len(tables), 0, fits - len(tables), 0], (lang, counts())
    page.screenshot(path=SHOTS / f"own-chapter-{lang}-changed.png", full_page=True)


if __name__ == "__main__":
    main()
