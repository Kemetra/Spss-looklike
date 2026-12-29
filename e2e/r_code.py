#!/usr/bin/env python3
"""The R code of every kind of result: the app runs it, every number agrees, and the file on disk decides.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, SHOTS, wait


def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "files"
    BRIDGE, UI = (14915, 14916) if part == "files" else (14543, 14544)
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    answers = work / "درجات.csv"
    rows = [f"{['ذكر', 'أنثى'][i % 2]},{50 + (i * 17) % 23 + 5 * (i % 2)}" for i in range(40)]
    answers.write_text("\n".join(["النوع,الدرجة", *rows]) + "\n", encoding="utf-8")
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"r-code-{name}.png")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            panel = page.locator(".rc-panel")

            def code():
                """The code of the result, read again when it is open already."""
                if panel.count():
                    panel.get_by_role("button", name=re.compile("^(إغلاق|Close)$")).click()
                shell.result_menu(page, "code")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")

            if part == "every_kind":
                # 1. Every ready example on the sample questionnaire gives code that repeats all its numbers.
                nav("التحليل")
                button("جرّب استبيانًا جاهزًا").click()
                page.locator(".da-examples button").nth(10).wait_for(state="attached")
                names = page.locator(".da-examples button").all_text_contents()
                assert len(names) > 10, names
                for name in names:
                    shell.example(page, name)
                    settled()
                nav("المخرجات")
                expect(entries).to_have_count(len(names), timeout=60000)
                readable = 0
                for i in range(len(names)):
                    entries.nth(i).click()
                    code()
                    panel.get_by_text(re.compile(r"وكل الأرقام \(\d+\) هي نفسها")).wait_for(timeout=60000)
                    expect(panel.get_by_text("يحسب البرنامج الآن أرقامًا غير")).to_have_count(0)
                    readable += panel.get_by_text("دوال الحساب الخاصة بالبرنامج").count() == 0
                    if i == 1:
                        shot("1-arabic")
                print(f"{len(names)} results, {readable} with code written to be read")
                assert readable >= 6

                # 2. English comments and headings.
                entries.nth(1).click()
                page.locator("[data-language-switch]").click()
                code()
                panel.get_by_text(re.compile(r"all \d+ numbers are the same")).wait_for(timeout=60000)
                assert "# ---- " in panel.locator("pre").inner_text()
                shot("2-english")
                page.locator("[data-language-switch]").click()
            else:
                # 1. A file that changed after the result: no code, and the reason in words.
                nav("التحليل")
                page.get_by_label("مكان الملف").fill(str(answers))
                button("افتح").click()
                button("استخدم هذا الملف").click()
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option("V2")
                page.locator("#da-group").select_option("V1")
                page.locator("input[name=da-paired]").first.check()
                button("شغّل التحليل").click()
                settled()
                # The code opens in the page of the result too, and is no wider than it.
                page.get_by_role("tab", name="الفحوص والأدلة", exact=True).click()
                page.locator("[data-check=code] > button").click()
                panel.get_by_text("هي نفسها التي في البرنامج").wait_for(timeout=60000)
                shot("0-in-the-evidence")
                wide = page.evaluate("""[...document.querySelectorAll('.work-area, .main-content, .pane-main, .evidence, .tool-row, .check-body, .rc-panel')].map((e) => [e.className, e.clientWidth, e.scrollWidth])""")
                assert len(wide) >= 6 and all(inside <= seen for _, seen, inside in wide), wide
                button("اعرضها في المخرجات").click()
                code()
                panel.get_by_text("هي نفسها التي في البرنامج").wait_for(timeout=60000)
                code()
                answers.write_text(answers.read_text(encoding="utf-8") + "ذكر,99\n", encoding="utf-8")
                code()
                panel.get_by_text("تغيّر ملف البيانات بعد هذه النتيجة").wait_for()
                expect(panel.locator("pre")).to_have_count(0)
                shot("3-changed")
                answers.unlink()
                code()
                panel.get_by_text("ليس في مكانه").wait_for()
                shot("4-missing")
                page.set_viewport_size({"width": 390, "height": 800})
                assert page.evaluate("document.documentElement.scrollWidth") <= 390
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print(f"R code: all checks passed. Screenshots: {SHOTS}")


if __name__ == "__main__":
    sys.exit(main())
