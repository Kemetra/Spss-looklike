#!/usr/bin/env python3
"""One whole study, from the template of last year's to the file that opens again: the names are matched, a column is looked at, a model and an analysis
for each group are run, two results become one table, an axis is made in another way, only what rests on it is calculated again, the numbers of the
written chapter are checked, and the pack of evidence gives the same numbers in a clean R. It counts what a person had to choose twice, and the
calculations that were not needed.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. All answers are made up. SHOW=folder keeps the pictures.
"""
import collections
import csv
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from pack_rehearsal import ALL, OPEN, SAVE, agree, clean_r, unpack
from two_languages import WINDOW

BRIDGE, UI = 14841, 14842
SAMPLE = ROOT / "src-tauri/resources/sample/questionnaire_ar.csv"
SEX, SEX_NOW = "النوع", "الجنس"
EASE, TEACHER, LIKING = "سهولة الاستخدام", "التفاعل مع المعلم", "الرضا عن المنصة"
FIRST, FIRST_NOW = "سهولة 1: المنصة سهلة الاستخدام", "سهولة 1: المنصه سهلة الاستخدام"
PHONE, WHOLE = "سهولة 5: تعمل جيدًا على هاتفي", "التجربة"
MADE, REACHED = 14, 9  # of 14 results: five of the first ten, both groups, and both versions of the model
item = lambda name: re.match(r"(سهولة|تفاعل|رضا) \d", name)


def this_year(path):
    """150 other people: the questions stand in another order, two have another name, and a few answers are missing."""
    chance = random.Random(2026)
    with SAMPLE.open(encoding="utf-8-sig") as f:
        before = list(csv.DictReader(f))
    people = []
    for _ in range(150):
        row = {name: value for name, value in chance.choice(before).items() if not name.startswith("متوسط")}
        # Who has a good day says so about the platform and about the teacher.
        day = chance.choice([-1, 0, 1])
        for name in filter(item, row):
            by = 0 if name.startswith("رضا") or chance.random() < 0.4 else -day if name.startswith("سهولة 4") else day
            row[name] = "" if chance.random() < 0.01 else str(min(5, max(1, int(row[name]) + by + chance.choice([-1, 0, 0, 0, 1]))))
        people.append({{SEX: SEX_NOW, FIRST: FIRST_NOW}.get(name, name): value for name, value in row.items()})
    with path.open("w", encoding="utf-8", newline="") as f:
        out = csv.DictWriter(f, list(people[0])[::-1])
        out.writeheader()
        out.writerows(people)
    return people


