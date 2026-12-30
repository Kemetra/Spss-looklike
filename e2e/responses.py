#!/usr/bin/env python3
"""Following an open questionnaire: exports of Google Forms and Sheets gathered in one file, once each.

The expected numbers are counted here, from the invented exports. Needs openpyxl, Playwright for Python, and a debug
build of preview_bridge. Does not need R.
"""
import csv
import io
import os
import sqlite3
import subprocess
import tempfile
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14611, 14612
MAIL = "عنوان البريد الإلكتروني"
HEAD = ["طابع زمني", MAIL, "المكتبة", *(f"الخدمة سريعة ({i})" for i in range(1, 9))]
WORDS = ["لا أوافق", "محايد", "أوافق"]
SECRET = "marker"
DESKTOP = """(url) => { window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
    if (command === 'plugin:dialog|save') { window.asked = args.options.defaultPath; return window.pick; }
    if (command === 'plugin:dialog|open') return window.pick;
    const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
    const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data;
} } }"""

START = datetime.now().replace(hour=9, minute=0, second=5, microsecond=0) - timedelta(days=4)


def person(n):
    return [START + timedelta(hours=2 * n), f"{SECRET}{n}@example.org", ["شمال", "جنوب", "غرب"][n * 7 // 5 % 3], *(WORDS[(n // 3**q) % 3] for q in range(8))]


def google_time(t):
    return f"{t:%Y/%m/%d} {t.hour % 12 or 12}:{t:%M:%S} {'م' if t.hour > 11 else 'ص'} غرينتش+2"


def form_zip(path, rows, head=HEAD):
    text = io.StringIO()
    out = csv.writer(text)
    out.writerows([head, *([google_time(r[0]), *r[1:]] for r in rows)])
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(path.name.removesuffix(".zip"), text.getvalue())
    return path


def sheet_file(path, rows):
    book = openpyxl.Workbook()
    for r in [HEAD, *rows]:
        book.active.append(r)
    book.save(path)
    return path


def rows_of(path):
    return [list(r) for r in openpyxl.load_workbook(path).active.iter_rows(values_only=True)]


def main():
    work = Path(tempfile.mkdtemp())
    db = work / "db.sqlite"
    total = work / "رضا العملاء - كل الردود.xlsx"
    first = form_zip(work / "رضا العملاء.csv.zip", [person(n) for n in range(30)])
    again = person(41)
    again[1] = person(3)[1]
    later = [person(n) for n in range(40)] + [again]
    edited = [START + timedelta(days=3, hours=1), *later[5][1:]]
    edited[4] = next(w for w in WORDS if w != edited[4])
    second = sheet_file(work / "ردود.xlsx", later[:5] + later[6:] + [edited])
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
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            tab = lambda name: page.get_by_role("tab", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            pick = lambda path: page.evaluate("(p) => { window.pick = p }", str(path))
            look = page.get_by_role("region", name="قبل الإضافة")
            reached = page.get_by_role("region", name="إلى أين وصلت؟")
            overflow = lambda: page.evaluate("[document.documentElement, document.querySelector('.work-area'), document.querySelector('.main-content')].some((e) => e.scrollWidth > e.clientWidth)")

            def shot(name):
                size = page.viewport_size
                more = page.evaluate("Math.max(...[...document.querySelectorAll('.work-area, .work-area > *')].map(e => e.scrollHeight - e.clientHeight))")
                page.set_viewport_size({"width": size["width"], "height": size["height"] + more})
                page.screenshot(path=SHOTS / f"responses-{name}.png")
                page.set_viewport_size(size)

            def enter():
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=30000)
                page.evaluate(DESKTOP, f"http://127.0.0.1:{BRIDGE}")
                nav("قبل التوزيع")
                tab("متابعة الردود").click()

            # 1. The first export starts the file.
            enter()
            pick(first)
            shot("0-start")
            button("ابدأ بأول ملف ردود").click()
            expect(look).to_contain_text("عدد الردود في الملف: 30")
            assert not total.exists()
            pick(total)
            button("اختر مكان الحفظ وأضف").click()
            expect(reached).to_contain_text("عدد الردود حتى الآن: 30")
            assert page.evaluate("window.asked") == total.name
            assert len(rows_of(total)) == 31

            # 2. The number that is needed, for all and for each group.
            page.get_by_label("العدد الذي تحتاجه").fill("٨٠")
            expect(reached).to_contain_text("30 من 80")
            page.get_by_label("عدّ كل مجموعة").select_option("المكتبة")
            page.get_by_label("المطلوب من كل مجموعة").fill("20")
            north = sum(person(n)[2] == "شمال" for n in range(30))
            expect(reached).to_contain_text(f"{north} من 20، باقي {20 - north}")
            expect(reached).to_contain_text("معدل آخر أسبوع")

            # 3. The next export comes from Sheets: ten more people, one who answered twice, one who changed an answer.
            pick(second)
            button("أضف ملف ردود جديدًا").click()
            expect(look).to_contain_text("ردود جديدة: 10. المجموع يصبح 40.")
            expect(look).to_contain_text("فلن تُضاف مرة أخرى: 30")
            expect(look).to_contain_text("تُركت خارج الملف: 1")
            expect(look).to_contain_text("ردود تغيّرت إجاباتها: 1")
            shot("1-before-adding")
            assert not overflow()
            assert len(rows_of(total)) == 31
            button("أضف").click()
            expect(reached).to_contain_text("40 من 80")
            page.get_by_role("status").filter(has_text="تم. عدد الردود في ملفك الآن: 40").wait_for()
            shot("2-progress")
            assert not overflow()
            rows = rows_of(total)
            assert [r[1] for r in rows[1:]] == [person(n)[1] for n in range(40)]
            assert rows[6][4] == edited[4] and rows[6][0] == f"{edited[0]:%Y-%m-%d %H:%M:%S}"

            # 4. The same export again changes nothing.
            button("أضف ملف ردود جديدًا").click()
            expect(look).to_contain_text("لا يوجد جديد في هذا الملف.")
            button("إلغاء").click()

            # 5. A file of another questionnaire is refused.
            other = work / "other.csv"
            other.write_text("x,y\n1,2\n")
            pick(other)
            button("أضف ملف ردود جديدًا").click()
            expect(page.get_by_role("alert")).to_contain_text("لا يوجد سؤال مشترك")

            # 6. In the analysis, what was prepared is still there after more responses came.
            button("افتحه للتحليل").click()
            button("استخدم هذا الملف").click()
            page.get_by_text("عدد الصفوف: 40").first.wait_for()
            shell.side(page, "راجع البيانات")
            page.get_by_label("كل من كانت إجابته في").select_option(label="المكتبة")
            page.get_by_role("group", name="اترك أشخاصًا خارج التحليل").locator("select").last.select_option("غرب")
            button("اتركهم خارج التحليل").first.click()
            west = lambda n: sum(person(i)[2] == "غرب" for i in range(n))
            page.get_by_text(f"خارج التحليل: {west(40)}، وداخله: {40 - west(40)}").wait_for()
            page.wait_for_timeout(600)
            nav("قبل التوزيع")
            pick(form_zip(work / "رضا العملاء (1).csv.zip", [person(n) for n in range(45)]))
            button("أضف ملف ردود جديدًا").click()
            button("أضف").click()
            expect(reached).to_contain_text("45 من 80")
            button("افتحه للتحليل").click()
            shell.side(page, "راجع البيانات")
            page.get_by_text(f"خارج التحليل: {west(45)}، وداخله: {45 - west(45)}").wait_for()
            assert west(45) > west(40)

            # 7. After a restart all is known, and the app itself holds no answers.
            enter()
            expect(reached).to_contain_text("45 من 80")
            page.get_by_text("ما أضفته").click()
            expect(reached.locator("details li")).to_have_count(3)
            kept = sqlite3.connect(db).execute("select payload_json from saved_state where name = 'followed_responses'").fetchone()[0]
            assert SECRET not in kept and "شمال" not in kept and WORDS[2] not in kept
            assert SECRET.encode() not in db.read_bytes()

            # 8. The file was moved.
            moved = work / "moved.xlsx"
            total.rename(moved)
            enter()
            expect(page.get_by_role("alert")).to_contain_text("الملف غير موجود")
            pick(moved)
            button("حدد مكان الملف الآن").click()
            expect(reached).to_contain_text("45 من 80")

            page.set_viewport_size({"width": 1024, "height": 700})
            assert not overflow()
            page.locator("[data-language-switch]").click()
            page.get_by_role("region", name="How far are you?").wait_for()
            shot("3-english")
            assert not overflow()
            assert errors == [], errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print("ok", SHOTS)


if __name__ == "__main__":
    main()
