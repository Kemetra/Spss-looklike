#!/usr/bin/env python3
"""The looks of the tables: one choice for the screen, Word and Excel, remembered, with the same numbers in all of them.

Needs R, Playwright for Python, and a debug build of preview_bridge. KEEP=folder keeps the exported files.
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14521, 14522
LOOKS = {"app": "البرنامج", "spss": "SPSS", "apa": "الأبحاث (APA)", "thesis": "الرسالة"}
NUMBER = re.compile(r"جدول \(?\d+\)?:? ?\n?")


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "درجات.csv"
    data.write_text("الدرجة,العمر,النوع\n" + "".join(f"{60 + i * 7 % 23 + 8 * (i % 2)}.5,{20 + i * 5 % 17},{'ذكر' if i % 2 else 'أنثى'}\n" for i in range(40)), encoding="utf-8")
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            page = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            entries = page.locator(".sidebar .outline-item:not(.out-table)")
            result = page.locator("section[aria-label='النتيجة']")
            pick = lambda look: page.locator(".look-choice", has=page.get_by_text(LOOKS[look], exact=True)).click()
            report = page.locator(".main-content .report-table")
            titles = page.locator(".report-table .da-table-title")

            page.goto(url)
            nav("تحليل بياناتي")
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.evaluate(DESKTOP.replace("return dest;", "return dest + args.options.defaultPath.match(/[.][a-z]+$/)[0];"), [f"http://127.0.0.1:{BRIDGE}", str(work / "out")])

            def run():
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            page.get_by_role("radio", name="المقارنة بين المجموعات").check()
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V3")
            page.locator("input[name=da-paired]").first.check()
            run()
            page.locator('input[name="analysis-kind"][value="descriptives"]').check()
            page.locator(".da-columns input").first.check()
            run()
            nav("المخرجات")
            expect(entries).to_have_count(2)
            page.locator(".look-menu > summary").click()

            def export(ending, name):
                (work / f"out.{ending}").unlink(missing_ok=True)
                page.get_by_role("group", name="ضع القائمة كلها في:").get_by_role("button", name=name).click()
                page.wait_for_function("() => !document.querySelector('.main-content [role=group] button:disabled')")
                expect(page.locator("[role=status]", has_text=f"out.{ending}")).to_be_visible()
                return work / f"out.{ending}"

            def words(file):
                """The text of the tables of a Word file."""
                xml = zipfile.ZipFile(file).read("word/document.xml").decode()
                return [re.findall(r"<w:t(?: [^>]*)?>([^<]*)", t) for t in re.findall(r"<w:tbl>.*?</w:tbl>", xml, re.S)]

            seen = {}
            for look in LOOKS:
                pick(look)
                entries.first.click()
                expect(page.locator(f".main-content > * .look-{look} .report-table, .main-content .look-{look} .report-table").first).to_be_visible()
                on_screen = report.locator("table").all_inner_texts()
                report.last.scroll_into_view_if_needed()
                page.screenshot(path=SHOTS / f"look-{look}.png")
                first = titles.all_inner_texts()
                entries.last.click()
                rest = titles.all_inner_texts()
                files = [export("docx", "Word"), export("xlsx", "Excel")]
                if os.environ.get("KEEP"):
                    for f in files:
                        shutil.copy(f, Path(os.environ["KEEP"]) / f"{look}{f.suffix}")
                seen[look] = (on_screen, words(files[0]), [NUMBER.sub("", t) for t in first + rest])
                numbered = [t for t in first + rest if NUMBER.match(t)]
                assert len(numbered) == (len(first + rest) if look in ("apa", "thesis") else 0), numbered
                if numbered:
                    assert [int(re.search(r"\d+", t)[0]) for t in numbered] == list(range(1, len(numbered) + 1))
            for look, found in seen.items():
                for part, own, now in zip(("screen", "Word", "titles"), seen["app"], found):
                    assert own == now, f"{look} changed the {part}: {own} {now}"

            # The settings of a second thesis stand beside the first, and all of it is there after a restart.
            page.get_by_label("الخط", exact=True).fill("Sakkal Majalla")
            page.get_by_label("حجم الجداول").fill("11")
            page.get_by_label("اسم هذه الإعدادات").fill("الماجستير")
            button("إعدادات لرسالة أخرى").click()
            page.get_by_label("الخط", exact=True).fill("Arial")
            page.get_by_label("رقم أول جدول").fill("5")
            page.locator(".look-menu").screenshot(path=SHOTS / "look-settings.png")
            page.wait_for_timeout(900)
            page.goto(url)
            nav("المخرجات")
            entries.first.click()
            page.locator(".look-menu > summary").click()
            expect(page.get_by_label("الخط", exact=True)).to_have_value("Arial")
            expect(titles.first).to_contain_text("جدول (5)")
            page.locator(".look-settings select").select_option(label="الماجستير")
            expect(page.get_by_label("الخط", exact=True)).to_have_value("Sakkal Majalla")
            assert page.locator(".report-table table").first.evaluate("t => getComputedStyle(t).fontFamily").startswith('"Sakkal Majalla"')

            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not page.evaluate("(() => { const w = document.querySelector('.work-area'); return w.scrollWidth > w.clientWidth; })()"), f"{lang} {size}"
                    page.screenshot(path=SHOTS / f"look-{lang}-{size[0]}.png")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Looks: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
