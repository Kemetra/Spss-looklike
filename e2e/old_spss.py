#!/usr/bin/env python3
"""An SPSS file from an earlier study: old Arabic letters, its questions as names, the scores that it holds, and its choice of people.

The expected numbers are calculated here, from the answers, without the app or R.
Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import math
import os
import random
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import sav
import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14781, 14782
JOB = ["أشعر بالرضا عن عملي", "أحصل على راتب مناسب", "زملائي يتعاونون معي", "أفكر في ترك العمل", "مديري يقدر جهدي"]
LOYAL = ["أبقى بعد الدوام عند الحاجة", "أتحدث عن المؤسسة بفخر", "لا يهمني مستقبل المؤسسة", "أنصح غيري بالعمل فيها"]
AGREE = {1: "غير موافق بشدة", 2: "غير موافق", 3: "محايد", 4: "موافق", 5: "موافق بشدة", 9: "لم يجب"}


def people(count, seed):
    """Made-up answers: five items with the fourth worded in reverse, and four with the third worded in reverse."""
    rng = random.Random(seed)
    for n in range(count):
        sex = n % 2 + 1
        job, loyal = rng.gauss(0.35 * sex, 1), rng.gauss(0, 1)
        item = lambda level, turned=False: (lambda v: 6 - v if turned else v)(max(1, min(5, round(2.6 + 0.8 * level + rng.gauss(0, 0.7)))))
        yield sex, rng.choice([1, 1, 1, 2]), [item(job, i == 3) for i in range(5)], [item(loyal + 0.4 * job, i == 2) for i in range(4)]


def mean_of(items, turned):
    said = [6 - v if i == turned else v for i, v in enumerate(items) if v is not None]
    return statistics.mean(said)


def old_file(path):
    """As a student left it: satisfaction is right, but the loyalty score counts its reversed item without turning it."""
    rows, kept = [], []
    for n, (sex, sector, job, loyal) in enumerate(people(120, 7)):
        if n % 17 == 3:
            job[n % 5] = 9
        said = [None if v == 9 else v for v in job]
        turned = [None if v is None else 6 - v for v in (said[3], loyal[2])]
        rows.append([n + 1, sex, sector, *job, *loyal, *turned, mean_of(said, 3), statistics.mean(loyal), int(sector == 1)])
        kept.append((sex, sector, mean_of(said, 3), mean_of(loyal, 2), [6 - v if i == 2 else v for i, v in enumerate(loyal)]))
    columns = [
        ("id", "مسلسل", {}, ()), ("sex", "النوع", {1: "ذكر", 2: "أنثى"}, ()), ("sector", "نوع المدرسة", {1: "حكومي", 2: "خاص"}, ()),
        *[(f"a{i + 1}", q, AGREE, (9,)) for i, q in enumerate(JOB)], *[(f"b{i + 1}", q, AGREE, (9,)) for i, q in enumerate(LOYAL)],
        ("a4r", "", {}, ()), ("b3r", "", {}, ()), ("A", "الرضا الوظيفي", {}, ()), ("B", "الولاء", {}, ()),
        ("filter_$", "sector = 1 (FILTER)", {0: "Not Selected", 1: "Selected"}, ()),
    ]
    sav.write(path, columns, rows, "cp1256", 2)
    return kept


def english_file(path):
    """99 means no answer, but nobody told SPSS, so the score counts it."""
    rows, kept = [], []
    for n, (_, _, job, loyal) in enumerate(people(80, 11)):
        said = list(job)
        if n % 19 == 5:
            job[1], said[1] = 99, None
        rows.append([n + 1, *job, *loyal, 6 - job[3], 6 - loyal[2], statistics.mean([6 - v if i == 3 else v for i, v in enumerate(job)]), sum(6 - v if i == 2 else v for i, v in enumerate(loyal))])
        kept.append((mean_of(said, 3), mean_of(loyal, 2)))
    job = ["I like my work", "My pay is fair", "My colleagues help me", "I think of leaving", "My manager values me"]
    loyal = ["I stay late when needed", "I speak of it with pride", "I do not care for its future", "I would tell others to join"]
    columns = [
        ("id", "", {}, ()), *[(f"s{i + 1}", q, {}, ()) for i, q in enumerate(job)], *[(f"y{i + 1}", q, {}, ()) for i, q in enumerate(loyal)],
        ("s4r", "", {}, ()), ("y3r", "", {}, ()), ("SAT", "Job satisfaction", {}, ()), ("LOY", "Loyalty", {}, ()),
    ]
    sav.write(path, columns, rows)
    return kept


def welch(one, two):
    a, b = statistics.variance(one) / len(one), statistics.variance(two) / len(two)
    return abs(statistics.mean(one) - statistics.mean(two)) / math.sqrt(a + b)


def alpha(items):
    """Cronbach's alpha of the loyalty items, the reversed one turned."""
    k = len(items[0])
    return k / (k - 1) * (1 - sum(statistics.variance(one) for one in zip(*items)) / statistics.variance([sum(p) for p in items]))


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    old, new = work / "دراسة قديمة.sav", work / "Staff survey.sav"
    kept, staff = old_file(old), english_file(new)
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
            drop = lambda file: page.evaluate("(f) => window.dropped('drop', [f])", str(file))
            area = page.locator(".work-area")
            said = lambda: clean(area.inner_text())
            found = page.locator(".qn-found")
            result = page.locator("section[aria-label='النتيجة']")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. Commands are no data, and the app says which file to choose.
            commands = work / "أوامر.sps"
            commands.write_text("COMPUTE A=MEAN(a1,a2).", encoding="utf-8")
            drop(commands)
            expect(area).to_contain_text("في هذا الملف أوامر SPSS")

            # 2. The letters are Arabic, and the questions are the names, with the short ones beside them.
            drop(old)
            expect(area).to_contain_text("نسخة عربية قديمة من SPSS")
            for text in (JOB[0], "a1", "ذكر", "موافق بشدة"):
                assert text in said(), text
            shot("1-look")
            button("استخدم هذا الملف").click()

            # 3. People whom SPSS left out are counted here until the person says otherwise.
            chosen = [k for k in kept if k[1] == 1]
            expect(area).to_contain_text("اختيار أشخاص محفوظ من SPSS")
            assert f"{len(chosen)} من {len(kept)}" in said()
            shot("2-data")
            button(f"اترك الباقين خارج التحليل ({len(kept) - len(chosen)})").click()
            expect(area).not_to_contain_text("اختيار أشخاص محفوظ من SPSS")

            # 4. The scores are there already. One is right; the other forgot an item, so the person looks at it first.
            shell.go(page, shell.DATA)
            button("كوّن المحاور").first.click()
            expect(found).to_contain_text("متوسط الفقرات، وعددها 5")
            text = clean(found.inner_text())
            assert "معكوسة: أفكر في ترك العمل" in text and "من دون عكس: لا يهمني مستقبل المؤسسة" in text, text
            shot("3-scores")
            button("خذ ما لا يحتاج مراجعة (1)").click()
            expect(found).not_to_contain_text("متوسط الفقرات، وعددها 5")
            button("راجع «الولاء»").click()
            button("احفظ المحور").click()
            page.get_by_text("يمكنك الآن استخدام الدرجة").first.wait_for()
            expect(found).to_have_count(0)
            shot("4-axes")

            # 5. The comparison goes by the axis and by the chosen people, and shows the names of the file.
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("S1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            shot("5-compared")
            shell.tables(page)
            t = welch(*[[k[2] for k in chosen if k[0] == sex] for sex in (1, 2)])
            assert f"{t:.3f}" in clean(result.inner_text()), f"{t}\n{clean(result.inner_text())}"

            # 6. The items go by their questions, and the reliability knows which one is turned.
            shell.pick(page, "reliability")
            button("الولاء").click()
            button("شغّل التحليل").click()
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            shell.tables(page)
            shown = clean(result.inner_text())
            for text in (f"{alpha([k[4] for k in chosen]):.3f}", *LOYAL):
                assert text in shown, f"{text}\n{shown}"
            shot("6-reliability")

            # 7. The short names come and go, and nothing that was made is lost with them.
            shell.go(page, shell.DATA)
            button("اعرض الأسماء القصيرة").click()
            expect(area).to_contain_text("الأسماء القصيرة من SPSS")
            shot("7-short")
            button("اعرض الأسئلة بدل الأسماء القصيرة").click()
            expect(area).to_contain_text("أسماء الأعمدة هي الأسئلة")

            # 8. In English: 99 was counted as an answer. One press says what it means, and then both scores become axes.
            page.locator("[data-language-switch]").click()
            drop(new)
            button("Use this file").click()
            button("Make the axes").first.click()
            expect(found).to_contain_text("counts a number such as 99")
            shot("8-doubt")
            expect(button("Look at “Job satisfaction”")).to_be_disabled()
            found.get_by_role("button", name="Yes, 99 means no answer").click()
            button("Take all 2 as axes").click()
            expect(found).to_have_count(0)
            shell.pick(page, "correlation")
            for name in ("Job satisfaction", "Loyalty"):
                page.get_by_label(name, exact=True).check()
            button("Run the analysis").click()
            result = page.locator("section[aria-label='Result']")
            expect(result).to_have_attribute("aria-busy", "false", timeout=60000)
            shell.tables(page)
            r = f"{statistics.correlation([k[0] for k in staff], [k[1] for k in staff]):.3f}"
            assert r.lstrip("0") in clean(result.inner_text()), f"{r}\n{clean(result.inner_text())}"
            shot("9-correlation")
            assert not errors, errors
        print("ok: old spss")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
