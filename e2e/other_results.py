#!/usr/bin/env python3
"""Results with three answers or more, counts, waiting times, and a weighted sample. Both languages.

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

from data_analysis import DESKTOP, ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14581, 14582


def made_up_file(folder):
    """People who are more or less keen, how satisfied they are, why they came, and when they left."""
    rnd = random.Random(21)
    rows = ["الطريقة,الدافعية,الرضا,السبب,أيام الغياب,الشهور,ترك الدراسة,النوع"]
    for i in range(160):
        new, keen = i % 2, round(min(5, max(1, rnd.gauss(3, 0.9))), 1)
        felt = keen + 0.6 * new + rnd.gauss(0, 0.9)
        level = "فاتر" if felt < 2.7 else "معتدل" if felt < 3.8 else "متحمس"
        why = rnd.choices(["العمل", "الأسرة", "الدراسة"], [1, math.exp(keen - 3), math.exp(0.8 * new)])[0]
        absent = int(rnd.gammavariate(1.6, math.exp(1.6 - 0.4 * (keen - 3)) / 1.6))
        leaves, seen = 1 + int(rnd.expovariate(1 / (9 * math.exp(0.3 * (keen - 3) + 0.7 * new)))), rnd.randint(8, 24)
        rows.append(",".join(map(str, ["جديدة" if new else "معتادة", keen, level, why, absent, min(leaves, seen), "نعم" if leaves <= seen else "لا", "أنثى" if rnd.random() < 0.7 else "ذكر"])))
    path = Path(folder) / "متابعة.csv"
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
            page = browser.new_page(viewport={"width": 1280, "height": 3400}, device_scale_factor=2)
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
                # The last list; the one above it holds what is known about the population.
                boxes = page.locator(".da-columns").last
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

            # The app does not know these words, so nothing runs before the person has put them in order.
            kind(KINDS["many_answers"])
            page.locator("#da-outcome").select_option("V3")
            pick("الدافعية", "الطريقة")
            expect(button("شغّل التحليل")).to_be_disabled()
            order = page.locator(".answer-order li")
            for place, word in enumerate(("فاتر", "معتدل", "متحمس")):
                while order.nth(place).inner_text().strip() != word:
                    button(f"حرّك {word} نحو الأقل").click()
            page.get_by_label("هذا هو الترتيب الصحيح").check()
            run("1-ordered", "أرجحية إجابة أعلى", "«فاتر»، «معتدل»، «متحمس»")
            task("لا، هي مختلفة فقط")
            page.locator("#da-outcome").select_option("V4")
            page.get_by_role("radio", name="العمل", exact=True).check()
            pick("الدافعية", "الطريقة")
            run("2-unordered", "بدلًا من «العمل»")

            kind(KINDS["counts"])
            page.locator("#da-outcome").select_option("V5")
            pick("الدافعية", "الطريقة")
            run("3-counts", "العدد المتوقع", "ذي الحدين السالب")

            kind(KINDS["waiting"])
            page.locator("#da-outcome").select_option("V6")
            page.locator("#da-other").select_option("V7")
            pick()
            expect(button("شغّل التحليل")).to_be_disabled()
            page.get_by_role("radio", name="نعم", exact=True).check()
            run("4-waiting", "حدث الأمر («نعم»)")
            expect(result.locator("svg.line-figure")).to_be_visible()
            page.locator("#da-group").select_option("V1")
            pick("الدافعية")
            run("5-waiting-groups", "لوج-رانك", "انحدار كوكس")
            expect(result.locator("svg.line-figure path")).to_have_count(2)

            kind(KINDS["weighted"])
            page.get_by_role("group", name="ماذا تعرف عن المجتمع كله؟").get_by_role("checkbox", name="النوع").check()
            page.locator(".share-line", has_text="أنثى").locator("input").fill("50")
            page.locator(".share-line", has_text="ذكر").locator("input").fill("40")
            expect(page.get_by_text("يجب أن يكون 100%")).to_be_visible()
            pick("الدافعية", "الرضا")
            page.locator("#da-group").select_option("V1")
            expect(button("شغّل التحليل")).to_be_disabled()
            page.locator(".share-line", has_text="ذكر").locator("input").fill("50")
            run("6-weighted", "متوسط «الدافعية»", "بالأوزان", "للأوزان ثمن")

            # English and a small window, then every result among the outputs.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1024, "height": 680})
            english = page.get_by_role("region", name="Result", exact=True)
            expect(english).to_contain_text("The weights have a price")
            assert not wide()
            english.screenshot(path=SHOTS / "7-english.png")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", folder])
            button("Show it in Output").first.click()
            for title in TITLES:
                expect(page.get_by_text(title).first).to_be_visible()
            page.screenshot(path=SHOTS / "8-outputs.png", full_page=True)

            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                target = Path(folder) / f"other.{ending}"
                page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(target)])
                page.get_by_role("group", name="Put the whole list in:").get_by_role("button", name=name).click()
                expect(page.locator("[role=status]", has_text=f".{ending}")).to_be_visible()
                with zipfile.ZipFile(target) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                missing = [x for x in ("undefined", "NaN") if x in inside] + [x for x in (*TITLES, "معتدل") if x not in inside]
                assert not missing, missing
                if os.environ.get("KEEP"):
                    (Path(os.environ["KEEP"]) / target.name).write_bytes(target.read_bytes())
            assert not errors, errors
        print("Other kinds of results: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


# The names of the choices on the screen, and the titles of the results in English.
KINDS = {
    "many_answers": "نتيجة لها ثلاث إجابات أو أكثر",
    "counts": "نتيجة عبارة عن عدد",
    "waiting": "كم من الوقت حتى يحدث شيء",
    "weighted": "تصحيح عينة لا تشبه المجتمع",
}
TITLES = ["A result with three answers or more", "A result that counts something", "How long until it happens", "The sample with weights"]

if __name__ == "__main__":
    sys.exit(main())
