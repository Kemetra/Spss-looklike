#!/usr/bin/env python3
"""The agreement of raters and of experts, and one question repeated for many results. Both languages.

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

from data_analysis import DESKTOP, ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14551, 14552


def made_up_file(folder):
    """Two coders, four markers, eight items judged by experts, and a way of teaching that helps in one result."""
    rnd = random.Random(8)
    rows = ["المرمز الأول,المرمز الثاني,المصحح 1,المصحح 2,المصحح 3,ف1,ف2,الطريقة,ساعات المذاكرة,القراءة,الكتابة,الحساب"]
    kinds = ["بصري", "لفظي", "مختلط"]
    for i in range(90):
        first = kinds[i % 3]
        second = first if rnd.random() < 0.8 else kinds[(i + 1) % 3]
        true = rnd.gauss(14, 3)
        marks = [min(20, max(0, round(true + shift + rnd.gauss(0, 1), 1))) for shift in (0, 0.3, -3)]
        new, hours = i % 2, round(rnd.uniform(0, 10), 1)
        scores = [round(v, 1) for v in (50 + 9 * new + rnd.gauss(0, 6), 40 + 2 * hours + rnd.gauss(0, 5), rnd.gauss(50, 6))]
        rows.append(",".join(map(str, [first, second, *marks, "مناسبة" if i % 10 else "غير مناسبة", "مناسبة" if i % 2 else "تحتاج تعديلًا", "جديدة" if new else "قديمة", hours, *scores])))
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
            page.set_default_timeout(15000)
            expect.set_options(timeout=15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            kind = lambda name: page.locator(".da-kinds").get_by_role("radio", name=name).check()
            task = lambda name: page.locator("label", has_text=name).get_by_role("radio").check()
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
                inside = result.inner_text()
                assert not [x for x in ("undefined", "NaN", "V1", "V2", "V3") if x in inside], inside
                result.screenshot(path=SHOTS / f"{shot}.png")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="تحليل بياناتي").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            # 1. Raters: words, then marks, then experts, each with its own columns.
            kind(KINDS["raters"])
            pick("المرمز الأول", "المرمز الثاني")
            run("1-coders", "كابا كوهين", "المرمز الأول")
            task("إجابات لها ترتيب")
            expect(page.locator(".da-columns bdi", has_text="المرمز الأول")).to_have_count(0)
            task("درجات أو كميات")
            pick("المصحح 1", "المصحح 2", "المصحح 3")
            run("2-marks", "نفس الدرجة، محكم واحد", "أكثر تشددًا")
            task("خبراء حكّموا فقرات الاستبيان")
            pick("ف1", "ف2")
            expect(page.get_by_text("اختر إجابة واحدة على الأقل تعني القبول.")).to_be_visible()
            page.get_by_role("checkbox", name="مناسبة", exact=True).check()
            run("3-experts", "صدق المحتوى", "«ف2»")

            # 2. Many results: a comparison, then a relationship.
            kind(KINDS["outcomes"])
            page.locator("#da-group").select_option("V8")
            pick("القراءة", "الكتابة", "الحساب")
            run("4-many-groups", "كوهين د", "«القراءة»")
            expect(result.locator(".line-figure").first).to_be_visible()
            page.locator("#da-group").select_option("V9")
            run("5-many-relations", "معامل الارتباط (r)", "«الكتابة»")

            # English and a small window, then every result among the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            english = page.get_by_role("region", name="Result", exact=True)
            expect(english).to_contain_text("related to")
            assert not wide()
            english.screenshot(path=SHOTS / "6-english.png")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Show it in Output").first.click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            page.screenshot(path=SHOTS / "7-outputs.png", full_page=True)

            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"raters.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                page.get_by_role("group", name="Put the whole list in:").get_by_role("button", name=name).click()
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("undefined", "NaN") if x in inside] + [x for x in (*TITLES, "ساعات المذاكرة") if x not in inside]
                assert not missing, missing
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            assert not errors, errors
        print("Raters and many results: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {"raters": "هل المحكمون متفقون؟", "outcomes": "نتائج كثيرة في جدول واحد"}
TITLES = ["Agreement between raters", "Many results in one table"]

if __name__ == "__main__":
    sys.exit(main())
