#!/usr/bin/env python3
"""Analysing a file from first look to saved work: preview, sample, automatic updates, restart, number checks.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14491, 14492
DESKTOP = """([url, dest]) => { window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
    if (command === 'plugin:dialog|save') return dest;
    const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
    const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data;
} } }"""


def wait(url):
    for _ in range(150):
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(url)


def main():
    work = Path(tempfile.mkdtemp())
    db = work / "db.sqlite"
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(db)}
    bridge = lambda: subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
    data = work / "درجات.csv"
    data.write_bytes("الدرجة,النوع,ملاحظة\n".encode("cp1256") + b"".join(
        f"{60 + i % 7 + 8 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},ROWMARKER{i}\n".encode("cp1256") for i in range(40)))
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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            page.goto(url)

            # 1. The sample: one press opens it, one press answers a question.
            page.locator(".nav-item", has_text="التحليل").click()
            shot("1-open")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            result = page.locator("section[aria-label='النتيجة']")
            page.locator(".da-examples button").first.wait_for(state="attached")
            for question in page.locator(".da-examples button").all_text_contents():
                shell.example(page, question)
                page.wait_for_timeout(150)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
                expect(page.get_by_role("alert")).to_have_count(0)
            shell.example(page, "هل يختلف الرضا بين السنوات الدراسية؟")
            page.get_by_text("ليس متساويًا في كل المجموعات").wait_for(timeout=30000)
            expect(result).to_be_in_viewport()
            shot("2-sample")
            shell.alone(page, "النتيجة فقط", "أظهر كل شيء")

            # 2. Changed choices update the result without pressing Run.
            shell.choices(page)
            page.locator("#da-group").select_option("V1")
            # Other groups may be the same people, so nothing runs before that is answered.
            expect(page.locator("input[name=da-paired]:checked")).to_have_count(0)
            page.locator("input[name=da-paired]").first.check()
            expect(result).to_have_attribute("aria-busy", "true")
            result.screenshot(path=SHOTS / "3-updating.png")
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            # Every table is one press away, and stays the way to read until the person goes back.
            shell.tables(page)
            page.get_by_role("heading", name="اختبار ت لعينتين مستقلتين (Independent Samples Test)").wait_for()
            shot("3-tables")
            page.get_by_label("حدّث النتيجة وحدها").uncheck()
            page.locator("#da-group").select_option("V3")
            page.locator("input[name=da-paired]").first.check()
            expect(result).to_have_count(0)
            page.get_by_label("حدّث النتيجة وحدها").check()

            # 3. A look at a file before it opens. Wrong letters are visible and can be put right.
            page.reload()
            shell.forget(page)
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            look = page.locator("section[aria-label='ألقِ نظرة على الملف أولًا']")
            look.locator("td", has_text="أنثى").first.wait_for()
            letters = look.get_by_label("إذا ظهرت الحروف غير مفهومة")
            assert letters.input_value() == "windows-1256"
            shot("4-look")
            letters.select_option("windows-1252")
            expect(look.get_by_text("أنثى")).to_have_count(0)
            letters.select_option("windows-1256")
            look.locator("td", has_text="أنثى").first.wait_for()
            button("استخدم هذا الملف").click()

            # 4. The app is killed after an analysis. The choices and the result come back; no rows were stored.
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            numbers = result.locator("table").all_inner_texts()
            shell.go(page, shell.DATA)
            page.get_by_text("اختياراتك محفوظة تلقائيًا").wait_for()
            started[0].kill()
            started[0].wait()
            started[0] = bridge()
            wait(f"http://127.0.0.1:{BRIDGE}/health")
            page.goto(url)
            button("أكمل التحليل").wait_for()
            shot("5-continue")
            shell.resume(page)
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            assert result.locator("table").all_inner_texts() == numbers
            shot("6-restored")
            stored = "".join(str(r) for r in sqlite3.connect(db).iterdump())
            assert "saved_state" in stored and "ROWMARKER" not in stored
            page.wait_for_timeout(800)

            # 5. The file changed since: choices stay, the person is told, nothing runs by itself.
            data.write_bytes(data.read_bytes() + "99.5,ذكر,x\n".encode("cp1256"))
            page.goto(url)
            shell.resume(page)
            page.get_by_text("هذا الملف مختلف عن المرة السابقة").wait_for()
            expect(button("شغّل التحليل")).to_be_enabled()
            expect(result).to_have_count(0)
            page.wait_for_timeout(800)
            data.unlink()
            page.goto(url)
            shell.resume(page)
            page.get_by_role("alert").filter(has_text="الملف غير موجود").wait_for()
            shot("7-missing")

            # 6. The numbers page, run with this computer's R and saved to Word.
            shell.go(page, "checks")
            shot("8-checks-before")
            word = work / "checks.docx"
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(word)])
            button("أعد المقارنة على هذا الجهاز").click()
            page.get_by_text("كل الأرقام متطابقة").wait_for(timeout=240000)
            expect(page.locator(".checks-differs")).to_have_count(0)
            shot("9-checks-after")
            button("احفظ في Word").click()
            page.get_by_text("تم الحفظ: checks.docx").wait_for()
            assert "3482258.63459582" in zipfile.ZipFile(word).read("word/document.xml").decode()

            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not overflow(), f"{lang} {size}"
                page.screenshot(path=SHOTS / f"10-checks-{lang}.png")
                page.locator("[data-language-switch]").click()
            page.goto(url)
            page.locator("[data-language-switch]").click()
            shell.forget(page)
            button("Try a sample questionnaire").click()
            shell.example(page, "Does satisfaction differ between study years?")
            shell.answer(page)
            page.get_by_text("is not the same in all groups").wait_for(timeout=30000)
            page.set_viewport_size({"width": 1024, "height": 680})
            assert not overflow()
            shot("11-english-small")
            # Beside the list of results there is little room: every main number stays in its own box.
            shell.go(page, "outputs")
            page.locator(".sidepanel .outline-item:not(.out-table)").nth(1).click()
            for lang in ("en", "ar"):
                expect(page.locator(".keys").first.locator("> div")).to_have_count(4)
                leaves = page.evaluate("[...document.querySelectorAll('.keys > div')].flatMap((box) => { const b = box.getBoundingClientRect(); return [...box.querySelectorAll('bdi')].filter((n) => { const r = n.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1; }).map((n) => n.textContent); })")
                assert not leaves and not overflow(), f"{lang}: {leaves}"
                shot(f"12-main-numbers-{lang}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Data analysis: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
