#!/usr/bin/env python3
"""The viva room: questions from saved results, hidden evidence, answers that stay, the time, the Word sheet, both languages.

Needs R, Playwright for Python, python-docx, and a debug build of preview_bridge.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14535, 14536
MARKS = re.compile("[\u200e\u200f]")


def main():
    work = Path(tempfile.mkdtemp())
    saved = SHOTS / "viva.docx"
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
            page.clock.install()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"viva-{name}.png")
            card = page.locator("article")

            # 1. Without results there is no way in; with them, the questions come from what was run.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            nav("المخرجات")
            expect(button("استعد للمناقشة")).to_have_count(0)
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            result = page.locator("section[aria-label='النتيجة']")
            for question in ("هل فقرات محور التفاعل ثابتة؟", "هل يختلف الرضا بين الذكور والإناث؟", "هل يرتبط الرضا بسهولة الاستخدام؟"):
                shell.example(page, question)
                page.clock.run_for(1000)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(saved)])
            nav("المخرجات")
            shell.thesis(page, "استعد للمناقشة")
            expect(card.get_by_role("heading").first).to_contain_text("نتائجك مبنية على 120 حالة")
            expect(page.get_by_text("الأسئلة عن كل نتائجك المحفوظة")).to_be_visible()
            shot("1-first")

            # 2. The evidence waits until it is asked for, and has the numbers of the saved result.
            page.get_by_role("button", name=re.compile("لماذا استخدمت طريقة ولش")).click()
            expect(card.get_by_text("ما تشمله الإجابة الجيدة")).to_have_count(0)
            card.get_by_label("إجابتك").fill("لأنها لا تفترض تساوي التباين.")
            button("اعرض الأرقام وما ينبغي ذكره").click()
            page.clock.run_for(1000)
            request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
            page.wait_for_timeout(500)
            draft = json.load(urllib.request.urlopen(request))["data"]
            groups = next(i["result"] for i in draft["items"] if i["result"]["analysis"] == "compare_groups")
            stats = next(t for t in groups["tables"] if t["id"] == "group_stats")["rows"]
            shown = MARKS.sub("", card.inner_text())
            for row in stats:
                assert f"n = {row['cells'][0]:.0f}, SD = {row['cells'][2]:.3f}" in shown, shown
            assert draft["viva"]["method:welch"]["text"] == "لأنها لا تفترض تساوي التباين."
            shot("2-evidence")

            # 3. A look at the result, and back to the same question.
            card.get_by_role("button", name=re.compile("المقارنة بين المجموعات")).click()
            expect(page.locator(".out-title")).to_have_value(re.compile("المقارنة بين المجموعات"))
            shell.thesis(page, "استعد للمناقشة")
            expect(card.get_by_role("heading").first).to_contain_text("لماذا استخدمت طريقة ولش")
            card.get_by_label("أنا جاهز لهذا السؤال").check()
            expect(page.get_by_text(re.compile("^جاهز: 1 من "))).to_be_visible()

            # 4. The time only tells. The next question starts afresh.
            card.get_by_label("وقت كل إجابة").select_option("1")
            button("ابدأ الوقت").click()
            page.clock.run_for(20_000)
            expect(card.locator(".vv-clock")).to_have_text("0:40")
            page.clock.run_for(41_000)
            expect(card.get_by_text("انتهى الوقت")).to_be_visible()
            shot("3-time")
            expect(card.get_by_label("إجابتك")).to_be_editable()
            button("التالي").click()
            expect(card.locator(".vv-clock")).to_have_text("1:00")
            expect(card.get_by_text("انتهى الوقت")).to_have_count(0)
            before = card.get_by_role("heading").first.inner_text()
            button("سؤال عشوائي").click()
            assert card.get_by_role("heading").first.inner_text() != before

            # 5. With hypotheses, the questions follow them.
            nav("المخرجات")
            shell.thesis(page, "اكتب فصل النتائج")
            page.get_by_label("أضف فروضك").fill("توجد فروق في الرضا بين الذكور والإناث\nتوجد علاقة بين سهولة الاستخدام والرضا")
            button("أضف").click()
            for n in range(2):
                page.locator("article").nth(n).get_by_role("button", name=re.compile("^اربط: ")).first.click()
            nav("المخرجات")
            shell.thesis(page, "استعد للمناقشة")
            expect(page.get_by_text("الأسئلة عن النتائج الموجودة في فصل النتائج")).to_be_visible()
            page.get_by_role("button", name=re.compile("لم توجد أدلة كافية عند اختبار «توجد فروق")).click()
            button("اعرض الأرقام وما ينبغي ذكره").click()
            test = next(t for t in groups["tables"] if t["id"] == "t_test")
            diff, low, high = (test["rows"][0]["cells"][[c["key"] for c in test["columns"]].index(k)] for k in ("diff", "ci_low", "ci_high"))
            assert f"{diff:.3f}, 95% CI [{low:.3f}, {high:.3f}]" in MARKS.sub("", card.inner_text())
            shot("4-hypothesis")

            # 6. The Word sheet has every question, its numbers and the answer.
            count = page.locator(".vv-all li").count()
            button("احفظ الأسئلة والإجابات في Word").click()
            page.get_by_text("تم الحفظ: viva.docx").wait_for()
            doc = Document(saved)
            text = [MARKS.sub("", x.text) for x in doc.paragraphs]
            assert sum(x.style.name == "Heading 3" for x in doc.paragraphs) == count
            assert "لأنها لا تفترض تساوي التباين." in text and text.count("[اكتب إجابتك هنا]") == count - 1

            # 7. The answers come back after a restart.
            page.clock.run_for(1000)
            page.wait_for_timeout(500)
            page.reload()
            nav("المخرجات")
            shell.thesis(page, "استعد للمناقشة")
            page.get_by_role("button", name=re.compile("لماذا استخدمت طريقة ولش")).click()
            expect(card.get_by_label("إجابتك")).to_have_value("لأنها لا تفترض تساوي التباين.")
            expect(card.get_by_label("أنا جاهز لهذا السؤال")).to_be_checked()

            # 8. Both languages, every supported size.
            button("اعرض الأرقام وما ينبغي ذكره").click()
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), f"{lang} {size}"
                    shot(f"5-{lang}-{size[0]}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Viva: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
