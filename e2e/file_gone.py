#!/usr/bin/env python3
"""The data file of a thesis is no longer in its place, and the person shows another one: the app asks what it is before anything takes its place.

Another file goes beside the older one, which waits with its results until it is found. A newer version takes its place.
Needs R, Playwright for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import os
import re
import subprocess
import tempfile
from pathlib import Path

from openpyxl import Workbook
from playwright.sync_api import expect, sync_playwright

import older_files
import shell
from another_computer import answers, button, opens
from data_analysis import ROOT, wait
from older_files import App

older_files.BRIDGE, older_files.UI = 15061, 15062
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())


def places(app):
    return [e["work"]["source"]["path"] for e in app.ask("load_outputs_draft")["shelf"]["all"]]


def main():
    work = Path(tempfile.mkdtemp())
    first, newer, other = work / "answers.csv", work / "answers-2.csv", work / "schools.csv"
    first.write_text(answers(40, 3), encoding="utf-8")
    newer.write_text(answers(46, 3), encoding="utf-8")
    other.write_text("school,pupils\n" + "".join(f"S{i},{200 + i * 7}\n" for i in range(20)), encoding="utf-8")
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            app = App(browser, work)
            page = app.page
            opens(app, first)
            button(page, "استخدم هذا الملف").click()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button(page, "شغّل التحليل").click()
            expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            page.wait_for_timeout(1500)
            before = app.ask("load_outputs_draft")["items"][0]["result"]
            first.rename(work / "away.csv")

            def shows(file, name):
                """After a restart the work waits. Its file is not there, so the person shows where it is."""
                page.reload()
                page.locator(".home").wait_for()
                shell.go(page, "analyse")
                page.locator(".da-open .btn-primary").first.click()
                app.pick(open=file)
                button(page, "تغيّر مكان الملف؟ حدّده").click()
                asks = page.locator(".newer-file")
                expect(asks).to_contain_text("هل هذا نسخة أحدث من")
                expect(asks).to_contain_text("هذا ليس نفس الجدول الذي عملت عليه بالضبط")
                expect(asks.get_by_role("button")).to_have_count(3)
                page.screenshot(path=SHOTS / f"{name}.png")
                assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"), name
                return asks

            # 1. Asked, and left again: nothing changed.
            asks = shows(other, "another")
            expect(asks).to_contain_text(re.compile("أعمدة ليست فيه: 3 من 3"))
            asks.get_by_role("button").last.click()
            page.wait_for_timeout(1500)
            assert places(app) == [str(first)], places(app)

            # 2. Another file stands beside the older one, and the result keeps its numbers and its own data.
            shows(other, "another-again").get_by_role("button", name="لا، ملف آخر").click()
            expect(page.locator(".topbar")).to_contain_text(other.name)
            page.wait_for_timeout(1500)
            assert places(app) == [str(first), str(other)], places(app)
            item = app.ask("load_outputs_draft")["items"][0]
            assert item["result"] == before and item["made"]["work"]["source"]["path"] == str(first), item["made"]["work"]["source"]
            app.close()

            # 3. A newer version takes its place, and the result waits to be calculated again.
            (work / "away.csv").rename(first)
            (work / "second").mkdir()
            app = App(browser, work / "second")
            page = app.page
            opens(app, first)
            button(page, "استخدم هذا الملف").click()
            expect(page.locator(".topbar")).to_contain_text(first.name)
            page.wait_for_timeout(1500)
            first.unlink()
            asks = shows(newer, "newer")
            expect(asks).to_contain_text("وفيه كل أعمدة القديم")
            asks.get_by_role("button", name="نعم، نسخة أحدث").click()
            expect(page.locator(".topbar")).to_contain_text(newer.name)
            page.wait_for_timeout(1500)
            assert places(app) == [str(newer)], places(app)
            app.close()

            # 4. Two waves with the same columns. The question stays about the wave that is gone when another sheet is chosen.
            waves = [work / "wave1.xlsx", work / "wave2.xlsx", work / "wave2-new.xlsx"]
            for file, (sheets, names) in zip(waves, [(["Data"], ["age", "score"]), (["Data 2025"], ["age", "score", "city"]), (["Read me", "Data 2026"], ["age", "score"])]):
                book = Workbook()
                book.remove(book.active)
                for sheet in sheets:
                    page_of = book.create_sheet(sheet)
                    rows = [["note", "by"], ["made up", "nobody"]] if sheet == "Read me" else [names, *([20 + i + len(names), i * 7 % 11, i % 3][: len(names)] for i in range(12))]
                    for row in rows:
                        page_of.append(row)
                book.save(file)
            (work / "third").mkdir()
            app = App(browser, work / "third")
            page = app.page
            for file in waves[:2]:
                opens(app, file)
                page.get_by_role("button", name=re.compile("^(لا، ملف آخر|استخدم هذا الملف)$")).click()
                expect(page.locator(".topbar")).to_contain_text(file.name)
            page.wait_for_timeout(1500)
            waves[1].unlink()
            asks = shows(waves[2], "waves")
            expect(asks).to_contain_text("wave2.xlsx")
            page.locator("select", has=page.locator("option", has_text="Data 2026")).select_option("Data 2026")
            expect(asks).to_contain_text("أعمدة ليست فيه: 1 من 3")
            expect(asks).to_contain_text("wave2.xlsx")
            asks.get_by_role("button", name="نعم، نسخة أحدث").click()
            expect(page.locator(".topbar")).to_contain_text(waves[2].name)
            page.wait_for_timeout(1500)
            assert places(app) == [str(waves[0]), str(waves[2])], places(app)
            app.close()

            # 5. The newer file was saved with other letters, and all its columns are there.
            arabic = [work / "ردود.csv", work / "ردود-2.csv"]
            for file, people, letters in zip(arabic, (20, 24), ("utf-8", "windows-1256")):
                file.write_text("العمر,الدرجة,المدينة\n" + "".join(f"{20 + i},{i * 7 % 11},{'القاهرة' if i % 2 else 'أسوان'}\n" for i in range(people)), encoding=letters)
            (work / "fourth").mkdir()
            app = App(browser, work / "fourth")
            page = app.page
            opens(app, arabic[0])
            button(page, "استخدم هذا الملف").click()
            expect(page.locator(".topbar")).to_contain_text(arabic[0].name)
            page.wait_for_timeout(1500)
            arabic[0].unlink()
            expect(shows(arabic[1], "letters")).to_contain_text("وفيه كل أعمدة القديم")
            app.close()
            browser.close()
    finally:
        vite.terminate()
        for b in App.running:
            b.kill()
    print("ok: a file that is gone keeps its place until the person says what the other one is")


if __name__ == "__main__":
    main()
