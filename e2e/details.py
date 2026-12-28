#!/usr/bin/env python3
"""The small choices that most people leave alone: the shape of the answers, words for the mean, resamples,
routes against each other, where to look at an interaction, axes as SPSS usually finds them, and Kendall.
Both languages.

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
from classic_analyses import made_up_file
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14637, 14638


def main():
    folder = tempfile.mkdtemp()
    data = made_up_file(folder)
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(Path(folder) / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 1400}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            expect.set_options(timeout=20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            result = page.get_by_role("region", name="النتيجة", exact=True)
            more = page.locator(".an-more > summary", has_text=re.compile("اختيارات إضافية|إعدادات هذا التحليل")).last

            def pick(*wanted, boxes=None):
                boxes = (boxes or page.locator(".da-columns")).first
                names = boxes.locator("bdi").all_inner_texts()
                for i, name in enumerate(names):
                    boxes.locator("input").nth(i).set_checked(name in wanted)

            def run(shot, *texts):
                for role in page.locator(".da-role").all():
                    role.locator("input").first.check()
                page.screenshot(path=SHOTS / f"{shot}-form.png", full_page=True)
                # The update that the last change set off may still be running, also for the analysis before. The button waits for it.
                button("شغّل التحليل").click(timeout=60000)
                for text in texts:
                    expect(result).to_contain_text(text)
                inside = result.text_content()
                assert not [x for x in ("undefined", "NaN", "route1", "at_mean", "mauchly_w") if x in inside], inside
                assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
                result.screenshot(path=SHOTS / f"{shot}.png")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            shell.pick(page, "descriptives")
            pick("ساعات المذاكرة", "الدرجة بعد", "القلق")
            more.click()
            page.get_by_label("اعرض شكل توزيع الإجابات").check()
            run("1-shape", "الالتواء والتفرطح", "شابيرو-ويلك", "بعيد عن المنحنى الطبيعي في: «القلق»")

            shell.pick(page, "correlation")
            pick("ساعات المذاكرة", "الدرجة بعد", "الدرجة قبل")
            page.locator("select", has_text="كندال").select_option("kendall")
            run("2-kendall", "τb", "كندال (تاو-ب)")
            more.click()
            page.get_by_label("مستوى فترات الثقة").select_option("99")
            page.get_by_label("من طرف واحد").check()
            run("2-settings", "98%", "1-tailed", "كل قيمة احتمالية نصف القيمة المعتادة")
            assert "الثقة 95%" not in result.text_content() and "95% CI" not in result.text_content()

            # Another analysis begins with the level of the thesis again, and one press brings everything back.
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V6")
            expect(page.get_by_label("مستوى فترات الثقة")).to_have_count(1)
            expect(page.get_by_label("مستوى فترات الثقة")).to_have_value("95")
            more.click()
            page.get_by_label("مستوى فترات الثقة").select_option("99")
            button("الرجوع إلى الإعدادات المعتادة").click()
            expect(page.get_by_label("مستوى فترات الثقة")).to_have_value("95")

            shell.pick(page, "mediation")
            page.locator("#da-outcome").select_option("V6")
            page.locator("#da-focal").select_option("V4")
            pick("القلق", "الدرجة قبل")
            more.click()
            page.get_by_label("قارن المسارات ببعضها").check()
            page.get_by_role("radio", name="10,000").check()
            run("3-mediation", "كل مسار مقابل الآخر", "10000", "ناقص")
            page.get_by_label("مستوى فترات الثقة").select_option("99")
            page.get_by_label("المصححة من التحيز (Bias-corrected)").check()
            page.get_by_label("رقم بداية السحب العشوائي (Seed)").fill("0")
            expect(page.get_by_text("اكتب رقمًا صحيحًا من 1 إلى")).to_be_visible()
            page.get_by_label("رقم بداية السحب العشوائي (Seed)").fill("٤٢")
            run("3-settings", "99%", "Bias-corrected")
            assert "95%" not in result.text_content(), result.text_content()
            button("الرجوع إلى الإعدادات المعتادة").click()
            expect(page.get_by_label("مستوى فترات الثقة")).to_have_value("95")

            shell.pick(page, "moderation")
            page.locator("#da-outcome").select_option("V6")
            page.locator("#da-focal").select_option("V4")
            page.locator("#da-moderator").select_option("V5")
            more.click()
            page.get_by_label("عند المتوسط، وتحته وفوقه بانحراف معياري واحد").check()
            run("4-moderation", "أقل من المتوسط بانحراف معياري", "عند المتوسط")

            shell.pick(page, "find_factors")
            pick(*[f"س{i}" for i in range(1, 9)])
            button("اضبطه كما يفعل SPSS عادة").click()
            expect(button("اضبطه كما يفعل SPSS عادة")).to_have_attribute("aria-pressed", "true")
            more.click()
            page.get_by_label("أخفِ التشبعات الصغيرة في الجدول").select_option("40")
            run("5-factors", "المكونات الأساسية", "Varimax", "محور لكل جذر كامن أكبر من 1", "متروكة فارغة")
            page.get_by_role("radio", name="نعم، بالطريقة الشائعة الأخرى (Direct Oblimin)").check()
            # The mean of a column in the place of its missing answers, only when it was asked for.
            means = page.get_by_role("radio", name="ضع متوسط العمود مكانها")
            expect(means).not_to_be_checked()
            means.check()
            run("6-oblimin", "Direct Oblimin (delta 0)")
            button("كيف حُسبت هذه النتيجة").click()
            expect(page.get_by_role("definition").filter(has_text="متوسط العمود")).to_be_visible()
            button("كيف حُسبت هذه النتيجة").click()

            page.locator("[data-language-switch]").click()
            english = page.get_by_role("region", name="Result", exact=True)
            expect(english).to_contain_text("one for each eigenvalue above 1")
            page.screenshot(path=SHOTS / "7-english.png", full_page=True)
            assert not errors, errors
        print("Small choices: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
