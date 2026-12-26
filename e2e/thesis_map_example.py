#!/usr/bin/env python3
"""The thesis map with the ready example: one press, and the person goes the whole way without a file of their own.

The numbers of the results are compared with those that this script calculates itself from the made-up answers of the app. Needs R, Node,
Playwright and python-docx for Python, and a debug build of preview_bridge.
"""
import csv
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait
from thesis_map import SIZE
from thesis_map_promised import mean, pearson
from thesis_map_together import regression

BRIDGE, UI = 14797, 14798
WORDS = {
    "ar": {"open": "شاهدها بمثال جاهز", "own": "ابدأ برسالتي", "axes": ["سهولة الاستخدام", "التفاعل مع المعلم", "الرضا عن المنصة"]},
    "en": {"open": "See it with a ready example", "own": "Start with my own thesis", "axes": ["Ease of use", "Interaction with the teacher", "Satisfaction with the platform"]},
}


def scores(lang):
    """The three axes of the made-up answers. The fourth item is worded the other way round."""
    with open(ROOT / f"src-tauri/resources/sample/questionnaire_{lang}.csv", encoding="utf-8-sig") as f:
        rows = list(csv.reader(f))[1:]
    said = [[float(x) for x in r[3:16]] for r in rows]
    for r in said:
        r[3] = 6 - r[3]
    return [[mean(r[a:b]) for r in said] for a, b in ((0, 5), (5, 9), (9, 13))]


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
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang)
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("The thesis map with the ready example: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang):
    say = lambda ar, en: ar if lang == "ar" else en
    w = WORDS[lang]
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)

    def fits(name):
        """On a small window, with large text, and in the dark."""
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 100, "light"), (1024, 680, 130, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"example-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    # 1. One press, and the three cards are full.
    shell.go(page, "map")
    fits("1-offer")
    button(w["open"]).click()
    expect(page.locator(".tm-file .tm-ready")).to_have_count(3)
    expect(button(w["open"])).to_have_count(0)
    fits("2-files")
    button(say("ارسم الخريطة", "Draw the map")).click()
    page.locator(".tm-map").wait_for()
    fits("3-map")

    # 2. The map understood every hypothesis, and asks what only a person can know. The list of the plan waits for the answer.
    expect(page.locator(".tm-row:not(.tm-before)")).to_have_count(5)
    expect(page.locator(".tm-names")).to_have_count(0)
    for name in w["axes"]:
        expect(page.locator(".tm-before .tm-chips li", has_text=name)).to_have_count(1)
    waits = say("تحدده إجابتك", "Your answer to the question about")
    expect(page.locator(".tm-named")).to_contain_text(waits)
    approve = page.locator(".page-header .btn-primary")
    expect(approve).to_be_disabled()
    questions = page.locator(".tm-question")
    expect(questions).to_have_count(3)
    for i in range(3):
        questions.nth(i).locator("label").first.click()
    expect(page.locator(".tm-named")).not_to_contain_text(waits)
    approve.click()

    # 3. The numbers are those of this script, and the page says all the time that the answers are made up.
    results = page.locator(".tm-results button")
    expect(results).to_have_count(5, timeout=180000)
    ease, talk, liking = scores(lang)
    said = [re.sub(r"[\u200e\u200f\u2066-\u2069]", "", results.nth(i).inner_text()).replace("\u00a0", " ").replace("\u2212", "-") for i in range(5)]
    r = float(re.search(r"r\(118\)\s*=\s*(-?[\d.]+)", said[0])[1])
    assert abs(r - pearson(ease, talk)) < 0.00051, (r, pearson(ease, talk))
    for text, (b, t, spare) in zip(said[1:3], regression(liking, [ease, talk])):
        found = re.search(r"B\s*=\s*(-?[\d.]+),\s*t\((\d+)\)\s*=\s*(-?[\d.]+)", text)
        assert abs(float(found[1]) - b) < 0.00051 and int(found[2]) == spare and abs(float(found[3]) - t) < 0.00051, (text, b, t, spare)
    expect(page.locator(".tm-example")).to_be_visible()
    fits("4-results")

    # 4. The way to the own thesis asks before the example goes, and leaves nothing of it behind.
    button(w["own"]).click()
    page.get_by_role("dialog").wait_for()
    fits("5-leave")
    button(say("أكمل دون حفظ", "Go on without saving")).click()
    page.get_by_role("dialog").wait_for(state="hidden")
    shell.go(page, "outputs")
    expect(page.locator(".out-tools")).to_have_count(0)
    shell.go(page, "map")
    expect(page.locator(".tm-file.tm-empty")).to_have_count(3)
    expect(page.locator(".tm-example")).to_have_count(0)
    expect(button(w["open"])).to_be_visible()


if __name__ == "__main__":
    sys.exit(main())
