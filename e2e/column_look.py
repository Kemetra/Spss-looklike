#!/usr/bin/env python3
"""One look at a column, or at two side by side, before an analysis: its picture, numbers and table, with the keyboard, in both languages, on a small and on a large file.

Needs Playwright for Python and a debug build of preview_bridge; no R. SHOW=folder keeps the pictures.
"""
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14795, 14796
CITIES = ["المنصورة", "طنطا", "دمياط"]

# Where the look begins in the visible page, what holds the keyboard, whether that is in sight, and how far the page is scrolled.
SIGHT = """() => {
  const main = document.querySelector('.main-content'), page = main.getBoundingClientRect(), at = document.activeElement;
  const held = at.getBoundingClientRect(), look = document.querySelector('.column-look h2').getBoundingClientRect();
  const middle = (held.top + held.bottom) / 2;
  return [look.top < page.top ? 9 : (look.top - page.top) / page.height, at.textContent, middle > page.top && middle < page.bottom, main.scrollTop];
}"""


def readers(rows, names="المدينة,العمر,ساعات القراءة,رضا القارئ,ملاحظة"):
    """Made-up readers of a library. Two live in a town of their own, and some wrote a note."""
    lines = [names]
    for i in range(rows):
        city = "رشيد" if i < 2 else CITIES[(i * 7 + i // 5) % 3]
        hours = "" if i % 29 == 7 else f"{1 + (i * i % 41) / 8 + (i % 3) / 2:.2f}"
        note = "شكرًا" if i % 6 == 0 else f"كلام كتبه القارئ {i}" if i % 11 == 0 else ""
        lines.append(f"{city},{17 + (i * 13 + i * i // 7) % 38},{hours},{1 + (i * 3 + i // 4) % 5},{note}")
    return "\n".join(lines) + "\n"


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    small, large, long = work / "قراء.csv", work / "كثيرون.csv", work / "long.csv"
    asked = "How much do you agree that the reading room of the invented library is quiet in the"
    answer = "كان المكان هادئًا في أول النهار ثم امتلأ بالزوار، and I moved to the small room upstairs, where nobody talks, and stayed there until the evening came"
    long.write_text(f"{asked} morning,{asked} evening,Words\n" + "".join(f'{1 + i % 5},{1 + i % 4},"{answer} {i}"\n' for i in range(40)), encoding="utf-8")
    small.write_text(readers(120), encoding="utf-8")
    large.write_text(readers(33_000, "البلد,السن,ساعات الأسبوع,الرضا,كلمة"), encoding="utf-8")
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            choose = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            place = page.get_by_role("region", name=re.compile("^(نظرة على عمود|Look at a column)$"))
            first, second = place.locator("select").nth(0), place.locator("select").nth(1)
            says = place.locator("p[role=status]")
            drawing = place.locator("figure svg.line-figure")
            save = place.locator(".save-drawing")

            def shot(name):
                size = page.viewport_size
                page.set_viewport_size({**size, "height": 2000})
                page.wait_for_timeout(200)
                place.screenshot(path=shots / f"{name}.png")
                page.set_viewport_size(size)

            def look(one, two=None):
                first.select_option(label=one)
                if two is not None:
                    second.select_option(**({"label": two} if two else {"value": ""}))
                expect(place.locator(".report-table").first.locator("tbody th")).to_have_text([one, two] if two else [one])

            def table(which):
                """The rows of a table, without the marks of direction."""
                rows = place.locator(".report-table").nth(which).locator("tbody tr")
                return [[re.sub("[\u200e\u200f\u2066-\u2069]", "", c).strip() for c in r.locator("th, td").all_inner_texts()] for r in rows.all()]

            def opened(file):
                shell.go(page, "data")
                choose(open=file)
                page.keyboard.press("Control+o")
                button("استخدم هذا الملف").click()
                place.wait_for()

            def opened_en(file):
                choose(open=file)
                page.keyboard.press("Control+o")
                button("Use this file").click()
                page.locator(".data-desk-table").get_by_text("in the morning").wait_for()

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            opened(small)
            assert drawing.count() == 0 and second.count() == 0

            # 1. Numbers, with the keyboard alone: a histogram, a few numbers, and the picture as a table.
            first.focus()
            page.keyboard.press("ArrowDown")
            page.keyboard.press("ArrowDown")
            expect(first).to_have_value("V2")
            expect(says).to_contain_text("120")
            expect(drawing).to_have_count(1)
            assert table(0)[0][1:3] == ["120", "0"], table(0)
            page.keyboard.press("Tab")
            page.keyboard.press("Tab")
            for _ in range(8):
                if page.evaluate("document.activeElement.className") == "disclosure-btn":
                    break
                page.keyboard.press("Tab")
            page.keyboard.press("Enter")
            bars = table(1)
            assert sum(int(r[1]) for r in bars) == 120 and bars[0][0].startswith("من 15 إلى 19"), bars
            expect(save).to_have_count(1)
            shot("look-1-numbers-ar")

            # 2. Answers in their order, and words: what one person wrote is counted and never shown.
            look("رضا القارئ")
            assert [r[0] for r in table(1)] == list("12345") and sum(int(r[1]) for r in table(1)) == 120, table(1)
            shot("look-2-answers-ar")
            look("ملاحظة")
            assert [r[0] for r in table(1)] == ["شكرًا", "إجابات أخرى"], table(1)
            assert "كلام كتبه" not in place.inner_text()

            # 3. Two columns: boxes without the town of two people, shares, and people as circles that no file can get.
            look("المدينة", "ساعات القراءة")
            assert [r[0] for r in table(1)] == sorted(CITIES), table(1)
            expect(says).to_contain_text("(المجموعات: 1، الأشخاص: 2)")
            shot("look-3-boxes-ar")
            look("المدينة", "رضا القارئ")
            shot("look-4-shares-ar")
            look("العمر", "ساعات القراءة")
            expect(drawing).to_have_count(1)
            assert save.count() == 0, "a picture of single people can be saved"
            expect(place.locator(".fig-tool")).to_have_count(1)
            shot("look-5-people-ar")

            # 4. It follows the decisions about the data at once: rows left out are gone from it, and it says so.
            page.get_by_label("أو هذه الصفوف من الملف").fill("2-6")
            page.get_by_label("أو هذه الصفوف من الملف").press("Enter")
            expect(says).to_contain_text("115")
            expect(says).to_contain_text("خارج التحليل ولا يدخلون هنا: 5.")
            look("العمر", "")
            assert table(0)[0][1] == "115", table(0)

            # 5. Nothing of it is a result.
            shell.go(page, "outputs")
            assert page.locator(".sidepanel .outline-item").count() == 0

            # 6. A large file answers at once.
            opened(large)
            begin = time.time()
            look("السن", "ساعات الأسبوع")
            expect(drawing).to_have_count(1)
            took = time.time() - begin
            assert took < 2.5, f"{took:.1f} s"

            # 7. English, dark, and large letters in a narrow window.
            page.get_by_role("button", name=re.compile("English|الإنجليزية")).first.click()
            expect(place.locator("h2")).to_have_text("Look at a column")
            look("البلد", "السن")
            shot("look-6-boxes-en")
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            shot("look-7-boxes-en-dark")
            page.evaluate("document.documentElement.dataset.theme = 'light'")
            page.set_viewport_size({"width": 1024, "height": 768})
            page.evaluate("document.documentElement.style.setProperty('--text-scale', '1.5')")
            look("السن", "")
            page.wait_for_timeout(300)
            wide = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert wide <= 0, wide
            shot("look-8-numbers-en-150")

            # 8. The rows show a long answer and long names whole, also in the other language, and a look that opens
            #    from a name comes into sight from its beginning, with the keyboard not left behind.
            opened_en(long)
            rows = page.locator(".data-desk-table")
            for width, scale in ((1366, "1"), (1024, "1.5")):
                page.set_viewport_size({"width": width, "height": 768})
                page.evaluate("(s) => document.documentElement.style.setProperty('--text-scale', s)", scale)
                page.wait_for_timeout(300)
                cut = rows.locator("th, td, .data-head, bdi").evaluate_all("(all) => all.filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)")
                assert not cut, cut
                for names in (rows.locator(".data-head"), page.locator(".qn-file-name")):
                    settled = []
                    for i in (0, 1, 2, 0, 0):
                        names.nth(i).focus()
                        page.keyboard.press("Enter")
                        expect(first).to_have_value(f"V{i + 1}")
                        expect(says).to_contain_text("People in it")
                        page.wait_for_timeout(200)
                        page.screenshot(path=shots / f"look-9-long-{width}-{i}.png")
                        begins, held, inside, scrolled = page.evaluate(SIGHT)
                        assert begins < 0.7, f"the look begins at {begins:.0%} of the page ({width}, name {i})"
                        assert inside, f"the keyboard is out of sight on {held} ({width}, name {i})"
                        settled.append(scrolled)
                    assert settled[-1] == settled[-2], f"the page moves with each press: {settled} ({width})"
                    button("Close the look").click()
                    _, held, inside, _ = page.evaluate(SIGHT)
                    assert inside and held.startswith("How much"), f"closing leaves the keyboard on {held}, in sight: {inside} ({width})"
            assert not errors, errors
            print(f"all checks passed; the large file answered in {took:.1f} s")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
