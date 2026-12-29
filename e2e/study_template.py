#!/usr/bin/env python3
"""A ready plan for a study of pairs, and what a thesis still has to report. In a made-up study of 70 branches, the manager
and the deputy of each answered. The app proposes nothing before the person says that the rows are pairs, puts each pair in
one row, and says what the answers were about; it runs nothing before the plan is approved. What the plan calculates for
each role is held against a model of both people at once, made by another way in R (generalized least squares, nlme).

Needs R with nlme, Playwright for Python, and a debug build of preview_bridge.
"""
import json
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14953, 14954
WORDS = {
    "en": {
        "columns": ("branch", "role", "climate", "trust", "stress", "years"), "roles": ("manager", "deputy"),
        "file": "Use this file", "prepare": "Prepare the questionnaire", "axes": "Make all 3 axes", "made": "3 axes were made.", "design": "How were these answers collected?",
        "pairs": re.compile("^Some rows are pairs"), "save": "Save the answer", "said": "The answers were collected in pairs",
        "title": "A ready plan for a study of pairs", "to_join": "Put each pair in one row (step 3)", "one": "Put them in one row", "done": "Units: 70",
        "about": "Say what the answers were about.", "mixed": re.compile("^Some of each"), "same": "Both answered about the same thing in:", "outcome": "Does your study want to explain one of them?", "make": "Propose the plan",
        "card": "Proposed plan: a study of pairs", "caution": "It does not know what your study asks", "question": "Question 1, in your words", "own": "Do the manager and the deputy of a branch see its climate alike?",
        "approve": re.compile(r"^Approve and run \((\d+)\)$"), "finished": "Finished. The results are in Output.", "chapter": "Write the results chapter", "note": "The app proposed the questions and the analyses from its ready plan for a study of pairs.",
        "planned": "As planned",
        "report": "What is left to report", "formed": "How the pairs were formed", "pair": "One pair is one “branch”, with", "people": "Who the people are", "nobody": "None of your analyses here describes who took part",
        "money": "Who paid, and what could take sides", "reliability": "Reliability in this study", "open": re.compile(r"Still open: (\d+) points"), "not_ready": "That does not make the thesis ready.", "only": "Show only what is open",
    },
    "ar": {
        "columns": ("الفرع", "الصفة", "المناخ", "الثقة", "الضغوط", "سنوات الخبرة"), "roles": ("مدير", "نائب"),
        "file": "استخدم هذا الملف", "prepare": "جهّز الاستبيان", "axes": "كوّن كل المحاور (3)", "made": "عدد المحاور التي تكوّنت: 3.", "design": "كيف جُمعت هذه الإجابات؟",
        "pairs": re.compile("^بعض الصفوف أزواج"), "save": "احفظ الإجابة", "said": "جُمعت الإجابات في أزواج",
        "title": "خطة جاهزة لدراسة الأزواج", "to_join": "اجمع كل شخصين في صف واحد (الخطوة 3)", "one": "اجمعهما في صف واحد", "done": "عدد الوحدات: 70",
        "about": "حدد عن ماذا كانت الإجابات.", "mixed": re.compile("^بعضها هكذا وبعضها هكذا"), "same": "أجاب الاثنان عن الشيء نفسه في:", "outcome": "هل تريد دراستك أن تفسر واحدًا منها؟", "make": "اقترح الخطة",
        "card": "خطة مقترحة: دراسة أزواج", "caution": "وهو لا يعرف ما تسأل عنه دراستك", "question": "السؤال 1 بكلامك", "own": "هل يرى المدير والنائب مناخ فرعهما بالطريقة نفسها؟",
        "approve": re.compile(r"^موافق، شغّلها \((\d+)\)$"), "finished": "انتهت الخطة، والنتائج في المخرجات.", "chapter": "اكتب فصل النتائج", "note": "اقترح البرنامج الأسئلة والتحليلات من خطته الجاهزة لدراسة الأزواج.",
        "planned": "كما في الخطة",
        "report": "ما بقي ذكره في الرسالة", "formed": "كيف تكونت الأزواج", "pair": "يحدد «الفرع» كل زوج، وفيه", "people": "من هم المشاركون", "nobody": "لا يوجد بين تحليلاتك هنا ما يصف المشاركين",
        "money": "من موّل الدراسة، وما قد يجعلها منحازة", "reliability": "الثبات في هذه الدراسة", "open": re.compile(r"نقاط لم تنتهِ منها: (\d+)"), "not_ready": "هذا لا يعني أن الرسالة جاهزة.", "only": "اعرض ما لم أنتهِ منه فقط",
    },
}
# The links that the last question of the plan compares, in the order of its table.
LINKS = ("own", "climate"), ("own", "trust"), ("other", "climate"), ("other", "trust")
# One model of both people of a pair at once: every coefficient differs by role, the two errors may go together, and each role has its own spread.
MODEL = """
suppressMessages(library(nlme))
d <- read.csv(commandArgs(TRUE)[1], header = FALSE, skip = 1, encoding = "UTF-8")
long <- data.frame(pair = d[[1]], first = as.numeric(d[[2]] == commandArgs(TRUE)[2]), climate = rowMeans(d[3:5]), trust = rowMeans(d[6:8]), stress = rowMeans(d[9:11]))
long <- long[order(long$pair, -long$first), ]
other <- unlist(lapply(split(seq_len(nrow(long)), long$pair), rev))
for (n in c("climate", "trust")) long[[paste0("other_", n)]] <- long[[n]][other]
long$role <- factor(ifelse(long$first == 1, "a", "b"))
fit <- gls(stress ~ 0 + role + role:(climate + trust + other_climate + other_trust), long, correlation = corSymm(form = ~ 1 | pair), weights = varIdent(form = ~ 1 | role))
s <- summary(fit)$tTable
for (r in rownames(s)) cat(r, format(s[r, 1], digits = 10), format(s[r, 2], digits = 10), "\\n")
for (whose in c("own", "other")) for (n in c("climate", "trust")) {
  at <- paste0("role", c("a", "b"), ":", if (whose == "other") "other_", n)
  cat(paste0("gap:", whose, ":", n), format(coef(fit)[[at[1]]] - coef(fit)[[at[2]]], digits = 10), format(sqrt(sum(vcov(fit)[at, at] * c(1, -1, -1, 1))), digits = 10), "\\n")
}
"""


