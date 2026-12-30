#!/usr/bin/env python3
"""The File menu and its keys, by mouse and by keyboard alone: saving, a copy to go on in, several theses side by side, and the menu of one result.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14691, 14692


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "رضا الموظفين.csv"
    data.write_text("الدرجة,النوع,القسم\n" + "".join(f"{60 + i * 7 % 11 + 8 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{'مالي' if i % 3 else 'إداري'}\n" for i in range(40)), encoding="utf-8")
    first, copy, other = work / "رسالة الماجستير.tsout", work / "رسالة الماجستير - نسخة.tsout", work / "الدكتوراه.tsout"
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
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            settled = lambda: expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            state = page.locator(".top-thesis")
            menu = page.locator(".topbar .act-list")
            item = lambda act: menu.locator(f'[data-act="{act}"]')
            now = lambda: page.evaluate("document.activeElement.dataset.act ?? document.activeElement.className")
            items = lambda file: json.loads(file.read_text(encoding="utf-8"))["items"]

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. In an empty app the menu says why each thing waits, and nothing happens when it is pressed.
            expect(state).to_have_count(0)
            page.locator(".top-menu").click()
            for act, why in (("new", "رسالة جديدة"), ("save", "لا يوجد ما يُحفظ"), ("docx", ""), ("spss", "لا يوجد ملف بيانات")):
                expect(item(act)).to_have_attribute("aria-disabled", "true")
                expect(item(act)).to_contain_text(why if act != "docx" else "Word")
            shot("1-empty")
            item("save").click(force=True)
            expect(menu).to_be_visible()

            # 2. The keyboard alone: arrows, the first letter, Escape, and back to the button.
            page.keyboard.press("Escape")
            expect(menu).to_have_count(0)
            assert "top-menu" in now()
            page.keyboard.press("ArrowDown")
            assert now() == "new"
            page.keyboard.press("ArrowDown")
            assert now() == "open"
            page.keyboard.press("End")
            assert now() == "settings"
            page.keyboard.press("ArrowDown")
            assert now() == "new"
            page.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ا', bubbles: true }))")
            assert now() == "open", now()
            # One window for every kind of file.
            pick(open=data)
            page.keyboard.press("Enter")
            button("استخدم هذا الملف").click()
            page.get_by_role("tab", name="راجع البيانات").wait_for()

            # 3. A result, then Ctrl+S on a keyboard that writes Arabic, straight from a field.
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            settled()
            shell.go(page, "outputs")
            expect(entries).to_have_count(1)
            expect(state).to_contain_text("على هذا الجهاز فقط")
            page.keyboard.press("F2")
            expect(page.locator(".out-title")).to_be_focused()
            page.keyboard.type("الفرق بين الذكور والإناث")
            pick(save=first)
            page.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'س', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true }))")
            expect(state).to_contain_text(re.compile("رسالة الماجستير.*محفوظة"))
            expect(page.locator(".out-title")).to_be_focused()
            assert items(first)[0]["title"] == "الفرق بين الذكور والإناث"
            shot("3-saved")
            # AltGr writes a letter on some keyboards. It is no order.
            assert page.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', ctrlKey: true, altKey: true, bubbles: true, cancelable: true }))")
            for keys in ("F5", "Control+r", "Control+p"):
                page.keyboard.press(keys)
            expect(entries).to_have_count(1)

            # 4. The menu of one result: beside its title, under a right-click, and in the list at the side.
            page.locator(".out-acts .menu-dots").click()
            shot("4-result-menu")
            page.locator('.out-acts [data-act="note"]').click()
            expect(entries).to_have_count(2)
            page.get_by_label("نص الملاحظة").fill("اسأل المشرف")
            page.locator(".main-content h1").first.evaluate("(e) => { document.activeElement.blur() }")
            # In a list on the page these keys belong to the list.
            page.locator(".look-menu > summary").click()
            page.locator(".file-language select").focus()
            page.keyboard.press("Alt+ArrowUp")
            page.keyboard.press("Escape")
            expect(entries.last).to_have_text("اسأل المشرف")
            page.locator(".look-menu > summary").click()
            page.keyboard.press("Alt+ArrowUp")
            expect(entries.first).to_have_text("اسأل المشرف")
            entries.last.click(button="right")
            side = page.locator(".sidepanel .act-list")
            expect(side).to_be_visible()
            expect(entries.last).to_have_attribute("aria-current", "page")
            shot("4-side-menu")
            side.locator('[data-act="up"]').click()
            expect(entries.first).to_have_text("الفرق بين الذكور والإناث")
            page.locator(".main-content .report-table").first.click(button="right")
            expect(page.locator(".out-acts .act-list")).to_be_visible()
            box = page.locator(".out-acts .act-list").bounding_box()
            assert box["x"] >= 0 and box["y"] >= 0 and box["x"] + box["width"] <= 1280 and box["y"] + box["height"] <= 860, box
            page.keyboard.press("Escape")
            expect(state).to_contain_text("احفظ التغييرات")

            # 5. A copy to go on in. The first file keeps what was last saved in it.
            pick(save=copy)
            page.keyboard.press("Control+Shift+S")
            expect(state).to_contain_text(re.compile("نسخة.*محفوظة"))
            assert (len(items(first)), len(items(copy))) == (1, 2)

            # 6. Results in Word from the File menu, and data for SPSS. What came of it is said once, on any page.
            shell.go(page, "home")
            pick(save=work / "تسليم.docx")
            shell.file_menu(page, "docx")
            expect(page.locator(".thesis-notice")).to_contain_text("تم الحفظ: تسليم.docx")
            # The two things that come next are beside it. The app opens only what it saved, and says so when the file has moved.
            news = page.locator(".thesis-notice")
            for name, cmd in (("افتحه", "open_saved"), ("اعرضه في مجلده", "show_saved")):
                with page.expect_response(lambda r: r.url.endswith("/rpc") and cmd in (r.request.post_data or "")) as answer:
                    news.get_by_role("button", name=name, exact=True).click()
                assert "تسليم.docx" in json.loads(answer.value.request.post_data)["args"]["path"] and "error" not in answer.value.text().lower(), answer.value.text()
            shot("5-after-saving")
            (work / "تسليم.docx").rename(work / "منقول.docx")
            news.get_by_role("button", name="افتحه", exact=True).click()
            expect(news.get_by_role("alert")).to_contain_text("لم يعد في مكانه")
            (work / "منقول.docx").rename(work / "تسليم.docx")
            pick(save=work / "بيانات.sav")
            shell.file_menu(page, "spss")
            expect(page.locator(".thesis-notice")).to_contain_text("بيانات.sav")
            assert (work / "بيانات.sav").read_bytes().startswith(b"$FL2")

            # 7. Another thesis, with nothing of this one. The list on the start page leads from one to the other.
            page.keyboard.press("Control+n")
            expect(state).to_have_count(0)
            shell.go(page, "outputs")
            expect(entries).to_have_count(0)
            shell.go(page, "data")
            pick(open=data)
            page.keyboard.press("Control+o")
            button("استخدم هذا الملف").click()
            expect(state).to_have_count(1)
            pick(save=other)
            page.keyboard.press("Control+s")
            expect(state).to_contain_text("الدكتوراه")
            shell.go(page, "home")
            rows = page.locator(".recent li")
            expect(rows).to_have_count(3)
            expect(rows.first).to_contain_text("مفتوحة الآن")
            shot("7-theses")
            rows.nth(1).locator(".menu-dots").click()
            shot("7-thesis-menu")
            pick(save=work / "تجربة.tsout")
            rows.nth(1).locator('[data-act="copy"]').click()
            expect(page.locator(".thesis-notice")).to_contain_text("تجربة")
            expect(rows).to_have_count(4)
            assert items(work / "تجربة.tsout") == items(copy)
            rows.nth(1).locator(".menu-dots").click()
            rows.nth(1).locator('[data-act="forget"]').click()
            expect(rows).to_have_count(3)
            assert (work / "تجربة.tsout").exists()
            page.locator(".top-menu").click()
            shot("7-file-menu")
            menu.locator(".act", has_text="رسالة الماجستير").last.click()
            expect(state).to_contain_text("رسالة الماجستير")
            shell.go(page, "outputs")
            expect(entries).to_have_count(1)

            # 8. In English, and in every supported size: the menu and the bar stay inside the window.
            page.locator("[data-language-switch]").click()
            for size in ((1024, 680), (1092, 614), (1280, 860), (1720, 980)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                page.locator(".top-menu").click()
                box = menu.bounding_box()
                assert box["x"] >= 0 and box["x"] + box["width"] <= size[0] and box["y"] + box["height"] <= size[1], (size, box)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('.topbar').scrollWidth <= document.querySelector('.topbar').clientWidth"), size
                shot(f"8-english-{size[0]}")
                page.keyboard.press("Tab")
                expect(menu).to_have_count(0)
            page.locator(".top-menu").focus()
            page.keyboard.press("Enter")
            page.keyboard.press("s")
            assert now() == "save", now()
            page.keyboard.press("Escape")
            page.locator("[data-language-switch]").click()
            for size in ((1024, 680), (1280, 860), (1720, 980)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                page.locator(".top-menu").click()
                shot(f"8-arabic-{size[0]}")
                page.keyboard.press("Escape")
            assert not errors, errors
            print("ok")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    sys.exit(main())
