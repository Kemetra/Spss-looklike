#!/usr/bin/env python3
"""The question of an analysis as a sentence: chosen with the mouse and with the keyboard alone, in both languages, with a
name of 80 letters, and with the same tables as the form.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import csv
import os
import random
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 15741, 15742
LONG = "إلى أي مدى تشعر أن “الدعم” الذي يقدمه لك المعلم كافٍ لإكمال المقرر في وقته المحدد؟"
WORDS = {
    "ar": {"outcome": "الرقم الذي نقارنه", "group": "المجموعات", "run": "شغّل التحليل", "details": "التفاصيل العلمية"},
    "en": {"outcome": "The number to compare", "group": "The groups", "run": "Run the analysis", "details": "Scientific details"},
}


def made_up(folder):
    path = Path(folder) / "made-up.csv"
    rng = random.Random(7)
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        out = csv.writer(f)
        out.writerow(["الرضا", "النوع", "المدينة", LONG])
        for i in range(90):
            sex = ["ذكر", "أنثى"][i % 2]
            out.writerow([round(rng.gauss(3 + 0.6 * (i % 2), 0.7), 1), sex, ["أسوان", "طنطا", "دمياط"][i % 3], rng.randint(1, 5)])
    return path


def main():
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    shots.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp())
    data = made_up(work)
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1024, "height": 700})
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            page.get_by_role("button", name="استخدم هذا الملف", exact=True).click()

            slot = lambda which: page.locator(f".qs-slot[data-slot={which}]")
            answer = page.locator(".an-answer section[aria-busy]")

            def take(which, name):
                # In a question that was just begun, the next empty place is open by itself.
                page.wait_for_timeout(150)
                if slot(which).get_attribute("aria-expanded") != "true":
                    slot(which).click()
                page.locator(".qs-list [role=option]").filter(has=page.get_by_text(name, exact=True)).click()
                expect(slot(which)).to_contain_text(name)

            def open_question():
                """The analysis as it opens for a person: with its choices folded."""
                shell.analyses(page)
                page.locator('.cat-entry[data-kind="compare_groups"]').click()
                page.locator(".question").wait_for()

            def ready(shot):
                expect(answer).to_have_attribute("aria-busy", "false", timeout=60000)
                assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), shot
                page.screenshot(path=shots / f"{shot}.png")

            def tables(words):
                page.locator(".an-answer").get_by_role("tab", name=words["details"], exact=True).click()
                found = page.locator(".details-body table").all_inner_texts()
                assert found
                return found

            for language in ("ar", "en"):
                words = WORDS[language]
                run = page.get_by_role("button", name=words["run"], exact=True)
                open_question()
                expect(page.locator(".pane-setup")).to_be_hidden()
                expect(run).to_have_count(1)
                if language == "ar":
                    expect(run).to_be_disabled()

                # 1. Both places in the sentence, the one question that decides the test, and the result.
                if language == "ar":
                    expect(slot("outcome")).to_have_attribute("aria-expanded", "true")
                take("outcome", "الرضا")
                if language == "ar":
                    expect(slot("group")).to_have_attribute("aria-expanded", "true")
                take("group", "النوع")
                expect(page.locator(".qs-list")).to_have_count(0)
                expect(page.locator(".before-dots .dots")).to_have_count(2)
                page.locator("input[name=da-paired]").first.check()
                page.screenshot(path=shots / f"1-{language}-before.png")
                run.click()
                ready(f"2-{language}-result")
                expect(page.locator(".claim-mark")).to_be_visible()
                sentence = tables(words)

                # 2. Another group in the sentence: the result follows, and the form says the same.
                take("group", "المدينة")
                # Other groups can be the same people, so that is asked again before anything is calculated.
                page.locator("input[name=da-paired]").first.check()
                expect(page.locator(".details-body")).to_contain_text("طنطا", timeout=60000)
                ready(f"3-{language}-other-group")
                shell.choices(page)
                expect(page.locator("#da-group option:checked")).to_have_text("المدينة")

                # 3. The form gives the same tables as the sentence did.
                page.locator("#da-group").select_option(label="النوع")
                page.locator("input[name=da-paired]").first.check()
                expect(slot("group")).to_contain_text("النوع")
                expect(page.locator(".details-body")).not_to_contain_text("طنطا", timeout=60000)
                ready(f"4-{language}-form")
                assert tables(words) == sentence
                page.locator(".question-choices").click()
                expect(page.locator(".pane-setup")).to_be_hidden()

                # 4. The keyboard alone, and a name of 80 letters.
                slot("outcome").focus()
                page.keyboard.press("Enter")
                page.keyboard.press("Escape")
                expect(slot("outcome")).to_be_focused()
                page.keyboard.press("Enter")
                for _ in range(8):
                    if page.locator(".qs-list [data-active]").inner_text().startswith(LONG[:20]):
                        break
                    page.keyboard.press("ArrowDown")
                page.keyboard.press("Enter")
                expect(slot("outcome")).to_be_focused()
                expect(slot("outcome")).to_contain_text(LONG)
                # What its numbers mean is asked once, among the choices, which open for it.
                if language == "ar":
                    expect(page.locator(".pane-setup")).to_be_visible()
                    page.locator(".da-role input").first.check()
                run.click()
                page.locator(".an-answer [role=tab]").first.wait_for()
                shell.answer(page)
                ready(f"5-{language}-long-name")
                # Each of the 90 people is one dot above the averages.
                expect(page.locator(".forest-dots circle")).to_have_count(90)

                # 5. The result alone, and back.
                shell.alone(page, *(("النتيجة فقط", "أظهر كل شيء") if language == "ar" else ("Result only", "Show everything")))
                expect(page.locator(".question")).to_be_visible()
                take("outcome", "الرضا")

                shell.analyses(page)
                page.locator('.cat-entry[data-kind="correlation"]').click()
                slot("chosen").click()
                boxes = page.locator(".qs-list input[type=checkbox]")
                # The name of a column chooses it as its box does.
                for i in (0, 1):
                    line = page.locator(".qs-list label[data-column]").nth(i).bounding_box()
                    page.mouse.click(line["x"] + line["width"] / 2, line["y"] + line["height"] / 2)
                    expect(boxes.nth(i)).to_be_checked()
                # The groups of the last question have no place in this one.
                expect(page.locator(".before-dots .dots")).to_have_count(2)
                page.screenshot(path=shots / f"6-{language}-several.png")
                page.keyboard.press("Escape")
                expect(page.locator(".qs-list")).to_have_count(0)
                expect(slot("chosen").locator("bdi")).to_have_count(2)
                shell.answer(page) if page.locator(".an-answer [role=tab]").count() else None
                if language == "ar":
                    page.locator("[data-language-switch]").first.click()
            assert not errors, errors
            print("ok: question sentence")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    main()
