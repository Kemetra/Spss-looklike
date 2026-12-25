#!/usr/bin/env python3
"""A question about a regression on the sample questionnaire: amounts, groups, limits, both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14497, 14498


def main():
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(Path(tempfile.mkdtemp()) / "db.sqlite")}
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
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            overflow = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()
            shell.pick(page, "regression")
            page.locator("#da-outcome").select_option("V19")
            columns = page.locator(".da-columns input")
            names = page.locator(".da-columns bdi").all_inner_texts()
            for name in ["متوسط السهولة", "المستوى الدراسي"]:
                columns.nth(names.index(name)).check()
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            button("شغّل التحليل").click()

            # 1. An amount, with the smallest difference that matters.
            shell.about(page, "اسأل النتيجة")
            panel = page.locator(".ask")
            panel.get_by_label("من", exact=True).fill("2")
            panel.get_by_label("إلى", exact=True).fill("4")
            panel.get_by_label("أصغر فرق يهمك").fill("0.5")
            button("اسأل").click()
            answer = page.get_by_role("region", name="الإجابة", exact=True)
            # The numbers of Python's statsmodels for the same people.
            expect(answer).to_contain_text("0.945")
            expect(answer).to_contain_text("0.641")
            expect(answer).to_contain_text("الفرق مهم")
            expect(answer.locator(".line-figure")).to_have_count(1)
            assert not overflow()
            panel.screenshot(path=SHOTS / "1-amount.png")

            # 2. A value that nobody has cannot be asked about.
            panel.get_by_label("إلى", exact=True).fill("9")
            expect(button("اسأل")).to_be_disabled()
            panel.get_by_text("داخل حدود بياناتك").wait_for()

            # 3. Groups.
            panel.locator("select").first.select_option(label="المستوى الدراسي")
            panel.get_by_label("أصغر فرق يهمك").fill("")
            button("اسأل").click()
            expect(answer.locator("h3").first).to_contain_text("المستوى الدراسي")
            panel.screenshot(path=SHOTS / "2-groups.png")

            # 4. English and a small window. Each answer is kept in the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("region", name="The answer", exact=True).wait_for()
            assert not overflow()
            page.locator(".ask").screenshot(path=SHOTS / "3-english.png")
            button("Show all outputs").or_(page.locator(".nav-item", has_text="Output")).first.click()
            expect(page.get_by_text("Question about the result").first).to_be_visible()
            page.screenshot(path=SHOTS / "4-outputs.png")
            assert not errors, errors
        print("Ask: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
