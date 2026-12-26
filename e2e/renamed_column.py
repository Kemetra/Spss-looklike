#!/usr/bin/env python3
"""A newer version of the file in which one item of an axis has another name. The app asks, the axis stays whole, and the results from before stay beside the new ones.

The expected numbers are calculated here, from the answers, without the app or R.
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

BRIDGE, UI = 14861, 14862
MAN, WOMAN = "ذكر", "أنثى"
HEAD = ["النوع", "العمر", "الرضا 1", "الرضا 2", "الرضا 3", "الرضا 4"]
RENAMED = [*HEAD[:3], "الرضا عن الإدارة", *HEAD[4:]]


def people(n, later=0):
    """Made-up answers from 1 to 5. The second item runs apart from the others, so an axis without it has another average."""
    answers = lambda i: [1 + (i * (k + 6) + k + later + i // 4) % 5 if k != 1 else 1 + (i + later) % 2 for k in range(4)]
    return [[MAN if i % 2 else WOMAN, 20 + (i * 7 + later) % 23, *answers(i)] for i in range(n)]


def write(path, head, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows([head, *rows])


def means(rows, items=(2, 3, 4, 5)):
    """The average score of the women and of the men, as the app writes them."""
    return [f"{statistics.mean(statistics.mean(r[i] for i in items) for r in rows if r[0] == who):.3f}" for who in (WOMAN, MAN)]


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    first, both, data = people(40), [*people(40), *people(20, 3)], work / "ردود.csv"
    whole, less = means(both), means(both, (2, 4, 5))
    assert set(whole).isdisjoint(less)
    write(data, HEAD, first)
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
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            notice = page.locator(".data-notice")
            panel = page.locator("section[aria-label='أعد حساب النتائج القديمة']")
            newer = lambda: page.evaluate("window.dispatchEvent(new Event('focus'))")

            # 1. An axis of four items, and a comparison of its score.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()
            page.get_by_role("button", name="كوّن المحاور").first.click()
            button("راجع «الرضا» (الفقرات: 4)").click()
            button("احفظ المحور").click()
            page.get_by_text("يمكنك الآن استخدام الدرجة").wait_for()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("S1")
            page.locator("#da-group").select_option("V1")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            result = page.locator("section[aria-label='النتيجة']")
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            shell.tables(page)
            for mean in means(first):
                expect(result).to_contain_text(mean)
            page.wait_for_timeout(800)  # the thesis is kept by now

            # 2. More answers under the same name of the file, and one question has other words. The app says which axis is short of an item.
            write(data, RENAMED, both)
            page.wait_for_timeout(3500)  # two savings within this time can look like one
            newer()
            button("افتح النسخة الجديدة", notice).click()
            asked = page.get_by_role("group", name="هل لهذه الأعمدة اسم آخر الآن؟")
            expect(asked).to_contain_text("«الرضا» (3 من 4)")
            expect(button("استخدم هذه الأسماء", asked)).to_be_disabled()
            expect(page.get_by_text("لم نجد شيئًا غير معتاد.")).to_have_count(1)
            expect(page.get_by_text("افتح الملف مرة أخرى ثم شغّل التحليل.")).to_have_count(0)
            assert not wide()
            shot("1-asked")

            # 3. Somebody who goes past the question to the results gets the axis as it was for each of them.
            button("أعد الحساب", notice).click()
            panel.get_by_label("الاسم في هذا الملف: الرضا 2").select_option("الرضا عن الإدارة")
            expect(panel).to_contain_text("كما هو مجهّز اليوم، لا يضم «الرضا» عمودًا اخترت اسمه الجديد بالأعلى")
            expect(panel.get_by_label("كما كان عند كل نتيجة")).to_be_checked()
            shot("2-past-the-question")
            button("إغلاق", panel).click()

            # 4. The answer to the question makes the axis whole, and nothing is asked twice.
            shell.go(page, shell.DATA)
            asked.get_by_label("الاسم في هذا الملف: الرضا 2").select_option("الرضا عن الإدارة")
            button("استخدم هذه الأسماء", asked).click()
            expect(asked).to_have_count(0)
            page.get_by_role("button", name="جهّز الاستبيان").or_(page.get_by_role("tab", name="جهّز الاستبيان")).first.click()
            expect(page.locator(".work-area")).to_contain_text("عدد الفقرات: 4")
            button("أعد الحساب", notice).click()
            expect(panel.get_by_label("هذه الأسماء صحيحة")).to_be_checked()
            expect(panel).not_to_contain_text("ما قررته بشكل مختلف بعدها")
            shot("3-whole")
            panel.get_by_role("button", name=re.compile("^أعد حساب النتيجة")).click()
            panel.get_by_text("انتهى حساب").wait_for(timeout=60000)
            for mean in whole:
                expect(panel).to_contain_text(mean)
            for mean in less:
                expect(panel).not_to_contain_text(mean)
            # The earlier numbers stand above the new ones.
            for mean in means(first):
                expect(panel).to_contain_text(mean)
            shot("4-again")
            assert not errors, errors
        print("Renamed column: all checks passed. Screenshots:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
