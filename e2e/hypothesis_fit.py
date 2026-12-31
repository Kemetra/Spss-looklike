#!/usr/bin/env python3
"""A hypothesis of the chapter against its linked result: another question is said, the asked analysis is one press away, and keeping the result is too.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14871, 14872


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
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
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            result = page.locator("section[aria-label='النتيجة']")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            shell.go(page, shell.ANALYSIS)
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            shell.example(page, "هل يرتبط الرضا بسهولة الاستخدام؟")
            page.wait_for_timeout(200)
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            # 1. The saved result fits the first hypothesis and is not offered for the second, which asks for a mediation.
            shell.thesis(page, "اكتب فصل النتائج")
            page.get_by_label("أضف فروضك").fill("توجد علاقة بين سهولة الاستخدام والرضا\nيتوسط التفاعل أثر سهولة الاستخدام في الرضا")
            button("أضف").click()
            first, second = shell.part(page, 0), None
            first.get_by_role("button", name=re.compile("^اربط: ")).click()
            expect(first.get_by_role("status")).to_contain_text("القرار: ")
            expect(first.locator(".ch-fit")).to_have_count(0)
            second = shell.part(page, 1)
            fit = second.locator(".ch-fit")
            expect(fit).to_contain_text("ما يطلبه هذا الفرض")
            expect(fit).to_contain_text("الوساطة")
            expect(second.get_by_role("button", name=re.compile("^اربط: "))).to_have_count(0)
            page.screenshot(path=SHOTS / "fit-1-asks.png")

            # 2. Linked by hand all the same: the card says so, and the decision stays.
            second.get_by_role("combobox", name="اربط نتيجة محفوظة أخرى").select_option(index=1)
            expect(fit).to_contain_text("تجيب عن سؤال آخر")
            decision = second.locator(".ch-decision").inner_text()
            expect(second.locator("h2")).to_contain_text("راجع نتيجته")
            page.screenshot(path=SHOTS / "fit-2-another.png")
            # The map says it beside the answer, in both languages, and only there.
            for language, said in (("ar", "هذه النتيجة تجيب عن سؤال آخر غير هذا."), ("en", "This result answers another question, not this one.")):
                shell.go(page, "map")
                rows = page.locator(".tm-results button")
                expect(rows.nth(1)).to_contain_text(said)
                expect(page.locator(".tm-stray")).to_have_count(1)
                page.screenshot(path=SHOTS / f"fit-map-{language}.png")
                for width in (640, 400):
                    page.set_viewport_size({"width": width, "height": 860})
                    assert rows.nth(1).evaluate("(e) => [e, ...e.querySelectorAll('.tm-stray')].every((x) => x.scrollWidth <= x.clientWidth + 1)"), (language, width)
                page.set_viewport_size({"width": 1280, "height": 860})
                page.locator("[data-language-switch]").click()
            shell.thesis(page, "اكتب فصل النتائج")
            second = shell.part(page, 1)
            fit = second.locator(".ch-fit")
            second.get_by_role("button", name="أبقِ النتائج المرتبطة").click()
            expect(fit).to_have_count(0)
            assert second.locator(".ch-decision").inner_text() == decision
            # Other words are looked at again.
            text = second.get_by_role("textbox", name="النص")
            text.fill(text.input_value() + " لدى الطلاب")
            expect(fit).to_have_count(1)

            # 3. The analysis that it asks for is shown, approved, and takes the place of the linked result.
            fit.get_by_role("button", name="شغّله").click()
            page.wait_for_timeout(800)
            page.screenshot(path=SHOTS / "fit-3-approve.png")
            page.get_by_role("button", name=re.compile("^موافق")).click()
            page.locator(".nav-item", has_text="المخرجات").filter(has_text="2").wait_for(timeout=60000)
            page.screenshot(path=SHOTS / "fit-4-after.png")
            shell.thesis(page, "اكتب فصل النتائج")
            second = shell.part(page, 1)
            expect(second.locator(".ch-link")).to_have_count(1)
            expect(second.locator(".ch-link")).to_contain_text("الوساطة")
            expect(second.locator(".ch-fit")).to_have_count(0)
            page.screenshot(path=SHOTS / "fit-5-linked.png")

            # 4. English has its own words, and nothing is wider than the window.
            page.locator("[data-language-switch]").click()
            second = shell.part(page, 1)
            second.locator("textarea").first.fill("توجد فروق في الرضا تبعًا للنوع")
            fit = second.locator(".ch-fit")
            expect(fit).to_contain_text("answer another question")
            expect(fit.get_by_role("button", name="Run it")).to_be_visible()
            page.screenshot(path=SHOTS / "fit-6-english.png")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print("hypothesis fit: ok")


if __name__ == "__main__":
    main()
