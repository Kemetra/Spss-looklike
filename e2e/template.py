#!/usr/bin/env python3
"""A template of a thesis: what goes into the file, that nothing about people, results or places does, and a new thesis from it.

With the same answers under other names every number is the same to the last digit. With a longer scale and a question that is missing, the person
sees both before anything is calculated. Closing it, or staying in the open thesis, leaves everything as it was.
With "every_kind" the thesis holds every ready example of the app and what can be asked about a result.

Needs R, Node and Playwright for Python, and a debug build of preview_bridge. The answers are the made-up ones of the app. SHOTS=folder keeps the pictures.
"""
import csv
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from repeat import ask_everything
from two_languages import WINDOW

BRIDGE, UI = 15811, 15812
SAMPLE = ROOT / "src-tauri/resources/sample/questionnaire_ar.csv"
SEX, FIRST_ITEM, MINE = "النوع", "سهولة 1: المنصة سهلة الاستخدام", "كلام خاص لا يخرج"


def table(path, change):
    """The made-up answers with the columns the other way round, after `change` had each row."""
    with SAMPLE.open(encoding="utf-8-sig") as f:
        rows = [change(row) for row in csv.DictReader(f)]
    with path.open("w", encoding="utf-8", newline="") as f:
        out = csv.DictWriter(f, list(rows[0])[::-1])
        out.writeheader()
        out.writerows(rows)


