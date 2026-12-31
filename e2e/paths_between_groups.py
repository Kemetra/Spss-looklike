#!/usr/bin/env python3
"""Whether a relationship of the covariance model differs between groups: the choice under the arrows, the numbers of lavaan, the words
before the tests, answers as an order (where the choice is closed), the saved Word file and both languages. All answers are made up.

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
BRIDGE, UI, FRESH = 16051, 16052, 16053
clean = lambda s: re.sub(r"\s+", " ", re.sub("[\u200e\u200f\u2066-\u2069\u061c]", "", s)).strip()
ANSWERS = ROOT / "src-tauri/crates/core/tests/data/two_places.csv"
AXES = {"Support": "x", "Trust": "m", "Results": "y"}
ARROWS = [("Support", "Trust"), ("Trust", "Results"), ("Support", "Results")]


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    fresh = {**env, "THESIS_STUDIO_BRIDGE_PORT": str(FRESH), "THESIS_STUDIO_DB_PATH": str(work / "fresh.sqlite")}
    started = [
        *(subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=e, stderr=subprocess.DEVNULL) for e in (env, fresh)),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{FRESH}/health")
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

            def build(file):
                page.evaluate("(p) => Object.assign(window.pick, p)", {"open": str(file)})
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
                    for column in [f"{a}{i}" for a in "xmy" for i in (1, 2, 3)]:
                        box = axis.get_by_role("checkbox", name=column, exact=True)
                        if column[0] == letter or box.count():
                            box.set_checked(column[0] == letter)
                for a, b in ARROWS:
                    page.get_by_role("group", name=f"يؤدي إلى «{b}»").get_by_role("checkbox", name=a).check()

            build(ANSWERS)

            # 1. As before: one model of everybody.
            calculate()
            shell.tables(page)
            words = clean(result.inner_text())
            assert "هل تختلف كل علاقة بين المجموعات؟" not in words, words[:800]

            # 2. The choice under the arrows, and the numbers of lavaan.
            groups = page.get_by_label(re.compile("^هل تختلف العلاقات بين المجموعات؟"))
            groups.select_option(label="place")
            groups.scroll_into_view_if_needed()
            shot("1-form")
            calculate()
            shell.tables(page)
            words = clean(result.inner_text())
            for said in ("هل تختلف كل علاقة بين المجموعات؟", "47.202", "30.484", "0.077", "0.708", "City", "Village"):
                assert said in words, (said, words[:4000])
            result.get_by_text("هل تختلف كل علاقة بين المجموعات؟").first.scroll_into_view_if_needed()
            shot("2-tables-ar")
            shell.answer(page)
            words = clean(result.inner_text())
            for said in ("علاقة تختلف بين المجموعات", "ارتباط الفقرات بمحاورها متشابه في المجموعات", "عدد من ليس لهم إجابة في «place»: 5"):
                assert said in words, (said, words[:4000])
            result.get_by_text("علاقة تختلف بين المجموعات").first.scroll_into_view_if_needed()
            shot("3-answer-ar")
            assert fits()

            # 3. Answers as an order, and keeping everybody, cannot go with groups: the choice is closed, and the form says why.
            settings = page.locator("details", has=page.locator("[name=da-everyone]")).last
            if not settings.evaluate("d => d.open"):
                settings.locator("summary").first.click()
            settings.locator("[name=da-answers]").last.check()
            expect(groups).to_be_disabled()
            expect(page.locator(".work-area")).to_contain_text("لا يمكن في هذه النسخة مقارنة المجموعات عند أخذ الإجابات كترتيب")
            groups.scroll_into_view_if_needed()
            shot("4-ordered")
            settings.locator("[name=da-answers]").first.check()
            settings.get_by_role("radio", name=re.compile("^أبقِ كل من أجاب عن فقرة واحدة")).check()
            expect(groups).to_be_disabled()
            settings.locator("[name=da-everyone]").first.check()
            expect(groups).to_be_enabled()
            assert groups.evaluate("s => s.selectedOptions[0].textContent") == "place"

            # 4. Three groups, English, the output page and the Word file.
            page.locator("[data-language-switch]").click()
            page.get_by_label(re.compile("^Do the relationships differ between groups")).select_option(label="year")
            page.get_by_role("button", name="Run the analysis", exact=True).click()
            page.wait_for_timeout(500)
            expect(result).to_have_attribute("aria-busy", "false", timeout=120000)
            shell.go(page, shell.OUTPUT)
            page.locator(".sidepanel .outline-item:not(.out-table)").last.click()
            expect(page.locator(".work-area")).to_contain_text("There is no sufficient evidence that any relationship differs between the groups. This does not prove that they are the same.")
            shot("5-output-en")
            assert fits()
            to = SHOTS / "paths-between-groups.docx"
            page.evaluate("(p) => Object.assign(window.pick, { save: p })", str(to))
            shell.export_one(page, "Word")
            for _ in range(100):
                if to.exists() and to.stat().st_size > 0:
                    break
                page.wait_for_timeout(200)
            with zipfile.ZipFile(to) as word:
                body = clean(re.sub("<[^>]+>", " ", word.read("word/document.xml").decode()))
            for said in ("Does each relationship differ between the groups?", "equal loadings", "1.840"):
                assert said in body, (said, body[:600])

            # 5. One item runs the other way in one group: the page names both, and no test is shown.
            turned = work / "turned.csv"
            head, *rows = [line.split(",") for line in ANSWERS.read_text().splitlines()]
            for row in rows:
                if row[head.index("place")] == "City" and row[head.index("m2")]:
                    row[head.index("m2")] = str(6 - float(row[head.index("m2")]))
            turned.write_text("\n".join(",".join(row) for row in [head, *rows]) + "\n")
            # An app with an empty store, so that nothing of the study before it is left.
            page = browser.new_page(viewport={"width": 1366, "height": 900}, device_scale_factor=2)
            page.set_default_timeout(20000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(f"({WINDOW})(['http://127.0.0.1:{FRESH}'])")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{FRESH}")
            result = page.locator(".an-answer section[aria-busy]")
            if page.locator("html").get_attribute("lang") != "ar":
                page.locator("[data-language-switch]").click()
            build(turned)
            page.get_by_label(re.compile("^هل تختلف العلاقات بين المجموعات؟")).select_option(label="place")
            calculate()
            for language, sentence, named in (("ar", "لم تتم مقارنة العلاقات بين المجموعات", "«m2» (محور «Trust») في «City»"), ("en", "The relationships were not compared between the groups", "“m2” (axis “Trust”) in “City”")):
                shell.answer(page)
                words = clean(result.inner_text())
                assert sentence in words and named in words, words[:4000]
                result.get_by_text(sentence).first.scroll_into_view_if_needed()
                shot(f"6-turned-{language}")
                assert fits()
                shell.tables(page)
                words = clean(result.inner_text())
                assert "هل تختلف كل علاقة بين المجموعات؟" not in words and "Does each relationship differ" not in words, words[:4000]
                if language == "ar":
                    page.locator("[data-language-switch]").click()
            assert not errors, errors
            browser.close()
        print("Paths between groups: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
