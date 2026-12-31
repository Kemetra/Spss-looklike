#!/usr/bin/env python3
"""What an answer rests on, in the panel of a hypothesis on the thesis map: five hypotheses of an invented study, in both languages.

It is closed until somebody opens it. Opening it calculates nothing and changes nothing that is saved: the kept work and the Word file of
the chapter are the same before and after. An analysis runs only after a yes, and whoever looked at a table comes back to
the same hypothesis. Needs R, Playwright for Python, and a debug build of preview_bridge.

  python e2e/question_tray.py        both languages
  python e2e/question_tray.py en     only this one
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import older_files
import question_study
import shell
from data_analysis import ROOT, SHOTS, wait
from two_languages import DRAWN

BRIDGE, UI = 16071, 16072
older_files.BRIDGE, older_files.UI = BRIDGE, UI
SAID = {
    "en": {
        "title": "What does this answer rest on?", "look": "to look at", "table": "Open the table", "again": "Calculate again", "word": "Save the chapter", "nothing": "Change nothing", "see": "See the analysis that it asks for",
        "people": "100 of the 120 rows of the file, those with every measurement", "same": "not separate confirmations", "stray": "answer another question", "old": "from before a change", "gone": "A linked result was deleted",
    },
    "ar": {
        "title": "على ماذا تقوم هذه الإجابة؟", "look": "للنظر", "table": "افتح الجدول", "again": "أعد الحساب", "word": "احفظ الفصل", "nothing": "لا تغيّر شيئًا", "see": "اعرض التحليل المطلوب",
        "people": "100 من 120، وهي التي فيها كل القياسات", "same": "فلا يؤكد بعضها بعضًا", "stray": "تجيب عن سؤال آخر", "old": "محسوبة قبل تغيير", "gone": "حُذفت نتيجة مرتبطة",
    },
}
# Where the sign of the difference is drawn: at the left of its first digit also after an Arabic word.
SIGN = """(word) => { const p = [...document.querySelectorAll('.qt-results p')].find((p) => p.textContent.startsWith(word)), n = p.querySelector('bdi').firstChild;
  const at = (i) => { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect().left; };
  const sign = n.data.search(/[-−]\\d/); return sign >= 0 && at(sign) < at(sign + 1); }"""


def words_of(file):
    with zipfile.ZipFile(file) as z:
        return z.read("word/document.xml")


def check(browser, language, work):
    s, w = SAID[language], question_study.WORDS[language]
    app = older_files.App(browser, work)
    page = app.page
    if language == "en":
        page.locator("[data-language-switch]").click()
    question_study.make(app, work, language)
    asked = []
    page.on("request", lambda r: r.url.endswith("/rpc") and asked.append(json.loads(r.post_data)["cmd"]))
    shell.go(page, "map")
    rows, tray = page.locator(".tm-results button"), page.locator(".tm-chapter .disclosure").first
    press = tray.locator(".disclosure-btn")
    rows.first.wait_for()

    def saved(name):
        file = work / name
        app.pick(save=file)
        page.locator(".page-header, header").get_by_role("button", name=s["word"]).first.click()
        for _ in range(100):
            if file.exists() and file.stat().st_size:
                break
            page.wait_for_timeout(100)
        page.wait_for_timeout(300)
        return words_of(file)

    def kept():
        page.wait_for_timeout(1500)
        return {k: v for k, v in app.ask("load_outputs_draft").items() if k != "savedAt"}

    # 1. Closed at first, with how much there is to look at. The rest of the panel is as it was.
    expect(press).to_have_attribute("aria-expanded", "false")
    expect(press).to_contain_text(s["title"])
    expect(press).to_contain_text(s["look"])
    expect(page.locator(".qt:visible")).to_have_count(0)
    page.screenshot(path=SHOTS / f"tray-{language}-0-closed.png")
    before, chapter = kept(), saved("before.docx")

    # 2. By keyboard. Every hypothesis is looked at, and nothing is asked of R.
    asked.clear()
    press.focus()
    page.keyboard.press("Enter")
    expect(press).to_have_attribute("aria-expanded", "true")
    for n, there in enumerate([(), (s["people"], s["same"]), (s["stray"],), (s["old"],), (s["gone"],)]):
        rows.nth(n).focus()
        page.keyboard.press("Enter")
        expect(rows.nth(n)).to_have_attribute("aria-pressed", "true")
        for text in there:
            expect(tray).to_contain_text(text)
        for other in {s["same"], s["stray"], s["old"], s["gone"]} - set(there):
            expect(tray).not_to_contain_text(other)
        assert not (wrong := [d for d in page.evaluate(DRAWN) if d[1] != d[2]]), f"{language}, hypothesis {n + 1}: drawn in the wrong order: {wrong}"
        if n == 1 and language == "ar":
            assert page.evaluate(SIGN, "الفرق"), f"{language}: the sign of the difference stands on the wrong side"
        page.screenshot(path=SHOTS / f"tray-{language}-{n + 1}.png", full_page=True)
    # The page asks by itself, now and then, whether something runs.
    ran = [c for c in asked if c not in ("get_active_run", "save_outputs_draft", "load_outputs_draft")]
    assert not ran, f"opening asked the app for {ran}"
    assert kept() == before, f"{language}: opening changed the kept work"
    assert saved("after.docx") == chapter, f"{language}: the Word file of the chapter changed"

    # 3. To a table and back: the same hypothesis, still open, with the keyboard on it.
    rows.nth(1).click()
    tray.get_by_role("button", name=re.compile("^" + s["table"])).first.click()
    page.locator(".out-acts").first.wait_for()
    shell.go(page, "map")
    expect(rows.nth(1)).to_have_attribute("aria-pressed", "true")
    expect(rows.nth(1)).to_be_focused()
    expect(press).to_have_attribute("aria-expanded", "true")

    # 4. The analysis that a hypothesis asks for is shown, and leaving that page runs nothing.
    asked.clear()
    rows.nth(2).click()
    tray.get_by_role("button", name=s["see"]).click()
    page.get_by_role("button", name=w["agree"]).wait_for()
    page.get_by_role("button", name=s["nothing"], exact=True).click()
    expect(rows.nth(2)).to_have_attribute("aria-pressed", "true")
    assert "run_data_analysis" not in asked, asked
    assert kept() == before, f"{language}: a look at an analysis changed the kept work"

    # 5. A narrow window, and one of 200% on a laptop: nothing is wider than it.
    for width, height in ((1024, 700), (640, 700), (400, 800)):
        page.set_viewport_size({"width": width, "height": height})
        rows.nth(1).click()
        page.wait_for_timeout(200)
        box, room = tray.bounding_box(), page.locator(".tm-chapter").bounding_box()
        assert box["x"] >= room["x"] - 1 and box["x"] + box["width"] <= room["x"] + room["width"] + 1, (width, box, room)
        assert page.evaluate("[...document.querySelectorAll('.qt, .qt *')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')"), f"{language}: cut at {width}"
        page.screenshot(path=SHOTS / f"tray-{language}-wide-{width}.png")
    page.set_viewport_size({"width": 1280, "height": 860})

    # 6. Another thesis begins with it closed, also a copy of this one with the same hypotheses.
    file = work / "copy.tsout"
    app.pick(save=file, open=file)
    shell.file_menu(page, "save-as")
    page.wait_for_timeout(1500)
    shell.file_menu(page, "open")
    page.wait_for_timeout(2500)
    shell.go(page, "map")
    expect(press).to_have_attribute("aria-expanded", "false")

    # 7. Closed by hand, it is gone, and coming back opens nothing.
    press.click()
    press.click()
    shell.go(page, "home")
    shell.go(page, "map")
    expect(press).to_have_attribute("aria-expanded", "false")
    app.close()


def main():
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for language in sys.argv[1:] or ["ar", "en"]:
                check(browser, language, Path(tempfile.mkdtemp()))
                print(f"{language}: five hypotheses, nothing ran and nothing changed", flush=True)
            browser.close()
    finally:
        for app in older_files.App.running:
            app.terminate()
        vite.terminate()


if __name__ == "__main__":
    main()
