#!/usr/bin/env python3
"""Two people about one thing, the smallest difference that matters, careless answers, the share of each
factor, turning points, and numbers of a published study. Both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import random
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14919, 14920


def made_up_file(folder):
    """Expected and found on one scale, marks that rise with hours up to 6, and ten questions."""
    rnd = random.Random(4)
    rows = ["المتوقع,الموجود,الثقة,ساعات المذاكرة,الدرجة,النوع," + ",".join(f"س{i}" for i in range(1, 11))]
    for i in range(160):
        a, b = rnd.randint(1, 7), rnd.randint(1, 7)
        hours = round(rnd.uniform(0, 12), 1)
        trust = round(30 - 0.6 * (a - b) ** 2 + rnd.gauss(0, 2), 2)
        mark = round(40 + 5 * min(hours, 6) + rnd.gauss(0, 4), 1)
        mood = rnd.gauss(3, 0.8)
        answers = [4] * 10 if i in (20, 70, 110) else [min(5, max(1, round(mood + rnd.gauss(0, 0.9)))) for _ in range(10)]
        rows.append(",".join(map(str, [a, b, trust, hours, mark, "ذكر" if i % 2 else "أنثى", *answers])))
    path = Path(folder) / "تجربة.csv"
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    return path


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
            page = browser.new_page(viewport={"width": 1280, "height": 1500}, device_scale_factor=2)
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            expect.set_options(timeout=15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            kind = lambda name: shell.choose(page, name)
            result = page.get_by_role("region", name="النتيجة", exact=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def roles():
                for role in page.locator(".da-role").all():
                    role.locator("input").first.check()

            def run(shot, *texts):
                roles()
                button("شغّل التحليل").click()
                for text in texts:
                    expect(result).to_contain_text(text)
                assert not wide()
                result.screenshot(path=SHOTS / f"{shot}.png")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            # 1. Two people, or two measurements, about one thing.
            kind("عندما يختلف شخصان")
            page.locator("#da-focal").select_option("V1")
            page.locator("#da-moderator").select_option("V2")
            page.locator("#da-outcome").select_option("V3")
            run("1-agreement", "الاتفاق له علاقة بالنتيجة", "المتوقع أعلى")
            expect(result.locator(".line-figure")).to_have_count(1)

            # 2. No difference, or not enough information. A limit is asked again for another result.
            kind("المقارنة بين المجموعات")
            page.locator("#da-outcome").select_option("V5")
            page.locator("#da-group").select_option("V6")
            page.get_by_label("لا، أشخاص مختلفون").check()
            run("2-no-limit", "أم أن المعلومات لا تكفي؟")
            limit = page.get_by_label("أصغر فرق يهمك")
            page.locator(".an-more > summary", has_text="اختيارات إضافية").click()
            limit.fill("30")
            expect(result).to_contain_text("يهمك: فترة الثقة 95% من")
            limit.fill("0.01")
            expect(result).to_contain_text("لا يمكن الحكم بعد")
            result.screenshot(path=SHOTS / "2-limit.png")
            page.locator("#da-outcome").select_option("V3")
            expect(limit).to_have_value("")

            # 3. Who really answered, and the last analysis without them.
            page.locator("#da-outcome").select_option("V5")
            roles()
            expect(result).to_contain_text("الدرجة")
            page.wait_for_timeout(1500)
            kind("من أجاب بجدية؟")
            names = page.locator(".da-columns bdi").all_inner_texts()
            for i in range(1, 11):
                page.locator(".da-columns input").nth(names.index(f"س{i}")).check()
            run("3-signs", "وليست دليلًا", "الصف 22")
            shell.about(page, "من دونهم")
            panel = page.get_by_role("region", name="هل تتغير النتيجة من دونهم؟")
            panel.get_by_role("button", name="قارن").click()
            expect(panel).to_contain_text("اذكر النتيجتين معًا")
            expect(panel.locator("table")).to_have_count(1)
            panel.screenshot(path=SHOTS / "3-without.png")

            # 4. The share of each factor.
            kind("أي العوامل أهم؟")
            page.locator("#da-outcome").select_option("V5")
            # Another question begins without the columns of the one before.
            expect(page.locator(".da-columns input:checked")).to_have_count(0)
            names = page.locator(".da-columns bdi").all_inner_texts()
            for name in ["ساعات المذاكرة", "المتوقع", "النوع"]:
                page.locator(".da-columns input").nth(names.index(name)).check()
            run("4-shares", "أكبر نصيب لـ«ساعات المذاكرة»", "وتقدمه على")
            expect(result.locator(".share-bars .chart-value")).to_have_count(3)

            # 5. A turning point.
            kind("نقطة التحول")
            page.locator("#da-focal").select_option("V4")
            page.locator("#da-outcome").select_option("V5")
            run("5-turning", "تتغير عند", "بعدها")
            expect(result.locator(".line-figure").first).to_be_attached()

            # 6. Numbers of a published study.
            shell.analyses(page)
            button("حلّل بحثًا منشورًا").click()
            study = page.get_by_role("region", name="حلّل بحثًا منشورًا")
            for i, (mode, text) in enumerate([("متوسطات مجموعات", "الطريقة الجديدة"), ("جدول ارتباطات", "السهولة"), ("نتائج تريد فحصها", "تم فحص 5")]):
                study.get_by_role("radio", name=mode).check()
                study.get_by_role("button", name="اكتب مثالًا").click()
                study.get_by_role("button", name="احسب").click()
                expect(result).to_contain_text(text)
                assert not wide()
                page.screenshot(path=SHOTS / f"6-study-{i + 1}.png", full_page=True)
            study.get_by_role("textbox", name="الصق النتائج").fill("t(20) = 1.00, p < .05\nكلام فقط")
            expect(study).to_contain_text("سطور لم يفهمها")
            study.get_by_role("button", name="احسب").click()
            expect(result).to_contain_text("أرقام لا تتناسب")

            # English and a small window. Every result is among the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            expect(page.get_by_role("region", name="Result", exact=True)).to_contain_text("These do not fit")
            assert not wide()
            page.screenshot(path=SHOTS / "7-english.png", full_page=True)
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Show it in Output").first.click()
            for title in ["When two people disagree", "Who really answered?", "(without 8 people)", "The share of each factor", "Turning point", "Numbers of a published study"]:
                expect(page.get_by_text(title).first).to_be_visible()
            page.screenshot(path=SHOTS / "8-outputs.png")

            # All of them in Word and Excel, with their tables and words.
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"six.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                shell.export_all(page, name)
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("differ_curve", "undefined", "NaN") if x in inside] + [x for x in ("Turning point", "The share of each predictor", "ساعات المذاكرة") if x not in inside]
                assert not missing, missing
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            assert not errors, errors
        print("Six questions: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
