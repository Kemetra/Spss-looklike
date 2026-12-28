#!/usr/bin/env python3
"""Around the analysis: the questions that lead to an analysis, the papers of a thesis, two versions of the data, text size, keyboard.

Needs R, Playwright for Python, python-docx, python-pptx, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright
from pptx import Presentation

import shell
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14591, 14592
# The dialogs answer with whatever the test put in `window.pick`.
DESKTOP = """(url) => { window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
    if (command.startsWith('plugin:dialog|')) return window.pick;
    const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
    const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data;
} } }"""
PEOPLE = [(n, "ذكر" if n % 2 else "أنثى", 20 + n * 5 % 23, 50 + (n * 7) % 13 + 6 * (n % 2)) for n in range(1, 41)]


def write(path, rows, head="الرقم,النوع,العمر,الدرجة"):
    path.write_text(head + "\n" + "".join(",".join(map(str, r)) + "\n" for r in rows), encoding="utf-8")
    return str(path)


def main():
    work = Path(tempfile.mkdtemp())
    old = write(work / "marks-1.csv", PEOPLE)
    # One mark corrected, nobody came or went, and another order.
    changed = [(n, g, a, 99 if n == 3 else m) for n, g, a, m in PEOPLE]
    new = write(work / "marks-2.csv", changed[::-1])
    fewer = write(work / "marks-3.csv", changed[2:])
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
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
            shell.reads_tables(page)
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            tab = lambda name: page.get_by_role("tab", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"around-{name}.png")
            pick = lambda path: page.evaluate("(p) => { window.pick = p }", str(path))
            result = page.locator("section[aria-label='النتيجة']")
            overflow = lambda: page.evaluate("[document.documentElement, document.querySelector('.work-area'), document.querySelector('.main-content')].some((e) => e.scrollWidth > e.clientWidth)")

            def finished():
                page.wait_for_timeout(200)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            # 1. The questions, with the keyboard alone, end at an analysis and run nothing.
            page.goto(timeout=30000, url=f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            skip = page.get_by_role("link", name="انتقل إلى محتوى الصفحة")
            skip.wait_for(state="attached")
            page.keyboard.press("Tab")
            expect(skip).to_be_focused()
            shot("0-skip")
            page.keyboard.press("Enter")
            expect(page.locator("#main-content")).to_be_focused()
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            shell.example(page, "هل يختلف الرضا بين الذكور والإناث؟")
            finished()
            shell.analyses(page)
            button("أي تحليل أحتاج؟").focus()
            page.keyboard.press("Enter")
            chooser = page.get_by_role("region", name="أي تحليل أحتاج؟")
            expect(chooser.locator(".pp-ask")).to_have_text("ماذا تريد أن تعرف؟")
            shot("1-question")
            expect(chooser).to_contain_text("لا تختر الأقرب")
            for option in ("هل يوجد فرق؟", "أشخاص مختلفون في كل مجموعة", "رقم واحد لكل شخص", "عمودان معًا"):
                chooser.locator(".pp-option", has=page.get_by_text(option, exact=True)).focus()
                page.keyboard.press("Enter")
                expect(chooser.locator(".pp-ask")).to_be_focused()
            # The advice says what it needs and what these questions do not know.
            expect(chooser.locator(".guide-facts")).to_contain_text("انتبه")
            expect(chooser).to_contain_text("هذه الأسئلة لا تنظر إلى بياناتك ولا إلى نتائجك")
            shot("2-advice")
            chooser.get_by_role("button", name="رقم واحد لكل شخص").click()
            expect(chooser.locator(".pp-ask")).to_have_text("ما الذي تقارنه بينهم؟")
            chooser.locator(".pp-option").first.click()
            chooser.locator(".pp-option", has=page.get_by_text("عمودان معًا", exact=True)).click()
            chooser.get_by_role("button", name="استخدم هذا التحليل").click()
            expect(page.locator(".an-title")).to_be_focused()
            expect(page.locator(".an-title")).to_contain_text("عمودين")

            # 2. The papers follow the chosen results.
            for question in ("هل فقرات محور التفاعل ثابتة؟", "هل يرتبط الرضا بسهولة الاستخدام؟"):
                shell.example(page, question)
                finished()
            page.evaluate(DESKTOP, f"http://127.0.0.1:{BRIDGE}")
            nav("المخرجات")
            shell.thesis(page, "أوراق الرسالة")
            paper = page.get_by_role("region", name="معاينة")
            expect(paper).to_contain_text("120")
            shot("3-method")
            pick(SHOTS / "method.docx")
            button("احفظ في Word").click()
            page.get_by_text("تم الحفظ: method.docx").wait_for()
            word = Document(SHOTS / "method.docx")
            assert "120" in " ".join(q.text for q in word.paragraphs)
            tab("المراجع").click()
            expect(paper).to_contain_text("Welch, B. L. (1947)")
            expect(paper).to_contain_text("Cronbach, L. J. (1951)")
            shot("4-references")
            pick(SHOTS / "references.docx")
            button("احفظ في Word").click()
            page.get_by_text("تم الحفظ: references.docx").wait_for()
            page.get_by_text("النتائج التي تتحدث عنها هذه الأوراق").click()
            page.get_by_role("checkbox", name=re.compile("ثبات")).uncheck()
            expect(paper).not_to_contain_text("Cronbach, L. J. (1951)")
            page.get_by_role("checkbox", name=re.compile("ثبات")).check()
            tab("جدول التعريفات").click()
            expect(paper).to_contain_text("التفاعل")
            shot("5-definitions")
            pick(SHOTS / "definitions.docx")
            button("احفظ في Word").click()
            page.get_by_text("تم الحفظ: definitions.docx").wait_for()
            tab("شرح مبسط").click()
            page.get_by_label("عنوان الدراسة").fill("رضا الطلاب عن منصة التعلم")
            expect(paper.locator(".pp-bars").first).to_be_visible()
            shot("6-plain")
            pick(SHOTS / "plain.docx")
            button("احفظ في Word").click()
            page.get_by_text("تم الحفظ: plain.docx").wait_for()
            tab("عرض المناقشة").click()
            page.get_by_label("اسمك").fill("سارة أحمد")
            slides = page.locator(".pp-slide")
            expect(slides).to_have_count(6)
            expect(slides.first).to_contain_text("رضا الطلاب عن منصة التعلم")
            page.locator(".pp-slides").scroll_into_view_if_needed()
            shot("7-slides")
            pick(SHOTS / "defence.pptx")
            button("احفظ لبرنامج PowerPoint").click()
            page.get_by_text("تم الحفظ: defence.pptx").wait_for()
            deck = Presentation(SHOTS / "defence.pptx")
            assert len(deck.slides) == 6
            assert "سارة أحمد" in " ".join(s.text_frame.text for s in deck.slides[0].shapes if s.has_text_frame)
            # What was typed stays with the list.
            page.wait_for_timeout(800)
            button("ارجع إلى الرسالة").click()
            shell.thesis(page, "أوراق الرسالة")
            tab("عرض المناقشة").click()
            expect(page.get_by_label("اسمك")).to_have_value("سارة أحمد")
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    for t in page.get_by_role("tab").all():
                        t.click()
                        assert not overflow(), f"papers {lang} {size}"
                shot(f"8-slides-{lang}")
                page.locator("[data-language-switch]").click()

            # 3. Two versions of a file: one corrected mark touches the result about marks, and not the one about ages.
            shell.go(page, shell.DATA)
            pick(old)
            button("افتح ملفًا آخر").click()
            button("استخدم هذا الملف").click()
            nav("التحليل")
            for name in ("الدرجة", "العمر"):
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option(label=name)
                page.locator("#da-group").select_option(label="النوع")
                page.locator("input[name=da-paired]").first.click()
                page.locator(".da-run input[type=checkbox]").uncheck()
                page.get_by_role("button", name="شغّل التحليل").click()
                finished()
            nav("المخرجات")
            shell.more(page, "قارن نسختين من البيانات أو الدراسة")
            expect(page.get_by_role("region", name="الملف الأقدم")).to_contain_text("marks-1.csv")
            pick(new)
            button("اختر ملفًا: الملف الأحدث").click()
            button("قارن").click()
            row = page.locator("table tbody tr")
            expect(row).to_have_count(1)
            expect(row).to_contain_text("الدرجة")
            expect(row).to_contain_text("99")
            expect(page.get_by_text("ترتيب الصفوف مختلف")).to_be_visible()
            expect(page.get_by_text("تحتاج إلى إعادة التشغيل: 1")).to_be_visible()
            expect(page.get_by_text("لم تتأثر بالتغييرات: 1")).to_be_visible()
            shot("9-versions")
            pick(fewer)
            button("اختر ملفًا: الملف الأحدث").click()
            button("قارن").click()
            expect(page.get_by_text("غير موجود فيه: 2")).to_be_visible()
            expect(page.get_by_text("تحتاج إلى إعادة التشغيل: 2")).to_be_visible()
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not overflow(), f"versions {lang} {size}"
                shot(f"10-versions-{lang}")
                page.locator("[data-language-switch]").click()

            # 4. The largest text is kept, and every page still fits.
            shell.go(page, "settings")
            page.get_by_role("button", name="150%").click()
            assert page.evaluate("getComputedStyle(document.documentElement).fontSize") == "24px"
            for size in ((1024, 680), (1280, 860)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                for name in ("home", "plan", "data", "analyse", "outputs", "writing", "scripts", "study", "checks", "settings"):
                    shell.go(page, name)
                    shot(f"11-large-{size[0]}-{name}")
                    assert not overflow(), f"large {size} {name}"
            page.reload()
            assert page.evaluate("getComputedStyle(document.documentElement).fontSize") == "24px"
            assert not errors, errors
        print("Around the analysis: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
