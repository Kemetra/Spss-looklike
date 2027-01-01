#!/usr/bin/env python3
"""Mediation, moderation and models of axes on the sample questionnaire: choices, drawing, words, saved work, both languages.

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
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14493, 14494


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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            result = page.locator("section[aria-label='النتيجة']")

            def settled(timeout=30_000):
                page.wait_for_timeout(700)
                expect(result).to_have_attribute("aria-busy", "false", timeout=timeout)
                expect(page.get_by_role("alert")).to_have_count(0)

            page.goto(url)
            page.locator(".nav-item", has_text="التحليل").click()
            button("جرّب استبيانًا جاهزًا").click()

            # 1. One route, from the ready question.
            shell.example(page, "هل ترتبط السهولة بالرضا من خلال التفاعل؟")
            settled()
            expect(result).to_contain_text("لا توجد أدلة كافية على وجود علاقة غير مباشرة")
            expect(result.locator(".path-box")).to_have_count(3)
            shot("1-mediation")

            # 2. Two mediators, side by side and then in sequence, with another column held constant.
            page.get_by_role("group", name="ما قد يكون بينهما").get_by_role("checkbox", name="Age").or_(page.get_by_role("group", name="ما قد يكون بينهما").get_by_role("checkbox", name="العمر")).check()
            page.get_by_text("ثبّت أعمدة أخرى").click()
            page.locator("details", has_text="ثبّت أعمدة أخرى").get_by_role("checkbox").first.check()
            page.locator("input[name^=da-role]").first.wait_for()
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            settled()
            expect(result.locator(".path-box")).to_have_count(4)
            shot("2-parallel")
            page.get_by_label("بعضها يؤدي إلى بعض").check()
            settled()
            routes = result.locator("h3", has_text="العلاقات غير المباشرة").locator("xpath=ancestor::*[contains(@class, 'report-table')]").locator("tbody tr")
            expect(routes).to_have_count(4)
            shot("3-serial")

            # 3. A text moderator, then a number.
            shell.example(page, "هل تختلف هذه العلاقة بين الذكور والإناث؟")
            settled()
            expect(result.locator(".line-figure").first).to_be_attached()
            shot("4-moderation-groups")
            page.locator("#da-moderator").select_option("V18")
            for role in page.locator(".da-role").all():
                role.locator("input").first.check()
            settled()
            page.get_by_role("heading", name="أين تكون العلاقة واضحة").wait_for()
            shot("5-moderation-number")

            # 4. A model of three axes; then an arrow less, a circle that is not offered, and one more axis.
            shell.example(page, "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟")
            settled()
            expect(result.locator(".xp-axis")).to_have_count(3)
            page.get_by_role("heading", name="الصدق التمايزي: مؤشر HTMT", exact=True).wait_for()
            page.get_by_role("heading", name="الصدق التمايزي: مؤشر HTMT2", exact=True).wait_for()
            shot("6-pls")
            page.locator(".da-construct").first.locator("xpath=ancestor::fieldset").screenshot(path=SHOTS / "6-pls-form.png")
            page.get_by_role("group", name="يؤدي إلى «السهولة»").locator("xpath=ancestor::fieldset").screenshot(path=SHOTS / "6-pls-arrows.png")
            page.set_viewport_size({"width": 1280, "height": 4200})
            result.screenshot(path=SHOTS / "6-pls-result.png")
            page.set_viewport_size({"width": 1280, "height": 860})
            # What only a careful reader asks for stands among the tables, and a list goes to each of them.
            page.get_by_role("heading", name="هل كانت العينة كافية؟").wait_for()
            # Beside the wide choices of a model the list has room from here on. In a smaller window it is a box to choose from.
            page.set_viewport_size({"width": 1500, "height": 860})
            page.locator(".details-nav").get_by_role("button", name="هل كانت العينة كافية؟").click()
            expect(page.get_by_role("heading", name="هل كانت العينة كافية؟")).to_be_in_viewport()
            page.set_viewport_size({"width": 1280, "height": 860})
            jump = page.locator(".details-jump select")
            jump.select_option(index=0)
            jump.select_option(label="هل كانت العينة كافية؟")
            expect(page.get_by_role("heading", name="هل كانت العينة كافية؟")).to_be_in_viewport()
            # Beside the menu of a small window a wide table scrolls by itself, and the page holds everything else.
            page.set_viewport_size({"width": 1024, "height": 860})
            page.wait_for_timeout(300)
            assert not overflow(), "the tables are wider than the page"
            wide = result.evaluate("m => [...m.querySelectorAll('figure, .table-scroll')].filter((e) => e.getBoundingClientRect().width > m.getBoundingClientRect().width + 1).length")
            assert wide == 0, "a table is wider than its place"
            page.set_viewport_size({"width": 1280, "height": 860})
            # The drawing: an arrow says its numbers, and the whole model has every item.
            shell.answer(page)
            result.locator(".xp-line").first.focus()
            page.keyboard.press("Enter")
            expect(result.locator(".xp-inspector")).to_contain_text("95% CI")
            result.locator(".xp-switch label").last.click()
            expect(result.locator(".xp-item")).to_have_count(12)
            shot("6-pls-drawing")
            shell.tables(page)
            # The settings of SmartPLS: the sides of the test, the weighting, the intervals. The result says each of them.
            settings = page.locator(".an-more", has_text="العينات وفترات الثقة وطرفا الاختبار")
            settings.locator("summary").click()
            for name in ("من طرف واحد", "العوامل (Factor)", "المصححة من التحيز (Bias-corrected)"):
                settings.get_by_label(name).check()
            settled()
            settings.screenshot(path=SHOTS / "6-pls-settings.png")
            for text in ("من طرف واحد", "Factor weighting", "Bias-corrected bootstrap", "90%"):
                expect(result).to_contain_text(text)
            assert "الثقة 95%" not in result.text_content()
            shell.answer(page)
            result.locator(".xp-line").first.focus()
            page.keyboard.press("Enter")
            expect(result.locator(".xp-inspector")).to_contain_text("90% CI")
            shell.tables(page)
            settings.get_by_role("button", name="الرجوع إلى الإعدادات المعتادة").click()
            settled()
            expect(result).to_contain_text("Path weighting")
            arrows = result.locator("h3", has_text=re.compile("^العلاقات المباشرة(?!:)")).locator("xpath=ancestor::*[contains(@class, 'report-table')]").locator("tbody tr")
            expect(arrows).to_have_count(3)
            expect(page.get_by_role("group", name="يؤدي إلى «السهولة»").get_by_role("checkbox").first).to_be_disabled()
            page.get_by_role("group", name="يؤدي إلى «الرضا»").get_by_role("checkbox", name="السهولة").uncheck()
            settled()
            expect(arrows).to_have_count(2)
            button("أضف محورًا").click()
            page.get_by_role("textbox", name="اسم المحور 4").fill("العمر")
            page.get_by_role("textbox", name="اسم المحور 4").press("Enter")
            page.locator(".da-construct").last.get_by_role("checkbox", name="العمر").check()
            page.get_by_text("بدون أسهم حتى الآن: العمر").wait_for()
            page.get_by_role("group", name="يؤدي إلى «السهولة»").get_by_role("checkbox", name="العمر").check()
            settled()
            expect(arrows).to_have_count(3)
            shot("7-pls-changed")
            # Two groups, and the lowest and highest possible answer.
            page.get_by_label("هل النموذج واحد في مجموعتين؟ (اختياري)").select_option(label="النوع")
            settled()
            page.get_by_role("heading", name="العلاقات في كل مجموعة").wait_for()
            first = page.locator(".da-construct").first
            if not first.locator("details").evaluate("d => d.open"):
                first.locator("summary").click()
            for name, value in (("أقل إجابة في «السهولة»", "0"), ("أعلى إجابة في «السهولة»", "10")):
                first.get_by_label(name).fill(value)
                first.get_by_label(name).blur()
            settled()
            importance = result.locator("h3", has_text="الأهمية والمستوى").first.locator("xpath=ancestor::*[contains(@class, 'report-table')]").locator("tbody")
            expect(importance.get_by_text("10", exact=True)).to_be_visible()
            page.set_viewport_size({"width": 1280, "height": 7000})
            result.screenshot(path=SHOTS / "7-pls-groups.png")
            page.set_viewport_size({"width": 1280, "height": 860})

            # 5. The same axes as a confirmatory factor analysis, then with an arrow and a pair of items.
            shell.example(page, "هل تقيس الفقرات محاورها الثلاثة فعلًا؟")
            settled(60_000)
            expect(result.locator(".xp-axis")).to_have_count(3)
            expect(result.locator(".xp-item")).to_have_count(12)
            page.get_by_role("heading", name="مؤشرات جودة المطابقة").wait_for()
            expect(result.locator("h3", has_text="العلاقات المباشرة")).to_have_count(0)
            shot("8-cfa")
            page.set_viewport_size({"width": 1280, "height": 5200})
            result.screenshot(path=SHOTS / "8-cfa-result.png")
            page.set_viewport_size({"width": 1280, "height": 860})
            page.get_by_role("group", name="يؤدي إلى «الرضا»").get_by_role("checkbox", name="السهولة").check()
            settled(60_000)
            expect(arrows).to_have_count(1)
            expect(result.locator(".xp-line")).to_have_count(1)
            page.get_by_text("فقرتان متشابهتان (اختياري)").click()
            for n in (1, 2):
                page.get_by_label(f"الفقرة {n} من الزوج").select_option(index=n)
            button("أضف الزوج").click()
            settled(60_000)
            page.get_by_role("heading", name="فقرات بين أخطائها ارتباط").wait_for()
            page.locator(".da-construct").first.locator("xpath=ancestor::fieldset/..").screenshot(path=SHOTS / "9-sem-form.png")
            page.set_viewport_size({"width": 1280, "height": 5200})
            result.screenshot(path=SHOTS / "9-sem-result.png")
            page.set_viewport_size({"width": 1280, "height": 860})

            # 6. The same model with its answers taken as an order: nothing is drawn again, and only the unbiased SRMR has a limit.
            settings = page.locator(".an-more", has_text="الإجابات كأرقام أو كترتيب")
            settings.locator("summary").click()
            expect(settings.locator("input[name=da-samples]")).to_have_count(2)
            settings.locator("input[name=da-answers]").last.check()
            expect(settings.locator("input[name=da-samples]")).to_have_count(0)
            settled(60_000)
            settings.screenshot(path=SHOTS / "10-ordered-settings.png")
            for text in ("تُعرض هذه المؤشرات هنا بدون حكم", "ولا تنتقل إلى الإجابات المأخوذة كترتيب", "auto.cov.lv.x = TRUE, auto.cov.y = FALSE", "ثبات مجموع الفقرات"):
                expect(result).to_contain_text(text)
            fit = result.locator("h3", has_text="مؤشرات جودة المطابقة").locator("xpath=ancestor::*[contains(@class, 'report-table')]").locator("tbody tr")
            assert [("▾" in t or "▴" in t, "is-good" in t) for t in fit.all_inner_texts()[:5]] == [(False, False)] * 5
            expect(fit).to_have_count(6)
            expect(fit.nth(5)).to_contain_text("غير المتحيز")
            page.set_viewport_size({"width": 1280, "height": 5200})
            result.screenshot(path=SHOTS / "10-ordered-result.png")
            page.set_viewport_size({"width": 1280, "height": 860})
            shell.answer(page)
            result.locator(".xp-line").first.focus()
            page.keyboard.press("Enter")
            expect(result.locator(".xp-inspector")).to_contain_text("حسب القيمة الاحتمالية")
            shot("10-ordered-drawing")
            shell.tables(page)

            # 7. The choices come back after a restart.
            numbers = result.locator("table").all_inner_texts()
            page.wait_for_timeout(800)
            page.goto(url)
            shell.resume(page)
            settled()
            assert result.locator("table").all_inner_texts() == numbers

            # 8. English, and a small window.
            page.locator("[data-language-switch]").click()
            result = page.locator("section[aria-label='Result']")
            page.set_viewport_size({"width": 1024, "height": 680})
            page.get_by_role("heading", name="Discriminant validity: HTMT", exact=True).wait_for()
            page.get_by_role("heading", name="Discriminant validity: HTMT2", exact=True).wait_for()
            expect(result).to_contain_text("do not carry over to answers taken as an order")
            assert not overflow()
            shot("10-english-small")
            shell.example(page, "Is ease related to satisfaction through interaction?")
            settled()
            page.get_by_role("group", name="What may lie between them").get_by_role("checkbox").last.check()
            settled()
            assert not overflow()
            shot("11-english-mediation")
            assert not errors, errors
        print("Models: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