def branches(w):
    """Two made-up people of each branch, who are alike because they work in one place."""
    rnd = random.Random(16)
    unit, role, *scales, years = w["columns"]
    rows = [",".join([unit, role, *(f"{s} {i}" for s in scales for i in (1, 2, 3)), years])]
    item = lambda level: str(min(5, max(1, round(3 + 0.8 * level + rnd.gauss(0, 0.7)))))
    for b in range(70):
        place = rnd.gauss(0, 0.8)
        people = [(place + rnd.gauss(0, 0.8) + 0.4 * (side == 0), 0.5 * place + rnd.gauss(0, 0.9)) for side in (0, 1)]
        for side, (climate, trust) in enumerate(people):
            stress = -0.5 * climate - 0.3 * people[1 - side][1] + rnd.gauss(0, 0.8)
            rows.append(",".join([f"B{b + 1:02}", w["roles"][side], *(item(x) for x in (climate, trust, stress) for _ in range(3)), f"{rnd.randint(1, 25)}.5"]))
    return "\n".join(rows) + "\n"


def coefficients(saved):
    """The estimate and the standard error of each predictor in the regression of each role: "a" is the first one."""
    found = {}
    for item in saved["items"]:
        if item["kind"] == "analysis" and item["result"]["analysis"] == "regression":
            table = next(t for t in item["result"]["tables"] if t["id"] == "coefficients")
            at = [[c["key"] for c in table["columns"]].index(k) for k in ("b", "se")]
            found[item["made"]["request"]["outcome"][-1]] = [[row["cells"][i] for i in at] for row in table["rows"]]
    return found


