#!/usr/bin/env python3
"""Who is missing from the data: from two measurements to those who left, then how many were asked, late answers, the population, and what if the missing results were others.

The expected numbers are calculated here, from the made-up answers, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import os
import random
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15781, 15782
PEOPLE = 90
CITIES = ["المنصورة", "طنطا", "دمياط"]


def code(n):
    """Not the number of the row."""
    return f"K{200 + n * 41 % 103}"


def city(n):
    return CITIES[0 if n % 10 < 5 else 1 if n % 10 < 8 else 2]


RND = random.Random(12)
AGE, TRUST, SKILL, CHANGE = ([RND.randint(*ends) for _ in range(PEOPLE)] for ends in ((20, 59), (1, 5), (30, 89), (-4, 11)))


def left(n):
    """Mostly people with little trust did not come back."""
    return TRUST[n] <= 2 and n % 4 != 0


def day(n):
    """The day of March on which somebody answered. Some come after the 12th, so nobody takes it for a month."""
    return 1 + n * 7 % 15


def write(path, head, rows):
    book = openpyxl.Workbook()
    for r in (head, *rows):
        book.active.append(r)
    book.save(path)


def welch(a, b):
    """How far apart two averages are, in standard errors."""
    return (statistics.mean(a) - statistics.mean(b)) / (statistics.variance(a) / len(a) + statistics.variance(b) / len(b)) ** 0.5


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    before, after, both = work / "قبل التدريب.xlsx", work / "بعد التدريب.xlsx", work / "التدريب.xlsx"
    sent = work / "sent.xlsx"
    head = ["الكود", "المدينة", "العمر", "الثقة", "الأداء"]
    write(before, head, [[code(n), city(n), AGE[n], TRUST[n], SKILL[n]] for n in range(PEOPLE)])
    write(after, head, [[code(n), city(n), AGE[n], max(1, TRUST[n] - n % 2), SKILL[n] + CHANGE[n] + 2 * TRUST[n]] for n in range(PEOPLE - 1, -1, -1) if not left(n)])
    write(sent, ["Sent", "Trust"], [[f"{day(n):02}/03/2026", TRUST[n]] for n in range(PEOPLE)])
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860}, device_scale_factor=2 if os.environ.get("SHOTS") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            drop = lambda file: page.evaluate("(f) => window.dropped('drop', [f])", str(file))
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            result = page.locator("section[aria-label='النتيجة'], section[aria-label='Result']")
            form = page.locator(".an-form")
            said = lambda: clean(page.locator(".an-answer").inner_text())
            wide = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            box = lambda group, name: page.get_by_role("group", name=group).get_by_role("checkbox", name=name, exact=False)
            line = lambda name: form.locator(".share-line", has_text=name).locator("input")

            def settled(*words):
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                expect(page.get_by_role("alert")).to_have_count(0)
                for w in words:
                    expect(result).to_contain_text(w)
                assert not wide()

            def shot(name, what=None):
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 3600})
                (what or result).screenshot(path=SHOTS / f"{name}.png")
                page.set_viewport_size(size)

            # 1. Two measurements. The page says what leaving people out can hide, and keeps them when asked.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            drop(before)
            button("استخدم هذا الملف").click()
            page.locator(".topbar .top-menu").wait_for()
            page.wait_for_timeout(500)
            shell.go(page, shell.DATA)
            drop(after)
            page.locator(".newer-file").get_by_role("button", name="نفس الأشخاص في قياس آخر").click()
            panel = page.locator(".ms-panel")
            gone = [n for n in range(PEOPLE) if left(n)]
            stayed = [n for n in range(PEOPLE) if not left(n)]
            expect(panel).to_contain_text(f"في كل القياسات: {len(stayed)}")
            apart = panel.locator(".ms-apart")
            if apart.get_attribute("open") is None:
                apart.locator("summary").click()
            expect(apart).to_contain_text("قد يختلفون عمن بقوا")
            apart.get_by_label("أبقِهم في الملف الجديد").check()
            expect(apart).to_contain_text("أن يقارن من تركوا الدراسة بمن بقوا")
            panel.get_by_label("نعم، هذا العمود يعني نفس الشخص").check()
            page.evaluate("(save) => Object.assign(window.pick, { save })", str(both))
            button("احفظ الملف الجديد وافتحه").click()
            notice = page.locator(".thesis-notice")
            expect(notice).to_contain_text("القياسات بجانب بعضها")
            shot("1-notice", page.locator(".work-area"))

            # 2. One button leads from there to the comparison, with everything chosen.
            notice.get_by_role("button", name="قارن من تركوا الدراسة بمن بقوا").click()
            for name in ("الثقة (بعد)", "الأداء (بعد)"):
                expect(box("ما الذي تركه الغائبون فارغًا؟", name)).to_be_checked()
            # Five answers can be codes, and only the person knows. The page asks it before it calculates.
            form.get_by_role("radio", name="مقدار أو درجة").first.check()
            button("شغّل التحليل").click()
            settled()
            words = said()
            low, high = ([TRUST[n] for n in side] for side in (gone, stayed))
            for number in (f"{len(gone)} ({100 * len(gone) / PEOPLE:.1f}%)", f"{statistics.mean(low):.3f}", f"{statistics.mean(high):.3f}", f"{statistics.mean(low) - statistics.mean(high):.3f}"):
                assert number in words, f"{number}\n{words}"
            assert "لا يمكن الحكم" in words, words
            shot("2-left", page.locator(".work-area"))
            shell.tables(page)
            assert f"{welch(low, high):.3f}" in clean(result.inner_text()), welch(low, high)
            shot("2-tables")

            # 3. How many were asked. More answers than forms is refused by the page, before anything is calculated.
            form.get_by_role("radio", name="عدد من وصلهم الاستبيان").check()
            form.get_by_label("كم عدد من وصلهم الاستبيان؟").fill("250")
            box("كم وصل إلى كل مجموعة؟", "المدينة").check()
            for name, n in zip(CITIES, (120, 20, 60)):
                line(name).fill(str(n))
            expect(form).to_contain_text(f"عدد من أجابوا أكبر من العدد الذي كتبته هنا: {CITIES[1]}")
            shot("3-form", form)
            line(CITIES[1]).fill("40")
            line("مجموعات لا يوجد منها أحد").fill("30")
            expect(form).to_contain_text("المجموع: 250")
            page.wait_for_timeout(700)
            if button("شغّل التحليل").count() and button("شغّل التحليل").is_enabled():
                button("شغّل التحليل").click()
            settled("نسبة الاستجابة")
            shell.answer(page)
            words = said()
            assert f"{100 * PEOPLE / 250:.1f}%" in words, words
            assert "30 (12.0%)" in words and "لا يمكن الحكم" in words, words
            shot("3-asked", page.locator(".work-area"))

            # 4. English in a small window: late answers without a time, then the population.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            shell.pick(page, "who_missing")
            form.get_by_role("radio", name=re.compile("late", re.I)).check()
            box("What to compare them on", "العمر").check()
            button("Run the analysis").click()
            settled("only a hint")
            shot("4-late", page.locator(".work-area"))
            form.get_by_role("radio", name=re.compile("population", re.I)).check()
            boxes = form.locator(".share-line input")
            if boxes.count() == 0:
                form.get_by_role("checkbox", name="المدينة").check()
            for name, share in zip(CITIES, (40, 40, 10)):
                line(name).fill(str(share))
            expect(form.get_by_text("should be 100%", exact=False)).to_be_visible()
            line("Groups that nobody").fill("10")
            page.wait_for_timeout(700)
            if button("Run the analysis").count() and button("Run the analysis").is_enabled():
                button("Run the analysis").click()
            settled("How many people were asked and did not answer is not known here")
            shot("5-population", page.locator(".work-area"))

            # 5. Filling the gaps goes on to the question what if the missing results were others.
            shell.pick(page, "missing_answers")
            page.locator("#da-outcome").select_option(label="الأداء (بعد)")
            for name in ("الثقة (قبل)", "العمر"):
                form.get_by_role("checkbox", name=name, exact=False).first.check()
            button("Run the analysis").click()
            settled("What if they had answered differently?", "cannot be judged from the file")
            shot("6-what-if", page.locator(".work-area"))
            shell.tables(page)
            settled("From where the conclusion would change")
            shot("6-tables")

            # 6. Written days. Late begins after the moment by which half of the people had answered, or at a day.
            shell.go(page, shell.DATA)
            drop(sent)
            button("Use this file").click()
            page.wait_for_timeout(500)
            shell.pick(page, "who_missing")
            form.get_by_role("radio", name=re.compile("late", re.I)).check()
            page.locator("#da-group").select_option(label="Sent")
            box("What to compare them on", "Trust").check()
            form.get_by_role("radio", name="An amount or score").first.check()
            button("Run the analysis").click()
            settled("by which at least half of them had answered")
            form.get_by_label("Late begins at").fill("2026-03-09")
            page.wait_for_timeout(700)
            if button("Run the analysis").count() and button("Run the analysis").is_enabled():
                button("Run the analysis").click()
            settled("Late means from 2026-03-09 on")
            late = sum(day(n) >= 9 for n in range(PEOPLE))
            shell.answer(page)
            assert f"{late} people ({100 * late / PEOPLE:.1f}%) answered late" in said(), said()
            shot("7-days", page.locator(".work-area"))
            assert not errors, errors
        print("ok: who is missing", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
