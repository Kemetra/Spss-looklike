#!/usr/bin/env python3
"""A copy of an invented thesis with the numbers of repeated analyses. The thesis itself must stay as it is.

Needs R, Playwright for Python, python-docx, and a debug build of preview_bridge.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from docx import Document
from docx.shared import Pt
from playwright.sync_api import expect, sync_playwright

from data_analysis import DESKTOP, ROOT, SHOTS, wait
from repeat import table

BRIDGE, UI = 14533, 14534


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "الدرجات.csv"
    answers = lambda seed: data.write_text(table(seed, ["الدرجة الكلية", "النوع", "ساعات المذاكرة"], [0, 1, 2]), encoding="utf-8")
    answers(1)
    thesis, copy = work / "رسالة خيالية.docx", work / "رسالة خيالية - أرقام محدّثة.docx"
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
            page.set_default_timeout(15000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"living-{name}.png")
            result = page.locator("section[aria-label='النتيجة']")

            def saved():
                page.wait_for_timeout(900)
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(request))["data"]["items"][0]["result"]

            def cells(r, name):
                t = next(t for t in r["tables"] if t["id"] == name)
                keys = [c["key"] for c in t["columns"]]
                return [dict(zip(keys, row["cells"]), name=" ".join(row["label"]["names"])) for row in t["rows"]]

            # 1. A comparison on the first file, written into a thesis as people write it.
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            nav("تحليل بياناتي")
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.get_by_role("radio", name="المقارنة بين المجموعات").check()
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            def write(r):
                """The table and the sentence for a result; the t value the other way round, as SPSS users often have it."""
                stats, test = cells(r, "group_stats"), next(x for x in cells(r, "t_test") if x["df"] != int(x["df"]))
                p_text = f"{test['p']:.3f}".lstrip("0") if test["p"] >= 0.001 else "< .001"
                rows = [[s["name"], str(int(s["n"])), f"{s['mean']:.2f}", f"{s['sd']:.2f}"] for s in stats]
                rows[0] += [f"{-test['t']:.3f}", p_text]
                rows[1] += ["", ""]
                return rows

            old = saved()
            rows = write(old)
            doc = Document()
            doc.add_heading("الفصل الرابع", 1)
            sentence = doc.add_paragraph("بلغ متوسط المجموعة الأولى ")
            sentence.add_run(rows[0][2][:1]).bold = True
            sentence.add_run(rows[0][2][1:]).bold = True
            sentence.add_run(" درجة، وفي القسم 2.1.3 تفصيل ذلك.")
            doc.add_paragraph("جدول (1) الفروق في الدرجة الكلية حسب النوع")
            grid = doc.add_table(3, 6)
            for y, row in enumerate([["النوع", "العدد", "المتوسط الحسابي", "الانحراف المعياري", "قيمة ت", "الدلالة"], *rows]):
                for x, text in enumerate(row):
                    # Word cuts a number into pieces when it is typed in several goes.
                    for piece in (text[:2], text[2:]):
                        grid.cell(y, x).paragraphs[0].add_run(piece).font.size = Pt(11)
            doc.save(thesis)
            before = hashlib.sha256(thesis.read_bytes()).hexdigest()

            # 2. The answers change, and the same analysis is repeated.
            answers(2)
            nav("المخرجات")
            button("كرّرها على ملف آخر").click()
            panel = page.locator("section[aria-label='كرّر هذه التحليلات']")
            button("اقرأ نفس الملف من جديد").click()
            page.get_by_role("button", name="كرّر ").last.click()
            panel.get_by_text("انتهى التكرار").wait_for(timeout=60000)
            new = saved()
            assert new["tables"] != old["tables"]

            # 3. The old numbers are found, each with its new value. Nothing is ticked before the person does it.
            page.evaluate(DESKTOP.replace("'plugin:dialog|save'", "'plugin:dialog|open'"), [f"http://127.0.0.1:{BRIDGE}", str(thesis)])
            nav("تحليل بياناتي")
            nav("المخرجات")
            button("راجع أرقام رسالتي").click()
            button("افتح ملف الوورد").click()
            wanted = write(new)
            changed = sum(a != b for x, y in zip(rows, wanted) for a, b in zip(x, y))
            picks = page.locator("article .th-pick input")
            expect(picks).to_have_count(changed)
            expect(page.locator("input:checked")).to_have_count(0)
            expect(button("احفظ النسخة الجديدة")).to_be_disabled()
            page.get_by_role("button", name="علّم على كل الأرقام القديمة").click()
            expect(page.locator("article .th-pick input:checked")).to_have_count(changed)
            page.get_by_role("heading", name="الأرقام نفسها داخل كلامك (1)").wait_for()
            page.locator(".th-mentions input").check()
            shot("1-ticked")
            page.locator("section[aria-label='نسخة بالأرقام الجديدة']").scroll_into_view_if_needed()
            shot("2-copy")
            # The ticks are still there after a look at the result.
            page.locator("article").get_by_role("button", name="المقارنة").first.click()
            button("راجع أرقام رسالتي").click()
            expect(page.locator("article .th-pick input:checked")).to_have_count(changed)

            # 4. The thesis itself is refused as the place of the copy.
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(thesis)])
            page.get_by_role("button", name="احفظ نسخة جديدة").click()
            expect(page.get_by_role("alert")).to_contain_text("هذا هو ملف رسالتك نفسه")

            # 5. The copy has the new numbers with their looks; everything else is the same.
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(copy)])
            page.get_by_role("button", name="احفظ نسخة جديدة").click()
            page.get_by_text(f"عدد الأرقام التي تغيّرت: {changed + 1}").wait_for()
            shot("3-saved")
            assert hashlib.sha256(thesis.read_bytes()).hexdigest() == before
            after = Document(copy)
            clean = lambda s: s.replace("\u200e", "")
            assert [[clean(c.text) for c in r.cells] for r in after.tables[0].rows][1:] == wanted
            said = after.paragraphs[1]
            assert said.text == f"بلغ متوسط المجموعة الأولى {wanted[0][2]} درجة، وفي القسم 2.1.3 تفصيل ذلك."
            assert next(r for r in said.runs if r.text == wanted[0][2]).bold
            assert [x.text for x in after.paragraphs[2:]] == [x.text for x in Document(thesis).paragraphs[2:]]

            # 6. The copy is checked in its turn.
            button("راجع النسخة").click()
            
            page.get_by_text("لم نجد رقمًا يختلف عن نتيجة محفوظة").wait_for()
            page.get_by_text(copy.name, exact=True).wait_for()

            # 7. A thesis that was changed in Word after it was read.
            button("افتح ملفًا آخر").click()
            page.evaluate(DESKTOP.replace("'plugin:dialog|save'", "'plugin:dialog|open'"), [f"http://127.0.0.1:{BRIDGE}", str(thesis)])
            button("افتح ملفًا آخر").click()
            page.get_by_role("button", name="علّم على كل الأرقام القديمة").click()
            doc.add_paragraph("سطر جديد")
            doc.save(thesis)
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(work / "ثانية.docx")])
            page.get_by_role("button", name="احفظ نسخة جديدة").click()
            expect(page.get_by_role("alert")).to_contain_text("تغيّر الملف بعد أن قرأناه")
            assert not (work / "ثانية.docx").exists()

            # 8. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), f"{lang} {size}"
                    page.locator(".main-content").evaluate("(e) => e.scrollTo(0, 420)")
                    shot(f"4-{lang}-{size[0]}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Living thesis: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
