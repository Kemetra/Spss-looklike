#!/usr/bin/env python3
"""Each analysis that a step of a plan can name since R4, chosen by hand in its form and then proposed by a pretend assistant app: the same tables.

Needs R, Node, Playwright for Python, and a debug build of preview_bridge. No AI service is used.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from ai_abilities import Claude
from data_analysis import DESKTOP, ROOT, wait
from same_by_claude import roles

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 15971, 15972
STEPS = [
    {"analysis": "blocks", "outcome": "V19", "group": "V18", "variables": ["V2", "V17"]},
    {"analysis": "partial", "outcome": "V17", "group": "V19", "variables": ["V2", "V18"]},
    {"analysis": "counts", "outcome": "V2", "variables": ["V17", "V18"]},
    {"analysis": "turning", "outcome": "V19", "group": "V2"},
    {"analysis": "many_answers", "outcome": "V5", "variables": ["V2", "V18"]},
    {"analysis": "missing_answers", "outcome": "V19", "variables": ["V2", "V17"]},
    {"analysis": "steadiness", "variables": ["V17", "V19"]},
]


def by_hand(page, step, names):
    """The same choices as a person makes them in the form."""
    kind, variables = step["analysis"], step.get("variables", [])
    lists = page.locator(".an-form .da-columns")
    tick = lambda at, key: lists.nth(at).locator("label", has=page.get_by_text(names[key], exact=True)).locator("input").check()
    shell.pick(page, kind)
    if kind == "steadiness":
        page.locator("input[name=da-task]").nth(1).check()
    if step.get("outcome") and kind != "partial":
        page.locator("#da-outcome").select_option(step["outcome"])
    if kind == "turning":
        page.locator("#da-focal").select_option(step["group"])
        return
    if kind == "partial":
        tick(0, step["outcome"])
        tick(0, step["group"])
        for key in variables:
            tick(1, key)
        return
    for key in [*variables, *([step["group"]] if kind == "blocks" else [])]:
        tick(0, key)
    if kind == "blocks":
        page.locator("label", has=page.locator("select.ask-number")).filter(has_text=names[step["group"]]).locator("select").select_option("2")


def main():
    work = Path(tempfile.mkdtemp())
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
            page = browser.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shell.go(page, shell.ANALYSIS)
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", str(extension)])
            shell.go(page, "settings")
            way = page.locator("section[aria-label='البرنامج داخل مساعدك (اختياري)']")
            way.get_by_label("اسمح لمساعدك باستخدام هذا البرنامج وهو مفتوح").check()
            way.get_by_text("يستطيع مساعدك الوصول").wait_for()
            button("احفظ ملف الإضافة", way).click()
            way.get_by_text("تم الحفظ: ").wait_for()
            claude = Claude(extension, work / "claude")
            names = {c["key"]: c["name"] for c in claude.tool(page, "list_columns")["columns"]}
            known = claude.tool(page, "list_analyses")
            offered = {a["id"] for a in known["analyses"]}
            assert {s["analysis"] for s in STEPS} <= offered and not offered & {a["id"] for a in known["opened_by_the_person"]["analyses"]}

            shell.go(page, shell.ANALYSIS)
            for step in STEPS:
                by_hand(page, step, names)
                roles(page)
                button("شغّل التحليل").click()
                expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            mine = [r["id"] for r in claude.tool(page, "list_results")["results"]]
            assert len(mine) == len(STEPS), mine

            proposal = claude.tool(page, "propose_analyses", request="The same by a plan", steps=[{**s, "reason": "To compare."} for s in STEPS])["proposal"]
            plan = page.locator(".as-plan")
            button("اعرضها").click()
            plan.wait_for()
            roles(plan)
            page.screenshot(path=SHOTS / "planned-1.png", full_page=True)
            plan.get_by_role("button", name=re.compile("^موافق، شغّلها")).click()
            plan.get_by_text("انتهت الخطة").wait_for(timeout=120000)
            done = claude.tool(page, "check_proposal", proposal=proposal)
            assert done["state"] == "finished", done
            for own, step, planned in zip(mine, STEPS, done["steps"], strict=True):
                shown = claude.tool(page, "read_result", result=own)
                assert shown["tables"] and shown["tables"] == planned["numbers"]["tables"], (step, shown, planned)
                assert shown["notes"] == planned["numbers"]["notes"], step

            assert not errors, errors
            browser.close()
        print("The same by hand and by a plan:", ", ".join(s["analysis"] for s in STEPS), "- all checks passed. Screenshots:", SHOTS)
    finally:
        if claude:
            claude.process.terminate()
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
