#!/usr/bin/env python3
"""A method that the app does not have, kept with the thesis: its source, its limits, and one example whose answer is known.

The method is Quade's test. Its example is the one of Conover, Practical Nonparametric Statistics (1999), which R's own help
prints too, and this script calculates it a third time without R. Then a made-up study of its own runs through the same screen,
the thesis goes to a second computer, a library changes its version, and an example stops agreeing.

Needs R with the broom library, Playwright and python-docx for Python, and a debug build of preview_bridge.
"""
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import older_files
import shell
from data_analysis import ROOT, SHOTS, wait

older_files.BRIDGE, older_files.UI = 14985, 14986

# Sales of five brands in seven shops.
BOOK = [[5, 4, 7, 10, 12], [1, 3, 1, 0, 2], [16, 12, 22, 22, 35], [5, 4, 3, 5, 4], [10, 9, 7, 13, 10], [19, 18, 28, 37, 58], [10, 7, 6, 8, 7]]
# A made-up study: nine teachers, three ways of teaching.
STUDY = [[12, 15, 19], [9, 14, 13], [20, 22, 30], [7, 7, 9], [15, 11, 18], [5, 9, 12], [30, 33, 31], [11, 16, 21], [8, 13, 10]]
LIBRARY = "madeupmethod"


def ranks(values):
    return [sum(v < x for v in values) + (sum(v == x for v in values) + 1) / 2 for x in values]


def quade(rows):
    """Quade's F and its p, by the formulas of the book. No line of it comes from R."""
    b, k = len(rows), len(rows[0])
    weight = ranks([max(r) - min(r) for r in rows])
    scores = [[w * (r - (k + 1) / 2) for r in ranks(row)] for w, row in zip(weight, rows)]
    total = sum(s * s for row in scores for s in row)
    between = sum(sum(column) ** 2 for column in zip(*scores)) / b
    f, n, d = (b - 1) * between / (total - between), k - 1, (b - 1) * (k - 1)
    # The tail of F: the area under the beta distribution up to d / (d + nf), in many small steps.
    end, steps = d / (d + n * f), 200000
    log = math.lgamma((n + d) / 2) - math.lgamma(n / 2) - math.lgamma(d / 2)
    area = sum(((i + 0.5) * end / steps) ** (d / 2 - 1) * (1 - (i + 0.5) * end / steps) ** (n / 2 - 1) for i in range(steps))
    return f, math.exp(log) * area * end / steps


def install(folder, version, body):
    """A made-up library with one documented command, in the app's own folder for libraries."""
    source = Path(tempfile.mkdtemp()) / LIBRARY
    (source / "R").mkdir(parents=True)
    (source / "man").mkdir()
    (source / "DESCRIPTION").write_text(f"Package: {LIBRARY}\nVersion: {version}\nTitle: Made Up\nDescription: Made up.\nAuthor: Nobody\nMaintainer: Nobody <nobody@example.org>\nLicense: MIT\n")
    (source / "NAMESPACE").write_text("export(middle)\n")
    (source / "R/a.R").write_text(f"middle <- function(x) {body}\n")
    (source / "man/middle.Rd").write_text("\\name{middle}\\alias{middle}\\title{The middle of numbers}\\description{Made up.}\\usage{middle(x)}\\arguments{\\item{x}{a numeric vector}}\n")
    folder.mkdir(parents=True, exist_ok=True)
    subprocess.run(["R", "CMD", "INSTALL", "--no-test-load", f"--library={folder}", str(source)], check=True, capture_output=True)


