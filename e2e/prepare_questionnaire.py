#!/usr/bin/env python3
"""From a file with answers in words to a finished axis table: check, numbers, axes, table, reliability, restart.

The expected numbers are calculated here, from the file, without the app or R.
Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import random
import re
import sqlite3
import statistics
import subprocess
import sys
import tempfile
from collections import Counter
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14495, 14496
WORDS = {5: "موافق بشدة", 4: "موافق", 3: "محايد", 2: "غير موافق", 1: "غير موافق بشدة"}
SATISFACTION = ["أنا راضٍ عن الموقع", "أنصح زملائي به", "حقق ما توقعته", "سأستخدمه مرة أخرى", "أجد الموقع مربكًا"]
USE = ["الدخول إليه سهل", "التعليمات واضحة", "يعمل جيدًا على الهاتف", "أصل بسرعة إلى ما أريد"]
LEVELS = ["منخفض جدًا", "منخفض", "متوسط", "مرتفع", "مرتفع جدًا"]


def questionnaire():
    """Made-up answers of 80 people. The fifth satisfaction item is worded in reverse."""
    rnd = random.Random(7)
    rows = []
    for i in range(80):
        level = rnd.gauss(0, 1)
        answer = lambda: min(5, max(1, round(3.6 + 0.8 * level + rnd.gauss(0, 0.8))))
        satisfaction = [answer() for _ in range(4)]
        satisfaction.append(6 - answer())
        rows.append([f"2026-01-01 10:{i}", "ذكر" if i % 2 else "أنثى", rnd.randint(18, 25), *satisfaction, *(answer() for _ in USE)])
    rows[4][3] = None  # one gap: the score still counts
    rows[9][3] = rows[9][4] = None  # two gaps: too few answers
    rows[12][5] = "لا أعرف"
    rows[20][2] = 250
    rows[30][3:] = [4] * 9  # one answer to everything
    rows[41][1:] = rows[40][1:]  # entered twice
    return rows


def rounded(value, digits):
    """31.25 is written 31.3, as in SPSS; Python alone would write 31.2."""
    return str(Decimal(f"{value:.10f}").quantize(Decimal(1).scaleb(-digits), ROUND_HALF_UP))


def expected(rows, first, count, reverse):
    """The two tables of an axis and its scores, worked out from the answers."""
    answers = [[r[first + j] if isinstance(r[first + j], int) else None for r in rows] for j in range(count)]
    turned = [[6 - a if a and j in reverse else a for a in column] for j, column in enumerate(answers)]
    means = [statistics.mean(a for a in column if a) for column in turned]
    counts, items = [], []
    level = lambda m: LEVELS[min(4, max(0, -int(-(m - 1) / 0.8 // 1) - 1))]
    for j, column in enumerate(turned):
        given = [a for a in answers[j] if a]
        tally = Counter(given)
        counts.append([x for o in (5, 4, 3, 2, 1) for x in (str(tally[o]), rounded(100 * tally[o] / len(given), 1))])
        known = [a for a in column if a]
        rank = 1 + sum(m > means[j] + 1e-9 for m in means)
        items.append([str(len(known)), rounded(means[j], 3), rounded(statistics.stdev(known), 3), rounded(means[j] * 20, 1), str(rank), level(means[j])])
    scores = []
    for person in zip(*turned):
        given = [a for a in person if a]
        scores.append(statistics.mean(given) if len(given) >= 0.8 * count else None)
    known = [s for s in scores if s is not None]
    whole = [str(len(known)), rounded(statistics.mean(known), 3), rounded(statistics.stdev(known), 3), rounded(statistics.mean(known) * 20, 1), level(statistics.mean(known))]
    return counts, items, whole


def alpha(rows, first, count, reverse):
    full = [[6 - r[first + j] if j in reverse else r[first + j] for j in range(count)] for r in rows if all(isinstance(r[first + j], int) for j in range(count))]
    items = sum(statistics.variance(c) for c in zip(*full))
    return count / (count - 1) * (1 - items / statistics.variance(sum(p) for p in full))


GRID = "ما رأيك فيما يلي"
ITEMS = {"QU": ["المكان هادئ", "الإضاءة جيدة"], "ST": ["الموظف متعاون", "الموظف يعرف الكتب", "الرد سريع"]}
PEOPLE = ("أمين المكتبة", "المساعد")


def two_people():
    """Made-up answers of two people in each of 30 libraries. Three libraries cannot be paired."""
    rnd = random.Random(11)
    rows = []
    for i in range(30):
        level = rnd.gauss(0, 0.8)
        for who in PEOPLE:
            rows.append([f"مكتبة {i + 1}", who, *(min(5, max(1, round(3.4 + level + rnd.gauss(0, 0.7)))) for _ in range(5))])
    rows[1][1] = PEOPLE[0]  # library 1: the same role twice
    del rows[41], rows[6]  # libraries 21 and 4: one person each
    rnd.shuffle(rows)
    return rows


def paired_scores(rows):
    """For each library with both people: the two axes and the total of each person, then the means of both."""
    units = {}
    for name, who, *a in rows:
        axes = [statistics.mean(a[:2]), statistics.mean(a[2:])]
        units.setdefault(name, []).append((who, [*axes, statistics.mean(axes)]))
    full = [dict(u) for u in units.values() if sorted(w for w, _ in u) == sorted(PEOPLE)]
    return {
        **{who: list(zip(*(u[who] for u in full))) for who in PEOPLE},
        "both": list(zip(*([statistics.mean(pair) for pair in zip(*u.values())] for u in full))),
    }


def main():
    work = Path(tempfile.mkdtemp())
    db = work / "db.sqlite"
    rows = questionnaire()
    heading = ["الوقت", "النوع", "العمر", *(f"الرضا [{x}]" for x in SATISFACTION), *(f"سهولة الاستخدام [{x}]" for x in USE)]
    text = lambda cell, j: "" if cell is None else WORDS[cell] if j > 2 and isinstance(cell, int) else str(cell)
    data = work / "استبيان.csv"
    data.write_text("\ufeff" + "\n".join(",".join(map(str, line)) for line in [heading, *([text(c, j) for j, c in enumerate(r)] for r in rows)]) + "\n", encoding="utf-8")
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
            shell.reads_tables(page)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            url = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            tab = lambda name: page.get_by_role("tab", name=name, exact=True)
            shot = lambda name: page.screenshot(path=SHOTS / f"{name}.png", full_page=True)
            result = page.locator("section[aria-label='النتيجة']")
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s)
            table = lambda title: [[clean(c) for c in r.locator("th, td").all_inner_texts()] for r in result.locator("div", has=page.get_by_role("heading", name=title, exact=True)).filter(has=page.locator("tbody")).last.locator("tbody tr").all()]
            overflow = lambda: page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            done = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=30000)

            page.goto(url)
            page.locator(".nav-item", has_text="التحليل").click()
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.get_by_text("إجابات مكتوبة بالكلام").wait_for()

            # 1. The check points at what was planted, by spreadsheet row, and changes nothing by itself.
            shell.side(page, "راجع البيانات")
            check = page.locator("section[aria-label='ما وجدناه']")
            check.wait_for()
            shot("1-check")
            seen = clean(check.inner_text())
            for words in ("القيمة 250", "الصفوف: 22", "الصفوف 42 و43", "صف 32 (موافق)", "الخانات الفارغة"):
                assert words in seen, (words, seen)
            page.get_by_role("button", name="اعتبرها بلا إجابة").click()
            page.get_by_text("قيم اعتبرتها بلا إجابة").wait_for()
            expect(check.get_by_text("القيمة ⁦250⁩")).to_have_count(0)

            # 2. The app suggests numbers; "I don't know" has none.
            shell.side(page, "جهّز الاستبيان")
            number = lambda word: page.get_by_label(f"الرقم: {word}", exact=True)
            for value, word in WORDS.items():
                assert number(word).input_value() == str(value)
            assert number("لا أعرف").input_value() == "none"
            shot("2-numbers")
            number("محايد").select_option("")
            expect(button("اعتمد هذه الأرقام")).to_be_disabled()
            number("محايد").select_option("3")
            button("اعتمد هذه الأرقام").click()

            # 3. An axis from the column names. The reverse-worded item is found, and turned only by the person.
            button("راجع «الرضا» (الفقرات: 5)").click()
            button("ابحث عن الفقرات العكسية").click()
            page.get_by_text(re.compile("هذه الفقرات تسير عكس الباقي: .?" + re.escape("أجد الموقع مربكًا"))).wait_for(timeout=30000)
            turn = page.get_by_label("صياغتها عكسية: أجد الموقع مربكًا")
            expect(turn).not_to_be_checked()
            turn.check()
            shot("3-axis")
            # One person has one blank answer, one wrote words and one has two blanks: each rule says whom it leaves without a score.
            expect(page.locator(".qn-card")).to_contain_text("من لا درجة لهم: 3 إذا كان المطلوب 5 من 5؛ 1 إذا كان المطلوب 4 من 5؛ 0 إذا كان المطلوب 3 من 5.")
            shot("rule")
            button("احفظ المحور").click()
            page.get_by_text("ومن دون درجة لقلة إجاباتهم: 1").wait_for()
            button("راجع «سهولة الاستخدام» (الفقرات: 4)").click()
            button("احفظ المحور").click()
            page.get_by_text("يمكنك الآن استخدام الدرجة").wait_for()
            shot("4-axes")

            # 4. The table of both axes equals the calculation above.
            button("جدول الفقرات").first.click()
            page.get_by_label("سهولة الاستخدام", exact=True).check()
            button("شغّل التحليل").click()
            done()
            summary = table("المحاور ككل")
            wholes = []
            for name, first, count, reverse in (("الرضا", 3, 5, {4}), ("سهولة الاستخدام", 8, 4, set())):
                counts, items, whole = expected(rows, first, count, reverse)
                shown = [r[1:] for r in table(f"إجابات كل فقرة: {name}")]
                assert shown == counts, (shown, counts)
                assert [r[1:] for r in table(f"متوسط كل فقرة وترتيبها: {name}")] == items, (items, table(f"متوسط كل فقرة وترتيبها: {name}"))
                wholes.append(whole)
            assert [[*r[1:5], r[6]] for r in summary] == wholes, (summary, wholes)
            assert "أرقام الإجابات" in result.text_content() and "أجد الموقع مربكًا (معكوسة)" in result.text_content()
            shot("5-table")

            # 5. Reliability of the axis uses the turned item.
            shell.side(page, "جهّز الاستبيان")
            button("الثبات").first.click()
            button("شغّل التحليل").click()
            done()
            assert table("معامل الثبات (Reliability Statistics)")[0][1] == f"{alpha(rows, 3, 5, {4}):.3f}"

            # 6. The score works like any column, without a question about codes.
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("S1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            expect(page.get_by_text("ماذا تعني الأرقام")).to_have_count(0)
            button("شغّل التحليل").click()
            done()
            numbers = result.locator("table").all_inner_texts()
            shot("6-compare")

            # 7. After a restart the preparation is back, and no answers were stored.
            page.wait_for_timeout(900)
            page.goto(url)
            shell.resume(page)
            done()
            assert result.locator("table").all_inner_texts() == numbers
            stored = "".join(str(r) for r in sqlite3.connect(db).iterdump())
            assert "موافق بشدة" in stored and "2026-01-01 10:5" not in stored

            # 8. A decision that is still in use cannot be undone; an axis can be deleted.
            shell.side(page, "جهّز الاستبيان")
            expect(button("تراجع")).to_be_disabled()
            for _ in range(2):
                button("احذف").first.click()
                page.wait_for_timeout(300)
            button("تراجع").click()
            button("اعتمد هذه الأرقام").wait_for()

            # 9. Both languages, smallest window, every tab.
            page.set_viewport_size({"width": 1024, "height": 680})
            button("اعتمد هذه الأرقام").click()
            page.get_by_role("button", name=re.compile("راجع «الرضا»")).click()
            assert not overflow()
            page.locator("[data-language-switch]").click()
            for name in ("Check the data", "Prepare the questionnaire", "Analysis"):
                shell.analyses(page) if name == "Analysis" else shell.side(page, name)
                page.wait_for_timeout(400)
                assert not overflow(), name
                shot("7-" + name.split()[0].lower())

            # 10. Another file: numbered words, one grid title for all questions, a total, and two people in one row.
            page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1280, "height": 860})
            people = two_people()
            second = work / "مكتبات.csv"
            codes = [f"{GRID} [{code}{n}: {text}]" for code, texts in ITEMS.items() for n, text in enumerate(texts, 1)]
            lines = [["المكتبة", "الصفة", *codes], *([r[0], r[1], *(f"{a} - {WORDS[a]}" for a in r[2:])] for r in people)]
            second.write_text("\ufeff" + "\n".join(",".join(line) for line in lines) + "\n", encoding="utf-8")
            page.goto(url)
            shell.go(page, shell.ANALYSIS)
            page.get_by_label("مكان الملف").fill(str(second))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            page.get_by_text("إجابات مكتوبة بالكلام").wait_for()
            shell.side(page, "جهّز الاستبيان")
            for value, word in WORDS.items():
                assert number(f"{value} - {word}").input_value() == str(value)
            button("اعتمد هذه الأرقام").click()
            for name, count in (("QU", 2), ("ST", 3)):
                button(f"راجع «{name}» (الفقرات: {count})").click()
                button("احفظ المحور").click()
                expect(button("جدول الفقرات")).to_have_count(1 if name == "QU" else 2)
            button("درجة كلية من المحاور").click()
            page.locator("form, .qn").get_by_role("textbox").first.fill("الكل")
            for name in ("QU", "ST"):
                page.get_by_label(name, exact=True).check()
            shot("8-total")
            page.get_by_role("button", name="احفظ الدرجة الكلية", exact=True).click()
            page.get_by_text("داخل في «الكل»").first.wait_for()
            page.get_by_text("3. شخصان لكل وحدة").click()
            page.get_by_label("العمود الذي فيه اسم الوحدة أو رقمها").select_option("V1")
            page.get_by_label("العمود الذي يبيّن صفة الشخص").select_option("V2")
            # Both are filled in already; choosing the other person's role swaps them.
            for first, second in (PEOPLE[::-1], PEOPLE):
                page.get_by_label("الشخص الأول").select_option(first)
                assert page.get_by_label("الشخص الثاني").input_value() == second
            shot("9-pair")
            button("اجمعهما في صف واحد").click()
            page.get_by_text("كل صف الآن وحدة واحدة من «المكتبة». عدد الوحدات: 27").wait_for()
            seen = clean(page.locator(".qn").inner_text())
            for words in ("لكل صفة: 3", "مكتبة 1 ", "مكتبة 4 ", "مكتبة 21 "):
                assert words in seen, (words, seen)
            assert not overflow()
            shot("10-joined")
            shell.side(page, "راجع البيانات")
            page.get_by_text("ارجع أولًا إلى صف لكل شخص").wait_for()
            shell.go(page, shell.ANALYSIS)
            shell.pick(page, "descriptives")
            expect(button("مسح")).to_be_disabled()
            want = paired_scores(people)
            order = [("الكل", want["both"][2]), (f"الكل ({PEOPLE[0]})", want[PEOPLE[0]][2]), (f"الكل ({PEOPLE[1]})", want[PEOPLE[1]][2]), ("ST", want["both"][1])]
            for name, _ in order:
                page.get_by_label(name, exact=True).check()
            button("شغّل التحليل").click()
            done()
            cells = [[clean(c) for c in r.locator("th, td").all_inner_texts()] for r in result.locator("tbody tr").all()]
            shown = {c[0]: c[1:] for c in cells}
            for name, scores in order:
                for figure in (rounded(statistics.mean(scores), 3), rounded(statistics.stdev(scores), 3)):
                    assert figure in shown[name], (name, figure, shown)
            assert "عدد الوحدات: 27" in clean(result.text_content())
            shot("11-joined-result")
            page.wait_for_timeout(900)
            before = result.locator("table").all_inner_texts()
            page.goto(url)
            shell.resume(page)
            done()
            assert result.locator("table").all_inner_texts() == before
            shell.side(page, "جهّز الاستبيان")
            button("ارجع إلى صف لكل شخص").click()
            button("درجة كلية من المحاور").wait_for()

            # 11. Whole people left out, by an answer and by row, and the difference between the two people.
            shell.side(page, "راجع البيانات")
            page.get_by_label("كل من كانت إجابته في").select_option("V3")
            low = min(r[2] for r in people)
            page.get_by_role("group", name="اترك أشخاصًا خارج التحليل").locator("select").last.select_option(f"{low} - {WORDS[low]}")
            leave = page.get_by_role("group", name="اترك أشخاصًا خارج التحليل").get_by_role("button", name="اتركهم خارج التحليل")
            leave.first.click()
            out = {i for i, r in enumerate(people) if r[2] == low}
            page.get_by_text(f"خارج التحليل: {len(out)}، وداخله: {58 - len(out)}").wait_for()
            by_answer = len(out)
            gone = next(i for i in range(len(people)) if i not in out)
            out.add(gone)
            page.get_by_label("أو هذه الصفوف من الملف").fill(str(gone + 2))
            leave.last.click()
            page.get_by_text(f"خارج التحليل: {len(out)}، وداخله: {58 - len(out)}").wait_for()
            assert not overflow()
            page.get_by_role("group", name="اترك أشخاصًا خارج التحليل").scroll_into_view_if_needed()
            shot("12-left-out")
            shell.side(page, "جهّز الاستبيان")
            # The two people of a unit were in one row before, so the app knows that they are pairs, and by which column.
            expect(page.locator("#qn-join")).to_have_attribute("open", "")
            expect(page.get_by_label("العمود الذي فيه اسم الوحدة أو رقمها")).to_have_value("V1")
            page.get_by_label("العمود الذي يبيّن صفة الشخص").select_option("V2")
            page.get_by_label("الشخص الأول").select_option(PEOPLE[1])
            button("اجمعهما في صف واحد").click()
            want = paired_scores([r for i, r in enumerate(people) if i not in out])
            page.get_by_text(f"كل صف الآن وحدة واحدة من «المكتبة». عدد الوحدات: {len(want['both'][0])}").wait_for()
            shell.go(page, shell.ANALYSIS)
            if button("مسح").is_enabled():
                button("مسح").click()
            gap = [b - a for a, b in zip(want[PEOPLE[0]][2], want[PEOPLE[1]][2])]
            order = [("الكل (الفرق)", gap), ("الكل (حجم الفرق)", [abs(g) for g in gap])]
            for name, _ in order:
                page.get_by_label(name, exact=True).check()
            button("شغّل التحليل").click()
            done()
            cells = [[clean(c) for c in r.locator("th, td").all_inner_texts()] for r in result.locator("tbody tr").all()]
            shown = {c[0]: c[1:] for c in cells}
            for name, scores in order:
                for figure in (rounded(statistics.mean(scores), 3), rounded(statistics.stdev(scores), 3)):
                    assert figure in shown[name], (name, figure, shown)
            note = clean(result.text_content()).replace("\u00a0", " ")
            assert f"وعددهم {len(out)}: {codes[0].split("[")[1][:-1]} = {low} - {WORDS[low]} ({by_answer})" in note and f"الفرق هنا = {PEOPLE[1]} ناقص {PEOPLE[0]}" in note, note
            shot("13-difference")
            assert not errors, errors
        print("Preparing a questionnaire: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
