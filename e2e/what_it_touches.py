#!/usr/bin/env python3
"""A study with 15 results, and one axis that is put together in another way: the app says before and after which results this reaches,
one press calculates only these, all others keep their numbers, and a calculation that fails or is stopped leaves the earlier result in place.
A model that calls the axis something else is reached too, one with questions of its own is named as not known, and one without the axis has no mark.

Needs R, Node and Playwright for Python, and a debug build of preview_bridge. The answers are the made-up ones of the app. SHOW=folder keeps the pictures.
"""
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

BRIDGE, UI = 14937, 14938
AXIS, ITEM = "سهولة الاستخدام", "سهولة 5: تعمل جيدًا على هاتفي"
LIKING, SEX, AGE = "الرضا عن المنصة", "النوع", "العمر"


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            page = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_page(viewport={"width": 1366, "height": 840}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            page.set_default_timeout(30000)
            errors, asked, fail = [], [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            notice = page.locator(".data-notice")

            def pass_on(route):
                """Counts the calculations. `fail` holds the numbers of those that do not come to an end."""
                if '"run_data_analysis"' in (route.request.post_data or ""):
                    asked.append(json.loads(route.request.post_data)["args"]["request"]["analysis"])
                    if len(asked) in fail:
                        return route.fulfill(json={"ok": False, "error": "data_error|too_few_rows|"}, headers={"Access-Control-Allow-Origin": "*"})
                route.continue_()

            def results():
                """The kept results by their id, as they stand in the thesis."""
                page.wait_for_timeout(1500)  # the thesis is kept by now
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                items = json.load(urllib.request.urlopen(request))["data"]["items"]
                return {i["id"]: i["result"] for i in items if i["kind"] == "analysis"}

            def run():
                before = len(asked)
                button("شغّل التحليل").click()
                expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=90000)
                assert len(asked) == before + 1, asked

            def compare(outcome, group):
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option(label=outcome)
                page.locator("#da-group").select_option(label=group)
                page.locator("input[name=da-paired]").first.check()
                run()

            def describe(name):
                shell.pick(page, "descriptives")
                clear = button("مسح", page.locator(".an-form"))
                if clear.is_enabled():
                    clear.click()  # the form remembers the last choice
                page.get_by_label(name, exact=True).check()
                for amount in page.locator(".an-form").get_by_role("radio", name="مقدار أو درجة").all():
                    amount.press("Space")  # numbers are amounts here, no codes
                run()

            page.route("**/rpc", pass_on)
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)

            # 1. The ready example of the map gives 10 results, and the person adds 5: one of them rests on the axis.
            shell.go(page, "map")
            button("شاهدها بمثال جاهز").click()
            button("ارسم الخريطة").click()
            page.locator(".tm-map").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            expect(page.locator(".tm-results button")).to_have_count(5, timeout=180000)
            compare(AXIS, SEX)
            compare(LIKING, SEX)
            describe(AGE)
            describe(ITEM)
            describe("المستوى الدراسي")
            first = results()
            assert len(first) == len(asked) == 15, (len(first), asked)

            # 2. Before a decision the page says what it reaches: one result uses the age, and a person who is left out counts for all.
            shell.go(page, "data")
            code = page.locator("li", has_text="القيمة").filter(has_text=AGE)
            expect(code).to_contain_text("يصل إليها هذا التغيير: 1 من 15")
            out = page.get_by_role("group", name="اترك أشخاصًا خارج التحليل")
            out.get_by_label("أو هذه الصفوف من الملف").fill("7")
            expect(out).to_contain_text("يصل إليها هذا التغيير: 15 من 15")
            out.get_by_label("أو هذه الصفوف من الملف").fill("")

            # 3. An axis: another name reaches nothing, one item less reaches the 6 results that rest on it, and nothing is called old before it is saved.
            page.get_by_role("tab", name="جهّز الاستبيان").click()
            axes = page.locator("section[aria-label='2. كوّن المحاور']")
            axes.locator("li", has_text=AXIS).get_by_role("button", name="عدّل").click()
            expect(axes).to_contain_text("لا يصل هذا التغيير إلى أي نتيجة محفوظة")
            axes.locator("input[type=checkbox]").and_(axes.get_by_label(ITEM)).first.uncheck()
            expect(axes).to_contain_text("يصل إليها هذا التغيير: 6 من 15")
            expect(notice).to_have_count(0)
            shot("1-before")
            button("احفظ المحور", axes).click()
            expect(notice).to_contain_text("6 من 15. والباقي كما هو.")
            expect(notice).to_contain_text(AXIS)
            expect(notice).to_contain_text("الفرضيات التي تعتمد عليها")
            expect(notice).to_be_in_viewport()
            shot("2-after")
            # The app looks which way the items of a changed axis go. That is no result.
            assert asked[15:] in ([], ["reliability"]), asked[15:]
            del asked[15:]
            assert results() == first, "nothing is calculated by itself"

            # 4. One press calculates these alone. The third one fails: the two before it are done, and its own earlier numbers stay.
            fail.append(len(asked) + 3)
            notice.get_by_role("button", name="أعد حساب هذه وحدها (6)").click()
            panel = page.locator("section[aria-label='أعد حساب النتائج القديمة']")
            expect(panel).to_contain_text("توقف عند", timeout=90000)
            shot("3-failed")
            other = lambda now: {i for i in first if now[i] != first[i]}
            assert len(other(results())) == 2 and len(asked) == 18, asked

            # 5. Tried again and stopped by the person: what is done stays, and the one that was running waits with the rest.
            button("حاول مرة أخرى", panel).click()
            button("أوقف", panel).click()
            expect(panel).to_contain_text("توقف التكرار", timeout=90000)
            stopped = other(results())
            assert 2 <= len(stopped) < 6, stopped
            expect(page.locator(".old-mark")).to_have_count(6 - len(stopped))
            button("أكمل", panel).click()
            expect(panel).to_contain_text("انتهى حساب", timeout=90000)
            expect(page.locator(".old-mark")).to_have_count(0)
            button("إغلاق", panel).click()
            expect(notice).to_have_count(0)
            shot("4-done")

            # 6. Six results have other numbers, the other nine are the same to the last digit, and nine calculations were saved. The one that was stopped is asked for once more.
            last = results()
            assert len(other(last)) == 6, other(last)
            assert len(asked) in (15 + 6 + 1, 15 + 6 + 2), asked
            kinds = sorted(first[i]["analysis"] for i in other(last))
            assert kinds == sorted(["item_table", "descriptives", "reliability", "correlation", "regression", "compare_groups"]), kinds

            # 7. Three models: the axis under another name, some of its questions in a list of the person's own, and one without it.
            shell.pick(page, "sem")
            button("استخدم المحاور التي جهّزتها (3)").click()
            boxes = page.locator(".da-construct .row-wrap > input.input:not([type=number])")
            names = boxes.evaluate_all("all => all.map((i) => i.value)")
            assert AXIS in names, names
            at = names.index(AXIS)

            def call(name):
                boxes.nth(at).fill(name)
                boxes.nth(at).press("Enter")

            def model():
                run()
                return next(i for i in results() if i not in known and not known.add(i))

            known = set(results())
            call("راحة الطالب")
            renamed = model()
            items = page.locator(".da-construct").nth(at)
            items.locator("summary").first.click()
            items.locator(".da-columns input:checked").last.uncheck()
            call("راحة خاصة")
            own = model()
            page.locator(".da-construct").nth(at).get_by_role("button", name="احذف «راحة خاصة»").click()
            control = model()
            before = results()

            shell.go(page, "data")
            page.get_by_role("tab", name="جهّز الاستبيان").click()
            axes.locator("li", has_text=AXIS).get_by_role("button", name="عدّل").click()
            axes.locator(".da-columns input:checked, input[type=checkbox]:checked").first.uncheck()
            expect(axes).to_contain_text("يصل إليها هذا التغيير: 7 من 18")
            expect(axes).to_contain_text("هل يخصها هذا التغيير: 1.")
            button("احفظ المحور", axes).click()
            expect(notice).to_contain_text("7 من 18. والباقي كما هو.")
            expect(notice).to_contain_text("فلا يعرف البرنامج هل يخصها التغيير: 1.")
            shot("5-renamed-after")
            shell.go(page, "outputs")
            expect(page.locator(".old-mark")).to_have_count(7)
            expect(page.locator(".unsure-mark")).to_have_count(1)
            entries = page.locator("li, tr, button").filter(has=page.locator(".unsure-mark"))
            entries.last.click()
            said = page.locator(".old-numbers")
            expect(said).to_contain_text("راحة خاصة")
            expect(said).to_contain_text("لا يعرف البرنامج هل يخصه هذا التغيير")
            shot("6-not-known")
            del asked[:]
            button("أبقِ أسئلته وأعد حسابه", said).click()
            expect(panel).to_contain_text("انتهى حساب", timeout=90000)
            button("إغلاق", panel).click()
            expect(page.locator(".unsure-mark")).to_have_count(0)
            assert asked == ["sem"], asked
            numbers = lambda r: [[row["cells"] for row in t["rows"]] for t in r["tables"]]
            assert numbers(results()[own]) == numbers(before[own]), "its own questions give the same numbers"
            notice.get_by_role("button", name="أعد حساب هذه وحدها (7)").click()
            expect(panel).to_contain_text("انتهى حساب", timeout=120000)
            expect(page.locator(".old-mark")).to_have_count(0)
            after = results()
            assert numbers(after[renamed]) != numbers(before[renamed]) and after[control] == before[control]
            assert not errors, errors
        print("What a change touches: 6 of 15 results calculated again, 9 left alone; a renamed model reached, one of its own named as not known. All checks passed. Screenshots:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
