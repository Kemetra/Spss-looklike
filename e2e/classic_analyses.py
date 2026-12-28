#!/usr/bin/env python3
"""A result with two answers, two groupings together with a column held constant, the axes behind the
items, and the check-up of a regression. Both languages.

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
BRIDGE, UI = 14535, 14536


def made_up_file(folder):
    """Hours raise the chance of passing, the way of teaching helps girls more, and eight items make two axes."""
    rnd = random.Random(8)
    rows = ["النجاح,النوع,الطريقة,ساعات المذاكرة,الدرجة قبل,الدرجة بعد,القلق,الدخل," + ",".join(f"س{i}" for i in range(1, 9))]
    for i in range(180):
        girl, way = i % 2, ["محاضرة", "مشروع", "نقاش"][i // 2 % 3]
        hours, before = round(rnd.uniform(0, 12), 1), round(rnd.gauss(50, 10), 1)
        passed = rnd.random() < 1 / (1 + 2.718 ** (3 - 0.5 * hours))
        after = round(20 + 0.7 * before + (8 if way == "مشروع" and girl else 0) + rnd.gauss(0, 5), 1)
        # Worry and income have nothing to do with each other, except for one person.
        worry, income = (90, 90) if i == 30 else (round(rnd.gauss(30, 4), 1), round(rnd.gauss(30, 4), 1))
        moods = [rnd.gauss(3, 0.9), rnd.gauss(3, 0.9)]
        answers = [min(5, max(1, round(moods[k // 4] + rnd.gauss(0, 0.6)))) for k in range(8)]
        rows.append(",".join(map(str, ["ناجح" if passed else "راسب", "أنثى" if girl else "ذكر", way, hours, before, after, worry, income, *answers])))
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

            def pick(*wanted):
                boxes = page.locator(".da-columns")
                names = boxes.locator("bdi").all_inner_texts()
                for i, name in enumerate(names):
                    boxes.locator("input").nth(i).set_checked(name in wanted)

            def run(shot, *texts):
                for role in page.locator(".da-role").all():
                    role.locator("input").first.check()
                page.screenshot(path=SHOTS / f"{shot}-form.png", full_page=True)
                button("شغّل التحليل").click()
                for text in texts:
                    expect(result).to_contain_text(text)
                assert not wide()
                inside = result.text_content()
                assert not [x for x in ("undefined", "NaN", "V1", "V2", "V3") if x in inside], inside
                result.screenshot(path=SHOTS / f"{shot}.png")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            # 1. A result with two answers. Only such columns are offered, and the answer is chosen.
            kind(KINDS["logistic"])
            page.locator("#da-outcome").select_option("V1")
            page.get_by_role("radio", name="ناجح", exact=True).check()
            pick("ساعات المذاكرة", "الطريقة")
            run("1-logistic", "ناجح", "ساعات المذاكرة")

            # 2. Two groupings together, with the score before held constant.
            kind(KINDS["factorial"])
            page.locator("#da-outcome").select_option("V6")
            page.locator("#da-group").select_option("V2")
            page.locator("#da-second").select_option("V3")
            page.get_by_label("لا، أشخاص مختلفون").check()
            page.locator(".da-preview summary", has_text="ثبّت أعمدة أرقام").click()
            pick("الدرجة قبل")
            run("2-factorial", "الطريقة", "الدرجة قبل")
            shell.answer(page)
            expect(result.locator(".line-figure, .figure").first).to_be_visible()
            shell.tables(page)

            # 3. The axes behind the items, by the number that the app suggests and by a chosen one.
            kind(KINDS["find_factors"])
            pick(*[f"س{i}" for i in range(1, 9)])
            run("3-factors", "س1", "KMO")
            count = page.get_by_label("كم محورًا؟ (اختياري)")
            count.fill("99")
            expect(page.get_by_text("اكتب عددًا صحيحًا أقل من عدد الفقرات.")).to_be_visible()
            count.fill("3")
            expect(result).to_contain_text("3")

            # 4. One person makes the relationship. The result says so, and the check-up under the regression shows who it is.
            kind("العلاقة بين عدة عوامل ونتيجة (الانحدار)")
            page.locator("#da-outcome").select_option("V8")
            pick("القلق")
            run("4-regression", "القلق")
            shell.answer(page)
            expect(result).to_contain_text("شخص واحد وحده يحسم الإجابة عن: القلق")
            expect(result).to_contain_text("ابدأ بالتنبيه المكتوب تحت «انتبه».")
            result.screenshot(path=SHOTS / "4-warning.png")
            shell.tables(page)
            expect(result).to_contain_text("وعدم وجود تنبيه لا يثبت أن النموذج يناسب البيانات")
            shell.about(page, "هل نثق فيه؟")
            panel = page.get_by_role("region", name="هل يمكن الثقة في هذا الانحدار؟")
            panel.get_by_role("button", name="اكشف عليه").click()
            expect(panel).to_contain_text("32")
            assert not wide()
            panel.screenshot(path=SHOTS / "4-checkup.png")

            # English and a small window, then every result among the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            english = page.get_by_role("region", name="Can this regression be trusted?")
            expect(english).to_contain_text("32")
            assert not wide()
            english.screenshot(path=SHOTS / "5-checkup-english.png")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Show it in Output").first.click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            page.screenshot(path=SHOTS / "6-outputs.png", full_page=True)

            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"classic.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                shell.export_all(page, name)
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("undefined", "NaN") if x in inside] + [x for x in (*TITLES, "ساعات المذاكرة") if x not in inside]
                assert not missing, missing
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            assert not errors, errors
        print("Classic analyses: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {"logistic": "نتيجة لها إجابتان (الانحدار اللوجستي)", "factorial": "المقارنة بعمودين معًا، أو مع تثبيت شيء", "find_factors": "اكتشف المحاور من الفقرات"}
TITLES = ["Logistic regression", "Comparison by groups together", "The axes behind the items", "Check-up of the regression"]

if __name__ == "__main__":
    sys.exit(main())
