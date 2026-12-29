#!/usr/bin/env python3
"""A model of axes whose solution is impossible, beside a sound one and a method that the app lacks, in both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge. All answers are made up.
"""
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from older_files import WINDOW

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15951, 15952
MARKS = re.compile("[\u200e\u200f\u2066-\u2069\u061c]")
ADVICE = {
    "ar": ("لا تعتمد على هذه النتيجة بعد", "لا تعتمد على هذه النتيجة كدليل", "أضف فقرات إلى المحور", "القرار لك، واذكر في الرسالة ما تغيّر ولماذا"),
    "en": ("Do not rely on this solution yet", "Do not rely on this as a finding", "give an axis more items", "The choice is yours, and the thesis should say what was changed and why"),
}


def answers(place):
    """Six columns make two sound axes. In the other three, the first goes with both others, which hardly go with each other: no axis can do that."""
    chance = random.Random(7)
    lines = ["s1,s2,s3,t1,t2,t3,u1,u2,u3"]
    for _ in range(240):
        g = lambda: chance.gauss(0, 1)
        first, shared = g(), g()
        second = 0.5 * first + 0.85 * g()
        sound = [0.8 * first + 0.6 * g() for _ in range(3)] + [0.8 * second + 0.6 * g() for _ in range(3)]
        apart = 0.6 * g()
        odd = [shared + 0.1 * g(), 0.75 * shared + apart + 0.2 * g(), 0.75 * shared - apart + 0.2 * g()]
        lines.append(",".join(f"{3 + x:.2f}" for x in sound + odd))
    place.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    work = Path(tempfile.mkdtemp())
    answers(work / "answers.csv")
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
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            result = page.locator(".an-answer section[aria-busy]")

            def said():
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                return MARKS.sub("", result.inner_text())

            def model(axes):
                """Two axes with three columns each, and an arrow from the first to the second."""
                shell.pick(page, "sem")
                for n, (name, columns) in enumerate(axes.items(), 1):
                    if page.locator(".da-construct").count() < n:
                        page.get_by_role("button", name="أضف محورًا", exact=True).click()
                    page.get_by_role("textbox", name=f"اسم المحور {n}").fill(name)
                    page.get_by_role("textbox", name=f"اسم المحور {n}").press("Enter")
                    axis = page.locator(".da-construct").nth(n - 1)
                    if not axis.locator("details").evaluate("d => d.open"):
                        axis.locator("summary").click()
                    # A column of one axis is not offered to the other.
                    for column in ("s1", "s2", "s3", "t1", "t2", "t3", "u1", "u2", "u3"):
                        box = axis.get_by_role("checkbox", name=column, exact=True)
                        if column in columns or box.count():
                            box.set_checked(column in columns)
                first, second = axes
                page.get_by_role("group", name=f"يؤدي إلى «{second}»").get_by_role("checkbox", name=first).check()
                page.get_by_role("button", name="شغّل التحليل", exact=True).click()

            page.locator(".nav-item", has_text="التحليل").click()
            page.evaluate("(p) => Object.assign(window.pick, p)", {"open": str(work / "answers.csv")})
            page.keyboard.press("Control+o")
            page.get_by_role("button", name="استخدم هذا الملف", exact=True).click()

            # 1. The sound model says nothing of a solution that cannot be.
            model({"Sound": ["s1", "s2", "s3"], "Other": ["t1", "t2", "t3"]})
            sound = said()
            assert "النموذج" in sound and not any(words in sound for words in ADVICE["ar"][:2]), sound

            # 2. The impossible one says so with its own evidence, what can be done, and who decides; then the same in English.
            model({"Odd": ["u1", "u2", "u3"], "Other": ["t1", "t2", "t3"]})
            for locale in ("ar", "en"):
                expect(result).to_contain_text(ADVICE[locale][1], timeout=60000)
                words = said()
                assert all(w in words for w in ADVICE[locale]) and "u1" in words, words
                assert words.index(ADVICE[locale][0]) < words.index(ADVICE[locale][1]), "the reason comes first"
                page.screenshot(path=SHOTS / f"failed-{locale}.png")
                assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

                # 3. A method that the app lacks is named with its reason, and nothing is calculated in its place.
                shell.analyses(page)
                page.locator(".cat input").first.fill("quantile regression" if locale == "en" else "الانحدار المئيني")
                lacks = page.get_by_role("note")
                expect(lacks.get_by_role("listitem")).to_have_count(1)
                expect(lacks.get_by_role("button")).to_have_count(0)
                page.screenshot(path=SHOTS / f"not-here-{locale}.png")
                page.locator(".cat input").first.fill("")
                if locale == "ar":
                    page.locator("[data-language-switch]").click()
                    shell.go(page, shell.OUTPUT)
                    page.locator(".sidepanel .outline-item:not(.out-table)").last.click()
                    result = page.locator(".work-area")
                    said = lambda: MARKS.sub("", result.inner_text())

            # 4. A thesis with the tables of the impossible model: the numbers are right, and the check says once what they are worth.
            shell.go(page, shell.OUTPUT)
            page.locator(".sidepanel .outline-item:not(.out-table)").last.click()
            expect(result).to_contain_text(ADVICE["en"][1])
            doc = Document()
            doc.add_heading("Chapter 4: Results", 1)
            tables = page.evaluate("[...document.querySelectorAll('.work-area table')].filter((t) => t.offsetParent).map((t) => [...t.rows].map((r) => [...r.cells].map((c) => c.innerText)))")
            for n, rows in enumerate(tables, 1):
                doc.add_paragraph(f"Table {n}")
                table = doc.add_table(len(rows), max(map(len, rows)))
                for r, row in enumerate(rows):
                    for c, text in enumerate(row):
                        table.cell(r, c).text = MARKS.sub("", text)
            beta = next(row[5] for rows in tables for row in rows if "→" in row[0] and len(row) > 5)
            doc.add_paragraph(f"Odd had a direct effect on Other (β = {MARKS.sub('', beta)}). The first model gave an improper solution and was dropped.")
            doc.save(work / "thesis.docx")
            page.evaluate("(p) => Object.assign(window.pick, p)", {"open": str(work / "thesis.docx")})
            shell.thesis(page, "Check the numbers in my thesis")
            page.get_by_role("button", name=re.compile("^Open the Word file")).click()
            told = page.locator(".th-page > .callout-warn", has_text="These tables hold right numbers of a result that is no evidence")
            expect(told).to_have_count(1)
            # A sentence that seems to say it stands there to be looked at: this one is about another model.
            expect(page.locator(".callout-info", has_text="The first model gave an improper solution")).to_contain_text("not about an earlier model")
            told.scroll_into_view_if_needed()
            page.screenshot(path=SHOTS / "failed-tables.png")

            # 5. The viva room says it too: a critical defect with its cause, and the numbers of that model alone are no evidence.
            shell.go(page, shell.OUTPUT)
            shell.thesis(page, "Prepare for the viva")
            card = page.locator("article")
            for locale, (ask, defect, nothing, numbers, show, save, sheet) in {
                "en": ("came to an impossible solution", "Critical defect", "These numbers are no evidence", "The numbers in the result", "Show the numbers and what to cover", "Save in Word", "viva-en.docx"),
                "ar": ("انتهى إلى حل مستحيل", "خلل جوهري", "هذه الأرقام ليست دليلًا", "الأرقام في النتيجة", "اعرض الأرقام وما ينبغي ذكره", "احفظها في Word", "viva-ar.docx"),
            }.items():
                if locale == "ar":
                    page.locator("[data-language-switch]").click()
                pick = page.locator(".pick li", has_text=ask)
                expect(pick).to_have_count(1)
                expect(pick).to_contain_text(defect)
                expect(page.locator(".pick li", has_text=defect)).to_have_count(1)
                pick.get_by_role("button").click()
                expect(card).to_contain_text(defect)
                page.get_by_role("button", name=show, exact=True).click()
                expect(card).to_contain_text(numbers)
                assert ADVICE[locale][0] in card.inner_text()
                # The same question holds two results elsewhere: only the one that failed is marked.
                expect(card.locator(".vv-doubt")).to_have_count(1)
                expect(card.locator(".vv-doubt")).to_contain_text(nothing)
                expect(card.locator(".vv-source .link")).to_have_count(1)
                page.screenshot(path=SHOTS / f"failed-viva-{locale}.png")
                page.locator(".pick li", has_text="مطابقة نموذجك" if locale == "ar" else "How well does your model fit").get_by_role("button").click()
                page.get_by_role("button", name=show, exact=True).click()
                expect(card.locator(".vv-source")).to_have_count(2)
                expect(card.locator(".vv-doubt")).to_have_count(1)
                page.screenshot(path=SHOTS / f"failed-viva-fit-{locale}.png")
                assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
                page.evaluate("(p) => Object.assign(window.pick, p)", {"save": str(SHOTS / sheet)})
                page.get_by_role("button", name=save, exact=True).click()
                expect(page.get_by_text(sheet)).to_be_visible(timeout=30000)
                written = [MARKS.sub("", x.text) for x in Document(SHOTS / sheet).paragraphs]
                assert any(t.startswith(f"{defect}: 1") for t in written[:4]), written[:4]
                assert any(t.startswith(nothing) for t in written)
            assert not errors, errors
            browser.close()
        print("A model that failed: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
