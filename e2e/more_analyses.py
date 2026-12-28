#!/usr/bin/env python3
"""Six more analyses of a thesis, and axes made from a factor analysis. Both languages.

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
BRIDGE, UI = 14561, 14562


def made_up_file(folder):
    """A taught group and a usual one before and after, devices to tick, and six items of two axes."""
    rnd = random.Random(12)
    rows = ["الطريقة,قبل,بعد,السن,هاتف,كمبيوتر,التطبيقات,ناجح," + ",".join(f"س{i}" for i in range(1, 7))]
    for i in range(120):
        new, own = i % 2, rnd.gauss(50, 8)
        before, after = round(own + rnd.gauss(0, 3)), round(own + 2 + 7 * new + rnd.gauss(0, 4))
        apps = "؛ ".join(a for a, p in (("واتساب", 0.8), ("زووم", 0.5)) if rnd.random() < p)
        axes = [rnd.gauss(0, 1), rnd.gauss(0, 1)]
        # The third item is worded in reverse.
        items = [min(5, max(1, round(3 + (-1 if j == 2 else 1) * 0.9 * axes[j // 3] + rnd.gauss(0, 0.6)))) for j in range(6)]
        rows.append(",".join(map(str, ["جديدة" if new else "معتادة", before, after, round(20 + own / 10 + rnd.gauss(0, 2)), "هاتف" if rnd.random() < 0.8 else "", "كمبيوتر" if rnd.random() < 0.3 + 0.4 * new else "", apps, "نعم" if after > 52 else "لا", *items])))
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
            task = lambda name: page.locator("label", has_text=name).get_by_role("radio").check()
            result = page.get_by_role("region", name="النتيجة", exact=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def pick(*wanted):
                boxes = page.locator(".da-columns").first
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

            kind(KINDS["mixed_design"])
            page.locator("#da-group").select_option("V1")
            pick("قبل", "بعد")
            run("1-before-after", "يختلف بين مجموعات", "«جديدة»: ارتفع المتوسط")
            shell.answer(page)
            expect(result.locator("figure svg").first).to_be_visible()
            shell.tables(page)

            kind(KINDS["blocks"])
            page.locator("#da-outcome").select_option("V3")
            pick("الطريقة", "قبل", "السن")
            expect(page.get_by_text("استخدم خطوتين أو أكثر")).to_be_visible()
            expect(button("شغّل التحليل")).to_be_disabled()
            page.locator("label", has_text="الطريقة").locator("select").select_option("2")
            run("2-steps", "الخطوة 2 تضيف «الطريقة»")

            kind(KINDS["partial"])
            pick("قبل", "بعد")
            page.get_by_role("group", name="ما الذي نثبته؟").get_by_role("checkbox", name="السن").check()
            run("3-partial", "مع تثبيت «السن»")

            kind(KINDS["known_number"])
            pick("بعد")
            page.get_by_label("المتوسط المعروف").fill("50")
            run("4-known-mean", "الرقم المعروف", "كوهين د")
            task("نسبة مئوية")
            page.locator("#da-outcome").select_option("V8")
            page.get_by_role("radio", name="نعم", exact=True).check()
            page.get_by_label("النسبة المعروفة").fill("150")
            expect(page.get_by_text("اكتب نسبة بين 0 و100.")).to_be_visible()
            page.get_by_label("النسبة المعروفة").fill("50")
            run("5-known-share", "النسبة المعروفة")

            kind(KINDS["many_choices"])
            pick("هاتف", "كمبيوتر")
            page.locator("#da-group").select_option("V1")
            run("6-ticks", "الأكثر اختيارًا", "«كمبيوتر»")
            task("كل الاختيارات في عمود واحد")
            page.locator("#da-outcome").select_option("V7")
            run("7-list", "واتساب", "زووم")

            kind(KINDS["steadiness"])
            pick("س4", "س5", "س6")
            run("8-omega", "أوميغا", "لامدا 6")
            task("مرتين بينهما وقت")
            pick("قبل", "بعد")
            run("9-twice", "أصغر تغير حقيقي", "تحرك الجميع معًا")

            # The axes that the app found become axes of the file, with the item in reverse turned round.
            kind(KINDS["find_factors"])
            pick(*[f"س{i}" for i in range(1, 7)])
            run("10-axes", "المحور 1", "المحور 2")
            shell.about(page, "كوّن المحاور")
            panel = page.get_by_role("region", name="تكوين هذه المحاور في ملفي")
            expect(panel.locator("label", has_text="س3")).to_contain_text("معكوسة")
            first = "الدافعية" if panel.locator("fieldset").first.inner_text().find("س3") >= 0 else "الثقة"
            panel.get_by_label("اسم المحور 1").fill(first)
            panel.get_by_label("اسم المحور 2").fill("الثقة" if first == "الدافعية" else "الدافعية")
            panel.screenshot(path=SHOTS / "11-name-axes.png")
            button("تكوين المحاور").click()
            expect(panel).to_contain_text("تم تكوين")
            page.get_by_role("button", name="فحص ثباتها").click()
            button("شغّل التحليل").click()
            expect(result).to_contain_text("ألفا")
            assert "سالب" not in result.text_content()
            kind(KINDS["steadiness"])
            task("مرتين بينهما وقت")
            pick("قبل", "بعد")
            run("12-twice-again", "تحرك الجميع معًا")

            # English and a small window, then every result among the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            english = page.get_by_role("region", name="Result", exact=True)
            expect(english).to_contain_text("Everyone together moved")
            assert not wide()
            english.screenshot(path=SHOTS / "13-english.png")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Show it in Output").first.click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            page.screenshot(path=SHOTS / "14-outputs.png", full_page=True)

            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"more.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                shell.export_all(page, name)
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("undefined", "NaN") if x in inside] + [x for x in (*TITLES, "كمبيوتر") if x not in inside]
                assert not missing, missing
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            assert not errors, errors
        print("Six more analyses: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {
    "mixed_design": "مجموعات قبل وبعد (تصميم مختلط)",
    "blocks": "عوامل تدخل على خطوات (الانحدار الهرمي)",
    "partial": "علاقة مع تثبيت شيء آخر",
    "known_number": "مقارنة برقم معروف",
    "many_choices": "أسئلة «اختر كل ما ينطبق»",
    "steadiness": "طرق أكثر لفحص الثبات",
    "find_factors": "اكتشف المحاور من الفقرات",
}
TITLES = ["More ways to check reliability", "Groups before and after", "Factors that enter in steps", "Comparison with a known number", "Questions with several answers"]

if __name__ == "__main__":
    sys.exit(main())
