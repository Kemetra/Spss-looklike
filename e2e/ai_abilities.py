#!/usr/bin/env python3
"""What the assistant can do beyond one result: a plan for hypotheses, answers from the results, the check of the chapter,
the examiner, topics of written answers, and the same app from inside Claude through its real extension.

Needs R, Node, Playwright for Python, and a debug build of preview_bridge. The model is a pretend one on this computer.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14541, 14542
HYPOTHESES = ["توجد فروق في الرضا بين الذكور والإناث", "توجد علاقة بين سهولة الاستخدام والرضا", "يتأثر الرضا بالدخل"]
seen = []


def said(properties, content):
    """The reply of the pretend model, by the shape that the app asks for."""
    if "steps" in properties:
        return {"steps": [
            {"hypothesis": 1, "analysis": "compare_groups", "outcome": "V19", "group": "V1", "variables": [], "aim": "تقارن متوسط الرضا بين مجموعتين."},
            {"hypothesis": 2, "analysis": "correlation", "outcome": "", "group": "", "variables": ["V17", "V19"], "aim": "تصف العلاقة بين متوسطين."},
            {"hypothesis": 3, "analysis": "correlation", "outcome": "", "group": "", "variables": ["V77", "V19"], "aim": "لا يوجد عمود للدخل."},
        ], "note": "لا يوجد في الملف عمود للدخل."}
    if "sentences" in properties:
        return {"sentences": [{"text": "النتيجة الأولى تقارن بين مجموعتين، والرقم 98.76 ليس فيها.", "results": [1]}, {"text": "لا تكفي النتائج للحكم على الدخل.", "results": []}]}
    if "findings" in properties:
        return {"findings": [
            {"at": 2, "exact": "وهذا يثبت أن النوع يسبب الرضا", "kind": "cause", "fault": "المقارنة لا تكشف عن السبب.", "rewrite": "وهذا يشير إلى اختلاف الرضا بين المجموعتين."},
            {"at": 1, "exact": "كلام ليس في النص", "kind": "proof", "fault": "x", "rewrite": "x"},
        ]}
    if "comment" in properties:
        turns = json.loads(content)["turns"]
        return {"comment": "ذكرت الشرط، ولم تذكر الدليل.", "missing": ["قيمة حجم الأثر"], "next": "" if len(turns) > 1 else "وما دليلك من نتائجك؟"}
    answers = json.loads(content)["answers"]
    return {"topics": [{"name": "المواصلات", "numbers": [a["number"] for a in answers if "مواصلات" in a["text"]]}, {"name": "الوقت", "numbers": [a["number"] for a in answers if "وقت" in a["text"]]}]}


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
        if "messages" not in body:
            return self.reply({})
        seen.append(body)
        properties = body["response_format"]["json_schema"]["schema"]["properties"]
        text = json.dumps(said(properties, body["messages"][1]["content"]), ensure_ascii=False)
        self.reply({"choices": [{"finish_reason": "stop", "message": {"content": text}}]})

    def log_message(self, *_):
        pass


class Claude:
    """Starts the extension with the command of its own manifest, as the Claude app does."""

    def __init__(self, file, folder):
        zipfile.ZipFile(file).extractall(folder)
        start = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["server"]["mcp_config"]
        self.begin([start["command"], *(a.replace("${__dirname}", str(folder)) for a in start["args"])], "2025-11-25", "claude-ai")

    def begin(self, command, version, name):
        self.process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.count = 0
        self.ask("initialize", {"protocolVersion": version, "capabilities": {}, "clientInfo": {"name": name, "version": "1"}})

    def ask(self, method, params):
        self.count += 1
        self.process.stdin.write(json.dumps({"jsonrpc": "2.0", "id": self.count, "method": method, "params": params}) + "\n")
        self.process.stdin.flush()
        return json.loads(self.process.stdout.readline())["result"]

    def tool(self, page, name, **arguments):
        """The page must be able to answer while this waits, so the waiting is on another thread."""
        got = []
        t = threading.Thread(target=lambda: got.append(self.ask("tools/call", {"name": name, "arguments": arguments})))
        t.start()
        while t.is_alive():
            page.wait_for_timeout(50)
        text = got[0]["content"][0]["text"]
        return text if got[0]["isError"] else json.loads(text)


class OtherApp(Claude):
    """Starts the server with the command that the Settings show for ChatGPT and other apps, and begins as ChatGPT does."""

    def __init__(self, command):
        self.begin(command, "2025-06-18", "codex-mcp-client")


def main():
    model = HTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    written = work / "answers.csv"
    lines = ["المواصلات صعبة", "لا يكفيني الوقت", "كل شيء جيد", "المواصلات بعيدة والوقت ضيق"]
    written.write_text("النوع,لماذا؟\n" + "".join(f"{'ذكر' if i % 2 else 'أنثى'},{lines[i % 4]} {i}\n" for i in range(24)), encoding="utf-8-sig")
    extension = work / "thesis-studio.mcpb"
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    claude = None
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            send = lambda: button("أرسل").click()

            def shot(name, what):
                what.scroll_into_view_if_needed()
                what.screenshot(path=SHOTS / f"ai-{name}.png")

            def wide(where):
                assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth"), f"{where} is wider than its page"

            page.evaluate(
                """() => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: PORT }))""".replace("PORT", str(model.server_port))
            )
            page.reload()

            # 1. A plan for hypotheses: written down before the first result, and each result under its own hypothesis.
            shell.go(page, shell.ANALYSIS)
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            page.get_by_label("عندي فرضيات").check()
            page.locator("#as-request").fill("\n".join(HYPOTHESES))
            button("متابعة").click()
            send()
            plan = page.locator(".as-plan")
            plan.get_by_text("لا يوجد في الملف عمود للدخل.").wait_for()
            expect(plan.get_by_text("لم يُقترح تحليل لما يلي:")).to_be_visible()
            approve = plan.get_by_role("button", name=re.compile("^موافق، شغّلها"))
            expect(approve).to_be_disabled()
            plan.locator("input[name^=as-paired]").first.check()
            for role in plan.locator("[role=group] fieldset, [role=group] .da-field").all():
                if role.locator("input[type=radio]").count():
                    role.locator("input[type=radio]").first.check()
            shot("1-plan", plan)
            wide("the plan")
            expect(approve).to_be_enabled()
            approve.click()
            plan.get_by_text("انتهت الخطة").wait_for(timeout=60000)
            shot("2-done", plan)
            plan.get_by_role("button", name="اعرض النتيجة").first.click()
            order = page.locator(".sidepanel .outline-item:not(.out-table)").all_inner_texts()
            assert "خطة التحليل" in order[0] and len(order) == 3, order
            page.locator(".sidepanel .outline-item:not(.out-table)").first.click()
            for line in ("قرارات اتُّخذت مع هذه الخطة، قبل تشغيل تحليلاتها:", "من يُحسب:", "الإجابات الفارغة:", "مستوى الدلالة:", "حسب عدد الفرضيات"):
                expect(page.get_by_text(line).first).to_be_attached()
            shot("2b-record", page.get_by_text("قرارات اتُّخذت مع هذه الخطة، قبل تشغيل تحليلاتها:").first)

            # 2. The chapter has the hypotheses with their results, and is checked for claims that are too large.
            shell.thesis(page, "اكتب فصل النتائج")
            for n in range(3):
                expect(page.locator("article").nth(n)).to_contain_text(HYPOTHESES[n])
            review = shell.part(page, "راجعه قبل المشرف")
            review.get_by_label("نص من Word").check()
            review.get_by_role("textbox").fill("اختلف المتوسطان.\nوهذا يثبت أن النوع يسبب الرضا عند الجميع.")
            button("راجع النص", review).click()
            send()
            review.get_by_text("يتكلم عن سبب").wait_for()
            expect(review.get_by_text("ملاحظات استُبعدت")).to_be_visible()
            shot("3-review", review)
            wide("the chapter")

            # 3. A question to the saved results: each sentence leads to its result, and a strange number is marked.
            shell.thesis(page, "اسأل نتائجي")
            page.get_by_label("سؤالك").fill("ما الذي وجدته؟")
            button("متابعة").click()
            send()
            answer = page.locator("article")
            expect(answer.locator("mark")).to_have_text("98.76")
            expect(answer.get_by_text("لم تُذكر نتيجة لهذه الجملة")).to_be_visible()
            shot("4-ask", answer)
            wide("the answers")
            answer.locator(".as-sources button").first.click()
            page.locator(".out-title").wait_for()
            shell.thesis(page, "اسأل نتائجي")
            expect(answer).to_be_visible()

            # 4. The examiner reads the answer and asks again.
            shell.thesis(page, "استعد للمناقشة")
            page.get_by_role("button", name=re.compile("لماذا استخدمت طريقة ولش")).click()
            card = page.locator("article")
            talk = card.locator("section[aria-label='المناقش يرد عليك']")
            expect(button("اعرض إجابتي على المناقش", talk)).to_be_disabled()
            card.get_by_label("إجابتك").first.fill("لأنها لا تفترض تساوي التباين.")
            button("اعرض إجابتي على المناقش", talk).click()
            send()
            talk.get_by_text("وما دليلك من نتائجك؟").wait_for()
            shot("5-examiner", talk)
            talk.get_by_label("إجابتك عنه").fill("قيمة ليفين.")
            button("رد على المناقش", talk).click()
            send()
            talk.get_by_text("ليس عند المناقش أسئلة أخرى").wait_for()

            # 5. The same app from inside Claude. The switch is off at first, and the person approves.
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(extension)])
            shell.go(page, "settings")
            way = page.locator("section[aria-label='البرنامج داخل مساعدك (اختياري)']")
            switch = way.get_by_label("اسمح لمساعدك باستخدام هذا البرنامج وهو مفتوح")
            expect(switch).not_to_be_checked()
            assert not (work / "claude-link.json").exists()
            switch.check()
            way.get_by_text("يستطيع مساعدك الوصول").wait_for()
            button("احفظ ملف الإضافة", way).click()
            way.get_by_text("تم الحفظ: ").wait_for()
            claude = Claude(extension, work / "claude")
            columns = claude.tool(page, "list_columns")["columns"]
            assert columns[18]["name"] == "متوسط الرضا", columns
            known = claude.tool(page, "list_analyses")
            assert "correlation" in [a["id"] for a in known["analyses"]]
            assert "pls" in [a["id"] for a in known["opened_by_the_person"]["analyses"]], "what only the person can open is not missing"
            results = claude.tool(page, "list_results")["results"]
            assert len(results) == 2 and claude.tool(page, "read_result", result=results[0]["id"])["tables"]
            refused = claude.tool(page, "propose_analyses", request="x", steps=[{"analysis": "correlation", "variables": ["V1", "V19"], "reason": "x"}])
            assert "do not fit" in refused, refused
            again = {"request": "صف العمر والرضا، ثم قارن المتوسطات معًا، ثم استخدم الانحدار المئيني واختبار دنكن", "steps": [
                {"analysis": "descriptives", "variables": ["V2", "V19"], "reason": "وصف العينة أولًا."},
                {"analysis": "manova", "group": "V1", "variables": ["V17", "V18", "V19"], "reason": "تقارن المتوسطات معًا."},
            ]}
            proposal = claude.tool(page, "propose_analyses", **again)
            lacks = proposal["named_and_not_in_the_proposal"]
            assert len(lacks) == 2 and all(m["name"] and m["why"] for m in lacks), proposal
            assert claude.tool(page, "check_proposal", proposal=proposal["proposal"])["state"] == "waiting for approval"
            assert claude.tool(page, "propose_analyses", **again)["proposal"] == proposal["proposal"], "the same call again makes nothing new"
            assert isinstance(claude.tool(page, "propose_analyses", request="x", steps=again["steps"][:1]), str), "a second list while the first one waits"
            shot("6-claude", way)
            button("اعرضها").click()
            plan.get_by_text("اقتراح من برنامج يسمي نفسه").wait_for()
            for role in plan.locator("[role=group] input[type=radio]").all()[:1]:
                role.check()
            # Two methods that the app lacks. Only one of them has an analysis for the same question.
            lacking = plan.get_by_role("note", name="طرق ذُكرت بالاسم")
            expect(lacking.get_by_role("listitem")).to_have_count(2)
            expect(lacking.get_by_role("button")).to_have_count(1)
            shot("7-claude-plan", plan)
            wide("the plan with methods that the app lacks")
            approve.click()
            plan.get_by_text("انتهت الخطة").wait_for(timeout=60000)
            done = claude.tool(page, "check_proposal", proposal=proposal["proposal"])
            assert done["state"] == "finished" and len(done["steps"]) == 2 and all(s["numbers"]["tables"] for s in done["steps"]), done
            shell.go(page, "settings")
            expect(way.get_by_text("هل وافقت أم لا").first).to_be_visible()
            switch.uncheck()
            page.wait_for_timeout(500)
            assert "not reachable" in claude.tool(page, "list_columns")

            # 6. Topics for written answers.
            page.reload()  # Without the window that stands in for the desktop app, the place of a file is typed.
            shell.forget(page)
            page.get_by_label("مكان الملف").fill(str(written))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            panel = page.locator(".qn-join", has_text="اقرأ الإجابات المكتوبة")
            shell.side(page, "جهّز الاستبيان")
            panel.locator("summary").first.click()
            panel.get_by_label("السؤال الذي ستقرأ إجاباته").select_option("V2")
            topics = panel.locator("section[aria-label='اقترح موضوعات']")
            button("اقترح موضوعات", topics).click()
            send()
            topics.get_by_role("textbox").first.wait_for()
            shot("8-topics", topics)
            expect(panel.get_by_text(re.compile("المقروء: 0"))).to_be_visible()
            topics.get_by_role("button", name=re.compile("^أوافق")).first.click()
            expect(panel.get_by_text(re.compile("المقروء: 12"))).to_be_visible()

            # What people wrote themselves went out only in the request for topics.
            for body in seen[:-1]:
                assert "المواصلات صعبة" not in json.dumps(body, ensure_ascii=False)
            assert len(seen) == 6, len(seen)
            assert not errors, errors
            browser.close()
        print("AI abilities: all checks passed. Screenshots:", SHOTS)
    finally:
        if claude:
            claude.process.terminate()
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
