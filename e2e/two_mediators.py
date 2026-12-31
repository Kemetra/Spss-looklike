#!/usr/bin/env python3
"""Two mediators that stand side by side: the model without a link between them offers it, with it the numbers are those of lavaan, and the
drawing, the words, the saved Word file and both languages have it. All answers are made up.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 16031, 16032
clean = lambda s: re.sub(r"\s+", " ", re.sub("[\u200e\u200f\u2066-\u2069\u061c]", "", s)).strip()
AXES = {"Support": "x", "Trust": "m", "Skill": "n", "Results": "y"}
ARROWS = [("Support", "Trust"), ("Support", "Skill"), ("Trust", "Results"), ("Skill", "Results")]


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1366, "height": 900}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            result = page.locator(".an-answer section[aria-busy]")
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png")
            fits = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth <= document.querySelector('.work-area').clientWidth")

            def calculate():
                page.get_by_role("button", name="شغّل التحليل", exact=True).click()
                page.wait_for_timeout(500)
                expect(result).to_have_attribute("aria-busy", "false", timeout=120000)

            def rows(title):
                """The rows of the table under a title, each as its cells."""
                table = result.locator("h3, h4", has_text=title).first.locator("xpath=following::table[1]")
                return [[clean(c) for c in r.locator("th, td").all_inner_texts()] for r in table.locator("tbody tr").all()]

            page.evaluate("(p) => Object.assign(window.pick, p)", {"open": str(ROOT / "src-tauri/crates/core/tests/data/two_mediators.csv")})
            page.locator(".nav-item", has_text="التحليل").click()
            page.keyboard.press("Control+o")
            page.get_by_role("button", name="استخدم هذا الملف", exact=True).click()
            shell.pick(page, "sem")
            for n, (name, letter) in enumerate(AXES.items(), 1):
                if page.locator(".da-construct").count() < n:
                    page.get_by_role("button", name="أضف محورًا", exact=True).click()
                page.get_by_role("textbox", name=f"اسم المحور {n}").fill(name)
                page.get_by_role("textbox", name=f"اسم المحور {n}").press("Enter")
                axis = page.locator(".da-construct").nth(n - 1)
                if not axis.locator("details").evaluate("d => d.open"):
                    axis.locator("summary").click()
                for column in [f"{a}{i}" for a in "xmny" for i in (1, 2, 3)]:
                    box = axis.get_by_role("checkbox", name=column, exact=True)
                    if column[0] == letter or box.count():
                        box.set_checked(column[0] == letter)
            for a, b in ARROWS:
                page.get_by_role("group", name=f"يؤدي إلى «{b}»").get_by_role("checkbox", name=a).check()

            # 1. Without the link: the model fits badly, and the link stands among what could be added.
            calculate()
            shell.tables(page)
            offered = rows("الأجزاء غير المفسَّرة في محورين (مؤشرات التعديل)")
            assert len(offered) == 1 and "Trust" in offered[0][0] and "Skill" in offered[0][0], offered
            assert "43.224" in offered[0], offered
            result.locator("h3, h4", has_text="الأجزاء غير المفسَّرة في محورين (مؤشرات التعديل)").first.scroll_into_view_if_needed()
            shot("1-offered")
            apart = clean(result.inner_text())
            assert "74.5" in apart, apart[:3000]

            # 2. Only the pair that no arrow connects can be ticked.
            beside = page.locator("details", has_text="محوران متجاوران").last
            beside.locator("summary").click()
            expect(beside.get_by_role("checkbox")).to_have_count(1)
            beside.get_by_role("checkbox", name=re.compile("Trust.*Skill")).check()
            beside.scroll_into_view_if_needed()
            shot("2-form")
            calculate()
            words = clean(result.inner_text())
            assert "30.59" in words and "74.5" not in words, words[:800]
            assert any("0.473" in r or ".473" in r for r in rows("تغاير البواقي")), rows("تغاير البواقي")
            assert "لا تفسّره" not in words
            shell.answer(page)
            shot("3-drawing-ar")
            assert "يسمح النموذج بارتباط ما لم تفسّره الأسهم" in clean(result.inner_text())
            assert fits()

            # 3. An arrow between the two takes their place away, and so the link goes with it.
            into = page.get_by_role("group", name="يؤدي إلى «Skill»").get_by_role("checkbox", name="Trust")
            into.check()
            expect(page.locator("details", has_text="محوران متجاوران")).to_have_count(0)
            into.uncheck()

            # 4. English, the output page and the Word file.
            page.locator("[data-language-switch]").click()
            shell.go(page, shell.OUTPUT)
            page.locator(".sidepanel .outline-item:not(.out-table)").last.click()
            area = page.locator(".work-area")
            expect(area).to_contain_text("The model lets what the arrows leave unexplained in")
            expect(area).to_contain_text("Covariances of the residuals".lower())
            page.locator(".work-area .path-diagram, .work-area .xp-axis").first.scroll_into_view_if_needed()
            shot("4-output-en")
            assert fits()
            to = SHOTS / "two-mediators.docx"
            page.evaluate("(p) => Object.assign(window.pick, { save: p })", str(to))
            shell.export_one(page, "Word")
            for _ in range(100):
                if to.exists() and to.stat().st_size > 0:
                    break
                page.wait_for_timeout(200)
            with zipfile.ZipFile(to) as word:
                body = clean(re.sub("<[^>]+>", " ", word.read("word/document.xml").decode()))
            assert "leave unexplained in" in body and "30.59" in body, body[:600]
            assert not errors, errors
            browser.close()
        print("Two mediators side by side: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
