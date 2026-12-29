#!/usr/bin/env python3
"""Must-haves, recipes, choice questions from their making to their analysis, and a model tested on published
studies. Both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import csv
import math
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14641, 14642
LIKED = {"300": 1.2, "500": 0.4, "700": -0.8, "أونلاين": 0.3, "في قاعة": 0.0, "أسبوع": 0.0, "شهر": 0.5, "ثلاثة شهور": 0.1}


def survey(folder, titles):
    """Answers of made-up people. Performance never gets high without training; projects succeed in two ways."""
    rnd = random.Random(11)
    path = Path(folder) / "إجابات.csv"
    with path.open("w", encoding="utf-8", newline="") as f:
        out = csv.writer(f)
        out.writerow(["الأداء", "التدريب", "الحماس", "الدعم", "النجاح", *titles])
        for _ in range(140):
            training = rnd.randint(5, 50)
            performance = rnd.randint(10, 40 + training)
            keen, support = rnd.randint(1, 50), rnd.randint(1, 50)
            works = max(min(training, support), min(keen, support)) > 27
            success = rnd.randint(60, 95) if works or rnd.random() < 0.08 else rnd.randint(10, 48)
            picks = []
            for title in titles:
                worth = {}
                for option in title.split(") ", 1)[1].split(" | "):
                    letter, text = option.split(": ", 1)
                    levels = [p.split(" = ")[1] for p in text.split("؛ ") if " = " in p]
                    worth[letter] = sum(LIKED[l] for l in levels) - math.log(-math.log(rnd.random()))
                picks.append(max(worth, key=worth.get))
            out.writerow([performance, training, keen, support, success, *picks])
    return path


def main():
    folder = tempfile.mkdtemp()
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(Path(folder) / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 1500}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            expect.set_options(timeout=20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            kind = lambda name: shell.choose(page, name)
            task = lambda name: page.locator("label", has_text=name).get_by_role("radio").check()
            result = page.get_by_role("region", name="النتيجة", exact=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def pick(*wanted):
                boxes = page.locator(".da-columns")
                names = boxes.locator("bdi").all_inner_texts()
                assert set(wanted) <= set(names), (wanted, names)
                for i, name in enumerate(names):
                    boxes.locator("input").nth(i).set_checked(name in wanted)

            def run(shot, *texts, press="شغّل التحليل", drawn=True):
                page.screenshot(path=SHOTS / f"{shot}-form.png", full_page=True)
                button(press).click()
                for text in texts:
                    expect(result).to_contain_text(text)
                assert not wide()
                inside = result.text_content()
                assert not [x for x in ("undefined", "NaN", "V1", "V2", "A1", "level", "must_", "recipe_", "joint_") if x in inside], inside
                result.screenshot(path=SHOTS / f"{shot}.png")
                # Published numbers have a page of their own, with everything in one view.
                if drawn and page.locator(".an-answer").count() == 0:
                    expect(result.locator("figure").first).to_be_visible()
                elif drawn:
                    shell.answer(page)
                    expect(result.locator("figure").first).to_be_visible()
                    result.screenshot(path=SHOTS / f"{shot}-summary.png")
                    shell.tables(page)

            # The questions are made first, kept, and still there after the app opens again.
            address = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            page.goto(address)
            page.locator(".nav-item", has_text="قبل التوزيع").click()
            page.get_by_role("tab", name="أسئلة الاختيار").click()
            expect(button("كوّن الأسئلة")).to_be_disabled()
            button("اكتب مثالًا").click()
            page.get_by_label("عدد الأسئلة لكل شخص").fill("2")
            expect(page.get_by_text("أسئلة على الأقل")).to_be_visible()
            page.get_by_label("عدد الأسئلة لكل شخص").fill("8")
            button("كوّن الأسئلة").click()
            made = page.get_by_role("region", name="أسئلتك", exact=True)
            expect(made).to_contain_text("شخصًا تقريبًا")
            titles = made.locator(".pl-titles span").all_inner_texts()
            assert len(titles) == 8, titles
            assert not wide()
            page.screenshot(path=SHOTS / "1-questions.png", full_page=True)
            page.wait_for_timeout(800)
            page.goto(address)
            page.locator(".nav-item", has_text="قبل التوزيع").click()
            page.get_by_role("tab", name="أسئلة الاختيار").click()
            assert made.locator(".pl-titles span").all_inner_texts() == titles
            button("كوّن أسئلة أخرى").click()
            # One of the eight can come out as before (about 1 in 30 times for the first), the whole list practically never.
            expect(made.locator(".pl-titles span")).not_to_have_text(titles)

            data = survey(folder, titles)
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            kind(KINDS["choices"])
            pick(*titles)
            run("2-choices", "«السعر» هو الأكثر تأثيرًا", "المستوى المفضل أكثر هو «300»", "لا شيء منها")

            kind(KINDS["must_have"])
            page.locator("#da-outcome").select_option(label="الأداء")
            pick("التدريب", "الحماس")
            run("3-must-have", "لم تظهر قيمة عالية في «الأداء» من غير قدر كافٍ من «التدريب»", "لا توجد أدلة كافية")

            kind(KINDS["recipes"])
            page.locator("#da-outcome").select_option(label="النجاح")
            pick("التدريب", "الحماس", "الدعم")
            for name, marks in {"النجاح": (20, 54.5, 90), "التدريب": (10, 27.5, 45), "الحماس": (5, 27.5, 45), "الدعم": (5, 27.5, 45)}.items():
                fields = page.locator("fieldset.da-question fieldset", has=page.locator("legend", has_text=re.compile(f"^{name}$"))).locator("input[type=number]")
                for i, mark in enumerate(marks):
                    fields.nth(i).fill(str(mark))
            run("4-recipes", "تؤدي إلى «النجاح»", "التدريب \u200f+\u200f الدعم", drawn=False)

            shell.analyses(page)
            button("حلّل بحثًا منشورًا").click()
            task("جرّب نموذجك على دراسات غيرك")
            expect(button("احسب")).to_be_disabled()
            button("اكتب مثالًا").click()
            back = page.get_by_role("group", name="ما الذي يؤدي إلى «السهولة»؟").get_by_label("الاستمرار")
            back.check()
            expect(page.get_by_text("الأسهم تدور في دائرة")).to_be_visible()
            back.uncheck()
            run("5-model", "الأسهم الواضحة", "الدراسات", press="احسب")

            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(page.get_by_text("Clear arrows:")).to_be_visible()
            assert not wide()
            page.screenshot(path=SHOTS / "6-english.png", full_page=True)
            page.locator(".nav-item", has_text="Output").click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            assert not errors, errors
        print("Must-haves, recipes, choices and a model on studies: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {"must_have": "الشرط اللازم", "recipes": "خلطات النجاح", "choices": "كيف يختار الناس؟"}
TITLES = ["What the result was never seen without", "Recipes for the result", "How people choose", "A model tested on published studies"]

if __name__ == "__main__":
    sys.exit(main())
