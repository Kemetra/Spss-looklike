#!/usr/bin/env python3
"""Two made-up studies through the whole program, from the file of answers to an export that is opened again.

1. Pairs, in both languages: 70 families, a mother and a father in each. The analysis that takes rows for independent is warned about; the
   ready plan is approved; its numbers are held against a model of both people at once; a thesis with two planted faults is checked;
   the files and the pack are saved, a clean R calculates the pack again, and scripts/rehearsal/accept.R holds it against that model. Then one axis is put together in another way: only what rests
   on it is marked and calculated again, and only that is "not as planned" afterwards. The study goes to another computer in one file and
   gives the same numbers there.
2. A thesis map with five hypotheses about one questionnaire: one number is followed from its hypothesis over the plan, the data, the
   analysis and the table to the chapter in Word, the pack and the check of the written thesis. Its numbers are held against numpy. One
   question less in one axis reaches one hypothesis, and the saved thesis opens in an app that has never seen it.

  python e2e/whole_program.py                everything
  python e2e/whole_program.py pairs en       only this study, or only this language

Needs R with nlme, Playwright, python-docx, openpyxl and numpy for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from docx import Document
from openpyxl import load_workbook
from playwright.sync_api import expect, sync_playwright

import older_files
import shell
import study_template
import thesis_map
from data_analysis import ROOT, wait
from older_files import App
from pack_rehearsal import agree, clean_r, sums, table, unpack
from study_design import WORDS as DESIGN

older_files.BRIDGE, older_files.UI = 14993, 14994
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
MARKS = re.compile("[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]")
WORDS = {
    "en": {
        "undo": "Go back to one row per person", "edit": "Edit", "axis": "Save the axis", "again": lambda n: f"Calculate only these {n} again", "reach": lambda n, all_: f"{n} of {all_}",
        "planned": "As planned", "changed": "Not as planned", "chapter": "Write the results chapter", "word": "Save it in Word", "check": "Check the numbers in my thesis", "open": "Open the Word file", "reread": "Read the file again",
        "pack": "Evidence pack for your supervisor", "answers": "Put everyone's answers in the pack too", "save_pack": "Save the pack",
        "know": "I know that people's answers are in it", "make": "Make the file", "compare": "Calculate again and compare", "start": re.compile(r"^Calculate \d+ results? again$"), "same": "Every number is exactly the same.",
        "states": ("Does not fit your results", "Says more than the study shows", "Calculated before a change"), "clean": "No sentence was found that goes against a saved result",
    },
    "ar": {
        "undo": "ارجع إلى صف لكل شخص", "edit": "عدّل", "axis": "احفظ المحور", "again": lambda n: f"أعد حساب هذه وحدها ({n})", "reach": lambda n, all_: f"{n} من {all_}",
        "planned": "كما في الخطة", "changed": "مختلف عن الخطة", "chapter": "اكتب فصل النتائج", "word": "احفظه في Word", "check": "راجع أرقام رسالتي", "open": "افتح ملف Word", "reread": "اقرأ الملف من جديد",
        "pack": "حزمة أدلة لمشرفك", "answers": "ضع إجابات كل المشاركين في الحزمة أيضًا", "save_pack": "احفظ الحزمة",
        "know": "أعرف أن فيه إجابات الأشخاص", "make": "اصنع الملف", "compare": "أعد الحساب وقارن", "start": re.compile("^أعد حساب (النتيجة|النتيجتين|النتائج|[0-9]+ .*)"), "same": "كل الأرقام هي نفسها بالضبط.",
        "states": ("لا يوافق نتائجك", "أكثر مما تُظهره الدراسة", "محسوب قبل تغيير لاحق"), "clean": "لم نجد جملة تخالف نتيجة محفوظة",
    },
}


class Study(App):
    """The app on a computer of its own, in one language, with the ways that both studies take."""

    def __init__(self, browser, work, language):
        work.mkdir(parents=True, exist_ok=True)
        super().__init__(browser, work)
        self.work, self.language, self.w = work, language, WORDS[language]
        if language == "en":
            self.page.locator("[data-language-switch]").click()

    def button(self, name, inside=None):
        return (inside or self.page).get_by_role("button", name=name, exact=True)

    def shot(self, name):
        self.page.screenshot(path=SHOTS / f"whole-program-{name}-{self.language}.png", full_page=True)

    def draft(self):
        self.page.wait_for_timeout(1500)  # the thesis is kept by now
        return self.ask("load_outputs_draft")

    def results(self):
        return {i["id"]: i["result"] for i in self.draft()["items"] if i["kind"] == "analysis"}

    def marks(self):
        """What the page says of each result beside the plan, by the id of the result. The first mark of a result that is old comes from its old numbers."""
        items = self.draft()["items"]
        shell.go(self.page, shell.OUTPUT)
        expect(self.entries).to_have_count(len(items))
        said = {}
        for n, item in enumerate(items):
            self.entries.nth(n).click()
            expect(self.entries.nth(n)).to_have_attribute("aria-current", "page")
            mark = self.page.locator(".pr-mark")
            if mark.count():
                said[item["id"]] = mark.locator("strong").inner_text().rstrip(".")
        return said

    def save_word(self, file):
        shell.thesis(self.page, self.w["chapter"])
        self.pick(save=file)
        self.button(self.w["word"]).click()
        self.page.get_by_text(file.name).first.wait_for(timeout=60000)
        doc = Document(file)
        return "\n".join([p.text for p in doc.paragraphs] + [c.text for t in doc.tables for r in t.rows for c in r.cells])

    def save_pack(self, file):
        self.pick(save=file)
        shell.go(self.page, shell.OUTPUT)
        shell.export_all(self.page, self.w["pack"])
        panel = self.page.locator(f"section[aria-label='{self.w['pack']}']")
        panel.get_by_label(self.w["answers"]).check()
        self.button(self.w["save_pack"], panel).click()
        for _ in range(600):
            if file.exists():
                break
            self.page.wait_for_timeout(200)
        self.page.wait_for_timeout(500)
        folder = unpack(file, self.work / file.stem)
        status, told = clean_r(folder)
        assert status == 0 and sums(folder).returncode == 0, (status, told)
        return folder, agree(folder, folder)

    def check_text(self, file):
        """What the check of the written thesis says: each marked sentence with its state. A file that was read before is read again."""
        shell.thesis(self.page, self.w["check"])
        self.pick(open=file)
        self.page.get_by_role("button", name=re.compile(f"^({self.w['open']}|{self.w['reread']})$")).click()
        part = self.page.locator(".th-totals").last
        expect(part).to_be_visible()
        self.page.wait_for_timeout(600)
        return [(row.locator(".th-mark").first.inner_text(), MARKS.sub("", row.locator("blockquote").first.inner_text())) for row in self.page.locator(".th-mentions li", has=self.page.locator("blockquote")).all()]

    def calculate_again(self, count, all_):
        notice = self.page.locator(".data-notice")
        expect(notice).to_contain_text(self.w["reach"](count, all_))
        self.button(self.w["again"](count), notice).click()
        expect(self.page.locator(".old-mark")).to_have_count(0, timeout=120000)
        expect(notice).to_have_count(0, timeout=120000)

    def save_thesis(self, file):
        self.pick(save=file)
        shell.file_menu(self.page, "save-as")
        expect(self.page.locator(".top-thesis")).to_contain_text(file.stem)
        self.page.wait_for_timeout(800)
        return json.loads(file.read_text(encoding="utf-8"))


def cells(result, name, row=0):
    t = next(t for t in result["tables"] if t["id"] == name)
    return dict(zip([c["key"] for c in t["columns"]], t["rows"][row]["cells"]))


def in_row(file, name, number):
    """Whether a table of this Word file has the number in the row of this name."""
    rows = ([MARKS.sub("", c.text).replace("\u2212", "-") for c in r.cells] for t in Document(file).tables for r in t.rows)
    return any(name in row[0] and any(re.search(rf"(?<![\d.]){re.escape(number)}(?!\d)", c) for c in row[1:]) for row in rows)


def accept(folder, wanted, thesis, work, differs):
    """The numbers of a pack against numbers that this script has from elsewhere, by scripts/rehearsal/accept.R. Each planted fault stops it, and what it prints can be shown to others.

    `wanted`: (id, label, analysis, title, settings, row, column, number, claim). `differs`: the place in `wanted` whose number is changed."""
    head = ["id", "label", "cover", "analysis", "title", "settings", "table", "row", "column", "expected", "tolerance", "source", "claim", "kind", "target", "seen"]
    # Nothing is accepted before a person has held the preparation of the data against the plan.
    prepared = {"id": "prepared", "label": "supplementary", "cover": "person", "source": "the codebook, read by this script", "kind": "workflow", "target": "Preparation", "seen": "yes"}
    right = [dict(zip(head, (i, label, "app", kind, title, settings, "", row, column, repr(float(number)), "0.00001", "calculated outside the app", claim))) for i, label, kind, title, settings, row, column, number, claim in wanted]
    expected, details = work / "expected.csv", work / "details.csv"

    def run(lines, *more, seen_to=True):
        with expected.open("w", encoding="utf-8-sig", newline="") as f:
            out = csv.DictWriter(f, head)
            out.writeheader()
            out.writerows([*lines, prepared] if seen_to else lines)
        done = subprocess.run(["Rscript", "--vanilla", ROOT / "scripts/rehearsal/accept.R", folder, expected, thesis, f"--details={details}", *more], capture_output=True, text=True)
        assert done.stderr == "", done.stderr
        shown = [*(x[k] for x in lines for k in ("title", "expected", "claim") if len(x[k]) > 3), str(work)]
        assert not [x for x in shown if x in done.stdout], done.stdout
        with details.open(encoding="utf-8") as f:
            return done.returncode, [x["state"] for x in csv.DictReader(f) if x["id"] != "prepared"], done.stdout

    status, states, told = run(right)
    assert (status, set(states)) == (0, {"PASS"}) and "has code for is the same" in told, (told, states)
    agreed = hashlib.sha256(expected.read_bytes()).hexdigest()
    status, _, told = run(right, seen_to=False)
    assert status == 2 and "INCOMPLETE" in told and "how the data were read and prepared" in told, told
    run(right)
    saved = hashlib.sha256((folder / "manifest-sha256.txt").read_bytes()).hexdigest()
    assert run(right, f"--sha256={agreed}", f"--pack-sha256={saved}")[0] == 0
    assert "Nothing was compared" in run([{**right[0], "tolerance": "9"}, *right[1:]], f"--sha256={agreed}")[2]
    changed = lambda **new: [*right[:differs], {**right[differs], **new}, *right[differs + 1 :]]
    for lines, state in (
        (changed(expected=repr(float(right[differs]["expected"]) + 0.001)), "DIFFERS"),
        (changed(settings="people=9999"), "OTHER SETTINGS"),
        (changed(row="nobody"), "NOT FOUND"),
        (changed(claim="B = 99.123"), "CLAIM HAS ANOTHER NUMBER"),
        (changed(claim=f"HTMT = {float(right[differs]['expected']):.3f}"), "CLAIM NOT IN THESIS"),
    ):
        status, states, told = run(lines)
        assert status == 1 and "NOT ACCEPTED" in told and [states[differs], states.count("PASS")] == [state, len(right) - 1], (state, told)
    # With two numbers in a claim, "p < .001" would fit every estimate below zero: nobody can say which one is meant.
    status, states, told = run(changed(claim="B = 99.123, p < .001"))
    assert status == 2 and "INCOMPLETE" in told and states[differs] == "CLAIM NOT UNDERSTOOD", (states, told)
    # A line that does not say the sample, and a number that is near enough and points the other way, stay open as well.
    for new, state in (({"settings": ""}, "SETTINGS NOT CHECKED"), ({"expected": repr(-float(right[differs]["expected"])), "tolerance": "1e9", "claim": ""}, "DECISION DIFFERS")):
        status, states, told = run(changed(**new))
        assert status == 2 and "INCOMPLETE" in told and [states[differs], states.count("PASS")] == [state, len(right) - 1], (state, told)
    # What the program cannot do, and a number without a source, stay open and are not passed over.
    status, states, told = run([*changed(source=""), {**dict.fromkeys(head, ""), "id": "more", "label": "supplementary", "cover": "none"}])
    assert status == 2 and "INCOMPLETE" in told and sorted(states)[:2] == ["NO REFERENCE", "NOT COVERED"], told
    # A hypothesis cannot rest on a result that the pack calls no evidence, however right its number is.
    kept = {f: (folder / f).read_bytes() for f in ("results.csv", "manifest-sha256.txt")}
    listed = table(folder / "results.csv")
    assert {x["evidence"] for x in listed} <= {"", "part"}, listed
    with (folder / "results.csv").open("w", encoding="utf-8", newline="") as f:
        out = csv.DictWriter(f, list(listed[0]))
        out.writeheader()
        out.writerows({**x, "evidence": "impossible"} for x in listed)
    again = hashlib.sha256((folder / "results.csv").read_bytes()).hexdigest()
    (folder / "manifest-sha256.txt").write_bytes(re.sub(rb"(?m)^[0-9a-f]{64}(?=  results\.csv\r?$)", again.encode(), kept["manifest-sha256.txt"]))
    status, states, told = run(right)
    for f, content in kept.items():
        (folder / f).write_bytes(content)
    assert status == 2 and "INCOMPLETE" in told and states == ["RESULT IS NO EVIDENCE" if x["label"] == "confirmatory" else "PASS" for x in right], (states, told)
    # A limit is held against the number before it is rounded: .0504 is agreed as .050, and is not below .05.
    limits = [("p < .05", 0.05, 0.0504, "other"), ("p < .05", 0.05, 0.0496, "same"), ("p < .001", 0.001, 0.0014, "other"), ("p > .05", 0.05, 0.0504, "same"), ("p = .050", 0.05, 0.0504, "same")]
    # Only what the command writes down by name is taken from it: its functions, and its lists in capitals.
    parts = f"""for (e in parse({json.dumps(str(ROOT / "scripts/rehearsal/accept.R"))}, encoding = "UTF-8"))
  if (is.call(e) && identical(e[[1]], as.name("<-")) && (grepl("^[A-Z_]+$", deparse(e[[2]])[1]) || is.call(e[[3]]) && identical(e[[3]][[1]], as.name("function")))) eval(e)"""
    said = work / "says.R"
    said.write_text(parts + "\n" + "\n".join(f'cat(says(plain("{c}"), {e}, "p", {g}), "")' for c, e, g, _ in limits), encoding="utf-8")
    done = subprocess.run(["Rscript", "--vanilla", said], capture_output=True, text=True)
    assert done.stdout.split() == [x[-1] for x in limits], (done.stdout, done.stderr)
    # A number that somebody changed inside the pack, and code that somebody put there: it does not run.
    def fault(name, change, *more):
        file = folder / name
        kept = file.read_bytes()
        file.write_bytes(change(kept))
        done = subprocess.run(["Rscript", "--vanilla", ROOT / "scripts/rehearsal/accept.R", folder, expected, thesis, *more], capture_output=True, text=True)
        file.write_bytes(kept)
        return done.returncode, done.stdout

    before = sorted(folder.rglob("*"))
    planted = work / "ran.txt"
    status, told = fault("results/01/tables.csv", lambda x: x + b"\r\n")
    assert status == 1 and "not as the app saved them" in told, told
    status, told = fault("run-all.R", lambda x: f'writeLines("x", "{planted}"); quit(status = 0)'.encode())
    assert status == 1 and "not as the app saved them" in told and not planted.exists(), told
    # With a list of files that was written again as well, only the fingerprint of the saved list tells.
    status, told = fault("manifest-sha256.txt", lambda x: b"\n".join(reversed(x.strip().split(b"\n"))) + b"\n", f"--pack-sha256={saved}")
    assert status == 1 and "not the one that was saved" in told, told
    assert sorted(folder.rglob("*")) == before
    return len(right)


def write_thesis(file, language, method, *results):
    doc = Document()
    for title, paragraphs in ((("Method", "الفصل الثالث: منهج الدراسة")[language == "ar"], [method]), (("Results", "الفصل الرابع: نتائج الدراسة")[language == "ar"], results)):
        doc.add_heading(title, 1)
        for text in paragraphs:
            doc.add_paragraph(text)
    doc.save(file)


def pairs(browser, work, language):
    w, t = WORDS[language], study_template.WORDS[language]
    app = Study(browser, work / "first", language)
    page = app.page
    data = work / "families.csv"
    data.write_text(study_template.families(t), encoding="utf-8")

    # 1. The file, its axes, and that the rows are pairs. An analysis that takes them for independent says that it will decide nothing.
    app.pick(open=data)
    shell.file_menu(page, "open")
    app.button(t["file"]).click()
    shell.side(page, t["prepare"])
    app.button(t["axes"]).click()
    page.get_by_text(t["made"]).wait_for()
    section = page.locator("section", has=page.locator("#qn-design"))
    section.get_by_role("radio", name=t["pairs"]).check()
    app.button(t["save"], section).click()
    expect(section).to_contain_text(t["said"])
    shell.pick(page, "correlation")
    expect(page.locator(".callout-warn:visible", has_text=DESIGN[language]["before"]).first).to_be_visible()

    # 2. One row for each pair, the ready plan, and its approval.
    shell.side(page, t["prepare"])
    app.button(t["one"], page.locator("#qn-join")).click()
    page.get_by_text(t["done"]).wait_for()
    shell.analyses(page)
    ready = page.locator(".pairs-plan")
    ready.locator("summary").click()
    ready.get_by_role("radio", name=t["mixed"]).check()
    ready.get_by_role("group", name=t["same"]).get_by_label(t["columns"][2]).check()
    ready.get_by_label(t["outcome"]).select_option(label=t["columns"][4])
    app.button(t["make"], ready).click()
    card = page.locator(".as-plan")
    card.get_by_role("button", name=t["approve"]).click()
    expect(card).to_contain_text(t["finished"], timeout=180000)
    draft = app.draft()
    first = {i["id"]: i["result"] for i in draft["items"] if i["kind"] == "analysis"}
    assert len(first) == 15
    before = app.marks()
    assert set(before.values()) == {w["planned"]} and len(before) == 7, before

    # 3. The two regressions are those of a model of both people at once. Every test has its interval, and the models say what was looked for.
    def held(items, less=False):
        """`less`: the third question about the climate does not count. Its place takes the mean of the other two, so that the mean of all three is theirs."""
        rows = list(csv.reader(data.read_text(encoding="utf-8").splitlines()))
        if less:
            rows[1:] = [[*row[:4], str((float(row[2]) + float(row[3])) / 2), *row[5:]] for row in rows[1:]]
        kept = work / "reference.csv"
        kept.write_text("\n".join(",".join(row) for row in rows) + "\n", encoding="utf-8")
        done = subprocess.run(["Rscript", "--vanilla", "-e", study_template.MODEL, str(kept), draft["items"][-1]["made"]["work"]["preparation"]["joined"]["first"]], capture_output=True, text=True)
        assert done.returncode == 0, done.stderr
        other = {name: (float(b), float(se)) for name, b, se in (line.split() for line in done.stdout.splitlines())}
        each = study_template.coefficients({"items": items})
        assert sorted(each) == ["a", "b"], each
        for side, rows in each.items():
            for name, (b, se) in zip([f"role{side}", *(f"role{side}:{n}" for n in ("climate", "trust", "other_climate", "other_trust"))], rows, strict=True):
                assert abs(b - other[name][0]) < 1e-5 and abs(se - other[name][1]) < 1e-5, (name, b, se, other[name])
        return other

    reference = held(draft["items"])
    for r in first.values():
        keys = {c["key"] for x in r["tables"] for c in x["columns"]}
        assert r["analysis"] in ("item_table", "reliability") or keys >= {"ci_low", "ci_high"}, (r["analysis"], keys)
        if r["analysis"] in ("regression", "correlation"):
            assert any(n["code"] == "looked_at" for n in r["notes"]), r["analysis"]

    # 4. The chapter in Word and all results in Excel, with one number of the plan followed into both, and a pack that a clean R calculates again.
    regression = [r for r in first.values() if r["analysis"] == "regression"][-1]
    names = [r["label"]["names"][0] for r in next(x for x in regression["tables"] if x["id"] == "coefficients")["rows"][1:]]
    climate, trust = (f"{cells(regression, 'coefficients', n)['b']:.3f}" for n in (1, 2))
    chapter = MARKS.sub("", app.save_word(work / "chapter.docx")).replace("\u2212", "-")
    assert regression["outcome"] in chapter and in_row(work / "chapter.docx", names[0], climate), climate
    app.pick(save=work / "results.xlsx")
    shell.file_menu(page, "xlsx")
    expect(page.locator(".thesis-notice")).to_contain_text("results.xlsx", timeout=60000)
    rows = [row for s in load_workbook(work / "results.xlsx") for row in s.iter_rows(values_only=True) if row[0] == names[0]]
    assert any(isinstance(v, (int, float)) and abs(v - cells(regression, "coefficients", 1)["b"]) < 5e-4 for row in rows for v in row), rows
    folder, again = app.save_pack(work / "pack-1.zip")
    packed = json.loads((folder / "study.json").read_text(encoding="utf-8"))
    assert [h["text"] for h in packed["hypotheses"]] == [h["text"] for h in draft["chapter"]["hypotheses"]]
    print(f"{language} pairs: a clean R gave {again} numbers of the first pack again", flush=True)

    # 5. A thesis that says it rightly gets no remark. The number of the other measure, and a cause, are both marked.
    say = (lambda name, b: f"“{name}” predicted “{regression['outcome']}” (B = {b}).") if language == "en" else (lambda name, b: f"تنبأ «{name}» بـ «{regression['outcome']}» (B = {b}).")
    cause = f"“{names[0]}” causes “{regression['outcome']}”." if language == "en" else f"«{names[0]}» يسبب «{regression['outcome']}»."
    method = "The two people of each family answered a questionnaire." if language == "en" else "أجابت الأم وأجاب الأب في كل أسرة عن استبيان."
    thesis = work / "thesis.docx"
    write_thesis(thesis, language, method, say(names[0], climate))
    assert app.check_text(thesis) == [], "a right sentence was marked"
    expect(page.locator("main")).to_contain_text(w["clean"])
    app.shot("1-right")
    # The same thesis and the pack of its results, against the model of both people at once.
    wanted = []
    titles = {x["title"]: x for x in table(folder / "results.csv") if x["analysis"] == "regression"}
    for n, (item, (title, _)) in enumerate(zip([i for i in draft["items"] if i["kind"] == "analysis" and i["result"]["analysis"] == "regression"], titles.items(), strict=True)):
        side, rows = item["made"]["request"]["outcome"][-1], next(x for x in item["result"]["tables"] if x["id"] == "coefficients")["rows"]
        for row, name in zip(rows[1:], ("climate", "trust", "other_climate", "other_trust"), strict=True):
            for column, number in zip(("b", "se"), reference[f"role{side}:{name}"]):
                claim = f"B = {climate}" if item["result"] is regression and row is rows[1] and column == "b" else ""
                wanted.append((f"{side}-{name}-{column}", "confirmatory" if n == 0 else "exploratory", "regression", title, f"people={item['result']['rowsUsed']};plan=planned", row["label"]["key"], column, number, claim))
    print(f"{language} pairs: {accept(folder, wanted, thesis, work, next(i for i, x in enumerate(wanted) if x[-1]))} numbers of the pack accepted, and each planted fault stopped it", flush=True)
    write_thesis(thesis, language, method, say(names[0], trust), cause)
    found = app.check_text(thesis)
    app.shot("2-wrong")
    assert [s for s, _ in found] == [w["states"][0], w["states"][1]], found

    # 6. One question less in one axis. Going back to one row per person, changing the axis and putting the pairs together again leaves everything
    # that does not rest on it alone: these results keep their numbers and are still as planned.
    shell.side(page, t["prepare"])
    app.button(w["undo"]).click()
    axes = page.locator("section", has=page.locator("#qn-axes"))
    axes.locator("li", has_text=t["columns"][2]).get_by_role("button", name=w["edit"], exact=True).click()
    axes.get_by_label(f"{t['columns'][2]} 3", exact=True).first.uncheck()
    app.button(w["axis"], axes).click()
    page.wait_for_timeout(600)
    app.shot("3-axis-changed")
    app.button(t["one"], page.locator("#qn-join")).click()
    page.get_by_text(t["done"]).wait_for()
    assert app.results() == first, "nothing is calculated by itself"
    app.shot("4-touched")
    touched = {i for i, r in first.items() if any(t["columns"][2] in n for x in r["tables"] for row in x["rows"] for n in row["label"]["names"])}
    assert len(touched) == 9, [first[i]["analysis"] for i in touched]
    app.calculate_again(len(touched), len(first))
    app.shot("5-again")
    after = app.draft()
    second = {i["id"]: i["result"] for i in after["items"] if i["kind"] == "analysis"}
    assert {i for i in first if second[i] != first[i]} == touched
    held(after["items"], less=True)
    # What the plan said is still there word for word, and only what was changed is no longer as planned.
    assert after["plans"][0]["text"] == draft["plans"][0]["text"] and after["plans"][0]["fingerprint"] == draft["plans"][0]["fingerprint"]
    marks = app.marks()
    assert marks == {i: w["changed"] if i in touched else w["planned"] for i in before}, marks
    # The numbers from before are kept beside the new ones.
    assert all(i["earlier"][0]["result"] == first[i["id"]] for i in after["items"] if i["id"] in touched)

    # 7. The written thesis still has the number from before: the check knows where it came from. The files that are saved now have the new one.
    write_thesis(thesis, language, method, say(names[0], climate))
    found = app.check_text(thesis)
    app.shot("6-old-number")
    assert [s for s, _ in found] == [w["states"][2]], found
    now = f"{cells(next(second[i] for i, r in first.items() if r is regression), 'coefficients', 1)['b']:.3f}"
    chapter = MARKS.sub("", app.save_word(work / "chapter-2.docx")).replace("\u2212", "-")
    assert now != climate and in_row(work / "chapter-2.docx", names[0], now) and climate not in chapter, (climate, now)
    folder, again = app.save_pack(work / "pack-2.zip")
    states = [json.loads(f.read_text(encoding="utf-8")).get("plan", {}).get("state") for f in sorted(folder.rglob("settings.json"))]
    assert states.count("changed") == sum(m == w["changed"] for m in marks.values()) and states.count("planned") == sum(m == w["planned"] for m in marks.values()), states
    print(f"{language} pairs: {len(touched)} of {len(first)} results calculated again; a clean R gave {again} numbers of the second pack again", flush=True)

    # 8. The whole study goes to a computer that has never seen it. Nothing of the first one is left, and every number comes out the same.
    saved = app.save_thesis(work / "study.tsout")
    shell.file_menu(page, "move")
    dialog = page.get_by_role("dialog")
    dialog.get_by_role("checkbox").first.check()  # the only data file
    dialog.get_by_label(w["know"]).check()
    app.pick(save=work / "study.tsmove")
    app.button(w["make"], dialog).click()
    expect(dialog).to_have_count(0)
    app.close()
    data.rename(work / "gone.csv")
    there = work / "there"
    there.mkdir()
    app = Study(browser, work / "second", language)
    page = app.page
    app.pick(open=work / "study.tsmove", folder=there)
    shell.file_menu(page, "open")
    notice = page.locator(".thesis-notice")
    compare = app.button(w["compare"], notice)
    expect(compare).to_be_visible(timeout=60000)
    assert app.results() == second and app.draft()["plans"] == saved["plans"]
    assert app.marks() == marks
    compare.click()
    page.get_by_role("button", name=w["start"]).click()
    # One line for each result says how its numbers compare with those that came along.
    expect(page.locator(".main-content").get_by_text(w["same"])).to_have_count(len(second), timeout=120000)
    assert {i: r["tables"] for i, r in app.results().items()} == {i: r["tables"] for i, r in second.items()}
    app.shot("7-second-computer")
    app.close()
    print(f"{language} pairs: all checks passed", flush=True)


def by_hand(file, less=False):
    """The four answers of the map from the file itself, with numpy and none of the app's R. `less`: without the last question about the climate."""
    rows = list(csv.reader(file.read_text(encoding="utf-8-sig").splitlines()))
    head = rows[0]
    column = lambda name: np.array([thesis_map.AGREE.index(row[head.index(name)]) + 1.0 for row in rows[1:]])
    words = lambda name: np.array([row[head.index(name)] for row in rows[1:]])
    mean = lambda items: np.mean([6 - column(q) if "ترك" in q else column(q) for q in items], axis=0)
    climate, commitment, liking = mean(thesis_map.CLIMATE[: -1 if less else None]), mean(thesis_map.COMMITMENT), mean(thesis_map.SATISFACTION)
    def alpha(items):
        x = np.column_stack([6 - column(q) if "ترك" in q else column(q) for q in items])
        return x.shape[1] / (x.shape[1] - 1) * (1 - x.var(axis=0, ddof=1).sum() / x.sum(axis=1).var(ddof=1))

    slopes = lambda y, *xs: np.linalg.lstsq(np.column_stack([np.ones(len(y)), *xs]), y, rcond=None)[0]
    groups = lambda name: [liking[words(name) == g] for g in sorted(set(words(name)))]
    one, two = groups("النوع")
    v = [g.var(ddof=1) / len(g) for g in (one, two)]
    levels = groups("المؤهل العلمي")
    w = np.array([len(g) / g.var(ddof=1) for g in levels])
    means, k = np.array([g.mean() for g in levels]), len(levels)
    middle = (w * means).sum() / w.sum()
    rest = sum((1 - x / w.sum()) ** 2 / (len(g) - 1) for x, g in zip(w, levels))
    return {
        "r": np.corrcoef(climate, liking)[0, 1],
        "indirect": slopes(commitment, climate)[1] * slopes(liking, climate, commitment)[2],
        "t": abs(one.mean() - two.mean()) / np.sqrt(sum(v)),
        "alphas": [alpha(q) for q in (thesis_map.CLIMATE, thesis_map.SATISFACTION, thesis_map.COMMITMENT)],
        "f": ((w * (means - middle) ** 2).sum() / (k - 1)) / (1 + 2 * (k - 2) / (k**2 - 1) * rest),
    }


