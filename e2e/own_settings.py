#!/usr/bin/env python3
"""The settings of each thesis: how its numbers are written, that another thesis keeps its own, what new ones begin with, the settings file, and the way back.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
import os
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14721, 14722


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "رضا.csv"
    data.write_text("الدرجة,النوع\n" + "".join(f"{60 + i * 7 % 11 + 3 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'}\n" for i in range(40)), encoding="utf-8")
    thesis, word, mine = work / "الماجستير.tsout", work / "نتائج.docx", work / "إعداداتي.tsset"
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
            shell.reads_tables(page)
            page.set_default_timeout(8000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            choice = lambda name: page.get_by_role("group", name=name)
            press = lambda name, value: choice(name).get_by_role("button", name=value, exact=True).click()
            chosen = lambda name: choice(name).locator('[aria-pressed="true"]').inner_text()
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=False)
            top = page.locator(".top-thesis")
            DIGITS, ZERO, STARS, SAMPLES = "الأرقام بعد العلامة", "الصفر قبل العلامة في القيمة الاحتمالية", "نجوم الدلالة", "عدد مرات إعادة السحب"
            LEVEL = "مستوى فترات الثقة"
            style = lambda: [chosen(DIGITS), chosen(ZERO), chosen(STARS), chosen(SAMPLES)]
            FIRST, MINE = ["3.418", ".032", "بلا نجوم", "5,000"], ["3.42", "0.032", "بنجوم *", "10,000"]

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option(label="الدرجة")
            page.locator("#da-group").select_option(label="النوع")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            def cells():
                shell.go(page, "outputs")
                page.locator(".report-table table").first.wait_for()
                return [c.replace("\u200e", "").replace("\u00a0", " ").strip() for c in page.locator(".report-table td.tabular").all_inner_texts()]

            # 1. Numbers as they come, and then as this thesis wants them.
            before = cells()
            assert any(re.fullmatch(r"\d+\.\d{3}", c) for c in before) and any(c.startswith((".", "< .")) for c in before), before
            assert not any("*" in c for c in before)
            shell.go(page, "settings")
            assert style() == FIRST
            page.locator(".look-choice").first.wait_for()
            shot("1-settings")
            press(DIGITS, "3.42")
            press(ZERO, "0.032")
            press(STARS, "بنجوم *")
            expect(page.locator(".look-sample").first).to_contain_text("0.032*")
            expect(page.locator(".look-sample").first).to_contain_text("3.42")
            page.locator("#thesis-settings").scroll_into_view_if_needed()
            shot("2-thesis")
            after = cells()
            assert len(after) == len(before)
            starred = [c for c in after if c.endswith("*")]
            assert starred and all(re.fullmatch(r"(< )?0\.\d{3,4}\*{1,2}", c) for c in starred), after
            assert not any(re.fullmatch(r"-?\d+\.\d{3}", c) and float(c) >= 1 for c in after), after
            for old, new in zip(before, after):
                number = lambda t: float(re.sub(r"[<>*% ]", "", t) or 0)
                assert abs(number(old) - number(new)) <= 0.0051, (old, new)
            expect(page.locator(".main-content")).to_contain_text("والقيمة نفسها مكتوبة بجانب النجمة")
            shot("3-result")

            # A new analysis begins with what the thesis says. The one that is there stays as it was.
            shell.go(page, "settings")
            press(SAMPLES, "10,000")
            assert chosen(LEVEL) == "95%"
            press(LEVEL, "99%")
            shell.pick(page, "mediation")
            expect(page.locator("input[name=da-samples]").nth(1)).to_be_checked()
            expect(page.locator("#da-level")).to_have_value("99")

            # 2. The Word file says the same.
            page.evaluate("(p) => { window.pick.save = p; }", str(word))
            shell.file_menu(page, "docx")
            expect(page.locator(".thesis-notice")).to_contain_text("تم الحفظ", timeout=30000)
            with zipfile.ZipFile(word) as z:
                written = z.read("word/document.xml").decode()
            for cell in starred:
                assert cell.replace("<", "&lt;") in written.replace("\u00a0", " ").replace("\u200e", ""), cell

            # 3. It is saved with the thesis. A new one begins afresh, and this one comes back with its own.
            page.evaluate("(p) => { window.pick.save = p; }", str(thesis))
            page.keyboard.press("Control+s")
            expect(top).to_contain_text("محفوظة")
            assert json.loads(thesis.read_text(encoding="utf-8"))["look"]["numbers"] == {"digits": 2, "zero": True, "stars": True}
            assert json.loads(thesis.read_text(encoding="utf-8"))["look"]["analyses"] == {"levels": "", "manySamples": True, "level": 99}
            shell.go(page, "settings")
            expect(page.locator("#thesis-settings")).to_contain_text("الماجستير")
            press(STARS, "بلا نجوم")
            expect(top).to_contain_text("احفظ التغييرات")
            press(STARS, "بنجوم *")
            page.keyboard.press("Control+s")
            expect(top).to_contain_text("محفوظة")
            page.keyboard.press("Control+n")
            expect(top).to_have_count(0)
            shell.go(page, "settings")
            assert style() == FIRST
            page.evaluate("(p) => { window.pick.open = p; }", str(thesis))
            page.keyboard.press("Control+o")
            expect(top).to_contain_text("الماجستير")
            shell.go(page, "settings")
            assert style() == MINE

            # 4. New ones can begin like it.
            button("ابدأ الرسائل الجديدة بهذه الإعدادات").click()
            expect(page.locator(".settings-new")).to_contain_text("بنفس هذه الإعدادات")
            page.keyboard.press("Control+n")
            expect(top).to_have_count(0)
            shell.go(page, "settings")
            assert style() == MINE

            # 5. The settings go to a file, the original ones come back, that can be undone, and the file brings mine again.
            press("حجم الخط", "115%")
            page.evaluate("(p) => { window.pick.save = p; window.pick.open = p; }", str(mine))
            button("احفظ إعداداتي في ملف").click()
            expect(page.get_by_role("status").filter(has_text="تم الحفظ: ")).to_be_visible()
            kept = json.loads(mine.read_text(encoding="utf-8"))
            assert set(kept) == {"format", "v", "language", "textSize", "theme", "look"} and kept["textSize"] == 115, kept
            assert str(work) not in mine.read_text(encoding="utf-8")
            button("ارجع إلى الإعدادات الأصلية").click()
            dialog = page.get_by_role("alertdialog").or_(page.get_by_role("dialog"))
            shot("4-original")
            dialog.get_by_role("button", name="ارجع إلى الإعدادات الأصلية").click()
            expect(page.get_by_role("status").filter(has_text="رجعت الإعدادات الأصلية")).to_be_visible()
            assert chosen("حجم الخط") == "100%"
            # The open thesis keeps its own.
            assert style() == MINE
            button("تراجع").click()
            assert chosen("حجم الخط") == "115%"
            button("ارجع إلى الإعدادات الأصلية").click()
            dialog.get_by_role("button", name="ارجع إلى الإعدادات الأصلية").click()
            button("استخدم إعدادات الرسائل الجديدة هنا").click()
            assert style() == FIRST
            button("افتح ملف إعدادات").click()
            found = page.locator(".settings-found")
            expect(found.locator("li")).to_have_count(6)
            found.scroll_into_view_if_needed()
            shot("5-file")
            button("استخدم هذه الإعدادات").click()
            assert style() == MINE and chosen("حجم الخط") == "115%"
            mine.write_text("{}", encoding="utf-8")
            button("افتح ملف إعدادات").click()
            expect(page.get_by_role("alert")).to_contain_text("ليس في هذا الملف إعدادات")

            # 6. In English, small, and with the largest letters.
            page.locator("[data-language-switch]").click()
            page.get_by_role("group", name="Text size").get_by_role("button", name="150%").click()
            for size in ((1024, 680), (1280, 860)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                assert page.evaluate("(() => { const w = document.querySelector('.work-area'); return w.scrollWidth <= w.clientWidth; })()"), size
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), size
                # The stage that is open stays in sight when the letters or the window change.
                page.wait_for_timeout(300)
                assert page.evaluate("(() => { const r = document.querySelector('.nav-item[aria-current=page]').getBoundingClientRect(), n = document.querySelector('.nav-list').getBoundingClientRect(); return r.top >= n.top && r.bottom <= n.bottom; })()"), size
                # And every other stage can be seen, by its sign at least.
                assert page.evaluate("[...document.querySelectorAll('.nav-item')].every((e) => { const r = e.getBoundingClientRect(), n = document.querySelector('.nav-list').getBoundingClientRect(); return r.top >= n.top && r.bottom <= n.bottom; })"), size
                # The box of Ask or change stays in the window too.
                page.locator(".rq-top > button").click()
                box = page.locator(".rq-pop").bounding_box()
                assert box["x"] >= 0 and box["x"] + box["width"] <= size[0], (size, box)
                page.keyboard.press("Escape")
                expect(page.locator(".rq-pop")).to_have_count(0)
                # The four looks of the tables stand in one row, or two and two.
                rows = page.evaluate("(() => { const n = {}; for (const e of document.querySelector('.look-choices').children) { const y = Math.round(e.getBoundingClientRect().top); n[y] = (n[y] || 0) + 1; } return Object.values(n); })()")
                assert rows in ([4], [2, 2]), (size, rows)
                # The title of a page is in the letters of the app, in both languages. The serif is for questions and answers.
                assert page.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily").startswith('"IBM Plex Sans'), size
                # In the high contrast of Windows the open stage still stands out.
                page.emulate_media(forced_colors="active")
                fill = "s => getComputedStyle(document.querySelector(s)).backgroundColor"
                assert page.evaluate(fill, ".nav-item[aria-current=page]") != page.evaluate(fill, ".nav-item:not([aria-current=page])"), size
                assert page.evaluate("(() => { const e = document.createElement('i'); e.style.cssText = 'background:Highlight;forced-color-adjust:none'; document.body.append(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c === getComputedStyle(document.querySelector('.nav-item[aria-current=page]')).backgroundColor; })()"), size
                page.emulate_media(forced_colors="none")
                # Every stage can be reached: the outline scrolls inside itself, and the last entry comes into sight and is pressed.
                page.locator("[data-menu=settings]").scroll_into_view_if_needed()
                page.locator("[data-menu=settings]").click()
            shot("6-english")

            # 7. Nothing in the top bar lies on something else in a small window.
            page.get_by_role("group", name="Text size").get_by_role("button", name="100%").click()
            page.set_viewport_size({"width": 1024, "height": 720})
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("Use this file").click()
            page.locator(".top-save").wait_for()
            touches = """() => {
              const parts = [...document.querySelectorAll('.top-menu, .top-thesis bdi, .top-state, .top-save, .top-file, .find, .top-theme, .top-language')];
              const boxes = parts.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).sort((a, b) => a.left - b.left);
              return boxes.length < 5 || boxes.at(-1).right > innerWidth || boxes[0].left < 0 || boxes.some((r, i) => i > 0 && r.left < boxes[i - 1].right + 4);
            }"""
            shot("7-top-bar")
            # A saved thesis still says so in the smallest window, to the eye or at least to a screen reader.
            assert page.locator(".top-state").evaluate("e => getComputedStyle(e).display") != "none"
            assert not page.evaluate(touches)
            # A long name of a thesis gives way, in both languages.
            for _ in range(2):
                page.evaluate("() => document.querySelectorAll('.top-thesis bdi, .top-file bdi').forEach((e) => { e.textContent = 'رسالة بعنوان طويل جدا عن أثر جودة المحتوى في رضا الطلاب'; })")
                assert not page.evaluate(touches), page.evaluate("document.documentElement.lang")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
            print("ok")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    main()