def main():
    book, study = quade(BOOK), quade(STUDY)
    # What the book and R's help print.
    assert f"{book[0]:.4f}" == "3.8293" and f"{book[1]:.5f}" == "0.01519", book
    work, second = Path(tempfile.mkdtemp()), Path(tempfile.mkdtemp())
    data, thesis = work / "طرق التدريس.csv", work / "رسالة.tsout"
    data.write_text("محاضرة,نقاش,مشروع\n" + "".join(",".join(map(str, r)) + "\n" for r in STUDY), encoding="utf-8")
    r_version = subprocess.run(["Rscript", "-e", "cat(R.version$major, sub('[.].*', '', R.version$minor), sep = '.')"], capture_output=True, text=True, check=True).stdout
    libraries = work / "r-library" / r_version
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            install(libraries, "1.0", "mean(x)")
            app = older_files.App(browser, work)
            page = app.page
            button = lambda name: page.get_by_role("button", name=name, exact=True)

            def shot(name):
                # The page scrolls inside its frame, so only a high window shows all of it.
                size = page.viewport_size
                page.set_viewport_size({"width": size["width"], "height": 2400})
                page.screenshot(path=SHOTS / f"own-{name}.png")
                page.set_viewport_size(size)

            example = lambda: page.get_by_role("region", name="مثال معروف النتيجة")

            def commands():
                shell.go(page, "scripts")
                page.get_by_role("tab", name="شاشة لأي أمر").click()

            def find(command):
                page.locator("#cs-query").fill(command.split("::")[1])
                page.locator(".cs-command", has_text=re.compile(re.escape(command) + "$")).first.click()
                button("شغّل").wait_for()

            def write(does, source, limits, table):
                button("مصدر هذه الطريقة ومثال لتجربتها").click()
                page.get_by_label("ماذا تفعل").fill(does)
                page.get_by_label("مصدرها").fill(source)
                page.get_by_label("متى لا تناسب").fill(limits)
                button("أضف مثالًا").click()
                page.get_by_label("جدول المثال").fill(table)

            def try_example():
                button("جرّب المثال").click()
                button("ما كتبه R للمثال").wait_for(timeout=60000)

            def says(at, place, number):
                line = page.locator(".cs-expected").nth(at)
                choice = line.locator("option", has_text=re.compile(rf"^\W*{re.escape(place)} = "))
                line.locator("select").select_option(choice.get_attribute("value"))
                line.locator("input").fill(number)
                return line

            # 1. The app has no such analysis. Its screen gets a source, limits and the example of the book.
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()
            commands()
            find("stats::quade.test")
            write("يقارن بين عدة طرق جرّبها نفس الأشخاص، بالرتب", "Conover (1999), Practical Nonparametric Statistics, p. 375", "أقل من 5 أشخاص", "A\tB\tC\tD\tE\n" + "\n".join("\t".join(map(str, r)) for r in BOOK))
            expect(page.locator(".cs-method")).to_contain_text("لم يُجرَّب مثالها بعد")
            for brand in "ABCDE":
                example().locator("[data-option='y']").get_by_text(brand, exact=True).click()
            try_example()
            says(0, "statistic / Quade F", "3.83")
            button("أضف رقمًا آخر").click()
            line = says(1, "p.value", "0.02")
            expect(line).to_contain_text("مطابق")
            # A number that the source does not print: it has to be noticed at once.
            line.locator("input").fill("0.025")
            expect(line).to_contain_text("غير مطابق")
            expect(page.locator(".cs-method.callout-err")).to_contain_text("الأرقام المخالفة للمصدر 1 من 2")
            shot("1-failed")
            line.locator("input").fill("٠٫٠١٥")
            expect(page.locator(".cs-method")).to_contain_text("أعطى R ما يذكره المصدر (عدد الأرقام التي قورنت: 2)")

            # 2. The study runs through the same screen, only when the button is pressed. The example left no result.
            assert app.ask("load_outputs_draft") is None or not app.ask("load_outputs_draft")["items"]
            for way in ("محاضرة", "نقاش", "مشروع"):
                page.locator("[data-option='y']").first.get_by_text(way, exact=True).click()
            button("احفظ هذه الشاشة").click()
            page.get_by_label("اسم الشاشة").fill("اختبار كويد")
            button("احفظ").click()
            page.get_by_text("حُفظت مع هذه الرسالة وفي شاشاتك على هذا الجهاز.").wait_for()
            button("شغّل").click()
            page.get_by_text("اكتمل التشغيل.").first.wait_for()
            shot("2-screen")
            f, p_value = (f"{x:.4g}" for x in study)
            printed = page.locator("section[aria-label='نتيجة السكريبت']").inner_text()
            found = re.search(r"Quade F = (\S+), num df = 2, denom df = 16, p-value = (\S+)", printed)
            assert found and abs(float(found[1]) - study[0]) < 6e-5 * 10 and abs(float(found[2]) - study[1]) < 6e-5, (found and found.groups(), f, p_value)

            # 3. The result says whose method it is and what its example said, on the page and in Word.
            shell.go(page, "outputs")
            expect(app.entries).to_have_count(1)
            expect(app.entries.first).to_contain_text("سكريبت R: اختبار كويد")
            main_page = page.locator(".main-content")
            for text in ("لم يراجع البرنامج أرقامها", "طريقة أضافها الباحث", "Conover (1999)", "أقل من 5 أشخاص", "أعطى R ما يذكره المصدر", "ولم يقرأ المصدر"):
                expect(main_page).to_contain_text(text)
            shot("3-result")
            app.pick(save=work / "نتيجة.docx")
            shell.file_menu(page, "docx")
            wait_for(work / "نتيجة.docx")
            words = "\n".join(x.text for x in Document(work / "نتيجة.docx").paragraphs)
            for text in ("طريقة أضافها الباحث", "Conover (1999)", "أعطى R ما يذكره المصدر"):
                assert text in words, words[:1500]

            # 4. A command of a library: its example agrees with version 1.0 and is said to be old with 1.1.
            commands()
            back = button("أمر آخر")
            if back.count():
                back.click()
            expect(page.get_by_role("heading", name="محفوظة مع هذه الرسالة")).to_be_visible()
            expect(page.locator(".cs-saved")).to_have_count(1)
            expect(page.locator(".cs-saved")).to_contain_text("المثال مطابق")
            find(f"{LIBRARY}::middle")
            write("", "كتاب من الخيال", "", "x\n1\n2\n6")
            example().locator("[data-option='x'] select").first.select_option("x")
            try_example()
            says(0, "result", "3")
            button("احفظ هذه الشاشة").click()
            button("احفظ").click()
            button("أمر آخر").click()
            install(libraries, "1.1", "stats::median(x)")
            app.pick(save=thesis)
            shell.file_menu(page, "save-as")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            app.context.storage_state()
            page.reload()
            commands()
            entry = page.locator(".cs-saved", has_text="middle")
            expect(entry).to_contain_text("جُرّب المثال قبل تغيير", timeout=30000)
            entry.locator(".cs-command").click()
            expect(page.locator(".cs-method.callout-warn")).to_contain_text(re.compile(f"جُرّب المثال مع .*{LIBRARY} 1.0, R .*، وعلى هذا الجهاز الآن .*{LIBRARY} 1.1"))
            shot("4-version")
            try_example()
            expect(page.locator(".cs-method.callout-err")).to_contain_text("في المصدر ⁦3⁩، ومن R ⁦2⁩")
            app.close()

            # 5. Another computer. Nothing runs when the thesis opens, and the code stands there before it may run.
            saved = json.loads(thesis.read_text(encoding="utf-8"))
            # Somebody wrote code far to the right, more of it far below, and a screen that no version knows.
            box = {"name": "...", "kind": "none", "usual": "", "about": "", "choices": []}
            harmful = {
                "title": "شاشة غريبة", "command": {"library": "base", "name": "paste", "title": "Paste"}, "forms": [{"id": "only", "options": [box]}], "formId": "only",
                "values": {"...": {"mode": "code", "text": '"a");' + " " * 3000 + 'cat("FAR RIGHT");' + "\n" * 200 + 'cat("FAR BELOW"); c("b"'}}, "show": {"table": False, "result": True, "summary": False, "plot": False},
            }
            unknown = {**harmful, "title": "من إصدار آخر", "values": {"...": {"mode": "__proto__"}}}
            thesis.write_text(json.dumps({**saved, "screens": [*saved["screens"], harmful, unknown]}, ensure_ascii=False), encoding="utf-8")
            assert [s["title"] for s in saved["screens"]] == ["اختبار كويد", "middle"], [s["title"] for s in saved["screens"]]
            assert saved["items"][0]["screen"]["own"]["test"]["ran"]["numbers"], saved["items"][0]["screen"]
            app = older_files.App(browser, second)
            page = app.page
            app.pick(open=thesis)
            shell.file_menu(page, "open")
            expect(page.locator(".top-thesis")).to_contain_text("رسالة")
            page.wait_for_timeout(500)
            commands()
            expect(page.locator(".cs-saved")).to_have_count(3)
            page.locator(".cs-saved .cs-command", has_text="شاشة غريبة").click()
            code = page.locator(".cs-strange .rs-output")
            expect(code).to_contain_text("FAR BELOW")
            hidden = """(pre) => {
              const box = pre.getBoundingClientRect();
              const seen = ["FAR RIGHT", "FAR BELOW"].every((word) => {
                const range = document.createRange(), text = [...pre.childNodes].find((n) => n.textContent.includes(word));
                range.setStart(text, text.textContent.indexOf(word));
                range.setEnd(text, text.textContent.indexOf(word) + word.length);
                const at = range.getBoundingClientRect();
                return at.width > 0 && at.left >= box.left && at.right <= box.right && at.top >= box.top && at.bottom <= box.bottom;
              });
              return !seen || pre.scrollWidth > pre.clientWidth || pre.scrollHeight > pre.clientHeight;
            }"""
            assert not code.evaluate(hidden), "a part of the code cannot be seen"
            button("أمر آخر").click()
            expect(page.locator(".cs-saved", has_text="اختبار كويد")).to_contain_text("لم يُجرَّب مثالها على هذا الجهاز")
            page.locator(".cs-saved .cs-command", has_text="اختبار كويد").click()
            expect(page.locator(".cs-strange")).to_contain_text("stats::quade.test(as.matrix(data[c(")
            expect(page.locator(".cs-method")).to_contain_text("لم يُجرَّب على هذا الجهاز")
            for name in ("شغّل", "جرّب المثال", "احفظ هذه الشاشة"):
                expect(button(name)).to_have_count(0)
            assert app.ask("get_r_job") is None, "something ran by itself"
            shot("5-strange")
            button("قرأت الكود وأريد استخدامها").click()
            try_example()
            expect(page.locator(".cs-method")).to_contain_text("أعطى R ما يذكره المصدر (عدد الأرقام التي قورنت: 2)")

            # 6. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1092, 614), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    wide = page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
                    assert not wide, f"{lang} {size}"
                shot(f"6-{lang}")
                page.locator("[data-language-switch]").click()
            # What this version cannot read is still in the thesis when it is saved again.
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            assert unknown in json.loads(thesis.read_text(encoding="utf-8"))["screens"]
            app.close()
        print(f"Own method: all checks passed. Quade's F of the book {book[0]:.4f}, p {book[1]:.5f}; of the study {f}, p {p_value}. Screenshots:", SHOTS)
    finally:
        for started in (vite, *older_files.App.running):
            started.terminate()


def wait_for(file):
    for _ in range(100):
        if file.exists() and file.stat().st_size > 0:
            return
        import time

        time.sleep(0.1)
    raise AssertionError(f"{file.name} was not written")


if __name__ == "__main__":
    sys.exit(main())
