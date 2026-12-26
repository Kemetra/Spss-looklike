#!/usr/bin/env python3
"""Files as survey programs export them: SurveyMonkey with its names in two rows, KoboToolbox with a column for each
choice, and an Excel sheet with a merged heading over the items of each part.

The expected numbers are calculated here, from the answers, without the app or R.
Needs R, openpyxl, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import csv
import os
import random
import re
import statistics
import subprocess
import tempfile
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl
from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from old_spss import welch
from two_languages import WINDOW

BRIDGE, UI = 14801, 14802
AGREE = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]
ITEMS = ["The library is quiet", "The staff are helpful", "I find the books I need"]
USED = ["Facebook", "Instagram", "TikTok"]
ARABIC = ["فيسبوك", "إنستجرام", "تيك توك"]


def people(count, seed):
    """Made-up people: a sex, an age, three answers from 0 to 4, and what they ticked."""
    rng = random.Random(seed)
    for n in range(count):
        yield n % 2, rng.randint(18, 45) + 4 * (n % 2), [rng.randint(0, 4) for _ in ITEMS], [rng.random() < share for share in (0.7, 0.5, 0.3)]


def survey_monkey(path, those):
    """Two rows of names: a question, and under it what each of its columns asks."""
    book = openpyxl.Workbook()
    sheet = book.active
    ticked = "Which do you use? (Select all that apply)"
    sheet.append(["Respondent ID", "Collector ID", "Start Date", "End Date", "IP Address", "Email Address", "What is your gender?", "How old are you?", "How far do you agree?", None, None, ticked, None, None, "Any other comments?"])
    sheet.append([None] * 6 + ["Response", "Open-Ended Response", *ITEMS, *USED, "Open-Ended Response"])
    for i, (sex, age, said, ticks) in enumerate(those):
        start = datetime(2026, 3, 1, 9) + timedelta(minutes=37 * i)
        when = [t.strftime("%m/%d/%Y %I:%M:%S %p") for t in (start, start + timedelta(minutes=6))]
        sheet.append([118000000 + i, 400000, *when, f"41.33.1.{i}", None, ("Male", "Female")[sex], age, *[AGREE[a] for a in said], *[u if t else None for u, t in zip(USED, ticks)], "Good" if i % 9 == 0 else None])
    book.save(path)


def kobo(path, those):
    """Semicolons, 0 and 1 for each choice, and columns that begin with a line."""
    question = "ما الذي تستخدمه؟"
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        rows = csv.writer(f, delimiter=";")
        rows.writerow(["start", "end", "النوع", "العمر", question, *[f"{question}/{u}" for u in ARABIC], "_id", "_uuid", "_submission_time", "_status", "_index"])
        for i, (sex, age, _, ticks) in enumerate(those):
            start = datetime(2026, 3, 1, 9) + timedelta(minutes=37 * i)
            rows.writerow([f"{start.isoformat()}.000+02:00", f"{(start + timedelta(minutes=6)).isoformat()}.000+02:00", ("ذكر", "أنثى")[sex], age, " ".join(u for u, t in zip(ARABIC, ticks) if t), *[int(t) for t in ticks], 300000 + i, f"{i:032x}", start.isoformat(), "submitted_via_web", i + 1])


def merged(path, those):
    """The first columns are merged downwards, and the heading of each part over its items."""
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.append(["استبيان المكتبة"])
    sheet.append(["م", "النوع", "العمر", "المحور الأول: الرضا", None, None])
    sheet.append([None, None, None, "س1", "س2", "س3"])
    for i, (sex, age, said, _) in enumerate(those):
        sheet.append([i + 1, ("ذكر", "أنثى")[sex], age, *[a + 1 for a in said]])
    for place in ("A2:A3", "B2:B3", "C2:C3", "D2:F2"):
        sheet.merge_cells(place)
    book.save(path)


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    those = list(people(40, 6))
    files = monkey, box, sheet = work / "library.xlsx", work / "المكتبة.csv", work / "الرضا.xlsx"
    for write, file in zip((survey_monkey, kobo, merged), files):
        write(file, those)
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
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            drop = lambda path: page.evaluate("(f) => window.dropped('drop', [f])", str(path))
            area = page.locator(".work-area")
            looked = page.locator("section[aria-label='ألقِ نظرة على الملف أولًا']")
            result = page.locator("section[aria-label='النتيجة']")

            # In an Arabic list, a mark keeps the question mark of an English name at its end.
            listed = lambda name: name + "\u200e" if name.endswith("?") else name

            def ran():
                """The whole result, once it is there."""
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
                shell.tables(page)
                return clean(result.inner_text())

            def compared():
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option(label=listed(age))
                page.locator("#da-group").select_option(label=listed(sex))
                page.locator("input[name=da-paired]").first.check()
                assert t in ran(), f"{t}\n{clean(result.inner_text())}"

            def ticked(question, names):
                """Each choice with the people who made it, counted here, out of all who made one."""
                shell.pick(page, "many_choices")
                page.locator(".an-form").get_by_role("button", name=f"{question} (3)").click()
                shot(f"{file.stem}-choices")
                shown = ran()
                expect(page.locator(".rw-about")).to_contain_text(question)
                base = sum(any(p[3]) for p in those)
                for i, name in enumerate(names):
                    n = sum(p[3][i] for p in those)
                    row = next((line for line in shown.splitlines() if line.strip().startswith(name) and re.search(rf"\b{n}\b", line)), None)
                    assert row, f"{name}: {n}\n{shown}"
                    assert f"{100 * n / base:.1f}" in row, f"{name}: {n}\n{row}"

            t = f"{welch(*[[p[1] for p in those if p[0] == s] for s in (0, 1)]):.3f}"
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. SurveyMonkey: the second row is no person, and its words are the names of the items.
            file, sex, age = monkey, "What is your gender?", "How old are you?"
            drop(file)
            expect(looked).to_contain_text("عدد الصفوف: 40")
            expect(looked).to_contain_text("أسماء الأعمدة في صفين")
            shot("library-look")
            button("الصف 2 شخص، احسبه").click()
            expect(looked).to_contain_text("عدد الصفوف: 41")
            looked.locator(".da-names").select_option("two")
            expect(looked).to_contain_text("عدد الصفوف: 40")
            button("استخدم هذا الملف").click()

            # 2. A choice that was not ticked is no missing answer, and an address that nobody gave is no question.
            expect(area).to_contain_text("ما وجدناه")
            empty = clean(area.locator(".qn-empty").inner_text())
            assert "Any other comments?" in empty and "Facebook" not in empty and "Email" not in empty, empty
            shot("library-checked")

            # 3. The questions come first in the lists, and what is about the reply itself last.
            shell.pick(page, "descriptives")
            names = page.locator(".an-form .da-check bdi").all_inner_texts()
            assert names[:3] == [sex, age, ITEMS[0]] and names[-1] == "IP Address", names
            compared()
            assert page.locator("#da-group optgroup").count() == 0
            ticked("Which do you use? (Select all that apply)", USED)
            shot("library-ticked")
            page.get_by_role("tab", name="الملخص").click()
            shot("library-summary")

            # The question stands over its choices in Word, and keeps its question mark at its end.
            paper = shots / "library.docx"
            page.evaluate("(f) => { window.pick.save = f }", str(paper))
            button("احفظ في Word").click()
            expect(page.get_by_text("تم الحفظ.")).to_be_visible(timeout=60000)
            with zipfile.ZipFile(paper) as z:
                xml = z.read("word/document.xml").decode()
            texts = re.findall(r"<w:t[^>]*>([^<]*)</w:t>", xml)
            assert {"Facebook", "\u200eWhich do you use? (Select all that apply)\u200e", "\u200eWhat is your gender?\u200e"} <= set(texts), texts[:40]

            # 4. KoboToolbox: 0 and 1, and the app knows that 1 is a choice.
            file, sex, age = box, "النوع", "العمر"
            drop(file)
            expect(looked).to_contain_text("عدد الصفوف: 40")
            assert "في صفين" not in looked.inner_text()
            button("استخدم هذا الملف").click()
            compared()
            ticked("ما الذي تستخدمه؟", ARABIC)
            shot("kobo-ticked")

            # 5. Merged headings: the names of the first columns stand above, and those of the items under them.
            file = sheet
            drop(file)
            expect(looked).to_contain_text("السؤال أو العنوان في الصف 2")
            for text in ("عدد الصفوف: 40", "النوع", "العمر", "س1", "من دون «المحور الأول: الرضا»"):
                assert text in clean(looked.inner_text()), f"{text}\n{looked.inner_text()}"
            shot("merged-look")
            button("استخدم هذا الملف").click()
            compared()
            shell.pick(page, "descriptives")
            page.locator(".an-form .da-check", has_text="س2").locator("input").check()
            page.locator(".an-form").get_by_label("مقدار أو درجة").check()
            shown = ran()
            for number in (statistics.mean(p[2][1] + 1 for p in those), statistics.stdev(p[2][1] + 1 for p in those)):
                assert f"{number:.2f}" in shown, f"{number}\n{shown}"
            assert not errors, errors
            print("Survey programs: all checks passed. Screenshots:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
