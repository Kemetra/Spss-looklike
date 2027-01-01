#!/usr/bin/env python3
"""The optional AI assistant from question to Word-ready draft, with a pretend model on this computer.

Needs R, Playwright for Python, and a debug build of preview_bridge. No real AI service is contacted.
"""
import csv
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

import shell
ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(os.environ.get("SHOTS", tempfile.mkdtemp()))
BRIDGE, UI = 14391, 14392
seen = []


class Model(BaseHTTPRequestHandler):
    def reply(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply({"data": [{"id": "pretend-model"}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        seen.append(body)
        if "response_format" in body:
            text = json.dumps({"steps": [{"hypothesis": 0, "analysis": "compare_groups", "outcome": "V3", "group": "V2", "variables": [],
                               "aim": "لأنك تقارن متوسط الدرجة بين مجموعتين مختلفتين."}], "note": ""}, ensure_ascii=False)
        else:
            # The Welch row starts with two empty cells: Levene's test stands beside the other row.
            t = re.search(r'"label": "[^"]*(?:Welch|ولش)[^"]*",\s*"cells": \[(?:\s*"",)*\s*"([^"]+)"', body["messages"][1]["content"]).group(1)
            # A right number on the wrong group: the average of the women is given to the men.
            women = re.search(r'"label": "أنثى",\s*"cells": \[\s*"[^"]*",\s*"([^"]+)"', body["messages"][1]["content"]).group(1)
            text = f"أظهر اختبار ولش أن قيمة ت تساوي {t}، وبلغ حجم الأثر ٩٫٩٩. وبلغ متوسط الدرجة لدى الذكور {women}."
        self.reply({"choices": [{"finish_reason": "stop", "message": {"content": text}}]})

    def log_message(self, *_):
        pass


def wait(url):
    for _ in range(150):
        try:
            urllib.request.urlopen(url, timeout=1)
            return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(url)


def main():
    model = HTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    data = work / "secret-file.csv"
    random.seed(4)
    with data.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["الاسم", "النوع", "الدرجة"])
        for i in range(40):
            w.writerow([f"ROWMARKER{i}", "ذكر" if i % 2 else "أنثى", round(random.gauss(70 + 6 * (i % 2), 7), 1)])
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            page = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")

            def section(name):
                page.locator(".nav-item", has_text=name).click()

            def open_file():
                section("التحليل")
                page.get_by_label("مكان الملف").fill(str(data))
                page.get_by_role("button", name="افتح", exact=True).click()
                page.get_by_role("button", name="استخدم هذا الملف").click()
                page.locator(".cat, .an-form").first.wait_for()

            open_file()
            assert page.get_by_text("اطلب بكلامك").count() == 0, "an AI button while it is off"
            assert not seen

            section("الإعدادات")
            page.get_by_label("شغّل المساعد").check()
            page.get_by_label("مفتاح API").wait_for()
            page.locator("section", has_text="مساعد الذكاء").last.screenshot(path=SHOTS / "1-settings.png")
            page.get_by_label("الخدمة").select_option("local")
            page.get_by_label("المنفذ").fill(str(model.server_port))
            page.get_by_role("button", name="جرّب الاتصال").click()
            page.get_by_text("الاتصال يعمل.").wait_for()

            section("التحليل")
            page.get_by_label("اكتب ما تريد معرفته").fill("هل يوجد فرق بين الذكور والإناث في الدرجات؟")
            page.get_by_role("button", name="متابعة").click()
            page.get_by_role("button", name="اعرض ما سيُرسل بالضبط").click()
            page.wait_for_timeout(300)
            page.screenshot(path=SHOTS / "2-before-sending.png", full_page=True)
            assert not seen, "sent before Send was pressed"
            page.get_by_role("button", name="أرسل", exact=True).click()
            plan = page.locator(".as-plan")
            plan.get_by_text("لأنك تقارن متوسط الدرجة").wait_for()
            assert plan.get_by_role("button", name="موافق، شغّلها").is_disabled(), "the paired question must still be answered by the person"
            plan.get_by_role("button", name="افتحها في النموذج").click()
            page.locator("input[name=da-paired]").first.check()
            run = page.locator(".question").get_by_role("button", name="شغّل التحليل")
            page.screenshot(path=SHOTS / "3-suggestion.png", full_page=True)
            run.click()

            page.get_by_role("button", name="اكتب مسودة الفقرة").click(timeout=60000)
            page.get_by_role("button", name="أرسل", exact=True).click()
            page.get_by_role("alert").filter(has_text="٩٫٩٩").wait_for()
            page.get_by_role("button", name="اشرح النتيجة").click()
            page.get_by_role("button", name="أرسل", exact=True).click()
            page.locator("mark").wait_for()
            assert page.locator("mark").all_inner_texts() == ["٩٫٩٩"]
            swapped = page.get_by_role("alert").filter(has_text="هذا لا يوافق نتائجك")
            assert swapped.count() == 2, "the average of the women was given to the men, in the draft and in the explanation"
            assert "«أنثى»" in swapped.first.inner_text()
            page.locator("section[aria-label='مساعد الذكاء الاصطناعي']").screenshot(path=SHOTS / "4-draft.png")

            # Saving exists only in the desktop app, so stand in for its save window.
            word = work / "result.docx"
            page.evaluate(
                """([url, dest]) => { window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
                    if (command === 'plugin:dialog|save') return dest;
                    const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
                    const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data;
                } } }""",
                [f"http://127.0.0.1:{BRIDGE}", str(word)],
            )
            include = page.get_by_label("أضف هذه الفقرة")
            for wanted in (True, False):
                include.set_checked(wanted)
                word.unlink(missing_ok=True)
                page.get_by_role("button", name="احفظ في Word").click()
                for _ in range(50):
                    if word.exists():
                        break
                    page.wait_for_timeout(100)
                page.wait_for_timeout(300)
                text = zipfile.ZipFile(word).read("word/document.xml").decode()
                assert ("٩٫٩٩" in text) == wanted, f"draft in Word although ticked={wanted}"
                assert ("مسودة كُتبت بالذكاء الاصطناعي" in text) == wanted, "the file says that an assistant wrote it"

            sent = json.dumps(seen, ensure_ascii=False)
            assert len(seen) == 3
            assert "ROWMARKER" not in sent and "secret-file" not in sent
            assert not errors, errors
            page.locator("[data-language-switch]").click()
            shell.analyses(page)
            page.get_by_role("heading", name="Proposed analyses").wait_for()
        print("AI assistant: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
