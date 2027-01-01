#!/usr/bin/env python3
"""Answers that need a word from the person: words among numbers, one answer written in several ways, small groups, and names that stand in another row.

The expected numbers are calculated here, from the file, without the app or R.
Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import csv
import os
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14909, 14910
SEX = ["ذكر", "أنثى", "انثى", "أنثى ", "أنثي"]
DEGREES = ["دكتوراه", "ماجستير", "ماجستير", "بكالوريوس"]
AGES = {3: "30 سنة", 8: "٢٥ عامًا", 11: "لا أذكر", 19: "لا أذكر"}


def people():
    """Made-up answers. The names stand in the second row, under the codes that a form gave them."""
    rows = []
    for i in range(40):
        woman = i % 2
        rows.append([AGES.get(i, 20 + i * 7 % 23), SEX[1 + (i // 2) % 4] if woman else SEX[0], 50 + i * 11 % 29 + 6 * woman, DEGREES[i % 8] if i % 8 < 3 and i > 4 else DEGREES[3]])
    return rows


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    rows, data, thesis = people(), work / "المعلمون.csv", work / "رسالتي.tsout"
    with data.open("w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows([["Q1", "Q2", "Q3", "Q4"], ["العمر", "النوع", "الدرجة", "المؤهل"], *rows])
    before = data.read_bytes()
    ages = [{"30 سنة": 30, "٢٥ عامًا": 25, "لا أذكر": None}.get(age, age) for age, *_ in rows]
    known = [a for a in ages if a is not None]
    groups = [[score for _, sex, score, _ in rows if (sex == "ذكر") == man] for man in (True, False)]
    degrees = [[score for *_, score, degree in rows if (degree == "بكالوريوس") == first] for first in (True, False)]
    few = {d: sum(r[3] == d for r in rows) for d in ("دكتوراه", "ماجستير")}
    assert max(few.values()) < 10 <= len(degrees[0]), few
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
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            opened = page.locator(".sheet").filter(has=button("اعمل نسخة"))
            check = page.locator("section[aria-label='ما وجدناه']")
            result = page.locator("section[aria-label='النتيجة']")
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def run():
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                said = result.inner_text()
                shell.tables(page)  # what was done to the answers stands with the notes on the method
                return clean(said + result.inner_text())

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()

            # 1. The names stand in the second row, and the person sees it only after the file is open.
            expect(opened).to_contain_text("الصفوف: 41")
            button("أسماء الأعمدة غير صحيحة؟").click()
            page.locator(".da-names").select_option("2")
            expect(page.locator(".da-look")).to_contain_text("الدرجة")
            shot("1-names")
            button("استخدم هذا الملف").click()
            expect(opened).to_contain_text("الصفوف: 40")
            expect(page.locator(".recent li")).to_have_count(0)

            # 2. The words among the ages: the way there, a number for two of them, and no answer for the third.
            button("حدّد معناها: العمر").click()
            check.wait_for()
            word = lambda text: page.get_by_label(f"رقم «{text}»", exact=True)
            expect(check).to_contain_text("كلام وسط الأرقام")
            word("30 سنة").fill("ثلاثون")
            expect(button("استخدم عمود «العمر» كأرقام")).to_be_disabled()
            word("30 سنة").fill("٣٠")
            word("٢٥ عامًا").fill("25")
            assert not wide()
            shot("2-check")
            button("استخدم عمود «العمر» كأرقام").click()
            expect(check).to_contain_text("إجابات صحّحتها")
            expect(check.get_by_text("كلام وسط الأرقام")).to_have_count(0)

            # 3. One answer in several ways. The one that most people wrote is chosen, and another can be.
            ways = check.locator(".mend-ways")
            expect(ways).to_have_count(1)
            assert ways.locator("input").count() == 3, "the space at the end is no way of its own"
            expect(ways.get_by_label("«أنثى» (10)")).to_be_checked()
            ways.get_by_label("«انثى» (5)").check()
            ways.get_by_label("«أنثى» (10)").check()
            button("اجعلها إجابة واحدة: النوع، «أنثى»").click()
            expect(ways).to_have_count(0)
            expect(check).to_contain_text("أصبحت «أنثى»")
            shot("3-mended")

            # Two small groups become one with a name. A name that others gave as an answer cannot be used.
            expect(check).to_contain_text(f"عدد «دكتوراه» هو {few['دكتوراه']} فقط")
            button("اجمع فئات من «المؤهل» في فئة واحدة").click()
            form = check.get_by_role("form", name="اجمع فئات من «المؤهل» في فئة واحدة")
            expect(form.locator("input:checked")).to_have_count(2)
            name = form.get_by_label("اسم الفئة")
            expect(name).to_have_value("ماجستير ودكتوراه")
            name.fill("بكالوريوس")
            expect(form).to_contain_text("في العمود إجابة بهذا الاسم")
            expect(form.get_by_role("button", name="اجعلها فئة واحدة")).to_be_disabled()
            name.fill("دراسات عليا")
            assert not wide()
            shot("3-groups")
            form.get_by_role("button", name="اجعلها فئة واحدة").click()
            expect(check).to_contain_text("«ماجستير»، «دكتوراه» أصبحت «دراسات عليا»")

            # 4. The numbers are those of the file, and the result says what was done.
            shell.pick(page, "descriptives")
            page.get_by_label("العمر", exact=True).check()
            said = run()
            assert f"{statistics.mean(known):.3f}" in said and f"{statistics.stdev(known):.3f}" in said, said
            for words in ("في «العمر» كلام وسط الأرقام", "«30 سنة» = 30", "«٢٥ عامًا» = 25", "بلا إجابة: «لا أذكر» (عدد الخلايا: 2)"):
                assert words in said, (words, said)
            assert "«النوع»" not in said
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V3")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            said = run()
            for group in groups:
                assert f"{statistics.mean(group):.3f}" in said and f"{statistics.stdev(group):.3f}" in said, said
            assert "كانت مكتوبة بأكثر من شكل في «النوع»" in said and "«العمر»" not in said
            shot("4-result")
            page.locator("#da-group").select_option("V4")
            # Other groups can be the same people, so that is asked again.
            page.locator("input[name=da-paired]").first.check()
            said = run()
            for group in degrees:
                assert f"{statistics.mean(group):.3f}" in said and f"{statistics.stdev(group):.3f}" in said, said
            assert "جُمعت في «المؤهل» هذه الإجابات في فئة واحدة باسم «دراسات عليا»: «ماجستير»، «دكتوراه»" in said, said

            # 5. The thesis keeps it, and the file of the person was not touched.
            page.evaluate("(p) => { window.pick.save = p; }", str(thesis))
            page.keyboard.press("Control+s")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            page.keyboard.press("Control+n")
            expect(page.locator(".top-thesis")).to_have_count(0)
            page.evaluate("(p) => { window.pick.open = p; }", str(thesis))
            page.keyboard.press("Control+o")
            expect(page.locator(".top-thesis")).to_contain_text("رسالتي")
            shell.go(page, "data")
            if button("أكمل من حيث توقفت").count():
                button("أكمل من حيث توقفت").click()
            shell.side(page, "راجع البيانات")
            expect(check).to_contain_text("إجابات صحّحتها")
            assert data.read_bytes() == before

            # 6. Each of the three can be taken back, and the words are there again. Nobody who was left out comes back with them.
            out = check.get_by_role("group", name="اترك أشخاصًا خارج التحليل")
            out.locator("select").first.select_option(label="النوع")
            out.locator("select").last.select_option("أنثى")
            out.get_by_role("button", name="اتركهم خارج التحليل").first.click()
            expect(out).to_contain_text("خارج التحليل: 20، وداخله: 20")
            undo = check.locator(".qn-list button", has_text="تراجع")
            expect(undo).to_have_count(3)
            undo.last.click()
            expect(check).to_contain_text(f"عدد «دكتوراه» هو {few['دكتوراه']} فقط")
            expect(undo).to_have_count(2)
            undo.first.click()
            expect(check).to_contain_text("كلام وسط الأرقام")
            expect(undo).to_have_count(1)
            undo.first.click()
            expect(check.get_by_text("إجابات صحّحتها")).to_have_count(0)
            expect(out).to_contain_text("خارج التحليل: 20، وداخله: 20")
            back = out.get_by_role("button", name=re.compile("^أرجعهم"))
            expect(back).to_have_count(3)
            for left in (2, 1, 0):
                back.first.click()
                expect(back).to_have_count(left)
            expect(ways).to_have_count(1)
            assert not errors, errors
        print("passed", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
