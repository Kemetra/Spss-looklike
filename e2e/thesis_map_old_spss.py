#!/usr/bin/env python3
"""The thesis map on SPSS files from earlier studies: it takes the scores that they hold, and asks where a file is wrong.

The expected numbers are calculated here, from the answers, without the app or R.
Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plans and the answers are invented.
"""
import os
import re
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait
from old_spss import english_file, old_file, welch

BRIDGE, UI = 14787, 14788
PLANS = {
    "ar": ("فرضيات البحث", ["توجد فروق في الولاء بين الذكور والإناث", "توجد علاقة بين الرضا الوظيفي والولاء"]),
    "en": ("Research hypotheses", ["Job satisfaction is related to loyalty"]),
}


def write_plan(path, heading, hypotheses):
    doc = Document()
    doc.add_heading(heading, 1)
    for h in hypotheses:
        doc.add_paragraph(h + ".", style="List Number")
    doc.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    files = {"ar": work / "دراسة قديمة.sav", "en": work / "Staff survey.sav"}
    kept = {"ar": old_file(files["ar"]), "en": english_file(files["en"])}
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
                plan = work / f"{lang}-plan.docx"
                write_plan(plan, *PLANS[lang])
                (arabic if lang == "ar" else english)(page, plan, files[lang], kept[lang])
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("Thesis map on older SPSS files: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


class Map:
    def __init__(self, page, name):
        self.page, self.name = page, name
        self.board = page.locator(".work-area")

    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def shot(self, name):
        area = "document.querySelector('.work-area')"
        assert not self.page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), name
        self.page.screenshot(path=SHOTS / f"old-{self.name}-{name}.png", full_page=True)

    def give(self, name, file):
        self.page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", "", str(file)])
        self.button(name).click()
        self.button(f"{name}: {file.name}").wait_for()

    def table(self, at):
        """The numbers of one result, as the page shows them."""
        self.page.locator(".tm-results button").nth(at).click()
        return re.sub(r"[\u200e\u200f\u2066-\u2069]", "", self.page.locator(".tm-chapter").inner_text())


def arabic(page, plan, file, kept):
    m = Map(page, "ar")
    shell.go(page, "map")
    m.give("خطة البحث", plan)
    m.give("ملف البيانات", file)

    # 1. The choice of people in SPSS is said here too, before anything is drawn.
    chosen = [k for k in kept if k[1] == 1]
    expect(m.board).to_contain_text("اختيار أشخاص محفوظ من SPSS")
    m.shot("1-start")
    m.button(f"اترك الباقين خارج التحليل ({len(kept) - len(chosen)})").click()
    expect(m.board).not_to_contain_text("اختيار أشخاص محفوظ من SPSS")

    # 2. Both hypotheses go by the scores of the file. One item is turned in it already; about the other the file says two things.
    m.button("ارسم الخريطة").click()
    page.get_by_text("فرضيتان في خطتك").wait_for()
    for text in ("الرضا الوظيفي", "الولاء"):
        expect(m.board).to_contain_text(text)
    expect(page.locator(".tm-question", has_text="أفكر في ترك العمل").locator("input").first).to_be_checked()
    asked = page.locator(".tm-question", has_text="لا يهمني مستقبل المؤسسة")
    expect(asked).to_contain_text("نسخة معكوسة")
    expect(asked.locator("input:checked")).to_have_count(0)
    approve = page.locator(".page-header .btn-primary")
    expect(approve).to_be_disabled()
    m.shot("2-map")
    asked.locator("label").first.click()
    page.locator(".tm-question", has_text="هل أجاب كل شخص مرة واحدة فقط؟").locator("label").first.click()

    # 3. The numbers are those of the right score, and not of the one in the file.
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    t = welch(*[[k[3] for k in chosen if k[0] == sex] for sex in (1, 2)])
    assert f"{t:.3f}" in m.table(0), f"{t}\n{m.table(0)}"
    r = statistics.correlation([k[2] for k in chosen], [k[3] for k in chosen])
    assert f"{r:.3f}"[1:] in m.table(1), f"{r}\n{m.table(1)}"
    m.shot("3-results")


def english(page, plan, file, kept):
    m = Map(page, "en")
    shell.go(page, "map")
    m.give("Research plan", plan)
    m.give("Data file", file)

    # 1. 99 was counted as an answer. The map says so, and the page of the data asks what 99 means.
    expect(m.board).to_contain_text("calculated with a mistake for some people")
    m.shot("1-start")
    m.button("Look at it").click()
    m.button("Look at it").click()
    page.locator(".qn-found").get_by_role("button", name="Yes, 99 means no answer").click()

    # 2. After that the scores are axes on the map.
    shell.go(page, "map")
    expect(m.board).not_to_contain_text("calculated with a mistake for some people")
    m.button("Draw the map").click()
    page.get_by_text("1 hypothesis in your plan").wait_for()
    approve = page.locator(".page-header .btn-primary")
    m.shot("2-map")
    approve.click()
    page.locator(".tm-results").wait_for(timeout=120000)
    r = statistics.correlation([k[0] for k in kept], [k[1] for k in kept])
    assert f"{r:.3f}"[1:] in m.table(0), f"{r}\n{m.table(0)}"
    m.shot("3-results")


if __name__ == "__main__":
    sys.exit(main())
