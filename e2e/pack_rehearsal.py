#!/usr/bin/env python3
"""The pack of evidence as a supervisor would use it: saved, unpacked in an empty folder, checked, and run with R alone, without the app and
without the first files. Then a comment of the supervisor changes the study, and a second pack shows the difference in the same hypothesis.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. The plan, the answers, the names and the comment are invented.
KEEP=folder keeps the packs and the pictures.
"""
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.server import HTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
import thesis_map as first
import thesis_requests as requests
from comments_studies import DIALOGS
from comments_to_replies import OUT, said, write_thesis
from dark_theme import FAINT
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14821, 14822
NAME, NOTE, FOLDER = "سلمى الخيالية", "ملاحظة لا يراها المشرف", "مجلد سري"
# The name of the file with the written plan. The pack speaks of "the research plan" itself, so the name is another one.
PLAN = "خطتي بعد المراجعة"
OPEN, SAVE, ALL = "حزمة أدلة لمشرفك", "احفظ الحزمة", "ضع إجابات كل المشاركين في الحزمة أيضًا"


def with_names(path):
    """The answers with a column of names, which no analysis uses."""
    head, *rows = path.read_text(encoding="utf-8-sig").split("\n")
    path.write_text("\n".join([f"الاسم,{head}", *(f"{NAME} {i},{row}" for i, row in enumerate(rows))]), encoding="utf-8-sig")


def unpack(pack, to):
    """In a folder that did not exist, with a space in its name."""
    assert not to.exists()
    with zipfile.ZipFile(pack) as z:
        assert all(re.fullmatch(r"[A-Za-z0-9/._-]+", n) and ".." not in n and not n.startswith("/") for n in z.namelist())
        z.extractall(to)
    return to


def clean_r(folder, *more):
    """R with nothing of this computer's settings and nothing of the app."""
    env = {"PATH": "/usr/bin:/bin", "HOME": str(folder), "LANG": "C.UTF-8"}
    done = subprocess.run(["Rscript", "--vanilla", "run-all.R", *more], cwd=folder, env=env, capture_output=True, text=True, timeout=1500)
    return done.returncode, done.stdout + done.stderr


sums = lambda folder: subprocess.run(["sha256sum", "-c", "--quiet", "manifest-sha256.txt"], cwd=folder, capture_output=True, text=True)
table = lambda path: list(csv.DictReader(io.StringIO(path.read_text(encoding="utf-8-sig"))))
study = lambda folder: json.loads((folder / "study.json").read_text(encoding="utf-8"))


def agree(folder, tables):
    """Every number that R gave stands in the tables of the pack `tables`, as the app shows them. Returns how many were compared."""
    counted = 0
    for row in table(folder / "results.csv"):
        if row["numbers"] == "0":
            continue
        shown = {float(r["number"]) for r in table(tables / f"results/{row['result']}/tables.csv") if r["number"]}
        again = [float(r["again"]) for r in table(folder / f"again/{row['result']}.csv") if r["again"] not in ("", "NA")]
        # A few stand only in a drawing, or inside a cell of words, such as the freedom of a test of the spreads.
        there = [v for v in again if any(abs(v - s) <= max(abs(s) * 1e-6, 1e-9) for s in shown)]
        assert len(there) >= 0.85 * len(again), (row, len(there), len(again))
        counted += len(there)
    return counted