def gaps(saved):
    """The difference between the two roles in each link, with its standard error."""
    [table] = [t for i in saved["items"] if i["kind"] == "analysis" and i["result"]["analysis"] == "pair_links" for t in i["result"]["tables"] if t["id"] == "pair_differences"]
    at = [[c["key"] for c in table["columns"]].index(k) for k in ("diff", "se")]
    return [[row["cells"][i] for i in at] for row in table["rows"]]


def main():
    work = Path(tempfile.mkdtemp())
    only = sys.argv[1:] or list(WORDS)
    started = [subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)]
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for language in only:
                w = WORDS[language]
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{language}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                started.append(bridge)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2).new_page()
                page.add_init_script(f"localStorage.setItem('thesis-studio-locale', '{language}')")
                page.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page.set_default_timeout(15000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                shot = lambda name: page.screenshot(path=SHOTS / f"template-{language}-{name}.png", full_page=True)
                page.goto(f"http://127.0.0.1:{UI}/")
                page.locator(".home").wait_for()
                data = work / f"{language}.csv"
                data.write_text(branches(w), encoding="utf-8")
                page.evaluate("(f) => window.dropped('drop', [f])", str(data))
                page.locator("section.sheet .btn-primary", has_text=w["file"]).click()

                # 1. The file looks like pairs, and nobody has said so: no ready plan is offered.
                shell.analyses(page)
                ready = page.locator(".pairs-plan")
                expect(ready).to_have_count(0)
                shell.side(page, w["prepare"])
                page.get_by_role("button", name=w["axes"]).click()
                page.get_by_text(w["made"]).wait_for()
                section = page.locator("section", has=page.locator("#qn-design"))
                section.get_by_role("radio", name=w["pairs"]).check()
                section.get_by_role("button", name=w["save"]).click()
                expect(section).to_contain_text(w["said"])

                # 2. Said to be pairs: the ready plan says what has to come first, and leads there.
                shell.analyses(page)
                ready.locator("summary").click()
                shot("1-not-in-one-row")
                ready.get_by_role("button", name=w["to_join"]).click()
                page.locator("#qn-join").get_by_role("button", name=w["one"]).click()
                page.get_by_text(w["done"]).wait_for()

                # 3. Three questions, and no plan before they are answered.
                shell.analyses(page)
                ready.locator("summary").click()
                make = ready.get_by_role("button", name=w["make"])
                expect(make).to_be_disabled()
                expect(ready).to_contain_text(w["about"])
                shot("2-questions")
                ready.get_by_role("radio", name=w["mixed"]).check()
                ready.get_by_role("group", name=w["same"]).get_by_label(w["columns"][2]).check()
                ready.get_by_label(w["outcome"]).select_option(label=w["columns"][4])
                shot("3-answered")
                make.click()

                # 4. The plan waits: it says that it does not know the study, and its questions can be written anew.
                card = page.locator(".as-plan")
                expect(card.get_by_role("heading", name=w["card"])).to_be_focused()
                expect(card).to_contain_text(w["caution"])
                question = card.get_by_label(w["question"])
                question.fill(w["own"])
                shot("4-plan")
                approve = card.get_by_role("button", name=w["approve"])
                count = int(re.search(r"\((\d+)\)", approve.inner_text())[1])
                shell.go(page, shell.OUTPUT)
                assert page.locator("main").get_by_text(w["own"]).count() == 0
                shell.go(page, shell.ANALYSIS)
                approve.click()
                expect(card).to_contain_text(w["finished"], timeout=180000)
                shot("5-finished")

                # 5. The results stand in the chapter, and the note tells where the questions came from.
                shell.go(page, shell.OUTPUT)
                shot("6-output")
                shell.thesis(page, w["chapter"])
                shell.part(page, 0)
                expect(page.locator("main")).to_contain_text(w["own"])
                shot("7-chapter")

                # 6. The list of what the thesis still has to say: the point of pairs is there, the plan has left no scale without its
                # reliability, and nobody is counted yet. A tick shortens a point and hides nothing that the results do not show.
                shell.thesis(page, w["report"])
                main_ = page.locator("main")
                point = lambda name: main_.locator("li.rep-point", has=page.get_by_role("heading", name=name, exact=True))
                left = lambda: int(w["open"].search(main_.get_by_role("status").first.inner_text())[1])
                expect(point(w["formed"])).to_contain_text(w["pair"])
                expect(point(w["people"])).to_contain_text(w["nobody"])
                expect(point(w["reliability"]).locator(".rep-lacks")).to_have_count(0)
                every = left()
                assert every == main_.locator("li.rep-point").count() > 20
                shot("8-to-report")
                for name in (w["people"], w["money"]):
                    point(name).get_by_role("checkbox").check()
                assert left() == every - 2
                expect(point(w["people"])).to_contain_text(w["nobody"])
                file = work / f"{language}.tsout"
                page.evaluate("(p) => { window.pick.save = p; }", str(file))
                shell.file_menu(page, "save-as")
                page.wait_for_timeout(1500)
                saved = json.loads(file.read_text(encoding="utf-8"))
                results = [i for i in saved["items"] if i["kind"] == "analysis"]
                assert len(results) == count, (len(results), count)
                [plan] = saved["plans"]
                locked = json.loads(plan["text"])
                assert locked["template"] == "pairs" and locked["hypotheses"][0]["text"] == w["own"], locked["hypotheses"]
                assert w["note"] in next(i["text"] for i in saved["items"] if i["kind"] == "text")

                assert sorted(saved["reported"]) == ["money", "people"], saved["reported"]

                # 7. The ticks are there after a restart. With every point ticked, the page still says that this does not make a thesis ready.
                page.wait_for_timeout(1200)
                page.reload()
                shell.thesis(page, w["report"])
                expect(point(w["money"]).get_by_role("checkbox")).to_be_checked()
                assert left() == every - 2
                main_.get_by_label(w["only"]).check()
                expect(point(w["money"])).to_have_count(0)
                page.set_viewport_size({"width": 760, "height": 900})
                shot("9-narrow")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "wider than the window"
                page.set_viewport_size({"width": 1280, "height": 900})
                for box in main_.locator("li.rep-point").get_by_role("checkbox").all():
                    box.check()
                expect(main_.get_by_role("status").first).to_contain_text(w["not_ready"])
                shot("10-all-ticked")

                # 8. The two regressions are what a model of both people at once gives, by another way of calculating.
                said = subprocess.run(["Rscript", "--vanilla", "-e", MODEL, str(data), saved["work"]["preparation"]["joined"]["first"]], capture_output=True, text=True)
                assert said.returncode == 0, said.stderr
                other = {name: (float(b), float(se)) for name, b, se in (line.split() for line in said.stdout.splitlines())}
                each = coefficients(saved)
                assert sorted(each) == ["a", "b"], each
                for side, rows in each.items():
                    names = [f"role{side}", *(f"role{side}:{n}" for n in ("climate", "trust", "other_climate", "other_trust"))]
                    for name, (b, se) in zip(names, rows, strict=True):
                        assert abs(b - other[name][0]) < 1e-5 and abs(se - other[name][1]) < 1e-5, (name, b, se, other[name])
                for (whose, name), (gap, se) in zip(LINKS, gaps(saved), strict=True):
                    there = other[f"gap:{whose}:{name}"]
                    assert abs(gap - there[0]) < 1e-5 and abs(se - there[1]) < 1e-5, (whose, name, gap, se, there)

                assert errors == [], errors
                page.close()
                bridge.kill()
                bridge.wait()
                print(f"{language}: ok, {count} analyses")
            browser.close()
    finally:
        for s in started:
            s.kill()
    print("pictures:", SHOTS)


if __name__ == "__main__":
    main()
