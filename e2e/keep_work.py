#!/usr/bin/env python3
"""Work that must not disappear without a word: results, preparation, the last words before the window closes, and a thesis whose place is gone.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14681, 14682


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data, bad, stick = work / "ردود.csv", work / "تالف.xlsx", work / "stick"
    data.write_text("الرضا,النوع,القسم\n" + "".join(f"{60 + i * 7 % 11 + 3 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{'علوم' if i % 3 else 'لغات'}\n" for i in range(40)), encoding="utf-8")
    bad.write_bytes(b"not a workbook")
    stick.mkdir()
    thesis, elsewhere = stick / "رسالتي.tsout", work / "رسالتي 2.tsout"
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860})
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            shell.reads_tables(page)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            drop = lambda file: page.evaluate("(f) => window.dropped('drop', [f])", str(file))
            settled = lambda: expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            state = page.locator(".top-thesis")
            saved = lambda file: json.loads(file.read_text(encoding="utf-8"))

            def begin():
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                page.locator(".home").wait_for()
                page.wait_for_timeout(500)

            begin()
            drop(data)
            button("استخدم هذا الملف").click()
            page.get_by_role("tab", name="راجع البيانات").wait_for()

            # 1. A file that cannot be opened is said, also while another one is open.
            drop(bad)
            page.get_by_role("alert").wait_for()
            shot("1-bad-file")
            expect(page.locator(".main-content")).to_contain_text("ردود.csv")

            # 2. The button says what it waits for. Two comparisons, one after the other, are two results.
            shell.pick(page, "compare_groups")
            still = page.locator("#da-still")
            expect(still).to_contain_text("الرقم الذي نقارنه")
            page.locator("#da-outcome").select_option("V1")
            expect(still).to_contain_text("المجموعات")
            page.locator("#da-group").select_option("V2")
            expect(still).to_contain_text("هل هم نفس الأشخاص")
            shot("2-still")
            page.locator("input[name=da-paired]").first.check()
            expect(still).to_have_count(0)
            button("شغّل التحليل").click()
            settled()
            page.locator("#da-group").select_option("V3")
            if page.locator("input[name=da-paired]:checked").count() == 0:
                page.locator("input[name=da-paired]").first.check()
            expect(page.locator(".rw-name")).to_contain_text("القسم", timeout=60000)
            settled()
            button("شغّل التحليل").click()
            settled()
            shell.go(page, "outputs")
            expect(entries).to_have_count(2)

            # 3. Saved, then only a look at it: nothing changed. A change of the preparation counts.
            pick(save=thesis)
            shell.file_menu(page, "save")
            expect(state).to_contain_text(re.compile("رسالتي.*محفوظة"))
            page.wait_for_timeout(700)
            begin()
            shell.resume(page)
            settled()
            shell.go(page, "outputs")
            expect(state).to_contain_text(re.compile("رسالتي.*محفوظة"))
            expect(entries).to_have_count(2)
            shell.go(page, "analyse")
            page.locator("#da-outcome").wait_for()
            page.locator("#da-outcome").select_option("")
            shell.go(page, "outputs")
            expect(state).to_contain_text("احفظ التغييرات")
            shell.go(page, "analyse")
            page.locator("#da-outcome").select_option("V1")
            settled()

            # 4. The next day, saved from Output before going on with the work: the place of the data stays in the file.
            page.wait_for_timeout(700)
            begin()
            shell.go(page, "outputs")
            thesis.unlink()
            shell.file_menu(page, "save")
            expect(state).to_contain_text("محفوظة")
            assert saved(thesis)["work"]["source"]["path"] == str(data), "the file lost its data"

            # 5. The last words before the window closes. The page is asked, writes them, and only then lets it go.
            entries.first.click()
            page.get_by_role("button", name="أضف ملاحظة").click()
            page.get_by_label("نص الملاحظة").fill("آخر كلمة قبل الإغلاق")
            page.evaluate("window.tell('closing')")
            page.wait_for_function("window.letGo === true", timeout=3000)
            begin()
            shell.go(page, "outputs")
            expect(entries).to_have_count(3)
            entries.nth(1).click()
            expect(page.get_by_label("نص الملاحظة")).to_have_value("آخر كلمة قبل الإغلاق")

            # 6. The place of the thesis is gone. Another place is offered before anything leaves the app.
            shutil.rmtree(stick)
            shell.go(page, "home")
            button("رسالة جديدة").click()
            dialog = page.get_by_role("dialog")
            expect(dialog).to_contain_text("مكان آخر")
            shot("6-gone")
            pick(save=elsewhere)
            dialog.get_by_role("button", name="اختر مكانًا آخر").click()
            expect(page.locator(".thesis-notice")).to_contain_text("رسالة جديدة")
            assert len(saved(elsewhere)["items"]) == 3
            shell.go(page, "outputs")
            expect(entries).to_have_count(0)

            # 7. When the app cannot keep the work, every page says so, and says when it works again.
            page.evaluate("window.failing = ['save_outputs_draft']")
            pick(open=elsewhere)
            shell.file_menu(page, "open")
            expect(entries).to_have_count(3)
            strip = page.locator(".thesis-notice[role=alert]")
            expect(strip).to_contain_text("لا يُحفظ على هذا الجهاز")
            shell.go(page, "settings")
            expect(strip).to_be_visible()
            shot("7-not-kept")
            page.evaluate("window.letGo = undefined; window.tell('closing')")
            page.wait_for_function("window.letGo === false", timeout=3000)
            page.evaluate("window.failing = []")
            shell.go(page, "outputs")
            entries.nth(1).click()
            page.get_by_label("نص الملاحظة").fill("عاد الحفظ")
            expect(strip).to_have_count(0)
            assert not errors, errors
            print("ok")
    except Exception:
        if "page" in locals():
            shot("0-failed")
        raise
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