def by_hand(people, sex, least, without=()):
    """How ease and liking go together among the women or the men, worked out here and not by the app. `least`: the share of answers that an axis needs."""
    def axis(row, start, name):
        mine = {q: v for q, v in row.items() if q.startswith(start) and q not in without}
        said = [6 - int(v) if q.startswith("سهولة 4") else int(v) for q, v in mine.items() if v]
        return sum(said) / len(said) if len(said) >= least[name] * len(mine) else None
    pairs = [(axis(p, "سهولة", EASE), axis(p, "رضا", LIKING)) for p in people if p[SEX_NOW] == sex]
    pairs = [p for p in pairs if None not in p]
    x, y = ([p[i] - sum(q[i] for q in pairs) / len(pairs) for p in pairs] for i in (0, 1))
    return sum(a * b for a, b in zip(x, y)) / (sum(a * a for a in x) * sum(b * b for b in y)) ** 0.5, len(pairs)


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    template, answers, thesis = work / "منصة.tstemplate", work / "إجابات هذا العام.csv", work / "رسالة هذا العام.tsout"
    chapter, newer, pack = work / "الفصل.docx", work / "الفصل بعد التغيير.docx", work / "حزمة.zip"
    people = this_year(answers)
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1366, "height": 860}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(30000)
            errors, asked, chosen = [], [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            choose = chosen.append  # everything that the person has to decide, by what it is about
            result = page.locator("section[aria-label='النتيجة']")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            notice = page.locator(".data-notice")

            def count(route):
                if '"run_data_analysis"' in (route.request.post_data or ""):
                    asked.append(json.loads(route.request.post_data)["args"]["request"]["analysis"])
                route.continue_()

            def kept():
                """The thesis as the app keeps it."""
                page.wait_for_timeout(1500)
                request = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(request))["data"]

            least = lambda: {a["name"]: a["minAnswered"] for a in kept()["shelf"]["all"][0]["work"]["preparation"]["axes"]}
            results = lambda: {i["id"]: i for i in kept()["items"] if i["kind"] == "analysis"}

            def run():
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=120000)
                expect(page.get_by_role("alert")).to_have_count(0)

            def correlation(entry):
                [table] = [t for t in entry["result"]["tables"] if t["id"] == "correlation_pairs"]
                [row] = table["rows"]
                found = dict(zip([c["key"] if isinstance(c, dict) else c for c in table["columns"]], row["cells"]))
                return found["r"], found["n"]

            def file_there(path):
                for _ in range(300):
                    if path.exists() and path.stat().st_size > 0:
                        return page.wait_for_timeout(300)
                    page.wait_for_timeout(200)
                raise AssertionError(path)

            def checked(path):
                """The numbers of a written chapter beside the results: how many differ, are old, fit, and are unknown."""
                shell.thesis(page, "راجع أرقام رسالتي")
                pick(open=path)
                button("افتح ملف Word").or_(button("افتح ملفًا آخر")).first.click()
                states = page.locator(".th-totals").first.locator("li")
                expect(states).to_have_count(4)
                expect(page.locator(".main-content")).to_contain_text(path.name)
                expect(button("اقرأ الملف من جديد")).to_be_enabled(timeout=60000)
                return [int(re.search(r"\d+", s)[0]) for s in states.all_inner_texts()]

            page.route("**/rpc", count)
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)

            # Last year: a study with ten results and five hypotheses, and its template.
            shell.go(page, "map")
            button("شاهدها بمثال جاهز").click()
            button("ارسم الخريطة").click()
            page.locator(".tm-map").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            expect(page.locator(".tm-results button")).to_have_count(5, timeout=180000)
            pick(save=template)
            shell.file_menu(page, "template")
            button("اختر المكان واحفظ").click()
            file_there(template)
            holds = json.loads(template.read_text(encoding="utf-8"))
            assert len(holds["steps"]) == len(asked) == 10, (len(holds["steps"]), asked)
            asked.clear()

            # 1. This year begins from the template. The person says which column is which, and all else is there.
            pick(open=template)
            shell.file_menu(page, "from-template")
            start = page.locator("section[aria-label='ابدأ من قالب']")
            start.wait_for()
            pick(open=answers)
            button("اختر البيانات", start).click()
            expect(start.get_by_label(f"الاسم في هذا الملف: {FIRST}")).to_have_value(FIRST_NOW)
            start.get_by_label(f"الاسم في هذا الملف: {SEX}").select_option(SEX_NOW)
            choose(f"the column of {SEX}")
            shot("1-names")
            start.get_by_label("هذه الأسماء صحيحة").check()
            choose("the names are right")
            button("ابدأ رسالة جديدة بهذه", start).click()
            button("أكمل دون حفظ").click()
            panel = page.locator("section[aria-label='تحليلات القالب']")
            expect(panel).to_contain_text("انتهى الحساب، وفي القائمة: 10 نتائج.", timeout=180000)
            button("إغلاق", panel).click()
            assert len(asked) == 10, asked
            draft = kept()
            assert [a["name"] for a in draft["shelf"]["all"][0]["work"]["preparation"]["axes"]] == [EASE, TEACHER, LIKING]
            assert len(draft["chapter"]["hypotheses"]) == 5

            # 2. A look at a column calculates nothing and leaves nothing in the list.
            shell.go(page, "data")
            place = page.get_by_role("region", name="نظرة على عمود")
            place.locator("select").nth(0).select_option(label="العمر")
            place.locator("select").nth(1).select_option(label=SEX_NOW)
            expect(place.locator("figure svg.line-figure")).to_have_count(1)
            choose("a column to look at")
            shot("2-a-look")
            assert len(asked) == 10

            # 3. A model of the axes, which are not put together a second time.
            shell.pick(page, "sem")
            button("استخدم المحاور التي جهّزتها (3)").click()
            for cause, outcome in ((EASE, TEACHER), (EASE, LIKING), (TEACHER, LIKING)):
                page.get_by_role("group", name=f"يؤدي إلى «{outcome}»").get_by_role("checkbox", name=cause).check()
                choose(f"arrow {cause} > {outcome}")
            run()
            shot("3-model")
            # Another version of it: the platform and the teacher are sides of one experience, and that leads to liking.
            page.get_by_label("حدّث النتيجة وحدها عندما أغيّر اختيارًا").uncheck()
            button("أضف محورًا").click()
            whole = page.locator(".da-construct").last
            whole.get_by_role("textbox").fill(WHOLE)
            whole.get_by_role("textbox").press("Enter")
            whole.get_by_label(re.compile("^هذا المحور يتكوّن من محاور أخرى")).check()
            for part in (EASE, TEACHER):
                whole.get_by_role("checkbox", name=part, exact=True).check()
                choose(f"{WHOLE} is made of {part}")
            page.get_by_role("group", name=f"يؤدي إلى «{LIKING}»").get_by_role("checkbox", name=WHOLE).check()
            choose(f"arrow {WHOLE} > {LIKING}")
            run()
            shot("3-model-of-axes")
            shell.go(page, "outputs")
            button("قارنه بنسخة أخرى من هذا النموذج").click()
            join = page.locator(".join")
            expect(join.locator(".join-models .path-diagram")).to_have_count(2)
            button("أضفه إلى النتائج", join).click()
            expect(entries).to_have_count(13)

            # 4. The same question for women and for men, and both answers in one table.
            shell.pick(page, "correlation")
            form = page.locator(".an-form")
            for name in (EASE, LIKING):
                form.get_by_label(name, exact=True).check()
                choose(f"correlation of {name}")
            page.locator("details > summary", has_text="لكل مجموعة على حدة").click()
            page.get_by_label("أي عمود فيه المجموعات؟").select_option(label=SEX_NOW)
            choose("the groups")
            button("شغّل التحليل لكل مجموعة (العدد 2)").click()
            page.get_by_text("النتائج التي حُسبت: 2 من 2").wait_for(timeout=60000)
            button("اعرض النتائج").click()
            assert len(asked) == MADE, asked
            found = [i for i in results().values() if i["result"]["analysis"] == "correlation"]
            women, men = [next(i for i in found if (i["made"]["request"].get("only") or {}).get("text") == sex) for sex in ("أنثى", "ذكر")]
            for entry, sex in ((women, "أنثى"), (men, "ذكر")):
                (r, n), (own, people_) = correlation(entry), by_hand(people, sex, least())
                assert abs(r - own) < 1e-9 and n == people_, (sex, r, own, n, people_)
            shell.more(page, "جدول واحد من عدة نتائج")
            for sex in ("أنثى", "ذكر"):
                join.locator(".join-results label", has_text=sex).locator("input").check()
            choose("the results of the table")
            shot("4-one-table")
            button("أضفه إلى النتائج", join).click()
            expect(entries).to_have_count(MADE + 2)
            assert len(asked) == MADE, "a table of results calculates nothing"

            # 5. The chapter is written.
            pick(save=chapter)
            shell.go(page, "map")
            button("احفظ الفصل في Word").click()
            file_there(chapter)
            differs, old, fits, unknown = checked(chapter)
            assert (differs, old, unknown) == (0, 0, 0) and fits > 300, (differs, old, fits, unknown)

            # 6. The supervisor wants the question about the phone out of its axis. The app says what this reaches, before and after.
            before = results()
            shell.go(page, "data")
            page.get_by_role("tab", name="جهّز الاستبيان").click()
            axes = page.locator("section[aria-label='2. كوّن المحاور']")
            axes.locator("li", has_text=EASE).get_by_role("button", name="عدّل").click()
            axes.locator("input[type=checkbox]").and_(axes.get_by_label(PHONE)).first.uncheck()
            choose(f"{EASE} without the phone")
            shot("5-what-it-reaches")
            button("احفظ المحور", axes).click()
            expect(notice).to_contain_text(f"{REACHED} من {MADE}. والباقي كما هو.")
            expect(notice).to_contain_text("الفرضيات التي تعتمد عليها: 1، 2، 3.")
            shot("6-what-it-reached")
            del asked[MADE:]  # the app looks which way the items of a changed axis go, which is no result
            assert results() == before, "nothing is calculated by itself"
            button(f"أعد حساب هذه وحدها ({REACHED})", notice).click()
            choose("calculate these again")
            panel = page.locator("section[aria-label='أعد حساب النتائج القديمة']")
            expect(panel).to_contain_text("انتهى حساب", timeout=180000)
            button("إغلاق", panel).click()
            assert len(asked) == MADE + REACHED, asked
            after = results()
            single = {i for i in before if before[i]["result"]["analysis"] != "joined"}
            other = {i for i in single if before[i]["result"] != after[i]["result"]}
            assert len(single) == MADE and len(other) == REACHED, [before[i]["result"]["analysis"] for i in other]
            for entry, sex in ((women, "أنثى"), (men, "ذكر")):
                (r, n), (own, people_) = correlation(after[entry["id"]]), by_hand(people, sex, least(), [PHONE])
                assert abs(r - own) < 1e-9 and n == people_, (sex, r, own, n, people_)
            # Both models have the axis under the same name, so they have the same items now, and the person did not choose them again.
            models = [i["result"]["structure"]["constructs"] for i in after.values() if i["result"]["analysis"] == "sem"]
            assert [[len(c["items"]) for c in m] for m in models] == [[4, 4, 4], [4, 4, 4, 0]] and models[1][3]["parts"] == [0, 1], models

            # 7. Both tables still have the earlier numbers, and say so until the person takes the new ones.
            shell.go(page, "outputs")
            shown = lambda: page.locator("main table").first.locator("tbody tr").all_inner_texts()
            waits = page.locator(".main-content").get_by_text("الجدول ما زال يعرض الأرقام السابقة")
            tables = entries.filter(has_text="نتائج عددها 2")
            expect(tables).to_have_count(2)
            for i, about in enumerate(("models", "groups")):
                tables.nth(i).click()
                earlier = shown()
                expect(waits).to_have_count(1)
                shot(f"7-the-table-of-{about}-waits")
                button("خذ الأرقام الجديدة").click()
                choose(f"the new numbers in the table of the {about}")
                expect(waits).to_have_count(0)
                assert shown() != earlier
            assert len(asked) == MADE + REACHED

            # 8. The chapter in Word is from before the change: the check finds that. A new one fits again.
            differs, old, fits, unknown = checked(chapter)
            shot("8-the-chapter-is-old")
            assert differs + old > 0, (differs, old, fits, unknown)
            stale = differs + old
            pick(save=newer)
            shell.go(page, "map")
            button("احفظ الفصل في Word").click()
            file_there(newer)
            differs, old, fits, unknown = checked(newer)
            assert (differs, old, unknown) == (0, 0, 0) and fits > 300, (differs, old, fits, unknown)

            # 9. The pack of evidence, for somebody who has only R.
            pick(save=pack)
            shell.go(page, "outputs")
            shell.export_all(page, OPEN)
            panel = page.locator(f"section[aria-label='{OPEN}']")
            panel.get_by_label(ALL).set_checked(True)
            button(SAVE, panel).click()
            panel.get_by_text("تم الحفظ").wait_for(timeout=600000)
            assert len(asked) == MADE + REACHED, "neither the chapter nor the pack calculates a result"

            # 10. The thesis is saved, another one is begun, and it opens again as it was.
            pick(save=thesis)
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            last = kept()
            shell.file_menu(page, "new")
            shell.go(page, "outputs")
            expect(entries).to_have_count(0)
            pick(open=thesis)
            shell.file_menu(page, "open")
            shell.go(page, "outputs")
            expect(entries).to_have_count(MADE + 2)
            opened = kept()
            for part in ("items", "chapter"):
                assert opened[part] == last[part], part
            expect(page.locator(".old-mark")).to_have_count(0)
            shot("9-open-again")
            assert not errors, errors
            page.unroute_all(behavior="ignoreErrors")
    finally:
        for s in started:
            s.terminate()

    # The app is gone. A clean R makes every number of the pack again.
    folder = unpack(pack, work / "the pack")
    status, told = clean_r(folder)
    assert status == 0, (status, told)
    same = agree(folder, folder)

    # What last year's study already said, and what the person said this year.
    said = [f"axis {a['name']}" for a in holds["preparation"]["axes"]] + [f"question {s['title']['en']}" for s in holds["steps"]] + [f"hypothesis {h['text']}" for h in holds["chapter"]["hypotheses"]]
    twice = [what for what, n in collections.Counter(said + chosen).items() if n > 1]
    assert not twice, twice
    print(f"""One whole study. All checks passed. Pictures: {shots}
- the template brought {len(said)} decisions: 3 axes, 10 analyses, 5 hypotheses; the person made {len(chosen)} new ones, and {len(twice)} twice
- calculations: 10 from the template, {MADE - 10} new, {REACHED} after the axis changed; {MADE - REACHED} of {MADE} were not needed again
- numbers in the old chapter that the change made wrong: {stale}; in the new one: 0
- numbers that a clean R gave again from the pack: {same}""")


if __name__ == "__main__":
    sys.exit(main())