def main():
    kinds = sys.argv[1:] == ["every_kind"]
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    saved, same, longer = work / "منصة.tstemplate", work / "العام القادم.csv", work / "مقياس آخر.csv"
    called = {SEX: "الجنس", FIRST_ITEM: "سهولة 1: المنصه سهلة الاستخدام"}
    table(same, lambda row: {called.get(name, name): value for name, value in row.items()})
    # Seven answers instead of five, and a question about liking that nobody was asked.
    item = lambda name: re.match(r"(سهولة|تفاعل|رضا) \d", name)
    table(longer, lambda row: {name: str(min(7, int(value) + (i % 3))) if item(name) and value.isdigit() else value for i, (name, value) in enumerate(row.items()) if not name.startswith("رضا 2")})
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1366, "height": 860}, device_scale_factor=2 if os.environ.get("SHOTS") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(30000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            start = page.locator("section[aria-label='ابدأ من قالب']")
            panel = page.locator("section[aria-label='تحليلات القالب']")
            go = button("ابدأ رسالة جديدة بهذه", start)

            def thesis():
                """The thesis as the app keeps it."""
                page.wait_for_timeout(1500)
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(request))["data"]

            def numbers(draft):
                """What each analysis found: its kind and every cell."""
                return [(i["result"]["analysis"], i["result"]["rowsUsed"], [(t["id"], [r["cells"] for r in t["rows"]]) for t in i["result"]["tables"]]) for i in draft["items"] if i["kind"] == "analysis"]

            def begin(data):
                pick(open=saved)
                shell.file_menu(page, "from-template")
                start.wait_for()
                pick(open=data)
                button("اختر البيانات", start).click()
                go.wait_for()

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)

            if kinds:
                total = ask_everything(page, button)
                shell.go(page, "outputs")
                expect(page.locator(".sidepanel .outline-item:not(.out-table)")).to_have_count(total, timeout=60000)
                found = numbers(thesis())
                pick(save=saved)
                shell.file_menu(page, "template")
                save = page.locator("section[aria-label='احفظها كقالب']")
                button("اختر المكان واحفظ", save).click()
                expect(save).to_contain_text("منصة.tstemplate")
                shot("6-every-kind")
                steps = [s["title"]["ar"] for s in json.loads(saved.read_text(encoding="utf-8"))["steps"]]
                assert len(steps) == total, (len(steps), total, save.locator(".callout-warn").all_inner_texts())
                begin(same)
                start.get_by_label(f"الاسم في هذا الملف: {SEX}").select_option(called[SEX])
                start.get_by_label("هذه الأسماء صحيحة").check()
                go.click()
                button("أكمل دون حفظ").click()
                expect(panel.get_by_text("انتهى الحساب").or_(panel.get_by_text("توقف عند"))).to_be_visible(timeout=300000)
                shot("7-every-kind")
                again = numbers(thesis())
                other = [steps[i] for i, (a, b) in enumerate(zip(found, again)) if a != b]
                assert len(again) == len(found) == total and not other, (len(again), len(found), total, other, panel.inner_text())
                assert not errors, errors
                return print(f"A template of {total} kinds of results gives the same numbers in other data. All checks passed.")

            # 1. A thesis with ten results, three hypotheses and words that are the person's own.
            shell.go(page, "map")
            button("شاهدها بمثال جاهز").click()
            button("ارسم الخريطة").click()
            page.locator(".tm-map").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            expect(page.locator(".tm-results button")).to_have_count(5, timeout=180000)
            shell.go(page, "outputs")
            shell.result_menu(page, "note")
            page.locator("textarea").last.fill(MINE)
            page.locator("#out-title").fill(MINE)
            page.locator("#out-title").blur()
            first = thesis()
            assert MINE in json.dumps(first, ensure_ascii=False)
            found = numbers(first)
            assert len(found) == 10, len(found)

            # 2. The page says what goes into the file and what stays out, and the file holds just that.
            pick(save=saved)
            shell.file_menu(page, "template")
            save = page.locator("section[aria-label='احفظها كقالب']")
            expect(save).to_contain_text("10 تحليلات مع الاختيارات")
            expect(save).to_contain_text("إجابات الأشخاص، والنتائج والأرقام")
            for part in save.locator(".disclosure-btn").all():
                part.click()
            shot("1-what-goes-in")
            assert not saved.exists()
            button("اختر المكان واحفظ", save).click()
            expect(save).to_contain_text("منصة.tstemplate")
            text = saved.read_text(encoding="utf-8")
            template = json.loads(text)
            assert template["format"] == "thesis-studio-template" and len(template["steps"]) == 10
            assert "ليس فيه إجابات أشخاص" in template["about"]["ar"]
            sha = {i["result"]["fileSha256"] for i in first["items"] if i["kind"] == "analysis"}
            for private in [MINE, str(work), "rowsUsed", "tables", "cells", "sha256", "fileName", "savedAt", *sha]:
                assert private not in text, private
            button("إغلاق", save).click()

            # 3. Other names in the new file: a near one is proposed, another one is chosen, and nothing goes on without a yes.
            begin(same)
            expect(go).to_be_disabled()
            near = start.get_by_label(f"الاسم في هذا الملف: {FIRST_ITEM}")
            expect(near).to_have_value(called[FIRST_ITEM])
            expect(start.locator(".callout-warn", has_text="لا يمكن حسابها")).to_contain_text(SEX)
            start.get_by_label(f"الاسم في هذا الملف: {SEX}").select_option(called[SEX])
            expect(start.locator(".callout-warn", has_text="لا يمكن حسابها")).to_have_count(0)
            expect(go).to_be_disabled()
            start.get_by_label("هذه الأسماء صحيحة").check()
            expect(go).to_be_enabled()
            shot("2-other-names")

            # Closing it, or staying in the open thesis, changes nothing.
            button("إغلاق", start).click()
            assert thesis() == first
            begin(same)
            start.get_by_label(f"الاسم في هذا الملف: {SEX}").select_option(called[SEX])
            start.get_by_label("هذه الأسماء صحيحة").check()
            go.click()
            ask = page.get_by_role("dialog").or_(page.get_by_role("alertdialog"))
            ask.wait_for()
            page.keyboard.press("Escape")
            expect(ask).to_have_count(0)
            assert thesis() == first
            go.click()
            button("أكمل دون حفظ", ask).click()

            # 4. The same answers give the same numbers, and the hypotheses wait with the result that belongs to each.
            expect(panel).to_contain_text("انتهى الحساب، وفي القائمة: 10 نتائج.", timeout=180000)
            shot("3-calculated")
            second = thesis()
            again = numbers(second)
            assert [a[0] for a in again] == [a[0] for a in found], again
            for a, b in zip(found, again):
                assert a == b, a[0]
            assert MINE not in json.dumps(second, ensure_ascii=False)
            texts = lambda draft: [(h["text"], h["kind"], len(h["results"])) for h in draft["chapter"]["hypotheses"]]
            assert texts(second) == texts(first), texts(second)
            ids = {i["id"] for i in second["items"]}
            assert all(r["itemId"] in ids for h in second["chapter"]["hypotheses"] for r in h["results"])
            assert [a["name"] for a in second["shelf"]["all"][0]["work"]["preparation"]["axes"]] == [a["name"] for a in template["preparation"]["axes"]]
            button("إغلاق", panel).click()
            expect(page.locator(".old-mark")).to_have_count(0)

            # 5. A longer scale and a missing question: the axis is not taken over silently, and its analyses say what they miss.
            begin(longer)
            expect(start).to_contain_text("ليس في ملفك: «رضا 2")
            expect(start).to_contain_text("الإجابات في ملفك من 1 إلى 7")
            lost = start.locator(".callout-warn", has_text="لا يمكن حسابها")
            expect(lost).to_be_visible()
            before = lost.locator("li").count()
            shot("4-another-scale")
            go.click()
            expect(start.get_by_role("alert")).to_contain_text("خارج الأرقام التي كتبتها")
            assert numbers(thesis()) == again
            for end in start.get_by_label(re.compile("^إلى: ")).all():
                end.fill("7")
            expect(start).not_to_contain_text("الإجابات في ملفك من")
            go.click()
            button("أكمل دون حفظ", ask).click()
            expect(panel).to_contain_text("انتهى الحساب", timeout=180000)
            third = thesis()
            assert len(numbers(third)) == 10 - before and before > 0, (len(numbers(third)), before)
            assert texts(third) != texts(first) and [t[:2] for t in texts(third)] == [t[:2] for t in texts(first)]
            shell.thesis(page, "فصل النتائج")
            shot("5-the-chapter")
            assert not errors, errors
        print(f"A template: 10 analyses with the same numbers in other data, {before} left out where a question is missing. All checks passed. Screenshots:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