def in_app(results):
    """The same four numbers as the results have them."""
    of = lambda kind, name: next(r for r in results.values() if r["analysis"] == kind and any(t["id"] == name for t in r["tables"]))
    at = {"r": ("correlation", "correlation_pairs", "r"), "indirect": ("mediation", "indirect", "b"), "t": ("compare_groups", "t_test", "t"), "f": ("compare_groups", "welch_anova", "f")}
    return {name: abs(cells(of(kind, where), where)[column]) for name, (kind, where, column) in at.items()}


def questionnaire(browser, work):
    """The page of the map reads Arabic hypotheses, so this study is in Arabic."""
    w = WORDS["ar"]
    app = Study(browser, work / "map", "ar")
    page = app.page
    plan, asked, answers = work / "خطة البحث.docx", work / "الاستبيان.docx", work / "إجابات المعلمين.csv"
    thesis_map.write_plan(plan)
    thesis_map.write_questionnaire(asked)
    thesis_map.write_answers(answers)

    # 1. The written plan, the questionnaire and the answers become a map, and nothing runs before its approval.
    shell.go(page, "map")
    for title, file in (("خطة البحث", plan), ("ملف البيانات", answers), ("الاستبيان", asked)):
        app.pick(open=file)
        app.button(title).click()
        page.locator(".tm-file", has_text=file.name).wait_for()
    app.button("ارسم الخريطة").click()
    page.locator(".tm-map").wait_for()
    for question in page.locator(".tm-question").all():
        question.locator("label").first.click()
    assert app.results() == {}
    page.locator(".page-header .btn-primary").click()
    expect(page.locator(".tm-results button")).to_have_count(5, timeout=120000)
    draft = app.draft()
    first = {i["id"]: i["result"] for i in draft["items"] if i["kind"] == "analysis"}
    kinds = sorted(r["analysis"] for r in first.values())
    assert kinds == sorted(["reliability"] * 3 + ["compare_groups"] * 2 + ["descriptives", "item_table", "correlation", "mediation"]), kinds

    def held(results, less=False):
        mine, theirs = by_hand(answers, less), in_app(results)
        assert all(abs(mine[k] - theirs[k]) < 1e-9 for k in theirs), (mine, theirs)
        return f"{theirs['r']:.3f}"

    # 2. One number on its whole road: the hypothesis of the plan, the locked plan, the data, the analysis and its table,
    r = held(first)
    page.locator(".tm-press").filter(has_text=re.compile(f"^{re.escape(r)}$")).first.click()
    road = page.locator(".tm-trace")
    expect(road.locator("li")).to_have_count(5)
    for step in ("الفرضية الأولى", "خطة التحليل: كما في الخطة", "محوران من 8 فقرات", "معامل ارتباط بيرسون، في R", "تفاصيل الارتباط"):
        expect(road).to_contain_text(step)
    app.shot("8-road")
    before = app.marks()
    assert set(before.values()) == {w["planned"]} and len(before) == 4, before

    def on_paper(name, r, state):
        """and from there to the chapter in Word, to the pack that a clean R calculates again, and to the sentence of the written thesis."""
        chapter = MARKS.sub("", app.save_word(work / f"{name}.docx"))
        assert thesis_map.HYPOTHESES[0] in chapter and f"{r}" in chapter, r
        folder, again = app.save_pack(work / f"{name}.zip")
        about = json.loads((folder / "study.json").read_text(encoding="utf-8"))["hypotheses"]
        assert [h["text"] for h in about] == thesis_map.HYPOTHESES and r in json.dumps(about[0]["found"], ensure_ascii=False), about[0]
        [settings] = [x for x in (json.loads(f.read_text(encoding="utf-8")) for f in folder.rglob("settings.json")) if x.get("plan") and "correlation" in json.dumps(x)]
        assert settings["plan"]["state"] == state, settings["plan"]
        print(f"map: a clean R gave {again} numbers of the pack “{name}” again", flush=True)
        return chapter, folder

    one, folder = on_paper("chapter-1", r, "planned")
    thesis = work / "الرسالة.docx"
    n = next(x["rowsUsed"] for x in first.values() if x["analysis"] == "correlation")
    method = f"شارك في الدراسة ({n}) معلمًا."
    say = lambda r: f"توجد علاقة موجبة بين المناخ المدرسي والرضا الوظيفي، ر({n - 2}) = {r}."
    write_thesis(thesis, "ar", method, say(r))
    assert app.check_text(thesis) == [], "a right sentence was marked"
    # The same thesis and its pack, against what numpy gives for the same file.
    mine = by_hand(answers)
    listed = table(folder / "results.csv")
    name = lambda kind, n=0: [x["title"] for x in listed if x["analysis"] == kind][n]
    key = lambda kind, where, n=0: next(t for t in [x for x in first.values() if x["analysis"] == kind][n]["tables"] if t["id"] == where)["rows"][0]["label"]["key"]
    wanted = [
        ("h1", "confirmatory", "correlation", name("correlation"), f"request.method=pearson;people={n};plan=planned", key("correlation", "correlation_pairs"), "r", mine["r"], f"ر({n - 2}) = {r}"),
        ("h2", "confirmatory", "mediation", name("mediation"), f"people={n};plan=planned", key("mediation", "indirect"), "b", mine["indirect"], ""),
        *((f"alpha-{i}", "supplementary", "reliability", name("reliability", i), f"people={n}", "scale", "alpha", a, "") for i, a in enumerate(mine["alphas"])),
    ]
    print(f"map: {accept(folder, wanted, thesis, work, 0)} numbers of the pack accepted, and each planted fault stopped it", flush=True)

    # 3. One question less in the axis of the climate. It reaches this number, and not the two comparisons, which have no climate in them.
    shell.side(page, "جهّز الاستبيان")
    axes = page.locator("section", has=page.locator("#qn-axes"))
    axes.locator("li", has_text="المناخ المدرسي").get_by_role("button", name=w["edit"], exact=True).click()
    axes.get_by_label(thesis_map.CLIMATE[-1], exact=True).first.uncheck()
    app.button(w["axis"], axes).click()
    touched = {i for i, x in first.items() if any("المناخ المدرسي" in n for t in x["tables"] for row in t["rows"] for n in row["label"]["names"])}
    assert len(touched) == 4, [first[i]["analysis"] for i in touched]
    app.calculate_again(len(touched), len(first))
    second = app.results()
    assert {i for i in first if second[i] != first[i]} == touched
    assert all(i["earlier"][0]["result"] == first[i["id"]] for i in app.draft()["items"] if i["id"] in touched)
    new = held(second, less=True)
    assert new != r
    marks = app.marks()
    assert marks == {i: w["changed"] if i in touched else w["planned"] for i in before} and list(marks.values()).count(w["planned"]) == 2, marks
    assert [s for s, _ in app.check_text(thesis)] == [w["states"][2]]
    write_thesis(thesis, "ar", method, say(new))
    assert app.check_text(thesis) == [], "a right sentence was marked"
    two, _ = on_paper("chapter-2", new, "changed")
    assert r in one and r not in two

    # 4. The saved thesis in an app that has never seen it: the same results, the same words about the plan, and the same chapter in Word.
    saved = app.save_thesis(work / "الدراسة.tsout")
    app.close()
    app = Study(browser, work / "second", "ar")
    app.pick(open=work / "الدراسة.tsout")
    shell.file_menu(app.page, "open")
    expect(app.page.locator(".top-thesis")).to_contain_text("الدراسة")
    app.page.wait_for_timeout(500)
    assert app.results() == second and app.draft()["plans"] == saved["plans"] == draft["plans"]
    assert app.marks() == marks
    assert MARKS.sub("", app.save_word(work / "chapter-3.docx")) == two
    app.shot("9-opened-again")
    app.close()
    print(f"map: {len(touched)} of {len(first)} results calculated again; all checks passed", flush=True)


def main():
    asked = sys.argv[1:]
    if strange := set(asked) - {"pairs", "map", *WORDS}:
        sys.exit(f"No such study or language: {', '.join(strange)}")
    studies = {"pairs", "map"} & set(asked) or {"pairs", "map"}
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for language in [a for a in asked if a in WORDS] or WORDS:
                if "pairs" in studies:
                    pairs(browser, Path(tempfile.mkdtemp()), language)
            if "map" in studies:
                questionnaire(browser, Path(tempfile.mkdtemp()))
    finally:
        for started in (vite, *App.running):
            started.terminate()


if __name__ == "__main__":
    main()
