#!/usr/bin/env python3
"""Items of a test, preferences, a map of answers, a trend that changes, groups of people, published studies
together, and one picture of every effect. Both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import math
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
BRIDGE, UI = 14571, 14572
KEY = "بأدجأب"
CITIES = {"القاهرة": (5, 2, 2, 1), "الإسكندرية": (2, 5, 1, 2), "أسوان": (1, 2, 5, 2), "طنطا": (2, 2, 2, 4)}
SPORTS = ("كرة القدم", "السباحة", "المشي", "التنس")
DRINKS = {"شاي": 0.9, "قهوة": 0.5, "عصير": -0.4, "ماء": -1.0}


def made_up_file(folder):
    rnd = random.Random(5)
    head = [f"سؤال {i}" for i in range(1, 7)] + list(DRINKS) + ["شاي أم قهوة", "شاي أم عصير", "قهوة أم عصير", "المدينة", "الرياضة", "الشهر", "الزيارات", "النوم", "الحركة", "التغذية", "النوع"]
    rows, wave = [",".join(head)], 0
    for i in range(150):
        able = rnd.gauss(0, 1.2)
        answers = [k if rnd.random() < 1 / (1 + math.exp(-1.6 * (able - 0.3 * j + 0.6))) else rnd.choice([x for x in "أبجد" if x != k]) for j, k in enumerate(KEY)]
        liking = {d: s - math.log(-math.log(rnd.random())) for d, s in DRINKS.items()}
        order = sorted(DRINKS, key=lambda d: -liking[d])
        pairs = [max(two, key=liking.get) for two in (("شاي", "قهوة"), ("شاي", "عصير"), ("قهوة", "عصير"))]
        city = rnd.choice(list(CITIES))
        sport = rnd.choices(SPORTS, CITIES[city])[0]
        wave = 0.3 * wave + rnd.gauss(0, 3)
        month = [f"{2022 + i // 12}{i % 12 + 1:02d}", f"{100 + 0.5 * i + (18 if i >= 20 else 0) + wave:.1f}"] if i < 36 else ["", ""]
        healthy = i % 5 < 2
        habits = [f"{rnd.gauss(8 if healthy else 5, 0.7):.1f}", f"{rnd.gauss(60 if healthy else 25, 9):.0f}", f"{rnd.gauss(7.5 if healthy else 5, 0.8):.1f}"]
        rows.append(",".join([*answers, *(str(order.index(d) + 1) for d in DRINKS), *pairs, city, sport, *month, *habits, "ذكر" if rnd.random() < (0.6 if healthy else 0.45) else "أنثى"]))
    path = Path(folder) / "متنوع.csv"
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
            expect.set_options(timeout=20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            kind = lambda name: shell.choose(page, name)
            task = lambda name: page.locator("label", has_text=name).get_by_role("radio").check()
            result = page.get_by_role("region", name="النتيجة", exact=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def pick(*wanted):
                boxes = page.locator(".da-columns")
                names = boxes.locator("bdi").all_inner_texts()
                assert set(wanted) <= set(names), (wanted, names)
                for i, name in enumerate(names):
                    boxes.locator("input").nth(i).set_checked(name in wanted)

            def choose(field, name):
                """A column by its name."""
                page.locator(field).select_option(label=name)

            def run(shot, *texts, press="شغّل التحليل"):
                page.screenshot(path=SHOTS / f"{shot}-form.png", full_page=True)
                button(press).click()
                for text in texts:
                    expect(result).to_contain_text(text)
                assert not wide()
                inside = result.text_content()
                assert not [x for x in ("undefined", "NaN", "V1", "V2", "cluster", "period") if x in inside], inside
                result.screenshot(path=SHOTS / f"{shot}.png")
                # Published numbers have a page of their own, with everything in one view.
                views = page.locator(".an-answer").count() > 0
                if views:
                    shell.answer(page)
                expect(result.locator("figure svg, figure .share-bar, figure").first).to_be_visible()
                if views:
                    result.screenshot(path=SHOTS / f"{shot}-summary.png")
                    shell.tables(page)

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()

            kind(KINDS["test_items"])
            pick(*[f"سؤال {i}" for i in range(1, 7)])
            expect(button("شغّل التحليل")).to_be_disabled()
            page.get_by_label("مفتاح الإجابة كله مرة واحدة").fill("ب أ د")
            button("املأ").click()
            expect(page.get_by_text("هذا المفتاح غير مناسب")).to_be_visible()
            page.get_by_label("مفتاح الإجابة كله مرة واحدة").fill(" ".join(KEY))
            button("املأ").click()
            page.screenshot(path=SHOTS / "1-test-form.png", full_page=True)
            button("شغّل التحليل").click()
            expect(result).to_contain_text("KR-20")
            expect(result).to_contain_text("(الصحيحة)")
            result.screenshot(path=SHOTS / "1-test.png")

            kind(KINDS["preferences"])
            pick(*DRINKS)
            run("2-ranks", "يأتي «شاي» أولًا")
            task("اختاروا واحدًا من اثنين، عدة مرات")
            pick("شاي أم قهوة", "شاي أم عصير", "قهوة أم عصير")
            run("3-pairs", "برادلي-تيري")

            kind(KINDS["answer_map"])
            choose("#da-outcome", "المدينة")
            choose("#da-group", "الرياضة")
            run("4-map", "توجد علاقة بين إجابات", "«القاهرة - كرة القدم»")

            kind(KINDS["trend_change"])
            choose("#da-outcome", "الزيارات")
            choose("#da-group", "الشهر")
            page.get_by_label("أول فترة بعد التغيير").fill("202309")
            run("5-trend", "ارتفع «الزيارات» فجأة")

            kind(KINDS["clusters"])
            pick("النوم", "الحركة", "التغذية")
            run("6-groups", "المجموعة 1", "أعلى في «النوم»")

            # Results with an effect size, for the picture of all of them.
            kind(KINDS["compare_groups"])
            choose("#da-outcome", "النوم")
            choose("#da-group", "النوع")
            task("لا، أشخاص مختلفون")
            button("شغّل التحليل").click()
            expect(result).to_contain_text("كوهين")
            kind(KINDS["correlation"])
            pick("النوم", "الحركة", "التغذية")
            button("شغّل التحليل").click()
            expect(result).to_contain_text("بيرسون")

            shell.analyses(page)
            button("حلّل بحثًا منشورًا").click()
            task("عدة دراسات معًا")
            button("اكتب مثالًا").click()
            run("7-studies", "بتجميع الدراسات", "كل الدراسات معًا", press="احسب")
            page.get_by_label("ماذا تعطيك الدراسات؟").select_option("ratios")
            expect(button("احسب")).to_be_disabled()
            button("اكتب مثالًا").click()
            run("8-ratios", "بتجميع الدراسات", press="احسب")

            page.locator(".nav-item", has_text="المخرجات").click()
            shell.more(page, "كل النتائج في صورة واحدة")
            picture = page.get_by_role("region", name="كل النتائج في صورة واحدة", exact=True)
            expect(picture).to_contain_text("d كوهين")
            expect(picture).to_contain_text("«النوم» مع «الحركة»")
            assert not wide()
            picture.screenshot(path=SHOTS / "9-effects.png")

            # English and a small window, then every result in a file.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            english = page.get_by_role("region", name="All the effects in one picture", exact=True)
            expect(english).to_contain_text("Correlation (r)")
            assert not wide()
            english.screenshot(path=SHOTS / "10-english.png")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Close").click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            page.get_by_text(TITLES[2]).first.click()
            page.screenshot(path=SHOTS / "11-outputs.png", full_page=True)
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"survey.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                shell.export_all(page, name)
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("undefined", "NaN") if x in inside] + [x for x in (*TITLES, "القاهرة") if x not in inside]
                assert not missing, missing
            assert not errors, errors
        print("Tests, preferences and studies: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {
    "test_items": "أسئلة الاختبار",
    "preferences": "ماذا يفضل الناس؟",
    "answer_map": "خريطة الإجابات",
    "trend_change": "هل تغير الاتجاه عبر الزمن؟",
    "clusters": "تقسيم الأشخاص إلى مجموعات (التحليل العنقودي)",
    "compare_groups": "المقارنة بين المجموعات",
    "correlation": "العلاقة بين الأعمدة",
}
TITLES = ["The items of a test", "What people prefer", "Map of the answers", "A change in a trend", "Groups of people with alike answers", "Published studies put together"]

if __name__ == "__main__":
    sys.exit(main())
