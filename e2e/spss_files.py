#!/usr/bin/env python3
"""The files of SPSS: the comparison with the person's own SPSS, and old output files opened without it.

Needs R, Playwright for Python, and a debug build of preview_bridge. The two output files were made by PSPP.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14621, 14622
FILES = ROOT / "src-tauri/crates/core/tests/spv"
# The dialogs answer with what the test chose: `chosen` to open, and the suggested name in `folder` to save.
DESKTOP = """([url, folder]) => { window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
    if (command === 'plugin:dialog|save') return folder + '/' + args.options.defaultPath;
    if (command === 'plugin:dialog|open') return window.chosen;
    const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
    const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data;
} } }"""


def inside(path):
    with zipfile.ZipFile(path) as z:
        return "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    old = work / "old.spo"
    old.write_bytes(b"x")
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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            choose = lambda path: page.evaluate("path => { window.chosen = path }", str(path))
            shot = lambda name, **more: page.screenshot(path=SHOTS / f"spss-{name}.png", **more)
            entries = page.locator(".sidebar .outline-item:not(.out-table)")

            def start():
                page.goto(url)
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(work)])

            def checks_page():
                nav("تحليل بياناتي")
                page.locator(".statusbar").get_by_role("button", name="كيف تأكدنا من الأرقام").click()
                return page.locator("section[aria-labelledby='spss-trial']")

            # 1. The commands go to one file that SPSS can read by itself.
            start()
            trial = checks_page()
            button("احفظ الأوامر لبرنامج SPSS").click()
            trial.get_by_text("تم الحفظ: مقارنة مع Thesis Studio.sps").wait_for()
            text = (work / "مقارنة مع Thesis Studio.sps").read_bytes().decode("ascii")
            assert text.count('ECHO "TS-CHECK ') == 44 and "END DATA." in text
            trial.scroll_into_view_if_needed()
            shot("1-steps")

            # 2. The wrong file says so. The right one is compared number by number.
            choose(FILES / "reader.spv")
            button("افتح ناتج SPSS").click()
            trial.get_by_role("alert").filter(has_text="ليس ناتج أوامرنا").wait_for()
            choose(FILES / "trial.spv")
            button("افتح ناتج SPSS").click()
            trial.get_by_text("المقارنة مع SPSS 21.0").wait_for(timeout=60000)
            expect(trial.get_by_role("alert")).to_have_count(0)
            # PSPP calculates one error by another formula, and the page opens that question by itself.
            expect(trial.locator(".checks-differs")).to_have_count(1)
            assert "0.0537326" in trial.inner_text() and "0.0537471" in trial.inner_text()
            assert "تحليلات لم يُخرج لها SPSS جداول، وعددها 40" in trial.inner_text()
            trial.get_by_text("المقارنة مع SPSS 21.0").scroll_into_view_if_needed()
            shot("2-compared")
            trial.locator(".disclosure-btn").last.click()
            trial.locator(".disclosure-btn").first.scroll_into_view_if_needed()
            shot("3-numbers")
            button("احفظ المقارنة في Word").click()
            trial.get_by_text("تم الحفظ: مقارنة البرنامج مع SPSS.docx").wait_for()
            word = inside(work / "مقارنة البرنامج مع SPSS.docx")
            assert "0.0537471" in word and "مختلف" in word

            # 3. An old output file opens in the list, with its tables, and says what cannot be shown.
            nav("المخرجات")
            choose(old)
            button("افتح مخرجات SPSS").click()
            page.get_by_role("alert").filter(has_text="SPSS 15").wait_for()
            shot("4-empty")
            choose(FILES / "reader.spv")
            button("افتح مخرجات SPSS").click()
            expect(entries).to_have_count(1)
            expect(entries.first).to_have_text("reader")
            expect(page.get_by_role("alert")).to_have_count(0)
            tables = page.locator(".main-content table")
            expect(tables).to_have_count(12)
            assert "2.61" in tables.nth(2).inner_text()
            page.get_by_text("لا يحفظ SPSS الرسوم كصور").wait_for()
            shot("5-opened", full_page=True)
            page.locator(".out-table").last.click()
            shot("6-tables")

            # 4. Into Word and Excel, where the numbers stay numbers.
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                page.get_by_role("group", name="ضع هذه وحدها في:").get_by_role("button", name=name).click()
                page.get_by_text(f"تم الحفظ: reader.{ending}").wait_for()
            word, sheet = inside(work / "reader.docx"), inside(work / "reader.xlsx")
            assert "Pearson Correlation" in word and "NOSUCHCOMMAND" not in word
            assert "<v>2.61" in sheet and "Pearson Correlation" in sheet
            if os.environ.get("KEEP"):
                for f in [*work.glob("*.docx"), *work.glob("*.xlsx"), *work.glob("*.sps")]:
                    shutil.copy(f, os.environ["KEEP"])

            # 5. Saved with the list, and there again at the next start.
            before = tables.all_inner_texts()
            page.wait_for_timeout(900)
            start()
            nav("المخرجات")
            expect(tables).to_have_count(12)
            assert tables.all_inner_texts() == before
            button("احفظ المخرجات").click()
            page.get_by_text("محفوظة في المخرجات.tsout").wait_for()
            saved = json.loads((work / "المخرجات.tsout").read_text(encoding="utf-8"))
            assert [i["kind"] for i in saved["items"]] == ["spss"]

            # 6. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1092, 614), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    wide = page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
                    assert not wide, f"{lang} {size}"
                shot(f"7-{lang}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("SPSS files: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
