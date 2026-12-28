#!/usr/bin/env python3
"""The output list: results collect, survive a crash, go to a file and come back with the same numbers, and go to Word and Excel.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

SCRIPT = """# مقارنة الدرجات
scores <- data.frame(`الدرجة` = c(61.5, 70.25, 82), hours = c(2, 4, 7), id = c("007", "008", "009"), check.names = FALSE)
scores
summary(lm(`الدرجة` ~ hours, scores))
plot(scores$hours, scores$`الدرجة`)
"""
BRIDGE, UI = 14911, 14912


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    bridge = lambda: subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
    data, saved = work / "درجات.csv", work / "مخرجات.tsout"
    data.write_text("الدرجة,النوع,ملاحظة\n" + "".join(f"{60 + i % 7 + 8 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},ROWMARKER{i}\n" for i in range(40)), encoding="utf-8")
    started = [
        bridge(),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            shell.reads_tables(page)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"out-{name}.png")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            numbers = lambda: page.locator(".main-content table").all_inner_texts()
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            desktop = lambda: page.evaluate(DESKTOP.replace("'plugin:dialog|save'", "'plugin:dialog|save' || command === 'plugin:dialog|open'")
                .replace("return dest;", "return /[.](docx|xlsx|sav)$/.test(args.options.defaultPath) ? dest.replace('.tsout', args.options.defaultPath.match(/[.][a-z]+$/)[0]) : dest;"), [f"http://127.0.0.1:{BRIDGE}", str(saved)])

            # 1. Empty, then one entry for every Run. An automatic update changes its own entry.
            page.goto(url)
            nav("المخرجات")
            page.get_by_text("لا يوجد شيء هنا بعد").wait_for()
            shot("1-empty")
            page.locator(".main-content .btn-primary").first.click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            settled()
            shell.pick(page, "descriptives")
            page.locator(".da-columns input").first.check()
            button("شغّل التحليل").click()
            settled()
            page.locator(".da-columns input").nth(1).check()
            page.get_by_role("heading", name="التكرارات").wait_for(timeout=30000)
            settled()
            button("اعرضها في المخرجات").click()
            expect(entries).to_have_count(2)
            expect(page.locator(".main-content table")).to_have_count(3)  # means, the count of answers, frequencies
            # A result opens at its name, also after a look at the end of another.
            page.locator(".main-content table").last.scroll_into_view_if_needed()
            page.locator(".main-content textarea").last.scroll_into_view_if_needed()
            entries.first.click()
            expect(page.get_by_label("العنوان", exact=True)).to_be_in_viewport()
            shot("2-list")
            title = page.get_by_label("العنوان", exact=True)
            title.fill("الفرق بين الذكور والإناث")
            title.press("Enter")
            expect(entries.first).to_have_text("الفرق بين الذكور والإناث")
            button("أضف ملاحظة").click()
            page.get_by_label("نص الملاحظة").fill("سؤال للمشرف")
            expect(entries).to_have_count(3)
            entries.first.click()
            before = numbers()
            assert before

            # 2. The app is killed. The list is there at the next start without any question.
            page.wait_for_timeout(900)
            started[0].kill()
            started[0].wait()
            started[0] = bridge()
            wait(f"http://127.0.0.1:{BRIDGE}/health")
            page.goto(url)
            nav("المخرجات")
            expect(entries).to_have_count(3)
            entries.first.click()
            assert numbers() == before

            # 3. Continuing the work repeats its last calculation, which has its entry already.
            nav("التحليل")
            button("أكمل من حيث توقفت").click()
            settled()
            nav("المخرجات")
            expect(entries).to_have_count(3)

            # 4. Saved to a file, emptied, opened again: the same numbers, and the data opens with it.
            desktop()
            nav("بياناتي")
            button("احفظ البيانات بصيغة SPSS").click()
            page.get_by_text("ملفك الأصلي لم يتغير").wait_for()
            sav = saved.with_suffix(".sav").read_bytes()
            assert sav.startswith(b"$FL2") and "ROWMARKER39".encode() in sav and "الدرجة".encode() in sav
            shot("8-spss-data")
            nav("المخرجات")
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            text = saved.read_text(encoding="utf-8")
            assert "ROWMARKER" not in text and len(json.loads(text)["items"]) == 3
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                shell.export_all(page, name)
                page.get_by_text(f"تم الحفظ: مخرجات.{ending}").wait_for()
                with zipfile.ZipFile(saved.with_suffix(f".{ending}")) as z:
                    inside = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".xml"))
                assert all(x in inside for x in ("الفرق بين الذكور والإناث", "سؤال للمشرف", "Independent Samples Test"))
                assert "ROWMARKER" not in inside
                if os.environ.get("KEEP"):
                    shutil.copy(saved.with_suffix(f".{ending}"), os.environ["KEEP"])
            shot("6-export")
            nav("البداية")
            button("رسالة جديدة").click()
            nav("المخرجات")
            expect(entries).to_have_count(0)
            page.wait_for_timeout(900)
            page.goto(url)
            desktop()
            nav("المخرجات")
            shell.file_menu(page, "open")
            expect(entries).to_have_count(3)
            entries.first.click()
            assert numbers() == before
            nav("بياناتي")
            page.locator(".main-content").get_by_text("درجات.csv").first.wait_for()
            expect(result).to_have_count(0)

            # 5. Deleting can be undone. Unsaved changes are not lost without a question.
            nav("المخرجات")
            entries.first.click()
            shell.result_menu(page, "remove")
            expect(entries).to_have_count(2)
            button("تراجع").click()
            expect(entries.first).to_have_text("الفرق بين الذكور والإناث")
            shell.file_menu(page, "open")
            page.get_by_role("dialog").wait_for()
            shot("3-question")
            page.keyboard.press("Escape")
            expect(entries).to_have_count(3)
            page.wait_for_timeout(900)

            # 6. The data file changed: the results say so. Then the file is gone: the results are still there.
            data.write_text(data.read_text(encoding="utf-8") + "99.5,ذكر,x\n", encoding="utf-8")
            page.goto(url)
            shell.resume(page)
            page.get_by_text("هذا الملف مختلف عن المرة السابقة").wait_for()
            nav("المخرجات")
            entries.first.click()
            page.get_by_text("تغيّر ملف البيانات بعد هذه النتيجة").wait_for()
            shot("4-out-of-date")
            page.wait_for_timeout(900)
            page.goto(url)
            shell.forget(page)
            page.wait_for_timeout(500)
            data.unlink()
            desktop()
            nav("المخرجات")
            shell.file_menu(page, "open")
            button("أكمل دون حفظ").click()
            page.get_by_text("تعذر العثور على ملف بياناتها").wait_for()
            entries.first.click()
            assert numbers() == before
            saved.write_text("{}")
            shell.file_menu(page, "open")
            page.get_by_role("alert").filter(has_text="ليس ملف مخرجات").wait_for()
            expect(entries).to_have_count(3)

            # 7. A script's output joins the list: text, a table and a plot, in Word and Excel too.
            desktop()
            nav("سكريبتات R")
            page.locator(".cm-content").fill(SCRIPT)
            button("شغّل السكريبت").click()
            page.get_by_text("أُضيفت إلى المخرجات").wait_for(timeout=60000)
            button("اعرضها في المخرجات").click()
            expect(entries).to_have_count(4)
            expect(entries.last).to_have_text("سكريبت R: مقارنة الدرجات")
            script = page.locator("section[aria-label='سكريبت R: مقارنة الدرجات']")
            expect(script.locator("img")).to_have_count(1)
            expect(script.locator("table")).to_have_count(1)
            script.locator("summary").click()
            script.get_by_text("plot(scores").wait_for()
            shot("7-script")
            for name, ending in (("Word", "docx"), ("Excel", "xlsx")):
                shell.export_one(page, name)
                page.locator("[role=status]", has_text=f".{ending}").wait_for()
                with zipfile.ZipFile(saved.with_suffix(f".{ending}")) as z:
                    assert [n for n in z.namelist() if n.endswith("media/image1.png")]
                if os.environ.get("KEEP"):
                    shutil.copy(saved.with_suffix(f".{ending}"), Path(os.environ["KEEP"]) / f"script.{ending}")
            page.wait_for_timeout(900)
            page.goto(url)
            nav("المخرجات")
            entries.last.click()
            expect(script.locator("img")).to_have_count(1)

            # 8. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1092, 614), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    wide = page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth || document.querySelector('.topbar').scrollWidth > document.querySelector('.topbar').clientWidth")
                    assert not wide, f"{lang} {size}"
                    shot(f"5-{lang}-{size[0]}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Outputs: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
