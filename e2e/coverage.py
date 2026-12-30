#!/usr/bin/env python3
"""Who has answered so far: whole pairs, single halves and places beside the people who were asked.

Every expected number is counted here, from invented answers with planted mistakes. Needs openpyxl, Playwright for
Python, and a debug build of preview_bridge. Does not need R.
"""
import csv
import os
import sqlite3
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, wait
from responses import DESKTOP

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15931, 15932
HEAD = ["طابع زمني", "عنوان البريد الإلكتروني", "كود الزوج", "الدور", "المدينة", "س1", "س2", "س3"]
MOTHER, FATHER = "أم", "أب"
PLACES = ["شمال", "جنوب"]


def rows():
    """20 whole pairs, 3 where only the mother answered and 2 where only the father did, then the mistakes."""
    out = []
    add = lambda pair, role, place: out.append([f"2026-12-{10 + len(out) // 12:02} 10:{len(out) % 60:02}:00", f"secret{len(out)}@example.org", pair, role, place, len(out) % 5 + 1, len(out) // 5 % 5 + 1, len(out) // 25 + 1])
    for n in range(25):
        code, place = f"ZQ-{n + 1:02}", PLACES[n % 2]
        if n < 23:
            add(code, MOTHER, place)
        if n < 20 or n >= 23:
            add(code, FATHER, place)
    good = len(out)
    add("ZQ-60", MOTHER, PLACES[0]), add("ZQ-60", MOTHER, PLACES[0])  # one role twice
    add("ZQ-61", MOTHER, PLACES[0]), add("ZQ-61", FATHER, PLACES[1])  # two places
    add("zq21", FATHER, PLACES[0])  # the other half of ZQ-21, written in another way
    add("", FATHER, PLACES[1])  # no code
    return out[:good], out


def write(path, lines):
    with open(path, "w", encoding="utf-8", newline="") as f:
        csv.writer(f).writerows([HEAD, *lines])
    return path


def main():
    work = Path(tempfile.mkdtemp())
    db, total = work / "db.sqlite", work / "all.xlsx"
    clean, planted = rows()
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(db)}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            pick = lambda path: page.evaluate("(p) => { window.pick = p }", str(path))
            who = page.get_by_role("region", name="من أجاب حتى الآن؟")
            line = lambda state, text: expect(who.locator(f"li[data-state={state}]").filter(has_text=text)).to_have_count(1)
            row = lambda name: who.locator("tr").filter(has=page.get_by_role("rowheader", name=name, exact=True)).first
            field = lambda name: who.get_by_label(name, exact=True)
            overflow = lambda: page.evaluate("[document.documentElement, document.querySelector('.work-area'), document.querySelector('.main-content')].some((e) => e.scrollWidth > e.clientWidth)")


            def shot(name):
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 3600})
                who.screenshot(path=SHOTS / f"coverage-{name}.png")
                page.set_viewport_size(size)

            def enter():
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=30000)
                page.evaluate(DESKTOP, f"http://127.0.0.1:{BRIDGE}")
                page.locator(".nav-item", has_text="قبل التوزيع").click()
                page.get_by_role("tab", name="متابعة الردود", exact=True).click()

            # 1. Without the number of people who were asked, nothing is judged.
            enter()
            pick(write(work / "first.csv", clean))
            button("ابدأ بأول ملف ردود").click()
            page.get_by_text(f"عدد الردود في الملف: {len(clean)}").wait_for()
            pick(total)
            button("اختر مكان الحفظ وأضف").click()
            line("unknown", "عدد من وصلهم الاستبيان غير مكتوب أو صفر")
            line("unknown", "عدد من في قائمتك غير مكتوب")
            expect(row("الكل")).to_contain_text("لا يمكن الحكم")

            # 2. A column of addresses is not offered for places.
            offered = who.get_by_label("الأماكن أو المجموعات، مثل الفروع").locator("option").all_inner_texts()
            assert "المدينة" in offered and HEAD[1] not in offered and "كود الزوج" not in offered, offered

            # 3. The pairs: 20 whole, 3 with the mother only, 2 with the father only.
            who.get_by_label("العمود الذي فيه كود الزوج").select_option("كود الزوج")
            line("unknown", "الدوران غير معروفين")
            who.get_by_label("العمود الذي يبين من أجاب من الاثنين").select_option("الدور")
            who.get_by_role("button", name="خذ").click()
            line("fits", "كل الأدوار معروفة")
            expect(row("أجاب الاثنان").locator("td")).to_have_text("20")
            expect(who.locator("tr").filter(has_text="أجاب واحد فقط").filter(has_text=MOTHER).locator("td")).to_have_text("3")
            expect(who.locator("tr").filter(has_text="أجاب واحد فقط").filter(has_text=FATHER).locator("td")).to_have_text("2")
            field("عدد الأزواج الكاملة الذي تحتاجه").fill("٣٠")
            line("look", "ما زالت مطلوبة: 10 من 30")

            # 4. The numbers of pairs that were asked, by place, with one place that is silent.
            who.get_by_label("الأماكن أو المجموعات، مثل الفروع").select_option("المدينة")
            field("في القائمة: الكل").fill("100")
            field("وصلهم الاستبيان: الكل").fill("50")
            line("fits", "إلى 50 زوجًا: أجاب شخص على الأقل في 25 منها (50%)، وأجاب الاثنان في 20")
            field("وصلهم الاستبيان: شمال").fill("20")
            field("وصلهم الاستبيان: جنوب").fill("20")
            field("مكان لم يجب منه أحد بعد").fill("غرب")
            button("أضف").click()
            line("unknown", "غير مكتوب كم وصلهم الاستبيان في")
            field("وصلهم الاستبيان: غرب").fill("10")
            line("look", "لم يجب أحد من")
            north = len(range(0, 25, 2))
            expect(row("شمال")).to_contain_text(f"{north / 20 * 100:g}%")
            shot("1-pairs")
            assert not overflow()

            # 5. Numbers that contradict one another are named.
            field("وصلهم الاستبيان: غرب").fill("11")
            line("look", "مجموع من وصلهم الاستبيان في الأماكن 51")
            field("وصلهم الاستبيان: الكل").fill("24")
            line("look", "(25) أكبر من عدد الأزواج التي وصلها الاستبيان (24)")
            field("وصلهم الاستبيان: غرب").fill("10")
            field("وصلهم الاستبيان: الكل").fill("50")

            # 6. The planted mistakes come with the next file. Each is counted, and nobody is named.
            pick(write(work / "second.csv", planted))
            button("أضف ملف ردود جديدًا").click()
            page.get_by_role("region", name="قبل الإضافة").get_by_role("button", name="أضف", exact=True).click()
            line("look", "أجاب فيها طرف واحد مرتين ولم يجب الآخر: 1")
            line("look", "مكانين مختلفين، فلم تُحسب في أي مكان: 1")
            line("look", "إجابات بلا كود زوج، فليست في أي زوج: 1")
            line("look", "إلا في الكتابة (مثل P-04 وp4)، وعددها 1")
            expect(row("أجاب الاثنان").locator("td")).to_have_text("21")
            expect(row("كل الأزواج").locator("td")).to_have_text("28")
            text = page.locator("body").inner_text()
            assert "ZQ-" not in text and "zq21" not in text and "secret" not in text
            shot("2-mistakes")

            # 7. All is known after a restart. The app keeps numbers, and no code of a pair.
            page.wait_for_timeout(600)
            enter()
            expect(field("وصلهم الاستبيان: غرب")).to_have_value("10")
            line("look", "أجاب فيها طرف واحد مرتين ولم يجب الآخر: 1")
            kept = sqlite3.connect(db).execute("select payload_json from saved_state where name = 'followed_responses'").fetchone()[0]
            assert "ZQ" not in kept and "secret" not in kept and "غرب" in kept

            # 8. English, on a small window.
            page.set_viewport_size({"width": 1024, "height": 700})
            assert not overflow()
            page.locator("[data-language-switch]").click()
            who = page.get_by_role("region", name="Who has answered so far?")
            line("look", "Nobody has answered from")
            shot("3-english")
            assert not overflow()

            # 9. One by one again: the numbers of the pairs are not taken for people.
            who.get_by_label("The column with the code of the pair").select_option("")
            expect(field("Got the questionnaire: All")).to_have_value("")
            line("unknown", "the number that got the questionnaire is not written")
            assert errors == [], errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print("ok", SHOTS)


if __name__ == "__main__":
    main()
