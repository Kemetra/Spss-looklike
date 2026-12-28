#!/usr/bin/env python3
"""One made-up study that is run three times by real R. The second run differs only in its form, and the third one in a code,
a missing answer and a way of calculating: the page names these three, and nothing where only the form differs. One number that
is changed in a saved file sounds the alarm.

Needs R, Node and Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 15831, 15832
WORDS = {5: "موافق بشدة", 4: "موافق", 3: "محايد", 2: "غير موافق", 1: "غير موافق بشدة"}
TRUST, USE = [f"الثقة [{x}]" for x in ("أثق به", "أعتمد عليه", "يفي بوعده")], [f"الاستخدام [{x}]" for x in ("أستخدمه كل يوم", "أفتحه أولًا", "أنصح به")]


def answers():
    """70 invented people. The age of 9 of them is 99, which looks like an age."""
    rnd = random.Random(5)
    rows = [["النوع", "العمر", *TRUST, *USE]]
    for i in range(70):
        level = rnd.gauss(0.3 * (i % 2), 0.8)
        item = lambda more: WORDS[min(5, max(1, round(3.3 + level + more + rnd.gauss(0, 0.7))))]
        rows.append(["ذكر" if i % 2 else "أنثى", "99" if i % 8 == 3 else str(rnd.randint(19, 58)), *(item(0) for _ in TRUST), *(item(0.2) for _ in USE)])
    return rows


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    head, *people = answers()
    turned = people[:]
    random.Random(9).shuffle(turned)
    files = {}
    for name, rows in {"one": people, "two": turned, "three": people}.items():
        (work / name).mkdir()
        files[name] = work / name / "الاستبيان.csv"
        files[name].write_text("\n".join(",".join(r) for r in [head, *rows]) + "\n", encoding="utf-8")
    saved = {name: work / name / "الرسالة.tsout" for name in files}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            pick = lambda **paths: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in paths.items()})
            main_part = page.locator(".main-content")
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s)
            said = lambda: clean(main_part.inner_text())

            def run():
                button("شغّل التحليل").click()
                expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=90000)

            def compare_groups():
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option("S1")
                page.locator("#da-group").select_option("V1")
                page.locator("input[name=da-paired]").first.check()
                run()

            def reliability():
                shell.side(page, "جهّز الاستبيان")
                button("الثبات").first.click()
                run()

            def regression(robust, no_age):
                shell.pick(page, "regression")
                page.locator("#da-outcome").select_option("S2")
                form = page.locator(".an-form")
                for name in ("الثقة", "العمر"):
                    form.get_by_label(name, exact=True).check()
                asked = form.locator("label", has_text="99")
                expect(asked.first).to_be_visible()
                if asked.first.locator("input").is_checked() != no_age:
                    asked.first.click()
                if robust:
                    form.get_by_label("استخدم أخطاء معيارية متينة (HC3)").check()
                run()

            def study(name, middle="3", no_age=False, robust=False, isTurned=False):
                """The whole study from its data file to a saved thesis."""
                pick(open=files[name], save=saved[name])
                shell.go(page, "data")
                page.keyboard.press("Control+o")
                button("استخدم هذا الملف").click()
                shell.side(page, "جهّز الاستبيان")
                page.get_by_label("الرقم: محايد", exact=True).select_option(middle)
                button("اعتمد هذه الأرقام").click()
                for axis in ("الثقة", "الاستخدام"):
                    button(f"راجع «{axis}» (الفقرات: 3)").click()
                    button("احفظ المحور").click()
                    page.get_by_text("يمكنك الآن استخدام الدرجة").wait_for()
                steps = [compare_groups, reliability, lambda: regression(robust, no_age)]
                for step in reversed(steps) if isTurned else steps:
                    step()
                shell.file_menu(page, "save-as")
                page.wait_for_timeout(500)
                assert len([i for i in json.loads(saved[name].read_text(encoding="utf-8"))["items"] if i["kind"] == "analysis"]) == 3, name

            def beside(earlier):
                pick(open=earlier)
                button("اختر رسالة محفوظة").click()
                expect(button("اختر رسالة محفوظة")).to_be_enabled(timeout=30000)
                page.get_by_text("تُعد الأرقام واحدة").wait_for()

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()

            study("one")
            shell.file_menu(page, "new")
            study("two", isTurned=True)

            # 1. Another order of the people and of the results is no difference in the study.
            shell.go(page, "outputs")
            shell.more(page, "قارن نسختين من البيانات أو الدراسة")
            page.get_by_role("tab", name="الدراسة كلها").click()
            beside(saved["one"])
            shot("1-form")
            for words in ("لا اختلاف في الدراسة", "ترتيب النتائج مختلف", "ترتيب الصفوف في ملف البيانات مختلف", "كان ملف البيانات في مكان آخر"):
                assert words in said(), (words, said())
            for words in ("ما اختلف في الدراسة\n", "ولا يوجد سبب مسجّل", "لم يستطع البرنامج فتحهما"):
                assert words not in said(), (words, said())

            # 2. One number of the earlier file is changed by hand: nothing says why, so the page is loud about it.
            doc = json.loads(saved["one"].read_text(encoding="utf-8"))
            doc["items"][0]["result"]["tables"][0]["rows"][0]["cells"][1] += 0.01
            bad = work / "one" / "معدّلة.tsout"
            bad.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
            beside(bad)
            expect(page.get_by_role("alert")).to_contain_text("أرقام مختلفة ولا يوجد سبب مسجّل")
            expect(page.get_by_role("alert").locator("li")).to_have_count(1)
            shot("2-alarm")

            # 3. Three planted changes, each named with what it was and what it is, and with the results that it reaches.
            shell.file_menu(page, "new")
            study("three", middle="2", no_age=True, robust=True)
            shell.go(page, "outputs")
            shell.more(page, "قارن نسختين من البيانات أو الدراسة")
            page.get_by_role("tab", name="الدراسة كلها").click()
            beside(saved["one"])
            shot("3-planted")
            text = said()
            for words in ("«محايد» كانت 3 وصارت 2", "الأرقام التي تعني «بلا إجابة» في «العمر»: من قبل لا يوجد، والآن 99", "الأخطاء المعيارية المتينة (HC3): من قبل لا، والآن نعم"):
                assert words in text, (words, text)
            assert "ولا يوجد سبب مسجّل" not in text and "لا اختلاف في الدراسة" not in text, text
            causes = page.locator(".sheet", has=page.get_by_role("heading", name="ما اختلف في الدراسة", exact=True))
            reached = {clean(d.locator("h3").inner_text()).split(":")[0]: d.locator("li").count() for d in causes.locator(":scope > div").all()}
            assert sorted(reached.values()) == [1, 1, 3], reached
            page.locator(".disclosure-btn", has_text="الأرقام من قبل والآن").first.click()
            expect(page.locator(".cmp-old").first).to_be_visible()
            shot("4-numbers")

            # 4. The same in English, on a small window and in the dark, without anything cut off.
            page.get_by_role("button", name=re.compile("English")).first.click()
            for words in ("“محايد” was 3, now 2", "none before, 99 now", "Robust standard errors (HC3): no before, yes now"):
                assert words in said(), (words, said())
            shot("5-english")
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            page.set_viewport_size({"width": 900, "height": 640})
            assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            shot("6-small")

            # 5. The two files stay as they were.
            assert json.loads(saved["one"].read_text(encoding="utf-8"))["items"][0]["result"]["tables"][0]["rows"][0]["cells"][1] != doc["items"][0]["result"]["tables"][0]["rows"][0]["cells"][1]
            assert not errors, errors
        print("Two runs of one study: form changes named as form, three planted changes and one altered number found. All checks passed. Screenshots:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
