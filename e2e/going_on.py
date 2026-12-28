#!/usr/bin/env python3
"""The app is closed in the middle of an approved plan. Opened again, it offers what is left, and nothing runs twice.

Everything as it was approved goes on with one press. Other answers in the file, other rules of calculation, a text that was
changed from outside and a plan that the person stopped are said first, and need a new approval. A pretended assistant on this
computer proposes the plan.

Needs R, Playwright for Python, and a debug build of preview_bridge. Not for Windows: a small program stands before R and waits.
SHOTS=folder keeps the pictures.
"""
import json
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import older_files
import shell
from data_analysis import ROOT, wait
from older_files import App

older_files.BRIDGE, older_files.UI = 14957, 14958
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
HYPOTHESES = ["توجد علاقة بين الدرجة والعمر", "توجد علاقة بين الدرجة والضغط", "توجد فروق في الدرجة بين الذكور والإناث", "تتأثر الدرجة بالعمر والضغط"]
KINDS = ["correlation", "correlation", "compare_groups", "regression"]
COLUMNS = [["V2", "V3"], ["V2", "V4"], ["V2", "V1"], ["V2", "V3", "V4"]]


class Model(BaseHTTPRequestHandler):
    """Answers every question with the same four steps, one for each hypothesis."""

    def reply(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply({"data": [{"id": "pretend-model"}]})

    def do_POST(self):
        self.rfile.read(int(self.headers["Content-Length"]))
        steps = [
            {"hypothesis": 1, "analysis": "correlation", "outcome": "", "group": "", "variables": COLUMNS[0], "aim": "الأولى"},
            {"hypothesis": 2, "analysis": "correlation", "outcome": "", "group": "", "variables": COLUMNS[1], "aim": "الثانية"},
            {"hypothesis": 3, "analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": [], "aim": "الثالثة"},
            {"hypothesis": 4, "analysis": "regression", "outcome": "V2", "group": "", "variables": COLUMNS[3][1:], "aim": "الرابعة"},
        ]
        self.reply({"choices": [{"finish_reason": "stop", "message": {"content": json.dumps({"steps": steps, "note": ""})}}]})

    def log_message(self, *_):
        pass


def people(rows):
    """Made-up answers."""
    return "النوع,الدرجة,العمر,الضغط\n" + "".join(f"{'ذكر' if i % 2 else 'أنثى'},{60 + i * 7 % 11 + 3 * (i % 2)}.5,{20 + i * 5 % 17}.5,{10 + i * 3 % 13}.5\n" for i in range(rows))


class Computer:
    """A computer with a file of answers and with the store of the app, where R can be made to wait in a certain analysis."""

    def __init__(self, browser, model):
        self.browser, self.model = browser, model
        self.work = Path(tempfile.mkdtemp())
        self.data = self.work / "answers.csv"
        self.data.write_text(people(60), encoding="utf-8")
        self.runs, self.hold, self.waiting = self.work / "runs", self.work / "hold", self.work / "waiting"
        for file in (self.runs, self.hold, self.waiting):
            file.write_text("")
        r = self.work / "bin" / "Rscript"
        r.parent.mkdir()
        r.write_text(f"""#!/bin/sh
case "$*" in *analyze_data.R*)
  echo run >> '{self.runs}'
  if [ "$(wc -l < '{self.runs}')" = "$(cat '{self.hold}')" ]; then sleep 300 & echo $! >> '{self.waiting}'; wait; fi ;;
esac
exec '{REAL_R}' "$@"
""", encoding="utf-8")
        r.chmod(0o755)
        self.app = None

    def ran(self):
        """How often R was asked for an analysis."""
        return len(self.runs.read_text().split())

    def wait_in(self, run):
        self.hold.write_text(str(run))

    def start(self):
        os.environ["PATH"] = f"{self.work / 'bin'}:{PATH}"
        self.app = App(self.browser, self.work)
        self.page = self.app.page
        self.page.evaluate("""port => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: port }))""", self.model.server_port)
        self.page.reload()
        self.page.locator(".home").wait_for()
        self.page.wait_for_timeout(500)
        self.plan = self.page.locator(".as-plan")

    def close(self):
        """The window closes while R works, as after a crash or a power cut."""
        self.app.close()
        for pid in self.waiting.read_text().split():
            subprocess.run(["kill", pid], check=False, stderr=subprocess.DEVNULL)
        self.waiting.write_text("")
        self.wait_in("")

    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def approve(self):
        """A file, four hypotheses, and the approval of the plan that comes back."""
        page = self.page
        shell.go(page, "data")
        self.app.pick(open=self.data)
        shell.file_menu(page, "open")
        self.button("استخدم هذا الملف").click()
        shell.go(page, "analyse")
        page.get_by_label("عندي فرضيات").check()
        page.locator("#as-request").fill("\n".join(HYPOTHESES))
        self.button("متابعة").click()
        self.button("أرسل").click()
        self.plan.wait_for()
        self.plan.locator("input[name^=as-paired]").first.check()
        self.button("موافق، شغّلها (4)").click()

    def until_run(self, run):
        for _ in range(600):
            if self.ran() >= run:
                return
            self.page.wait_for_timeout(100)
        raise AssertionError(f"R did not come to run {run}")

    def interrupted(self):
        """Closed in the middle of step 2 of 4, and opened again."""
        self.wait_in(2)
        self.start()
        self.approve()
        self.until_run(2)
        # The app writes its work a moment after each change.
        self.page.wait_for_timeout(2500)
        self.close()

    def keep(self):
        # The store can have a second file with its last changes. This makes one of the two.
        with sqlite3.connect(self.work / "db.sqlite") as db:
            db.execute("VACUUM INTO ?", (str(self.work / "kept.sqlite"),))

    def as_kept(self, change=lambda draft: None):
        """The same computer as it was after the break, with a change in what the closed app has kept."""
        for file in self.work.glob("db.sqlite*"):
            file.unlink()
        shutil.copy(self.work / "kept.sqlite", self.work / "db.sqlite")
        self.data.write_text(people(60), encoding="utf-8")
        self.runs.write_text("run\nrun\n")
        self.in_store(change)

    def look(self):
        self.button("اعرضها").click()
        self.plan.wait_for()

    def draft(self):
        return self.app.ask("load_outputs_draft")

    def results(self):
        return [i for i in self.draft()["items"] if i["kind"] == "analysis"]

    def states(self):
        return self.plan.locator(".as-step [role=status]").all_inner_texts()

    def finished(self):
        self.plan.get_by_text("انتهت الخطة").wait_for(timeout=60000)
        self.page.wait_for_timeout(2500)

    def shot(self, name):
        self.page.screenshot(path=SHOTS / f"{name}.png", full_page=True)

    def in_store(self, change):
        """Changes what the closed app has kept."""
        with sqlite3.connect(self.work / "db.sqlite") as db:
            [(text,)] = db.execute("SELECT payload_json FROM saved_state WHERE name = 'outputs'")
            draft = json.loads(text)
            change(draft)
            db.execute("UPDATE saved_state SET payload_json = ? WHERE name = 'outputs'", (json.dumps(draft, ensure_ascii=False),))


REAL_R, PATH = shutil.which("Rscript"), os.environ["PATH"]


def same_plan(browser, model):
    """Nothing changed: one press, the three analyses that are left, and a thesis like one without a break."""
    pc = Computer(browser, model)
    pc.interrupted()
    pc.keep()
    pc.start()
    page = pc.page
    [first] = pc.results()
    [record] = pc.draft()["plans"]
    assert [s["result"] for s in record["rest"]["steps"]] == [first["id"], None, None, None]
    expect(page.get_by_text("خطة اعتمدتَها لم تكتمل: تم 1 من 4 من تحليلاتها.")).to_be_visible()
    assert pc.plan.count() == 0
    pc.shot("1-notice")
    # The data are not open yet, and one press opens them with the plan.
    pc.button("اعرضها").click()
    pc.plan.wait_for()
    expect(pc.plan).to_contain_text("تم 1 من 4 من تحليلاتها")
    expect(pc.plan.locator(".as-hypothesis")).to_have_text(HYPOTHESES)
    expect(page.get_by_text("خطة اعتمدتَها لم تكتمل", exact=False)).to_have_count(0)
    expect(pc.plan.locator(".callout-warn")).to_have_count(0)
    page.wait_for_timeout(1500)
    assert pc.ran() == 2, "something ran before the person said so"
    pc.shot("2-plan")
    pc.button("أكمل الباقي (3)").click()
    pc.finished()
    pc.shot("3-finished")
    assert pc.ran() == 5, f"R was asked {pc.ran()} times"
    results, draft = pc.results(), pc.draft()
    assert [i["result"]["analysis"] for i in results] == KINDS and results[0] == first
    assert [p.get("rest") for p in draft["plans"]] == [None] and draft["plans"][0]["text"] == record["text"]
    assert [[r["itemId"] for r in h["results"]] for h in draft["chapter"]["hypotheses"]] == [[i["id"]] for i in results]
    pc.button("أغلق الخطة").click()
    expect(pc.plan).to_have_count(0)
    expect(page.locator(".as-ask")).to_be_visible()
    shell.go(page, "outputs")
    for entry in range(1, 5):
        pc.app.entries.nth(entry).click()
        expect(page.locator(".pr-mark")).to_contain_text("كما في الخطة.")
    # After one more start nothing is offered any more.
    pc.close()
    pc.start()
    expect(pc.page.get_by_text("خطة اعتمدتَها لم تكتمل", exact=False)).to_have_count(0)
    pc.close()
    print("Same data, same rules: goes on with one press, and the first result stays")
    return pc


def marks(pc):
    """What each result says about the plan."""
    shell.go(pc.page, "outputs")
    said = []
    for n, item in enumerate(pc.draft()["items"]):
        if item["kind"] == "analysis":
            pc.app.entries.nth(n).click()
            said.append(pc.page.locator(".pr-mark").inner_text())
    return said


def other_rules_and_stop(pc):
    """Another version of the rules asks again, and so does a plan that was stopped. What runs is what was approved, so the plan stays the same."""
    def older(draft):
        draft["plans"][0]["rest"]["engine"] = 7
    pc.as_kept(older)
    pc.start()
    pc.look()
    expect(pc.plan.locator(".callout-warn li")).to_have_text(["هذه النسخة من البرنامج تحسب بقواعد غير قواعد النسخة التي اعتمدتَ فيها الخطة."])
    pc.page.wait_for_timeout(1500)
    assert pc.ran() == 2, "something ran before the new approval"
    pc.wait_in(4)
    pc.button("موافق من جديد، شغّلها (3)").click()
    pc.until_run(4)
    pc.plan.get_by_role("button", name="أوقف", exact=True).click()
    expect(pc.plan.locator(".callout-warn li")).to_have_text(["أوقفتَ هذه الخطة."])
    expect(pc.plan).to_contain_text("تم 2 من 4 من تحليلاتها")
    pc.shot("4-stopped")
    pc.page.wait_for_timeout(2500)
    pc.close()
    pc.start()
    # The person stopped it, so no other page speaks of it. It waits in its place.
    expect(pc.page.get_by_text("خطة اعتمدتَها لم تكتمل", exact=False)).to_have_count(0)
    shell.resume(pc.page)
    shell.go(pc.page, "analyse")
    pc.plan.wait_for()
    before = pc.ran()
    pc.button("موافق من جديد، شغّلها (2)").click()
    pc.finished()
    assert pc.ran() == before + 2
    assert len(pc.draft()["plans"]) == 1 and "rest" not in pc.draft()["plans"][0]
    assert [i["result"]["analysis"] for i in pc.results()] == KINDS
    assert all("كما في الخطة." in said for said in marks(pc))
    pc.close()
    print("Other rules, and Stop: both ask again, and the plan stays the one that was approved")


def other_answers(pc):
    """Five more people in the file: the page says what is different, and a new approval locks what is left as a plan of its own."""
    pc.as_kept()
    pc.data.write_text(people(65), encoding="utf-8")
    pc.start()
    pc.look()
    expect(pc.plan.locator(".callout-warn li")).to_have_text(["هناك شيء لم يعد كما كان وقت اعتماد الخطة، وتجده في الأسفل عند كل تحليل."])
    expect(pc.plan.locator(".pr-differences")).to_have_text(["الإجابات في ملف البيانات: عدد الصفوف في الخطة 60، وهنا 65"] * 3)
    pc.shot("5-other-answers")
    pc.page.locator("[data-language-switch]").click()
    expect(pc.plan).to_contain_text("The answers in the data file: 60 rows in the plan, 65 here")
    assert pc.page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    pc.shot("6-other-answers-english")
    assert pc.ran() == 2, "something ran before the new approval"
    pc.button("Approve again and run (3)").click()
    pc.plan.get_by_text("Finished. The results are in Output.").wait_for(timeout=60000)
    pc.page.wait_for_timeout(2500)
    draft = pc.draft()
    first, second = draft["plans"]
    assert "rest" not in first and "rest" not in second
    locked = json.loads(second["text"])
    assert [a["request"]["analysis"] for a in locked["analyses"]] == KINDS[1:] and [h["text"] for h in locked["hypotheses"]] == HYPOTHESES[1:]
    assert [a["hypotheses"] for a in locked["analyses"]] == [[0], [1], [2]] and locked["data"]["rows"] == 65 and locked["seen"] == 1
    [note] = [i for i in draft["items"] if i["id"] == second["note"]]
    assert "This is the rest of the plan of" in note["text"] and second["fingerprint"] in note["text"]
    assert [[r["itemId"] for r in h["results"]] for h in draft["chapter"]["hypotheses"]] == [[i["id"]] for i in pc.results()]
    said = marks(pc)
    assert "As planned." in said[0] and all("Not as planned." in x and "You approved this change" in x for x in said[1:]), said
    pc.page.locator("[data-language-switch]").click()
    pc.close()
    print("Other answers in the file: said first, and locked as a second plan")


def other_text(pc):
    """The text of the plan is not the one that was locked. One press finds that out and runs nothing."""
    def altered(draft):
        draft["plans"][0]["text"] = draft["plans"][0]["text"].replace("والضغط", "والقلق")
    pc.as_kept(altered)
    pc.start()
    pc.look()
    pc.button("أكمل الباقي (3)").click()
    expect(pc.plan.locator(".callout-warn li")).to_have_text(["تغيّر نص الخطة من خارج البرنامج بعد إقفالها."])
    pc.page.wait_for_timeout(1500)
    assert pc.ran() == 2 and len(pc.draft()["plans"]) == 1
    expect(pc.button("موافق من جديد، شغّلها (3)")).to_be_enabled()
    # The person leaves it. The plan and its result stay, and it is not offered after the next start.
    pc.button("اترك الباقي").click()
    expect(pc.plan).to_have_count(0)
    pc.page.wait_for_timeout(2500)
    pc.close()
    pc.start()
    expect(pc.page.get_by_text("خطة اعتمدتَها لم تكتمل", exact=False)).to_have_count(0)
    assert len(pc.draft()["plans"]) == 1 and len(pc.results()) == 1
    pc.close()
    print("Another text: said before anything runs, and the rest can be left")


def main():
    model = HTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            pc = same_plan(browser, model)
            other_rules_and_stop(pc)
            other_answers(pc)
            other_text(pc)
        print("Going on with a plan: all checks passed")
    finally:
        for s in (vite, *App.running):
            s.terminate()
        os.environ["PATH"] = PATH


if __name__ == "__main__":
    main()
