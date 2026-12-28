#!/usr/bin/env python3
"""Repeating the output list: the same file gives the same numbers, and another file, with other column names, gives its own.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import random
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, SHOTS, wait



def table(seed, header, order, extra=""):
    rnd = random.Random(seed)
    lines = [",".join(header[i] for i in order)]
    for i in range(80):
        group = i % 2
        hours = round(rnd.uniform(1, 9), 1)
        row = [f"{60 + 2 * hours + 4 * group + rnd.gauss(0, 5):.1f}", "ذكر" if group else "أنثى", f"{hours}"]
        lines.append(",".join(row[j] for j in order))
    return "\n".join(lines) + "\n" + extra


def ask_everything(page, button):
    """Every ready example on the made-up questionnaire, a regression for each of two groups, and three questions about it. Returns how many results there are."""
    settled = lambda: expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=60000)
    shell.go(page, "analyse")
    button("جرّب استبيانًا جاهزًا").click()
    page.locator(".da-examples button").nth(10).wait_for(state="attached")
    names = page.locator(".da-examples button").all_text_contents()
    assert len(names) > 10, names
    for name in names:
        shell.example(page, name)
        settled()
    shell.pick(page, "regression")
    page.locator("#da-outcome").select_option("V19")
    columns = page.locator(".da-columns bdi").all_inner_texts()
    for box in page.locator(".da-columns input").all():
        box.uncheck()
    for name in ["متوسط السهولة", "المستوى الدراسي"]:
        page.locator(".da-columns input").nth(columns.index(name)).check()
    for role in page.locator(".da-role").all():
        role.locator("input").first.check()
    button("شغّل التحليل").click()
    settled()
    page.locator("details > summary", has_text="لكل مجموعة على حدة").click()
    page.get_by_label("أي عمود فيه المجموعات؟").select_option(label="النوع")
    button("شغّل التحليل لكل مجموعة (العدد 2)").click()
    page.get_by_text("النتائج التي حُسبت: 2 من 2").wait_for(timeout=60000)
    shell.about(page, "اسأل النتيجة")
    ask = page.locator(".ask")
    ask.get_by_label("من", exact=True).fill("2")
    ask.get_by_label("إلى", exact=True).fill("4")
    button("اسأل").click()
    page.get_by_role("region", name="الإجابة", exact=True).wait_for()
    shell.about(page, "أشخاص جدد")
    button("اختبره").click()
    page.get_by_role("region", name="هل يتوقع نتائج أشخاص جدد؟", exact=True).locator(".line-figure circle").first.wait_for()
    return len(names) + 5


def every_kind(page, button, nav, shot):
    """Every ready example on the sample questionnaire, and what can be asked about a regression, gives the same numbers again."""
    total = ask_everything(page, button)
    nav("المخرجات")
    expect(page.locator(".sidepanel .outline-item:not(.out-table)")).to_have_count(total, timeout=60000)
    shell.more(page, "كرّرها على ملف آخر")
    button("اقرأ نفس الملف من جديد").click()
    page.get_by_role("button", name="كرّر ").last.click()
    page.get_by_text("انتهى التكرار").or_(page.get_by_text("توقف عند")).wait_for(timeout=120000)
    shot("5-every-kind")
    expect(page.locator(".disclosure-hint", has_text="كل الأرقام هي نفسها بالضبط.")).to_have_count(total)
    page.locator("[data-language-switch]").click()
    page.get_by_text("Finished. ").wait_for()
    shot("6-english")


def main():
    part = sys.argv[1] if len(sys.argv) > 1 else "files"
    BRIDGE, UI = (14523, 14524) if part == "files" else (14525, 14526)
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    first, second, third = work / "الأول.csv", work / "الثاني.csv", work / "ناقص.csv"
    first.write_text(table(1, ["الدرجة الكلية", "النوع", "ساعات المذاكرة"], [0, 1, 2]), encoding="utf-8")
    second.write_text(table(2, ["الدرجه الكليه", "النوع", "ساعات المذاكرة"], [2, 0, 1]), encoding="utf-8")
    third.write_text(table(3, ["الدرجة الكلية", "النوع", "رقم"], [0, 1, 2]), encoding="utf-8")
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 900})
            shell.reads_tables(page)
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"repeat-{name}.png", full_page=True)
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            panel = page.locator("section[aria-label='كرّر هذه التحليلات']")
            finished = lambda text: panel.get_by_text(text).wait_for(timeout=60000)

            def choose(path):
                panel.get_by_label("مكان الملف").fill(str(path))
                button("استخدم هذا الملف").click()

            if part == "every_kind":
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                every_kind(page, button, nav, shot)

            else:
                # 1. A group comparison and a regression on the first file.
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                nav("التحليل")
                page.get_by_label("مكان الملف").fill(str(first))
                button("افتح").click()
                button("استخدم هذا الملف").click()
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option("V1")
                page.locator("#da-group").select_option("V2")
                page.locator("input[name=da-paired]").first.check()
                button("شغّل التحليل").click()
                settled()
                shell.pick(page, "regression")
                page.locator("#da-outcome").select_option("V1")
                for box in page.locator(".da-columns input").all():
                    box.check()
                button("شغّل التحليل").click()
                settled()
                button("اعرضها في المخرجات").click()
                expect(entries).to_have_count(2)

                # 2. The same file: every number is the same.
                shell.more(page, "كرّرها على ملف آخر")
                button("اقرأ نفس الملف من جديد").click()
                button("كرّر النتيجتين").click()
                finished("انتهى التكرار")
                shot("0-finished")
                for i in range(2):
                    panel.locator(".disclosure-btn").nth(i).click()
                expect(panel.locator(".disclosure-hint", has_text="كل الأرقام هي نفسها بالضبط.")).to_have_count(2)
                shot("1-same")
                expect(entries).to_have_count(2)
                button("إغلاق").click()

                # 3. Another file with another order and a changed name: a suggestion, and nothing before it is agreed.
                shell.more(page, "كرّرها على ملف آخر")
                choose(second)
                expect(panel.get_by_label("الاسم في هذا الملف: الدرجة الكلية")).to_have_value("الدرجه الكليه")
                go = panel.locator(".btn-primary").last
                expect(go).to_be_disabled()
                shot("2-names")
                panel.get_by_label("هذه الأسماء صحيحة").check()
                go.click()
                finished("انتهى التكرار")
                expect(panel.locator(".disclosure-hint", has_text="تغيّرت الأرقام.")).to_have_count(2)
                for i in range(2):
                    panel.locator(".disclosure-btn").nth(i).click()
                shot("3-changed")
                assert panel.locator(".cmp-old").count() > 10
                expect(panel.get_by_text("غير موجود")).to_have_count(0)
                expect(entries).to_have_count(4)
                button("إغلاق").click()

                # The same numbers as when the person analyses the second file by hand.
                entries.nth(3).click()
                by_repeat = page.locator(".main-content .result-table").all_inner_texts()
                page.wait_for_timeout(800)  # both lists are saved by now
                page.reload()
                nav("التحليل")
                shell.forget(page)
                page.get_by_label("مكان الملف").fill(str(second))
                button("افتح").click()
                button("استخدم هذا الملف").click()
                shell.pick(page, "regression")
                page.locator("#da-outcome").select_option("V2")
                page.get_by_role("checkbox", name="النوع").check()
                page.get_by_role("checkbox", name="ساعات المذاكرة").check()
                button("شغّل التحليل").click()
                settled()
                by_hand = page.locator(".main-content .result-table").all_inner_texts()
                assert by_repeat and sorted(by_repeat[-1].split()) == sorted(by_hand[-1].split()), (by_repeat, by_hand)

                # 4. A file without one of the columns: the result that needs it is left out, in words.
                nav("المخرجات")
                shell.more(page, "كرّرها على ملف آخر")
                choose(third)
                panel.get_by_text("بدون هذه الأعمدة لا يمكن تكرار").wait_for()
                shot("4-missing")
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print(f"Repeat: all checks passed. Screenshots: {SHOTS}")


if __name__ == "__main__":
    sys.exit(main())
