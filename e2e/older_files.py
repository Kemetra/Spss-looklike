#!/usr/bin/env python3
"""Work that an older version of the app really saved opens in this one with the same results and the same numbers.

The files are in src-tauri/crates/core/tests/data/saved (README.md there says which version wrote each of them): the thesis
that a person saved, and the store of the app beside it with the same work. Every one is opened both ways, its means,
correlations and test statistics are looked for on the page, and what is saved again has to say all that the old file said. Needs Playwright for Python and a debug build of preview_bridge. SHOW=folder keeps the pictures.

  python e2e/older_files.py                 opens every file
  python e2e/older_files.py --keep NAME     makes NAME.tsout and NAME.sqlite with this version; needs R and python-docx too
"""
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14943, 14944
SAVED = ROOT / "src-tauri/crates/core/tests/data/saved"
# The columns that the page writes with three decimals. The others have their own rules.
WRITTEN = {"mean", "sd", "r", "t", "f", "b", "alpha"}


def shown(result):
    """The numbers of a result that the page must show, as it writes them."""
    said = set()
    for table in result["tables"]:
        for at, column in enumerate(table["columns"]):
            for row in table["rows"]:
                if column["key"] in WRITTEN and (value := row["cells"][at]) is not None:
                    said.add(f"{abs(value):.3f}")
    return said


def lost(old, new, at=""):
    """The places where something that the old file said is gone or says something else. A newer version may say more."""
    if isinstance(old, dict) and isinstance(new, dict):
        # Saving again changes when it was saved, and whether a result was open on the page.
        return [place for k, v in old.items() if k not in ("savedAt", "showResult") for place in (lost(v, new[k], f"{at}.{k}") if k in new else [f"{at}.{k}"])]
    if isinstance(old, list) and isinstance(new, list) and len(old) == len(new):
        return [place for n, (a, b) in enumerate(zip(old, new)) for place in lost(a, b, f"{at}[{n}]")]
    return [] if old == new else [at]


class App:
    """The app on a computer of its own, with the store that is given or with none."""

    running = []

    def __init__(self, browser, work, store=None):
        db = work / "db.sqlite"
        if store:
            shutil.copy(store, db)
        env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(db)}
        self.bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.running.append(self.bridge)
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        self.context = browser.new_context(viewport={"width": 1280, "height": 860})
        self.context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
        self.page = self.context.new_page()
        shell.reads_tables(self.page)
        self.page.set_default_timeout(20000)
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
        self.page.locator(".home").wait_for()
        self.page.wait_for_timeout(500)
        self.entries = self.page.locator(".sidepanel .outline-item:not(.out-table)")

    def pick(self, **files):
        self.page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})

    def ask(self, command, **args):
        ask = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": command, "args": args}).encode(), {"Content-Type": "application/json"})
        return json.load(urllib.request.urlopen(ask))["data"]

    def close(self):
        self.context.close()
        self.bridge.terminate()
        self.bridge.wait()
        assert not self.errors, self.errors


def look(app, saved, what):
    """Every result is in the list, and its numbers are on the page."""
    shell.go(app.page, "outputs")
    expect(app.entries).to_have_count(len(saved["items"]))
    checked = 0
    for n, item in enumerate(saved["items"]):
        app.entries.nth(n).click()
        if item["kind"] == "text":
            expect(app.page.get_by_label("نص الملاحظة")).to_have_value(item["text"])
            continue
        if item["kind"] == "script":
            for block in item["result"]["blocks"]:
                expect(app.page.locator(".main-content"), f"{what}: result {n + 1}").to_contain_text(block["text"].strip() if block["type"] == "text" else block["rows"][0][-1])
            continue
        for number in shown(item["result"]):
            expect(app.page.locator(".main-content"), f"{what}: result {n + 1}").to_contain_text(number)
            checked += 1
    assert checked, f"{what}: no number was compared"
    return checked


def check(browser, thesis, shots):
    saved = json.loads(thesis.read_text(encoding="utf-8"))
    name = thesis.stem

    # 1. The app was updated: its own store is the one of the older version.
    app = App(browser, Path(tempfile.mkdtemp()), thesis.with_suffix(".sqlite"))
    count = look(app, saved, f"{name}, the store")
    # The store keeps the data files under another name than the thesis does. It writes itself again after a change.
    app.entries.first.click()
    page = app.page
    page.locator(".out-title").fill("اسم جديد")
    page.keyboard.press("Enter")
    page.wait_for_timeout(1500)
    draft = app.ask("load_outputs_draft")
    assert draft["items"][0]["title"] == "اسم جديد", f"{name}: the store was not written again"
    draft["items"][0]["title"] = saved["items"][0]["title"]
    said = {k: v for k, v in saved.items() if k not in ("format", "v", "look", "data")}
    assert not (gone := lost({**said, **({"shelf": saved["data"]} if "data" in saved else {})}, draft)), f"{name}: the store lost {gone}"
    app.page.screenshot(path=shots / f"{name}-store.png")
    app.close()

    # 2. The saved file, on a computer that has seen nothing before. Saved again, it still says everything.
    work = Path(tempfile.mkdtemp())
    app = App(browser, work)
    app.pick(open=thesis, save=work / "again.tsout")
    shell.file_menu(app.page, "open")
    # Opening ends on another page, so nothing is pressed before that.
    expect(app.page.locator(".top-thesis")).to_contain_text(name)
    app.page.wait_for_timeout(500)
    look(app, saved, f"{name}, the file")
    app.page.screenshot(path=shots / f"{name}-file.png")
    shell.file_menu(app.page, "save-as")
    expect(app.page.locator(".top-thesis")).to_contain_text(re.compile("again.*محفوظة"))
    again = json.loads((work / "again.tsout").read_text(encoding="utf-8"))
    assert not (gone := lost(saved, again)), f"{name}: saving again lost {gone}"
    app.close()
    print(f"{name}: {len(saved['items'])} entries, {count} numbers")


