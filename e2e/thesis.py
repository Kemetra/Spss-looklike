#!/usr/bin/env python3
"""Checking the tables of an invented thesis against results that R calculated a moment before.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14495, 14496


def paragraph(text):
    return f'<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'


def table(rows):
    cells = lambda row: "".join(f"<w:tc>{paragraph(c)}</w:tc>" for c in row)
    return "<w:tbl><w:tblPr><w:bidiVisual/></w:tblPr>" + "".join(f"<w:tr>{cells(r)}</w:tr>" for r in rows) + "</w:tbl>"


def write_thesis(path, parts):
    body = "".join(table(p) if isinstance(p, list) else paragraph(p) for p in parts)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}</w:body></w:document>')


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    thesis = work / "رسالة خيالية.docx"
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
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"thesis-{name}.png")
            result = page.locator("section[aria-label='النتيجة']")
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")

            # 1. Real results from the sample questionnaire: a comparison, a relationship, a regression, reliability.
            nav("التحليل")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            for question in ("هل يختلف الرضا بين الذكور والإناث؟", "هل يختلف الرضا بين السنوات الدراسية؟", "هل يرتبط الرضا بسهولة الاستخدام؟", "هل فقرات محور التفاعل ثابتة؟", "صف الطلاب"):
                shell.example(page, question)
                page.wait_for_timeout(200)
                expect(result).to_have_attribute("aria-busy", "false", timeout=30000)
            page.wait_for_timeout(900)

            request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
            items = json.load(urllib.request.urlopen(request))["data"]["items"]
            results = [i["result"] for i in items]
            by = lambda kind, n=0: [r for r in results if r["analysis"] == kind][n]
            part = lambda r, name: next(t for t in r["tables"] if t["id"] == name)

            def rows(r, name, columns, digits=2):
                t = part(r, name)
                at = [[c["key"] for c in t["columns"]].index(c) for c in columns]
                write = lambda key, v: "" if v is None else str(int(v)) if key in ("n", "df") else f"{v:.3f}" if key == "p" else f"{v:.{digits}f}"
                return [[" - ".join(row["label"]["names"])] + [write(c, row["cells"][i]) for c, i in zip(columns, at)] for row in t["rows"]]

            two, many, pair, alpha, about = by("compare_groups"), by("compare_groups", 1), by("correlation"), by("reliability"), by("descriptives")
            groups = rows(two, "group_stats", ["n", "mean", "sd"])
            test = rows(two, "t_test", ["t", "df", "p"], 3)[1][1:]
            wrong = f"{float(groups[1][2]) + 0.3:.2f}"
            right = groups[1][2]
            groups[1][2] = wrong
            anova = rows(many, "anova", ["ss", "df", "ms", "f", "p"], 3)
            for row, name in zip(anova, ("بين المجموعات", "داخل المجموعات", "المجموع")):
                row[0] = name
            years = rows(many, "group_stats", ["n", "mean", "sd"])
            items_table = rows(alpha, "items", ["mean", "sd", "alpha_if_deleted"], 3)
            frequency = next(t for t in about["tables"] if t["id"] == "frequencies")
            counts = [[r["label"]["names"][0], str(int(r["cells"][0])), f"{r['cells'][1]:.1f}%"] for r in frequency["rows"] if r["label"]["names"]]
            parts = [
                "الفصل الرابع: نتائج رسالة خيالية للتجربة",
                f"جدول (1) توزيع العينة حسب {frequency['subject']['names'][0]}", [["الفئة", "العدد", "النسبة المئوية"], *counts],
                f"جدول (2) الفروق في {two['outcome']} حسب النوع",
                [["النوع", "ن", "المتوسط", "الانحراف المعياري", "ت", "درجات الحرية", "الدلالة"], groups[0] + test, groups[1] + ["", "", ""]],
                f"جدول (3) متوسطات {many['outcome']} حسب السنة", [["السنة", "العدد", "المتوسط الحسابي", "الانحراف المعياري"], *years],
                f"جدول (4) تحليل التباين في {many['outcome']}", [["مصدر التباين", "مجموع المربعات", "درجات الحرية", "متوسط المربعات", "ف", "مستوى الدلالة"], *anova],
                "جدول (5) ثبات فقرات التفاعل", [["الفقرة", "المتوسط", "الانحراف المعياري", "ألفا عند حذف الفقرة"], *items_table],
                "جدول (6) دراسات سابقة", [["الدراسة", "العينة", "معامل الارتباط"], ["دراسة خيالية أولى", "215", "0.517"], ["دراسة خيالية ثانية", "98", "0.264"]],
            ]
            write_thesis(thesis, parts)
            before = hashlib.sha256(thesis.read_bytes()).hexdigest()

            # 2. One number is wrong. It is found, with the saved number beside it, and nothing else is.
            page.evaluate(DESKTOP.replace("'plugin:dialog|save'", "'plugin:dialog|save' || command === 'plugin:dialog|open'"), [f"http://127.0.0.1:{BRIDGE}", str(thesis)])
            nav("المخرجات")
            shell.thesis(page, "راجع أرقام رسالتي")
            button("افتح ملف Word").click()
            page.get_by_text("جداول تحتاج مراجعة (1)").wait_for()
            finding = page.locator("article tbody tr")
            expect(finding).to_have_count(1)
            expect(finding).to_contain_text(wrong)
            assert float(finding.locator("td").nth(2).inner_text().strip("\u200e")) == round(part(two, "group_stats")["rows"][1]["cells"][1], 3)
            expect(page.locator(".th-totals li").first).to_contain_text("1")
            shot("1-one-wrong")
            page.get_by_role("heading", name="جداول مطابقة (4)").wait_for()
            page.get_by_role("heading", name="جداول لم نجد لها نتيجة محفوظة (1)").wait_for()
            for d in page.locator(".disclosure-btn").all():
                d.click()
            shot("2-open")
            page.screenshot(path=SHOTS / "thesis-3-all.png", full_page=True)
            page.locator(".main-content").evaluate("(e) => e.scrollTo(0, 500)")
            shot("4-middle")

            # 3. The result behind the number opens. Then the number is corrected in Word and the file read again.
            finding.get_by_role("button").click()
            expect(page.locator(".nav-item[aria-current]")).to_contain_text("المخرجات")
            expect(page.locator(".sidepanel [aria-current]")).to_have_count(1)
            shell.thesis(page, "راجع أرقام رسالتي")
            groups[1][2] = right
            assert hashlib.sha256(thesis.read_bytes()).hexdigest() == before
            write_thesis(thesis, parts[:4] + [[parts[4][0], groups[0] + test, groups[1] + ["", "", ""]]] + parts[5:])
            button("اقرأ الملف من جديد").click()
            page.get_by_text("لم نجد رقمًا يختلف عن نتيجة محفوظة").wait_for()

            # 4. A damaged file says so and keeps what was read.
            thesis.write_bytes(b"x")
            button("اقرأ الملف من جديد").click()
            expect(page.get_by_role("alert")).to_contain_text("تعذرت قراءة الملف")
            assert "رسالة" not in (work / "db.sqlite").read_bytes().decode("utf-8", "ignore")

            # 5. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), f"{lang} {size}"
                    shot(f"5-{lang}-{size[0]}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Thesis: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
