#!/usr/bin/env python3
"""Three analyses done by hand on the page, and the same three proposed by a pretend Claude and a pretend ChatGPT: the same tables, only after a yes,
nothing twice when a call is repeated, and a stop that is told as a stop.

Needs R, Node, Playwright for Python, and a debug build of preview_bridge. Not for Windows: a small program stands before R and waits.
No AI service is used: the script speaks to the real server as the two apps do.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from ai_abilities import Claude, OtherApp
from data_analysis import DESKTOP, ROOT, wait
from stop_analysis import slow_r

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15961, 15962
STEPS = [
    {"analysis": "descriptives", "variables": ["V2", "V19"], "reason": "Describe the sample first."},
    {"analysis": "compare_groups", "outcome": "V19", "group": "V1", "reason": "Compare the two groups."},
    {"analysis": "regression", "outcome": "V19", "variables": ["V17", "V18"], "reason": "See what goes with satisfaction."},
]


def main():
    work = Path(tempfile.mkdtemp())
    slow, _ = slow_r(work)
    extension = work / "thesis-studio.mcpb"
    env = {**os.environ, "PATH": f"{work / 'bin'}:{os.environ['PATH']}", "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    claude = other = None
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            page.set_default_timeout(20000)
            shell.reads_tables(page)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            count = lambda: len(claude.tool(page, "list_results")["results"])

            # 1. By hand.
            shell.go(page, shell.ANALYSIS)
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            for step in STEPS:
                shell.pick(page, step["analysis"])
                for box, column in (("outcome", step.get("outcome")), ("group", step.get("group"))):
                    if column:
                        page.locator(f"#da-{box}").select_option(column)
                names = page.locator(".da-columns bdi").all_inner_texts() if "variables" in step else []
                for name in {"V2": "العمر", "V17": "متوسط السهولة", "V18": "متوسط التفاعل", "V19": "متوسط الرضا"}.items():
                    if name[0] in step.get("variables", []):
                        page.locator(".da-columns input").nth(names.index(name[1])).check()
                roles(page)
                button("شغّل التحليل").click()
                expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            # 2. The pretend Claude proposes the same. Nothing runs before a yes, and a repeated call changes nothing.
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(extension)])
            shell.go(page, "settings")
            way = page.locator("section[aria-label='البرنامج داخل مساعدك (اختياري)']")
            way.get_by_label("اسمح لمساعدك باستخدام هذا البرنامج وهو مفتوح").check()
            way.get_by_text("يستطيع مساعدك الوصول").wait_for()
            button("احفظ ملف الإضافة", way).click()
            way.get_by_text("تم الحفظ: ").wait_for()
            claude = Claude(extension, work / "claude")
            by_hand = [r["id"] for r in claude.tool(page, "list_results")["results"]]
            assert len(by_hand) == 3, by_hand
            sent = {"request": "Describe, compare and relate", "steps": STEPS}
            first = claude.tool(page, "propose_analyses", **sent)
            again = claude.tool(page, "propose_analyses", **sent)
            assert again["proposal"] == first["proposal"] and again["state"] == "waiting for approval", (first, again)
            assert "already waits" in claude.tool(page, "propose_analyses", request="Another", steps=STEPS[:1])
            page.wait_for_timeout(1500)
            assert count() == 3, "something ran before the person said yes"
            # An analysis is still open. The notice is there too, and leads past it to the proposal.
            shell.go(page, shell.ANALYSIS)
            page.locator(".an-back").wait_for()
            button("اعرضها").click()
            plan = page.locator(".as-plan")
            plan.get_by_text("اقتراح من برنامج يسمي نفسه").wait_for()
            roles(plan)
            approve = plan.get_by_role("button", name=re.compile("^موافق، شغّلها"))
            page.screenshot(path=SHOTS / "claude-1-proposal.png")
            approve.click()
            plan.get_by_text("انتهت الخطة").wait_for(timeout=60000)
            done = claude.tool(page, "check_proposal", proposal=first["proposal"])
            assert done["state"] == "finished", done
            for mine, step in zip(by_hand, done["steps"], strict=True):
                shown = claude.tool(page, "read_result", result=mine)
                assert step["result"] != mine and shown["tables"] and shown["tables"] == step["numbers"]["tables"], (shown, step)
            assert count() == 6

            # The page shows the same six tables, each pair alike.
            shell.go(page, shell.OUTPUT)
            tables = []
            titles = entries.all_inner_texts()
            for i, title in enumerate(titles):
                if "خطة التحليل" in title:
                    continue
                entries.nth(i).click()
                page.locator(".out-title").wait_for()
                page.locator(".work-area .report-table").first.wait_for()
                tables.append(page.locator(".work-area .report-table").all_inner_texts())
            assert len(tables) == 6 and tables[:3] == tables[3:], titles

            # 3. Another assistant app, with the command that the Settings show, gets the same.
            shell.go(page, "settings")
            way.get_by_text("برنامج ChatGPT على هذا الجهاز").click()
            command = way.locator(".claude-start code").all_inner_texts()
            assert len(command) == 3 and command[0] == "node", command
            page.screenshot(path=SHOTS / "claude-3-other-app.png", full_page=True)
            other = OtherApp(command)
            for name in ("list_columns", "list_analyses", "list_results"):
                assert other.tool(page, name) == claude.tool(page, name), name
            theirs = other.tool(page, "propose_analyses", request="The same again", steps=STEPS)["proposal"]
            page.wait_for_timeout(1000)
            assert count() == 6, "something ran before the person said yes"
            shell.go(page, shell.ANALYSIS)
            plan.get_by_text("codex-mcp-client").wait_for()
            page.screenshot(path=SHOTS / "claude-4-other-proposal.png")
            roles(plan)
            approve.click()
            plan.get_by_text("انتهت الخطة").wait_for(timeout=60000)
            again = other.tool(page, "check_proposal", proposal=theirs)
            assert [s["numbers"]["tables"] for s in again["steps"]] == [s["numbers"]["tables"] for s in done["steps"]]
            assert count() == 9

            # 4. A stop in the middle. Claude hears that the person stopped it, and gets no numbers of what did not run.
            slow.touch()
            last = {"request": "Again, to be stopped", "steps": STEPS[:2]}
            stopped = claude.tool(page, "propose_analyses", **last)["proposal"]
            shell.go(page, "settings")
            shell.go(page, shell.ANALYSIS)
            plan.get_by_text("اقتراح من برنامج يسمي نفسه").wait_for()
            roles(plan)
            approve.click()
            button("أوقف", plan).wait_for()
            assert claude.tool(page, "check_proposal", proposal=stopped)["state"] == "running"
            assert claude.tool(page, "propose_analyses", **last)["state"] == "running", "a repeated call while it runs"
            button("أوقف", plan).click()
            button("أوقف", plan).wait_for(state="detached")
            told = claude.tool(page, "check_proposal", proposal=stopped)
            assert told["state"].startswith("stopped by the person") and not any("numbers" in s for s in told["steps"]), told
            assert count() == 9
            page.screenshot(path=SHOTS / "claude-2-stopped.png")
            slow.unlink()

            assert not errors, errors
            browser.close()
        print("The same by hand, by Claude and by another app: all checks passed. Screenshots:", SHOTS)
    finally:
        for app in (claude, other):
            if app:
                app.process.terminate()
        for s in started:
            s.terminate()


def roles(inside):
    """What only the person can say: how a column is read, and that no person was asked twice."""
    for group in inside.locator(".da-role").all():
        group.locator("input").first.check()
    for name in ("da-paired", "as-paired"):
        for radio in inside.locator(f"input[name^={name}]").all()[:1]:
            radio.check()


if __name__ == "__main__":
    sys.exit(main())