class Assistant(BaseHTTPRequestHandler):
    """A pretend assistant on this computer: it plans one correlation, and it writes one sentence without numbers."""

    def reply(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply({"data": [{"id": "pretend-model"}]})

    def do_POST(self):
        asked = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        step = {"hypothesis": 0, "analysis": "correlation", "outcome": "", "group": "", "variables": ["V1", "V3"], "aim": "لأنك تسأل عن علاقة بين رقمين."}
        text = json.dumps({"steps": [step], "note": ""}, ensure_ascii=False) if "response_format" in asked else "ظهر فرق بين المجموعتين في الدرجة."
        self.reply({"choices": [{"finish_reason": "stop", "message": {"content": text}}]})

    def log_message(self, *_):
        pass


def keep(browser, name):
    """A thesis with an approved plan and its chapter, two data files, a comparison with a draft of the assistant, a test that
    was asked for in words, a command of R with a screen of its own, and a note."""
    from thesis_map import write_answers, write_plan, write_questionnaire

    work = Path(tempfile.mkdtemp())
    plan, asked, answers, second = work / "خطة البحث.docx", work / "الاستبيان.docx", work / "إجابات المعلمين.csv", work / "الدرجات.csv"
    write_plan(plan)
    write_questionnaire(asked)
    write_answers(answers)
    second.write_text("الدرجة,النوع,ساعات المذاكرة\n" + "".join(f"{60 + i * 7 % 11 + 3 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{2 + i * 3 % 7}.5\n" for i in range(40)), encoding="utf-8")
    app = App(browser, work)
    page = app.page
    button = lambda text: page.get_by_role("button", name=text, exact=True)
    shell.go(page, "map")
    for title, file in (("خطة البحث", plan), ("ملف البيانات", answers), ("الاستبيان", asked)):
        app.pick(open=file)
        button(title).click()
        page.locator(".tm-file", has_text=file.name).wait_for()
    button("ارسم الخريطة").click()
    page.locator(".tm-map").wait_for()
    for question in page.locator(".tm-question").all():
        question.locator("label").first.click()
    page.locator(".page-header .btn-primary").click()
    expect(page.locator(".tm-results button")).to_have_count(5, timeout=120000)

    shell.go(page, "data")
    app.pick(open=second)
    shell.file_menu(page, "open")
    button("استخدم هذا الملف").click()
    shell.pick(page, "compare_groups")
    page.locator("#da-outcome").select_option("V1")
    page.locator("#da-group").select_option("V2")
    page.locator("input[name=da-paired]").first.check()
    button("شغّل التحليل").click()
    expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

    assistant = HTTPServer(("127.0.0.1", 0), Assistant)
    threading.Thread(target=assistant.serve_forever, daemon=True).start()
    shell.go(page, "settings")
    page.get_by_label("شغّل المساعد").check()
    page.get_by_label("الخدمة").select_option("local")
    page.get_by_label("المنفذ").fill(str(assistant.server_port))
    button("جرّب الاتصال").click()
    page.get_by_text("الاتصال يعمل.").wait_for()
    shell.go(page, "analyse")
    shell.answer(page)
    button("اكتب مسودة الفقرة").click()
    button("أرسل").click()
    page.get_by_label("أضف هذه الفقرة").check()
    shell.analyses(page)
    page.get_by_label("اكتب ما تريد معرفته").fill("هل ترتبط الدرجة بساعات المذاكرة؟")
    button("متابعة").click()
    button("أرسل").click()
    button("موافق، شغّلها (1)").click()
    page.get_by_text("انتهت الخطة").wait_for(timeout=60000)
    assistant.shutdown()

    shell.go(page, "scripts")
    page.get_by_role("tab", name="شاشة لأي أمر").click()
    page.locator("#cs-query").fill("fligner.test")
    page.locator(".cs-command", has_text="stats::fligner.test").first.click()
    for option, column in (("x", "الدرجة"), ("g", "النوع")):
        page.locator(f"[data-option='{option}'] select").first.select_option(column)
    button("شغّل").click()
    page.get_by_text("اكتمل التشغيل.").wait_for()
    button("احفظ هذه الشاشة").click()
    button("احفظ").click()
    page.get_by_text("حُفظت مع هذه الرسالة وفي شاشاتك على هذا الجهاز.").wait_for()

    shell.go(page, "outputs")
    app.entries.last.click()
    page.locator(".out-acts .menu-dots").click()
    page.locator('.out-acts [data-act="note"]').click()
    page.get_by_label("نص الملاحظة").fill("سؤال للمشرف")
    app.pick(save=SAVED / f"{name}.tsout")
    shell.file_menu(page, "save")
    expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
    page.wait_for_timeout(1500)
    app.close()
    # One file, without the pages that wait beside a store.
    with sqlite3.connect(work / "db.sqlite") as store:
        store.execute("PRAGMA journal_mode = DELETE")
    store.execute("VACUUM")
    store.close()
    shutil.copy(work / "db.sqlite", SAVED / f"{name}.sqlite")


def main():
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            if sys.argv[1:2] == ["--keep"]:
                keep(browser, sys.argv[2])
            files = sorted(SAVED.glob("*.tsout"))
            assert len(files) >= 3, files
            for thesis in files:
                check(browser, thesis, shots)
        print("Files of older versions: all checks passed. Pictures:", shots)
    finally:
        for started in (vite, *App.running):
            started.terminate()


if __name__ == "__main__":
    main()
