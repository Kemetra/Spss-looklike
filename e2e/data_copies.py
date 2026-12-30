#!/usr/bin/env python3
"""Several data files in one thesis: a copy with another preparation, going from one to another, results that say which one they came from, and the saved file.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14701, 14702


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data, second = work / "رضا الموظفين.csv", work / "المقابلات.csv"
    data.write_text("الدرجة,النوع,القسم\n" + "".join(f"{60 + i * 7 % 11 + 8 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{'مالي' if i % 3 else 'إداري'}\n" for i in range(40)), encoding="utf-8")
    second.write_text("العمر,النوع\n" + "".join(f"{25 + i * 3 % 17}.5,{'ذكر' if i % 2 else 'أنثى'}\n" for i in range(24)), encoding="utf-8")
    before = data.read_bytes()
    thesis = work / "رسالتي.tsout"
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
            rows = page.locator(".recent li")
            opened = page.locator(".sheet").filter(has=button("اعمل نسخة"))
            dialog = page.get_by_role("dialog")
            out = page.get_by_role("group", name="اترك أشخاصًا خارج التحليل")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")

            def open_file(file):
                shell.go(page, "data")
                pick(open=file)
                page.keyboard.press("Control+o")
                button("استخدم هذا الملف").click()

            def compare():
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option("V1")
                page.locator("#da-group").select_option("V3")
                page.locator("input[name=da-paired]").first.check()
                button("شغّل التحليل").click()
                expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. One file needs no list. A result from everyone.
            open_file(data)
            expect(opened).to_contain_text("عدد الصفوف: 40")
            expect(rows).to_have_count(0)
            compare()

            # 2. A copy, made with the keyboard: the name is ready, and the page says where the person is now.
            shell.side(page, "راجع البيانات")
            button("اعمل نسخة").click()
            expect(dialog.get_by_role("textbox")).to_be_focused()
            expect(dialog.get_by_role("textbox")).to_have_value("رضا الموظفين - نسخة")
            shot("2-dialog")
            page.keyboard.press("Enter")
            expect(dialog).to_have_count(0)
            expect(page.get_by_text("الأصل كما هو")).to_be_visible()
            expect(opened).to_contain_text("رضا الموظفين - نسخة")
            expect(page.locator(".topbar")).to_contain_text("رضا الموظفين - نسخة")
            expect(rows).to_have_count(2)

            # 3. What is prepared in the copy stays in the copy.
            page.get_by_label("كل من كانت إجابته في").select_option("V2")
            out.locator("select").last.select_option("ذكر")
            out.get_by_role("button", name="اتركهم خارج التحليل").first.click()
            expect(opened).to_contain_text("عدد الصفوف: 20")
            shot("3-copy")
            button("ارجع إلى الأصل").click()
            expect(opened).to_contain_text("عدد الصفوف: 40")
            expect(rows.last).to_contain_text("الأشخاص: 20")

            # 4. A result of the copy stands beside the one of the original and says where it came from.
            rows.last.get_by_role("button", name="رضا الموظفين - نسخة", exact=True).click()
            expect(opened).to_contain_text("عدد الصفوف: 20")
            compare()
            shell.go(page, "outputs")
            expect(entries).to_have_count(2)
            expect(page.locator(".main-content")).to_contain_text("البيانات: «رضا الموظفين - نسخة»")
            shot("4-result")
            entries.first.click()
            expect(page.locator(".main-content")).not_to_contain_text("البيانات: «")

            # 5. Another file, and back: nothing that was done is lost.
            open_file(second)
            expect(opened).to_contain_text("عدد الصفوف: 24")
            expect(rows).to_have_count(3)
            shot("5-three")
            open_file(data)
            expect(opened).to_contain_text("عدد الصفوف: 40")
            expect(rows).to_have_count(3)

            # 6. Another name, taken out, and brought back.
            rows.nth(1).locator(".menu-dots").click()
            shot("6-menu")
            rows.nth(1).locator('[data-act="rename"]').click()
            dialog.get_by_role("textbox").fill("الإناث فقط")
            page.keyboard.press("Enter")
            expect(rows.nth(1)).to_contain_text("الإناث فقط")
            # The same press does not open the menu again, which has the focus back.
            page.wait_for_timeout(300)
            expect(dialog).to_have_count(0)
            expect(page.get_by_role("menu")).to_have_count(0)
            rows.nth(2).locator(".menu-dots").click()
            rows.nth(2).locator('[data-act="remove"]').click()
            expect(rows).to_have_count(2)
            button("تراجع").click()
            expect(rows).to_have_count(3)
            expect(button("تراجع")).to_have_count(0)

            # 7. The saved file holds all three and no answers, and brings them back in a new window.
            pick(save=thesis)
            page.keyboard.press("Control+s")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            saved = json.loads(thesis.read_text(encoding="utf-8"))
            assert saved["v"] == 2 and [e["name"] for e in saved["data"]["all"]] == [None, "الإناث فقط", None], saved["data"]
            assert "preview" not in thesis.read_text(encoding="utf-8")
            assert data.read_bytes() == before
            page.keyboard.press("Control+n")
            expect(page.locator(".top-thesis")).to_have_count(0)
            shell.go(page, "data")
            expect(rows).to_have_count(0)
            pick(open=thesis)
            page.keyboard.press("Control+o")
            expect(page.locator(".top-thesis")).to_contain_text("رسالتي")
            shell.go(page, "data")
            expect(rows).to_have_count(3)
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            rows.nth(1).get_by_role("button", name="الإناث فقط", exact=True).click()
            expect(opened).to_contain_text("عدد الصفوف: 20")

            # 8. After a restart the copy waits, and not its original.
            page.wait_for_timeout(1500)
            page.reload()
            page.locator(".home").wait_for()
            expect(page.locator(".home-file")).to_contain_text("الإناث فقط")
            shell.resume(page)
            shell.go(page, "data")
            expect(opened).to_contain_text("عدد الصفوف: 20")

            # 9. In English, and in a small window.
            page.locator("[data-language-switch]").click()
            for size in ((1024, 680), (1280, 860)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), size
                shot(f"9-english-{size[0]}")
            assert not errors, errors
            print("ok")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    sys.exit(main())