def main():
    first.said = said
    model = HTTPServer(("127.0.0.1", 0), first.Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    keep = Path(os.environ.get("KEEP") or tempfile.mkdtemp())
    work = Path(tempfile.mkdtemp()) / FOLDER
    work.mkdir()
    plan, answers, comments = work / f"{PLAN}.docx", work / f"إجابات {NAME}.csv", work / "رسالة خيالية.docx"
    first.write_plan(plan)
    new = requests.write_answers(answers)
    with_names(answers)
    write_thesis(comments, [OUT])
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    packs = {name: keep / f"{name}.zip" for name in ("bare", "bare-again", "whole", "after", "english")}
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1366, "height": 840}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            files = lambda save, file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(save), str(file)])
            panel = page.locator(f"section[aria-label='{OPEN}']")
            shot = lambda name: page.screenshot(path=SHOTS / f"pack-{name}.png", full_page=True)

            def save(name, whole=False):
                """The pack through the page, as a person saves it."""
                files(packs[name], "")
                shell.go(page, "outputs")
                if panel.count() == 0:
                    shell.export_all(page, OPEN)
                panel.get_by_label(ALL).set_checked(whole)
                panel.get_by_role("button", name=SAVE).click()
                panel.get_by_text("تم الحفظ").wait_for(timeout=600000)

            def fits(name):
                """In both languages, on a small window, with large text, and in the dark."""
                for lang in ("ar", "en"):
                    for width, height, zoom in ((1366, 840, 100), (1024, 680, 130), (1024, 680, 150)):
                        page.set_viewport_size({"width": width, "height": height})
                        page.evaluate(first.SIZE, zoom)
                        page.wait_for_timeout(150)
                        area = "document.querySelector('.work-area')"
                        assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
                        shot(f"{name}-{lang}-{width}-{zoom}")
                    page.locator("[data-language-switch]").click()
                page.set_viewport_size({"width": 1366, "height": 840})
                page.evaluate(first.SIZE, 100)
                page.evaluate("document.documentElement.dataset.theme = 'dark'")
                page.wait_for_timeout(350)
                assert (faint := page.evaluate(FAINT)) == [], (name, faint)
                shot(f"{name}-dark")
                page.evaluate("delete document.documentElement.dataset.theme")

            page.evaluate(
                """port => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: port }))""",
                model.server_port,
            )
            page.reload()

            # 1. A study with results: a plan with five hypotheses, a questionnaire, and a note of the researcher.
            shell.go(page, "map")
            files("", plan)
            button("خطة البحث").click()
            page.get_by_text("من الخطة: «فرضيات البحث»").wait_for()
            files("", answers)
            button("ملف البيانات").click()
            page.get_by_text("186 شخصًا").wait_for()
            button("أرسل وارسم الخريطة").click()
            page.get_by_text("5 فرضيات في خطتك").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            expect(page.locator(".tm-results button")).to_have_count(5, timeout=90000)
            shell.go(page, "outputs")
            button("أضف ملاحظة").click()
            page.get_by_label("نص الملاحظة").fill(NOTE)

            # 2. The pack without the answers, twice: the same bytes.
            save("bare")
            fits("1-saved")
            save("bare-again")
            assert packs["bare"].read_bytes() == packs["bare-again"].read_bytes()

            # 3. The pack with the answers, after a warning.
            panel.get_by_label(ALL).check()
            expect(panel.locator(".callout-warn")).to_be_visible()
            fits("2-warning")
            save("whole", True)

            # 4. A comment of the supervisor changes who takes part, and the second pack is made.
            files("", comments)
            shell.thesis(page, "تعليقات المشرف")
            button("افتح الملف الذي عليه التعليقات").click()
            button("اعرف ماذا يطلب التعليق المفتوح").click()
            button("أرسل واعرض ما تطلبه").click()
            button("ابدأ به").click()
            button("موافق، نفّذ التغييرات").click()
            button("اعرض الرد").click(timeout=120000)
            save("after", True)

            # The same study with the page in English: the names stay as they are, and the words of the pack are English.
            page.locator("[data-language-switch]").click()
            files(packs["english"], "")
            english = page.locator("section[aria-label='Evidence pack for your supervisor']")
            english.get_by_label("Put everyone's answers in the pack too").uncheck()
            english.get_by_role("button", name="Save the pack").click()
            english.get_by_text(re.compile("^Saved")).wait_for(timeout=600000)

            # 5. The first page of a pack, as a browser shows it from the folder.
            for name in ("bare", "after", "english"):
                to = unpack(packs[name], keep / f"page of {name}")
                for scheme, width in (("light", 1100), ("dark", 390)):
                    reader = browser.new_page(viewport={"width": width, "height": 900}, color_scheme=scheme)
                    reader.goto((to / "README.html").as_uri())
                    assert reader.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, width)
                    reader.screenshot(path=SHOTS / f"pack-page-{name}-{scheme}-{width}.png", full_page=True)
                    reader.close()
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
        model.shutdown()

    # From here on there is no app, and the folder of the study is gone.
    shutil.rmtree(work.parent)
    away = Path(tempfile.mkdtemp())
    bare, whole, after = (unpack(packs[n], away / f"{n} pack") for n in ("bare", "whole", "after"))

    # 6. Nothing private in the bare pack; in no pack the note, the comment or the place on the computer.
    for folder in (bare, whole, after):
        everything = "\n".join(f"{f.relative_to(folder)}\n{f.read_text(encoding='utf-8')}" for f in folder.rglob("*") if f.is_file())
        for secret in (NAME, NOTE, FOLDER, first.PRIVATE, str(work.parent), PLAN, OUT, "عاصم"):
            assert secret not in everything, (folder.name, secret)
        assert "<script" not in everything
        assert sums(folder).returncode == 0, sums(folder)
    assert not list(bare.rglob("data.csv")) and len(list(whole.rglob("data.csv"))) == len(list(whole.rglob("code.R")))

    status, told = clean_r(unpack(packs["english"], away / "english pack"))
    assert status == 2 and "without the answers of people" in told, (status, told)

    # 7. A clean R runs everything, and its numbers are those of the tables.
    status, told = clean_r(bare)
    assert status == 2 and "بلا إجابات" in told, (status, told)
    # It names every file that it needs, with its sum.
    for row in table(bare / "results.csv"):
        assert row["numbers"] == "0" or f"results/{row['result']}/data.csv  {row['sha256']}" in told, (row, told)
    numbers = {}
    for folder in (whole, after):
        status, told = clean_r(folder)
        assert status == 0, (folder.name, status, told)
        numbers[folder.name] = sum(int(r["same"]) for r in table(folder / "again/summary.csv")), agree(folder, folder)
    # Somebody who gets the data files later can run the bare pack too.
    for data in whole.rglob("data.csv"):
        shutil.copy(data, bare / data.relative_to(whole))
    assert clean_r(bare)[0] == 0
    agree(bare, whole)

    # 8. One letter in one file is found, by R and by the tool of the system.
    target = whole / "results/01/tables.csv"
    target.write_bytes(target.read_bytes().replace(b"1", b"2", 1))
    assert "results/01/tables.csv" in sums(whole).stdout
    status, told = clean_r(whole)
    assert status == 1 and "results/01/tables.csv" in told

    # A file of answers that is gone is named, and a script that somebody changed is named and does not run. All others run.
    hurt = unpack(packs["whole"], away / "hurt pack")
    scripts = sorted(f.parent.name for f in hurt.glob("results/*/code.R"))
    (hurt / f"results/{scripts[0]}/data.csv").unlink()
    code = hurt / f"results/{scripts[1]}/code.R"
    code.write_text(f'file.create("{away / "trace"}")\n' + code.read_text(encoding="utf-8"), encoding="utf-8")
    status, told = clean_r(hurt)
    assert status == 1 and f"ملف ناقص: results/{scripts[0]}/data.csv" in told and f"ملف تغيّر: results/{scripts[1]}/code.R" in told, (status, told)
    assert not (away / "trace").exists() and not (hurt / f"again/{scripts[1]}.csv").exists()
    calculated = {r["result"]: r["again"] for r in table(hurt / "again/summary.csv")}
    assert [n for n in scripts if calculated[n] == "0"] == scripts[:2], calculated

    # 9. The difference shows in the same hypothesis, and the change is told.
    one, two = study(bare), study(after)
    assert [h["text"] for h in one["hypotheses"]] == [h["text"] for h in two["hypotheses"]] == first.HYPOTHESES
    differs = [i for i, (a, b) in enumerate(zip(one["hypotheses"], two["hypotheses"])) if a["found"] != b["found"]]
    assert differs == [i for i, h in enumerate(one["hypotheses"]) if h["found"]], differs
    assert one["changes"] == [] and f"من 186 إلى {186 - new}" in two["changes"][0]["sentences"][0], two["changes"]
    people = lambda folder: {r["people"] for r in table(folder / "results.csv")}
    assert people(bare) == {"186"} and people(after) == {str(186 - new)}, (people(bare), people(after))

    # 10. The part of the assistant: it proposed the first plan and read the comment, and neither its words nor a claim of authorship is there.
    for folder, count in ((bare, 1), (after, 2)):
        told = study(folder)["assistant"]
        assert len(told["plans"]) == count and all("pretend-model" in x["said"] for x in told["plans"]) and told["drafts"] == [], told

    results = table(after / "results.csv")
    without = [r["title"] for r in results if r["numbers"] == "0"]
    print(f"Pack rehearsal: all checks passed. {len(results)} results; without code: {without or 'none'}. "
          f"Numbers that a clean R gave again and that stand in the tables: {numbers}. Screenshots: {SHOTS}")
    for a, b in zip(one["hypotheses"], two["hypotheses"]):
        print(f"- {a['name']}: {a['decision']} -> {b['decision']}\n    " + "\n    ".join(f"{x['about']}: {', '.join(x['numbers'])}  ->  {', '.join(y['numbers'])}" for x, y in zip(a["found"], b["found"])))


if __name__ == "__main__":
    sys.exit(main())
