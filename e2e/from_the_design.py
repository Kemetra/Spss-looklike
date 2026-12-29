#!/usr/bin/env python3
"""Two made-up studies from the design to the reviewer: the sheet for the answers is made of the scales in the library, it
is filled outside the app and compared, the same scales give its columns their meaning, the analyses run in R, and a reviewer
calculates the pack again without the app. The scales are put into the library by this script (`planning.py` writes one on the page).

1. Pairs of mothers and fathers, in English, as an Excel file. Two ways to reach people are rehearsed and one is chosen; the rehearsal knows no
   pairs, and the choice stays a note of the person. In the middle of collecting the whole and the half pairs are counted. Then the ready plan for pairs, held against one model of both people at once (nlme).
2. Single people, in Arabic, as CSV. What was asked becomes a template, and the sheet of the next year is calculated with it, without choosing
   anything again. Both years are held against numpy. A sheet without a question of the plan is named before anything is calculated.

  python e2e/from_the_design.py            both
  python e2e/from_the_design.py pairs      only this one, or: years

Needs R with nlme, Playwright, openpyxl and numpy for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import csv
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
import openpyxl
from playwright.sync_api import expect, sync_playwright

import older_files
import shell
import study_template
from data_analysis import ROOT, wait
from pack_rehearsal import clean_r, table
from whole_program import MARKS, Study, cells

older_files.BRIDGE, older_files.UI = 15881, 15882
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
REASON = "The schools agreed to it"
AGREE = {"en": ["never", "seldom", "at times", "often", "always"], "ar": ["أبدا", "نادرا", "أحيانا", "غالبا", "دائما"]}
# Each scale: its items, and the last one is worded in reverse.
SCALES = {
    "en": {
        "Climate": ["The house is calm", "We eat together", "We quarrel at table"],
        "Trust": ["I can rely on my partner", "My partner keeps promises", "My partner hides things from me"],
        "Stress": ["I feel tired in the morning", "I worry about small things", "I sleep well at night"],
    },
    "ar": {
        "المناخ": ["المكان هادئ", "نتعاون في العمل", "نختلف كل يوم"],
        "الرضا": ["أحب عملي", "أنصح غيري بهذا العمل", "أفكر في ترك العمل"],
    },
}


def scale(name, items, language):
    return {"id": name, "name": name, "source": "", "min": 1, "max": 5, "answers": [{"value": i, "text": a} for i, a in enumerate(AGREE[language], 1)], "minAnswered": 0.8, "total": None,
            "axes": [{"name": name, "items": [{"text": x, "reversed": i == len(items) - 1} for i, x in enumerate(items)]}]}


class Lived(Study):
    """The app with the scales of a study in its library, and the steps that both studies take before their analyses."""

    def __init__(self, browser, work, language):
        super().__init__(browser, work, language)
        self.send("save_plan", {"kind": "scales", "plan": {"scales": [scale(n, i, language) for n, i in SCALES[language].items()]}})
        self.page.reload()
        self.page.locator(".home").wait_for()

    def send(self, command, args):
        request = urllib.request.Request(f"http://127.0.0.1:{older_files.BRIDGE}/rpc", json.dumps({"cmd": command, "args": args}).encode(), {"Content-Type": "application/json"})
        answer = json.load(urllib.request.urlopen(request))
        assert answer["ok"], answer
        return answer.get("data")

    def shot(self, name):
        self.page.screenshot(path=SHOTS / f"design-{name}-{self.language}.png", full_page=True)

    def plan_tab(self, name):
        shell.go(self.page, "plan")
        self.page.get_by_role("tab", name=name, exact=True).click()

    def compare_sheet(self, file, words):
        self.pick(open=file)
        self.button(words["choose"]).click()
        return self.page.get_by_text(words["fine"]).or_(self.page.get_by_text(words["mend"]))

    def use_scales(self, words):
        """Each scale of the library is found in the file with all its items, and none of them is in doubt."""
        self.button(words["file"]).click()
        shell.side(self.page, words["prepare"])
        names = list(SCALES[self.language])
        for name in names:
            line = self.page.locator("section", has_text=words["library"]).locator("p, li, div").filter(has_text=words["found"](name)).last
            line.get_by_role("button", name=words["review"], exact=True).click()
            expect(self.button(words["use"])).to_be_enabled()
            expect(self.page.locator(".pl-unsure")).to_have_count(0)
            self.button(words["use"]).click()
            self.page.get_by_text(words["ready"](name)).wait_for()
        made = self.page.locator("section", has=self.page.locator("#qn-axes"))
        for name, items in SCALES[self.language].items():
            line = made.locator("li", has_text=name).first
            expect(line).to_contain_text(words["turned"])
            expect(line).to_contain_text(items[-1])


EN = {
    "sheet": "Sheet for the answers", "choose": "Choose the filled sheet", "fine": "Everything fits.", "mend": "Look at these before you calculate anything", "open": "Open these answers", "file": "Use this file",
    "prepare": "Prepare the questionnaire", "library": "Use a scale from your library", "found": lambda n: f"“{n}” in this file: 3 of its 3 items", "review": "Look at it and use it", "use": "Use the scale", "ready": lambda n: f"“{n}” is ready", "turned": "Reversed:",
}
AR = {
    "sheet": "ورقة الإجابات", "choose": "اختر الورقة المملوءة", "fine": "كل شيء مناسب.", "mend": "راجع هذه قبل أن تحسب أي شيء", "open": "افتح هذه الإجابات", "file": "استخدم هذا الملف",
    "prepare": "جهّز الاستبيان", "library": "استخدم مقياسًا من مكتبتك", "found": lambda n: f"«{n}» في هذا الملف: 3 من فقراته وعددها 3", "review": "راجعه واستخدمه", "use": "استخدم المقياس", "ready": lambda n: f"«{n}» جاهز", "turned": "المعكوسة:",
}


def answer(rnd, level, turned):
    value = min(5, max(1, round(3 + 0.8 * level + rnd.gauss(0, 0.7))))
    return 6 - value if turned else value


def pairs(browser, work):
    app, t = Lived(browser, work / "first", "en"), study_template.WORDS["en"]
    page = app.page

    # 1. The scales of this study are rehearsed one by one and in places, and the person writes down which one it is and why.
    app.plan_tab("Rehearse the study")
    for name in SCALES["en"]:
        page.get_by_label("Add from the scale library").select_option(label=name)
    app.button("Factors that affect a result").click()
    page.get_by_label("1: The result", exact=True).select_option(label="Stress")
    app.button("Compare ways to collect").click()
    page.get_by_label(re.compile("People you ask")).first.fill("140")
    page.get_by_role("button", name=re.compile("rehears", re.I)).last.click()
    paper = page.get_by_role("region", name="Paper for the decision")
    paper.wait_for(timeout=120000)
    paper.get_by_label("The chosen design").select_option(index=1)
    paper.get_by_label("Why, and who agreed").fill(REASON)
    page.wait_for_timeout(900)
    plan = app.send("load_plan", {"kind": "rehearsal"})
    assert [a["name"] for a in plan["axes"]] == list(SCALES["en"]), plan["axes"]
    assert plan["decision"]["design"] == plan["designs"][0]["id"] and plan["decision"]["why"] == REASON and plan["designs"][0]["people"] == "140", plan
    app.shot("1-decision")

    # 2. The sheet comes from the study, with a row and codes for each of the two.
    app.plan_tab(EN["sheet"])
    for name in SCALES["en"]:
        page.get_by_label(re.compile(f"^{name}")).check()
    page.get_by_label(re.compile("^Each person has a code")).check()
    page.get_by_label(re.compile("^People answer in pairs")).check()
    page.get_by_label("First, such as mother").fill("mother")
    page.get_by_label("Second, such as father").fill("father")
    page.get_by_label("How many pairs get a code now (optional)").fill("70")
    empty, filled = work / "sheet.xlsx", work / "filled.xlsx"
    app.pick(save=empty)
    app.button("Save the sheet (Excel)").click()
    page.locator(".sheet").get_by_text("sheet.xlsx").first.wait_for()

    # 3. Filled outside the app. The answers of the two of a pair go together, and one item of each scale is worded in reverse.
    book = openpyxl.load_workbook(empty)
    sheet = book.worksheets[0]
    head = [c.value for c in sheet[1]]
    items = [x for scale_ in SCALES["en"].values() for x in scale_]
    assert head[:3] == ["Participant code", "Pair code", "Role"] and [h.split(": ", 1)[1] for h in head[3:]] == items, head
    rnd, reference = random.Random(21), []
    for pair in range(70):
        place = rnd.gauss(0, 0.8)
        people = [(place + rnd.gauss(0, 0.8) + 0.4 * (side == 0), 0.5 * place + rnd.gauss(0, 0.9)) for side in (0, 1)]
        for side, (climate, trust) in enumerate(people):
            stress = -0.5 * climate - 0.3 * people[1 - side][1] + rnd.gauss(0, 0.8)
            row = 2 + 2 * pair + side
            assert [sheet.cell(row, c).value for c in (1, 2, 3)] == [f"S{2 * pair + side + 1:03}", f"P{pair + 1:03}", ("mother", "father")[side]], row
            given = [answer(rnd, x, i == 2) for x in (climate, trust, stress) for i in range(3)]
            for c, value in enumerate(given, 4):
                sheet.cell(row, c).value = value
            reference.append([pair, ("mother", "father")[side], *(6 - v if i % 3 == 2 else v for i, v in enumerate(given))])
    book.save(filled)
    # In the middle of collecting: 60 whole pairs and one mother whose husband has not answered. The page counts them, beside the 70 who were asked.
    # What it adds up stays in a file of its own, and the file of responses is not changed.
    part, rows_ = openpyxl.Workbook(), list(sheet.iter_rows(values_only=True))
    for row in rows_[:122]:
        part.active.append(row)
    half = work / "so far.xlsx"
    part.save(half)
    before = half.read_bytes()
    app.plan_tab("Follow the responses")
    app.pick(open=half, save=work / "total.xlsx")
    app.button("Start with the first file of responses").click()
    app.button("Choose where to save, and add").click()
    who = page.get_by_role("region", name="Who has answered so far?")
    # The sheet said how people answer. One press takes it over, and nothing stands there before it.
    offer = who.locator("[data-from=sheet]")
    expect(offer).to_contain_text("People answer in pairs, by “Pair code”. “Role” tells who of the two answered: first “mother”, then “father”.")
    expect(who.get_by_label("The column with the code of the pair")).to_have_value("")
    offer.get_by_role("button", name="Use what the sheet says").click()
    expect(offer).to_have_count(0)
    expect(who.get_by_label("The column with the code of the pair")).to_have_value("Pair code")
    expect(who.get_by_label("The first of the two")).to_have_value("mother")
    who.get_by_label("Got the questionnaire: All", exact=True).fill("70")
    expect(who).to_contain_text("Of the 70 pairs that got the questionnaire, somebody answered in 61 (87.1%) and both answered in 60.")
    expect(who.locator("tr", has_text=re.compile("Only one answered: .*mother")).locator("td")).to_have_text("1")
    assert half.read_bytes() == before
    app.shot("2a-so-far")
    app.plan_tab(EN["sheet"])
    # A father who was written down as a mother is named, and the file with him is not taken for a whole one.
    sheet.cell(5, 3).value = "mother"
    wrong = work / "wrong.xlsx"
    book.save(wrong)
    app.compare_sheet(wrong, EN).wait_for()
    told = MARKS.sub("", "\n".join(page.locator(".callout-lines").all_inner_texts()))
    assert re.search(r"In one pair one role stands more than once.*“P002” \(rows 4, 5\)", told, re.S), told
    expect(page.get_by_text(EN["fine"])).to_have_count(0)
    app.compare_sheet(filled, EN).wait_for()
    page.get_by_text(EN["fine"]).wait_for()
    app.shot("2-sheet")
    app.button(EN["open"]).click()
    page.get_by_text("filled.xlsx").first.wait_for()

    # 4. The scales give the columns their meaning, the rows are said to be pairs, and nothing runs before the plan is approved.
    app.use_scales(EN)
    app.shot("3-prepared")
    section = page.locator("section", has=page.locator("#qn-design"))
    offer = section.locator("[data-from=sheet]")
    expect(offer).to_contain_text("People answer in pairs, by “Pair code”.")
    for choice in section.get_by_role("radio").all():
        expect(choice).not_to_be_checked()
    offer.scroll_into_view_if_needed()
    app.shot("3b-pairs")
    # Another answer than that of the sheet is kept as it is said, and the page shows that the two differ.
    section.get_by_role("radio", name=re.compile("^The people come from places")).check()
    app.button(t["save"], section).click()
    expect(section).to_contain_text("The sheet for the answers of this study says something else: People answer in pairs, by “Pair code”.")
    page.locator("#qn-design").scroll_into_view_if_needed()
    app.shot("3c-otherwise")
    app.button("Change the answer", section).click()
    app.button("Take the answer back", section).click()
    offer.get_by_role("button", name="Yes, some rows are pairs").click()
    expect(section).to_contain_text(t["said"])
    expect(offer).to_have_count(0)
    # The mother comes first, as in the sheet.
    join = page.locator("#qn-join")
    expect(join.get_by_label("First person")).to_have_value("mother")
    expect(join.get_by_label("Second person")).to_have_value("father")
    join.scroll_into_view_if_needed()
    app.shot("3d-one-row")
    app.button(t["one"], join).click()
    page.get_by_text(t["done"]).wait_for()
    shell.analyses(page)
    ready = page.locator(".pairs-plan")
    ready.locator("summary").click()
    ready.get_by_role("radio", name=t["mixed"]).check()
    ready.get_by_role("group", name=t["same"]).get_by_label("Climate").check()
    ready.get_by_label(t["outcome"]).select_option(label="Stress")
    app.button(t["make"], ready).click()
    card = page.locator(".as-plan")
    approve = card.get_by_role("button", name=t["approve"])
    approve.wait_for()
    assert not (app.draft() or {}).get("items")
    approve.click()
    expect(card).to_contain_text(t["finished"], timeout=180000)
    draft = app.draft()
    assert draft["items"][-1]["made"]["work"]["preparation"]["joined"]["first"] == "mother"
    first = app.results()
    marks = app.marks()
    # The last question of the ready plan is the test of what differs between the two people of a pair.
    assert [i["result"]["analysis"] == "pair_links" for i in draft["items"] if i["kind"] == "analysis"] == [False] * 14 + [True]
    assert len(first) == 15 and list(marks.values()) == [app.w["planned"]] * 7, (len(first), marks)
    app.shot("4-results")

    # 5. The two regressions are those of one model of both people, made from the answers themselves.
    kept = work / "reference.csv"
    with kept.open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows([["pair", "role", *(f"x{i}" for i in range(9))], *reference])
    done = subprocess.run(["Rscript", "--vanilla", "-e", study_template.MODEL, str(kept), draft["items"][-1]["made"]["work"]["preparation"]["joined"]["first"]], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    other = {name: (float(b), float(se)) for name, b, se in (line.split() for line in done.stdout.splitlines())}
    each = study_template.coefficients(draft)
    assert sorted(each) == ["a", "b"], each
    for side, rows in each.items():
        for name, (b, se) in zip([f"role{side}", *(f"role{side}:{n}" for n in ("climate", "trust", "other_climate", "other_trust"))], rows, strict=True):
            assert abs(b - other[name][0]) < 1e-5 and abs(se - other[name][1]) < 1e-5, (name, b, se, other[name])

    # 6. A reviewer calculates the pack again with R alone. Nothing of the rehearsal is in it, nor in the thesis: the search finds
    # the words of the study in both.
    folder, again = app.save_pack(work / "pack.zip")
    said = "".join(f.read_text(encoding="utf-8", errors="ignore") for f in folder.rglob("*") if f.is_file())
    thesis = json.dumps(app.draft(), ensure_ascii=False)
    for text in (said, thesis):
        assert "Climate" in text and "We quarrel at table" in text
        assert REASON not in text and "nvented" not in text and "Design A" not in text
    # Somebody changes one script in a copy: it is named and does not run, and every other result still comes out the same.
    copy = Path(shutil.copytree(folder, work / "changed"))
    code = sorted(copy.glob("results/*/code.R"))
    code[0].write_text(code[0].read_text(encoding="utf-8") + "\n# more\n", encoding="utf-8")
    status, told = clean_r(copy)
    assert status == 1 and f"Changed file: results/{code[0].parent.name}/code.R" in told, (status, told)
    counts = {r["result"]: (int(r["numbers"]), int(r["again"]), int(r["same"])) for r in table(copy / "again/summary.csv")}
    assert set(counts) == {c.parent.name for c in code}, counts
    for name, (numbers, calculated, same) in counts.items():
        assert numbers > 0 and (calculated, same) == ((0, 0) if name == code[0].parent.name else (numbers, numbers)), (name, counts)
    app.close()
    print(f"pairs: {len(first)} results from the sheet of the study, and a clean R gave {again} numbers of the pack that the app shows too", flush=True)


def years(browser, work):
    app = Lived(browser, work / "first", "ar")
    page = app.page
    names = list(SCALES["ar"])

    app.plan_tab(AR["sheet"])
    for name in names:
        page.get_by_label(re.compile(f"^{name}")).check()
    page.get_by_label(re.compile("^لكل شخص كود")).check()
    page.get_by_label(re.compile("^كم شخصًا يأخذ كودًا")).fill("90")
    app.button("سؤال آخر").click()
    page.get_by_label("السؤال باختصار").fill("النوع")
    page.get_by_label("إجاباته").fill("ذكر\nأنثى")
    empty = work / "ورقة.csv"
    app.pick(save=empty)
    app.button("احفظ الورقة (CSV)").click()
    page.locator(".sheet").get_by_text(empty.name).first.wait_for()
    blank = list(csv.reader(empty.read_text(encoding="utf-8-sig").splitlines()))
    assert [row[0] for row in blank[1:]] == [f"S{i:03}" for i in range(1, 91)]

    def fill(file, seed, without=None):
        """One year of answers in words. Gives the mean of each scale and the group of each person, turned as the scale says."""
        rnd, rows, truth = random.Random(seed), [blank[0]], []
        for code in blank[1:]:
            group = rnd.choice(["ذكر", "أنثى"])
            climate = rnd.gauss(0.3 * (group == "أنثى"), 1)
            joy = 0.5 * climate + rnd.gauss(0, 0.9)
            given = [answer(rnd, x, i == 2) for x in (climate, joy) for i in range(3)]
            rows.append([code[0], group, *(AGREE["ar"][v - 1] for v in given)])
            turned = [6 - v if i % 3 == 2 else v for i, v in enumerate(given)]
            truth.append((group, np.mean(turned[:3]), np.mean(turned[3:])))
        if without is not None:
            rows = [[c for i, c in enumerate(row) if i != without] for row in rows]
        with file.open("w", encoding="utf-8-sig", newline="") as f:
            csv.writer(f).writerows(rows)
        return truth

    def held(results, truth):
        """The correlation and the difference of the two groups, from the answers themselves."""
        climate, joy = (np.array([x[i] for x in truth]) for i in (1, 2))
        found = {r["analysis"]: r for r in results.values()}
        r = cells(found["correlation"], next(x["id"] for x in found["correlation"]["tables"] if any(c["key"] == "r" for c in x["columns"])))["r"]
        assert abs(r - np.corrcoef(climate, joy)[0, 1]) < 1e-9, r
        table = next(x for x in found["compare_groups"]["tables"] if any(c["key"] == "mean" for c in x["columns"]))
        at = [c["key"] for c in table["columns"]].index("mean")
        given = {name: row["cells"][at] for row in table["rows"] for name in row["label"]["names"]}
        for group in ("ذكر", "أنثى"):
            assert abs(given[group] - joy[[x[0] == group for x in truth]].mean()) < 1e-9, (group, given)
        return r

    one, two, less = work / "السنة الأولى.csv", work / "السنة الثانية.csv", work / "ناقصة.csv"
    first, second = fill(one, 5), fill(two, 6)
    fill(less, 7, without=len(blank[0]) - 1)

    # 1. The first year: the sheet, the scales, and the two questions of the study.
    app.compare_sheet(one, AR).wait_for()
    page.get_by_text(AR["fine"]).wait_for()
    app.button(AR["open"]).click()
    page.get_by_text(one.name).first.wait_for()
    app.use_scales(AR)
    # The sheet gave each person a code and named no pairs, so that is offered, in a press.
    page.locator("section", has=page.locator("#qn-design")).get_by_role("button", name="نعم، كل صف لشخص مختلف", exact=True).click()
    expect(page.locator("section", has=page.locator("#qn-design"))).to_contain_text("كل صف في البيانات لشخص مختلف")
    app.shot("4-apart")
    shell.pick(page, "correlation")
    for name in names:
        page.locator(".da-columns").get_by_label(name, exact=True).check()
    app.button("شغّل التحليل").click()
    expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=60000)
    shell.pick(page, "compare_groups")
    page.locator("#da-outcome").select_option(label=names[1])
    page.locator("#da-group").select_option(label="النوع")
    app.button("شغّل التحليل").click()
    expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=60000)
    before = app.results()
    assert len(before) == 2, [r["analysis"] for r in before.values()]
    one_r = held(before, first)
    app.shot("5-first-year")

    # 2. What was asked becomes a template, and the sheet of the second year goes through it. Only the data are chosen.
    recipe = work / "دراسة العمل.tstemplate"
    app.pick(save=recipe)
    shell.file_menu(page, "template")
    save = page.locator("section[aria-label='احفظها كقالب']")
    app.button("اختر المكان واحفظ", save).click()
    expect(save).to_contain_text(recipe.name)
    app.button("إغلاق", save).click()
    start = page.locator("section[aria-label='ابدأ من قالب']")
    panel = page.locator("section[aria-label='تحليلات القالب']")
    go = app.button("ابدأ رسالة جديدة بهذه", start)

    def begin(data):
        app.pick(open=recipe)
        shell.file_menu(page, "from-template")
        start.wait_for()
        app.pick(open=data)
        app.button("اختر البيانات", start).click()
        go.wait_for()

    # A sheet that lost a question: the template names it. Both analyses need it, so nothing can start.
    begin(less)
    assert f"ليس في ملفك: «{blank[0][-1]}»" in MARKS.sub("", start.inner_text())
    expect(go).to_be_disabled()
    expect(start.locator(".callout-warn", has_text="لا يمكن حسابها")).to_be_visible()
    app.shot("6-question-missing")
    app.button("إغلاق", start).click()
    assert app.results() == before
    begin(two)
    expect(start.locator(".callout-warn")).to_have_count(0)
    app.shot("7-second-year")
    go.click()
    app.button("أكمل دون حفظ").click()
    expect(panel).to_contain_text("انتهى الحساب", timeout=180000)
    after = app.results()
    assert len(after) == 2
    two_r = held(after, second)
    assert abs(one_r - two_r) > 1e-3, "the second year must have numbers of its own"

    # 3. The pack of the second year in a clean R.
    _, again = app.save_pack(work / "حزمة.zip")
    app.close()
    print(f"years: the plan of one year calculated the next one, and a clean R gave {again} numbers of its pack that the app shows too", flush=True)


def main():
    asked = set(sys.argv[1:]) or {"pairs", "years"}
    if strange := asked - {"pairs", "years"}:
        sys.exit(f"No such study: {', '.join(strange)}")
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for study in (pairs, years):
                if study.__name__ in asked:
                    study(browser, Path(tempfile.mkdtemp()))
        print("from the design to the reviewer: ok", SHOTS)
    finally:
        for started in (vite, *older_files.App.running):
            started.terminate()


if __name__ == "__main__":
    main()
