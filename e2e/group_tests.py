#!/usr/bin/env python3
"""Rank tests, the same people measured twice, and two categories: choices, words, saved work, both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14511, 14512


def main():
    folder = Path(tempfile.mkdtemp())
    answers = folder / "answers.csv"
    # "Yes" is 1 in one column and 2 in the other when words are numbered as they appear.
    rows = [("Yes", "No")] * 9 + [("No", "Yes")] * 2 + [("Yes", "Yes")] * 5 + [("No", "No")] * 4
    answers.write_text("Before,After\n" + "".join(f"{a},{b}\n" for a, b in rows), encoding="utf-8")
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(folder / "db.sqlite")}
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
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            result = page.locator("section[aria-label='النتيجة']")
            heading = lambda text: expect(result.get_by_role("heading", name=text, exact=True)).to_have_count(1)

            def settled():
                page.wait_for_timeout(700)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
                expect(page.get_by_role("alert")).to_have_count(0)

            page.goto(url)
            page.locator(".nav-item", has_text="تحليل بياناتي").click()
            button("جرّب استبيانًا جاهزًا").click()

            # 1. Three groups: averages with Scheffé, then ranks.
            button("هل يختلف الرضا بين السنوات الدراسية؟").click()
            settled()
            page.get_by_label("اعرض مقارنات شيفيه أيضًا").check()
            settled()
            heading("المقارنات البعدية، شيفيه (Multiple Comparisons: Scheffé)")
            page.locator("input[name=da-ranks]").nth(1).check()
            settled()
            heading("اختبار كروسكال واليس (Kruskal-Wallis test)")
            expect(result.get_by_text("شيفيه")).to_have_count(0)
            shot("1-ranks")

            # 2. "The same people" leads to the analysis made for them.
            page.locator("input[name=da-paired]").nth(1).check()
            button("اذهب إلى: نفس الأشخاص أكثر من مرة").click()
            expect(page.get_by_role("radio", name="نفس الأشخاص أكثر من مرة")).to_be_checked()

            # 3. Two measurements, then three, by averages and by ranks.
            button("هل يقيّم نفس الطلاب السهولة والتفاعل بشكل مختلف؟").click()
            settled()
            heading("اختبار ت لعينتين مرتبطتين (Paired Samples Test)")
            shot("2-paired")
            page.locator("input[name=da-ranks]").nth(1).check()
            settled()
            heading("اختبار ويلكوكسون للرتب (Wilcoxon signed-rank test)")
            shot("3-wilcoxon")
            page.locator(".da-columns .da-check").last.locator("input").check()
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            settled()
            heading("اختبار فريدمان (Friedman test)")
            heading("مقارنة كل قياسين: دن (كما في SPSS)")
            result.get_by_role("heading", name="مقارنة كل قياسين: دن (كما في SPSS)").scroll_into_view_if_needed()
            shot("3b-friedman")
            page.locator("input[name=da-ranks]").first.check()
            settled()
            heading("تحليل التباين للقياسات المتكررة (Tests of Within-Subjects Effects)")
            shot("4-three-measurements")

            # 4. Two categories. The choices come back after a restart.
            button("هل يرتبط النوع بالسنة الدراسية؟").click()
            settled()
            heading("اختبارات مربع كاي (كا²) (Chi-Square Tests)")
            shot("5-chi-square")
            numbers = result.locator("table").all_inner_texts()
            page.wait_for_timeout(800)
            page.goto(url)
            button("أكمل من حيث توقفت").click()
            settled()
            assert result.locator("table").all_inner_texts() == numbers

            # 5. One question asked twice, in English and a small window.
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            page.goto(url)
            button("Delete the saved choices").click()
            page.get_by_label("File path").fill(str(answers))
            button("Open").click()
            button("Use this file").click()
            page.get_by_role("tab", name="Analyse").click()
            page.get_by_role("radio", name="Relationship between two categories").check()
            page.locator("#da-outcome").select_option(label="Before")
            page.locator("#da-group").select_option(label="After")
            expect(button("Run the analysis")).to_be_disabled()
            page.get_by_label("Yes, before and after").check()
            button("Run the analysis").click()
            settled()
            heading("McNemar test")
            expect(result.get_by_text("is 70.0% in “Before” and 35.0% in “After”")).to_have_count(1)
            assert not overflow()
            shot("6-mcnemar")
            assert not errors, errors
        print("Group tests: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
