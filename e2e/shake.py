#!/usr/bin/env python3
"""The main analysis beside every other defensible choice: a regression, a comparison, a correlation and two
measurements of the same people and a mediation, in both languages.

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
BRIDGE, UI = 14917, 14918
TITLE = "النتيجة مع اختيارات أخرى"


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
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            overflow = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def shot(panel, name, width=1280):
                # The page scrolls inside the window, so a picture of all of it needs a tall one.
                page.set_viewport_size({"width": width, "height": 3200})
                panel.screenshot(path=SHOTS / f"{name}.png")
                page.set_viewport_size({"width": width, "height": 860})

            def analyse(kind, columns, outcome=None, group=None):
                shell.pick(page, kind)
                if outcome:
                    page.locator("#da-outcome").select_option(outcome)
                if group:
                    page.locator("#da-group").select_option(group)
                boxes = page.locator(".da-columns input")
                names = page.locator(".da-columns bdi").all_inner_texts()
                for i, name in enumerate(names):
                    boxes.nth(i).set_checked(name in columns)
                for role in page.locator(".da-role").all():
                    role.locator("input").first.check()
                if group:
                    page.locator("input[name=da-paired]").first.check()
                button("شغّل التحليل").click()
                shell.about(page, "رج النتيجة")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()
            panel = page.locator(".shake")
            run = button("ثبّت السبب وجرّب الطرق")

            # 1. A regression. Nothing is tried before the reason is written.
            analyse("regression", ["متوسط السهولة", "متوسط التفاعل", "النوع"], outcome="V19")
            panel.wait_for()
            expect(run).to_be_disabled()
            expect(panel).to_contain_text("اكتب السبب أولًا")
            panel.locator("select").select_option(label="متوسط السهولة")
            panel.get_by_role("checkbox", name="النوع").check()
            expect(panel).to_contain_text("عدد الطرق 12 على الأكثر")
            panel.locator("textarea").fill("السهولة هي عامل الدراسة الأساسي، والتفاعل عامل معروف من الدراسات السابقة.")
            shot(panel, "1-form-arabic")
            run.click()
            panel.locator(".ways-figure circle").first.wait_for()
            expect(panel).to_contain_text("«السهولة هي عامل الدراسة الأساسي، والتفاعل عامل معروف من الدراسات السابقة.»")
            expect(panel).to_contain_text("ليس احتمالًا")
            # The reason can no longer be changed, and no button puts another way in place of the main analysis.
            expect(panel.locator("textarea")).to_have_count(0)
            # A drawing has buttons of its own, which enlarge and save it.
            assert set(panel.locator("button:not(.fig-tools button)").all_inner_texts()) == {"كيف حُسبت هذه النتيجة", "جرّب علاقة أخرى"}
            assert panel.locator(".ways-figure circle").count() == panel.locator("table").first.locator("tbody tr").count()
            assert not overflow()
            shot(panel, "2-regression-arabic")

            # 2. The same in English, in a small window, and in the outputs beside the regression.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(panel).to_contain_text("Main analysis (Usual errors, everyone)")
            assert not overflow()
            shot(panel, "3-regression-english", 1024)
            page.locator("[data-language-switch]").click()

            # 3. Two groups, and then a correlation. The reason of one analysis is not carried to another.
            analyse("compare_groups", [], outcome="V19", group="V1")
            expect(panel).to_contain_text("اختبار ولش، اختبار ت المعتاد")
            expect(run).to_be_disabled()
            expect(panel.locator("textarea")).to_have_value("")
            panel.locator("textarea").fill("اختبار ولش لا يفترض تساوي التشتت.")
            run.click()
            expect(panel).to_contain_text("هودجز-ليمان")
            shot(panel, "4-groups-arabic")
            analyse("correlation", ["متوسط السهولة", "متوسط التفاعل", "العمر"])
            expect(panel).to_contain_text("ارتباط بيرسون، ارتباط سبيرمان")
            panel.locator("select").wait_for()
            panel.locator("select").select_option(index=1)
            panel.locator("textarea").fill("القيم موزعة حول خط مستقيم.")
            run.click()
            panel.locator(".ways-figure circle").first.wait_for()
            shot(panel, "5-correlation-arabic")

            # 4. Two measurements of the same people. The count of people stands apart from the ways.
            analyse("repeated", ["متوسط السهولة", "متوسط التفاعل"])
            expect(panel).to_contain_text("اختبار ت للعينات المترابطة، ويلكوكسون بالرتب")
            expect(panel).to_contain_text("عدد الطرق 7 على الأكثر")
            panel.locator("textarea").fill("السؤال عن متوسط الفرق عند الأشخاص أنفسهم.")
            run.click()
            panel.locator(".ways-figure circle").first.wait_for()
            expect(panel).to_contain_text("سؤال آخر ليس من هذه الطرق")
            assert not overflow()
            shot(panel, "6-twice-arabic")
            page.locator("[data-language-switch]").click()
            expect(panel).to_contain_text("Main analysis (Paired t-test, everyone)")
            shot(panel, "7-twice-english")
            page.locator("[data-language-switch]").click()
            # With three measurements there is no one difference to try.
            analyse("repeated", ["متوسط السهولة", "متوسط التفاعل", "العمر"])
            expect(panel).to_have_count(0)

            # 5. An indirect relationship. It has no p, so the page speaks of intervals.
            shell.pick(page, "mediation")
            page.locator("#da-outcome").select_option("V19")
            page.locator("#da-focal").select_option(label="متوسط السهولة")
            page.locator("details", has=page.locator(".da-columns")).last.locator("summary").click()
            for boxes, name in zip(page.locator(".da-columns").all(), ["متوسط التفاعل", "العمر"]):
                boxes.locator("label", has_text=name).locator("input").first.check()
            button("شغّل التحليل").click()
            shell.about(page, "رج النتيجة")
            expect(panel).to_contain_text("إعادة المعاينة بالمئينات، إعادة المعاينة المصححة من التحيز، مونت كارلو")
            panel.get_by_role("checkbox", name="العمر").check()
            expect(panel).to_contain_text("عدد الطرق 18 على الأكثر")
            panel.locator("textarea").fill("فترة المئينات هي المعتادة في الدراسات السابقة.")
            run.click()
            panel.locator(".ways-figure circle").first.wait_for()
            expect(panel).to_contain_text("سؤالان آخران ليسا من هذه الطرق")
            expect(panel).not_to_contain_text("قيمة احتمالية أقل من .05")
            assert not overflow()
            shot(panel, "8-route-arabic")
            page.locator("[data-language-switch]").click()
            expect(panel).to_contain_text("Main analysis (Percentile bootstrap, everyone)")
            shot(panel, "9-route-english")
            page.locator("[data-language-switch]").click()

            # 6. Every one is kept in the outputs, beside the analysis it is about.
            page.locator(".nav-item", has_text="المخرجات").first.click()
            expect(page.get_by_text(TITLE).first).to_be_visible()
            page.screenshot(path=SHOTS / "10-outputs.png")
            assert not errors, errors
        print("Shake the result: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
