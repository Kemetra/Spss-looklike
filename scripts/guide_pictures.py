#!/usr/bin/env python3
"""Takes the pictures of docs/USER-GUIDE-WINDOWS.md again, in both languages, into docs/pictures.

Everything in them is made up: the ready example of the thesis map, and a file of invented answers.
Needs R, Playwright for Python, and a debug build of preview_bridge. CHROMIUM is the browser, when it is not the one of Playwright.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "e2e"))
import shell
from data_analysis import wait
from two_languages import WINDOW

BRIDGE, UI = 14991, 14992
DATA = ROOT / "docs/superpowers/plans/2026-12-26-new-look/study.csv"
OUT = ROOT / "docs/pictures"


def pictures(page, lang, part):
    say = lambda ar, en: ar if lang == "ar" else en
    button = lambda ar, en: page.get_by_role("button", name=say(ar, en), exact=True)

    def shot(name):
        page.mouse.move(0, 0)
        page.evaluate("document.querySelectorAll('.app-shell *').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; })")
        page.wait_for_timeout(700)
        page.screenshot(path=OUT / f"{name}-{lang}.png")

    if lang == "en":
        page.locator("[data-language-switch]").click()
    if part == "map":
        shell.go(page, "map")
        button("شاهدها بمثال جاهز", "See it with a ready example").click()
        button("ارسم الخريطة", "Draw the map").click()
        questions = page.locator(".tm-question")
        expect(questions).to_have_count(3)
        for i in range(3):
            questions.nth(i).locator("label").first.click()
        page.locator(".page-header .btn-primary").click()
        expect(page.locator(".tm-results button")).to_have_count(5, timeout=180000)
        shot("map")
        return

    shot("first-page")
    page.evaluate("(f) => window.dropped('drop', [f])", str(DATA))
    button("استخدم هذا الملف", "Use this file").click()
    shell.analyses(page)
    page.locator('.cat-entry[data-kind="compare_groups"]').click()
    for slot, column in (("outcome", "رضا الطلاب"), ("group", "نوع الدراسة")):
        page.locator(f".qs-slot[data-slot={slot}]").click()
        page.locator(".qs-list [role=option]").filter(has=page.get_by_text(column, exact=True)).click()
    page.locator("input[name=da-paired]").first.check()
    button("شغّل التحليل", "Run the analysis").click()
    expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
    shot("question")


def main():
    OUT.mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for lang, part in ((lang, part) for lang in ("ar", "en") for part in ("question", "map")):
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}-{part}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                context = browser.new_context(viewport={"width": 1366, "height": 800}, device_scale_factor=1.5)
                context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page = context.new_page()
                page.set_default_timeout(20000)
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
                page.locator(".home").wait_for()
                page.wait_for_timeout(500)
                pictures(page, lang, part)
                context.close()
                bridge.terminate()
                bridge.wait()
    finally:
        for started in (vite, bridge):
            if started:
                started.terminate()


if __name__ == "__main__":
    sys.exit(main())
