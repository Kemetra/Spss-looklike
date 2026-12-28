#!/usr/bin/env python3
"""The locked plan of the analyses: what was approved keeps its time and its fingerprint, and every result says whether it was planned.

A made-up thesis gets its plan from the map without an assistant. Then a planned analysis runs with another setting, and one
runs that nobody planned. The saved file goes to another computer, its plan is changed there by hand, and a supervisor gets
the pack of evidence. A thesis of an older version says that the time of its plan is not known.

Needs R, Node, Playwright and python-docx for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import hashlib
import json
import os
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from docx import Document

import older_files
import shell
from data_analysis import ROOT, SHOTS, wait
from older_files import SAVED, App
from thesis_map import SIZE, write_answers, write_plan, write_questionnaire

older_files.BRIDGE, older_files.UI = 14945, 14946
UI = older_files.UI
SAYS = {"planned": "كما في الخطة", "changed": "مختلف عن الخطة", "exploratory": "استكشافي", "unknown": "خطة بلا وقت معروف"}
MARK = ".pr-mark"


def fits(page, name):
    """In both languages, on a small window, with large text, and in the dark."""
    for lang in ("ar", "en"):
        for width, height, zoom, theme in ((1280, 860, 100, "light"), (1024, 680, 150, "light"), (1280, 860, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"locked-{name}-{lang}-{width}-{zoom}-{theme}.png")
        page.locator("[data-language-switch]").click()
    page.set_viewport_size({"width": 1280, "height": 860})
    page.evaluate(SIZE, 100)
    page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")


def marks(app, count):
    """What the page says beside each entry of the output; nothing beside a note or a result that tests no hypothesis."""
    shell.go(app.page, "outputs")
    expect(app.entries).to_have_count(count)
    said = []
    for n in range(count):
        app.entries.nth(n).click()
        mark = app.page.locator(MARK)
        said.append(mark.locator("strong").inner_text().rstrip(".") if mark.count() else None)
    return said


def run(page, kind, fill):
    shell.pick(page, kind)
    fill()
    page.get_by_role("button", name="شغّل التحليل", exact=True).click()
    expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)


def show_plans(page):
    shell.go(page, "outputs")
    shell.more(page, "خطة التحليل")
    panel = page.get_by_role("region", name="الخطة ونتائجها", exact=True)
    panel.wait_for()
    return panel


def main():
    work = Path(tempfile.mkdtemp())
    plan, asked, answers = work / "خطة البحث.docx", work / "الاستبيان.docx", work / "إجابات المعلمين.csv"
    write_plan(plan)
    # The written plan promises two methods: one that its hypotheses get, and one that nothing here is.
    doc = Document(plan)
    doc.add_heading("أساليب التحليل الإحصائي", 1)
    doc.add_paragraph("يستخدم البحث معامل ارتباط بيرسون، والانحدار اللوجستي.")
    doc.save(plan)
    write_questionnaire(asked)
    write_answers(answers)
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            app = App(browser, work)
            page = app.page
            button = lambda text, inside=page: inside.get_by_role("button", name=text, exact=True)

            # 1. The map is approved. The plan stands in the saved work before its first result, with the fingerprint of its text.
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
            page.wait_for_timeout(1000)
            draft = app.ask("load_outputs_draft")
            [record] = draft["plans"]
            locked = json.loads(record["text"])
            assert hashlib.sha256(record["text"].encode()).hexdigest() == record["fingerprint"]
            assert str(work) not in record["text"], "the plan says where the file is"
            first = [i for i in draft["items"] if i["kind"] == "analysis"]
            assert locked["at"] < min(i["result"]["ranAt"] for i in first) and locked["seen"] == 0, locked["at"]
            [note] = [i for i in draft["items"] if i["id"] == record["note"]]
            assert record["fingerprint"] in note["text"]
            planned = len(draft["items"])

            # 2. The road of a number leads through the plan.
            page.locator(".tm-press").first.click()
            expect(page.locator(".tm-trace")).to_contain_text("خطة التحليل: كما في الخطة")

            # 3. A planned question by another method, and one that no hypothesis asks.
            def by_ranks():
                for name in ("المناخ المدرسي", "الرضا الوظيفي"):
                    page.locator(".an-form").get_by_label(name, exact=True).check()
                page.locator("#da-method").select_option("spearman")

            def nobody_asked():
                page.locator("#da-outcome").select_option(label="الالتزام التنظيمي")
                page.locator("#da-group").select_option(label="النوع")
                page.locator("input[name=da-paired]").first.check()

            run(page, "correlation", by_ranks)
            run(page, "compare_groups", nobody_asked)
            said = marks(app, planned + 2)
            tests = [s for s in said if s]
            assert tests == [SAYS["planned"]] * (len(tests) - 2) + [SAYS["changed"], SAYS["exploratory"]] and len(tests) >= 6, said
            app.entries.nth(planned).click()
            expect(page.locator(MARK)).to_contain_text("نوع الارتباط: في الخطة بيرسون")
            fits(page, "changed")
            app.entries.nth(planned + 1).click()
            expect(page.locator(MARK)).to_contain_text("وهذا مسموح")
            fits(page, "exploratory")

            # 4. The page of the plan has every analysis with its results, and what is in no plan.
            button("افتح الخطة", page.locator(MARK)).click()
            panel = page.get_by_role("region", name="الخطة ونتائجها", exact=True)
            expect(panel.get_by_role("heading", name="الخطة ونتائجها", exact=True)).to_be_focused()
            expect(panel.locator(".pr-analyses > li")).to_have_count(len(locked["analyses"]))
            expect(panel).to_contain_text("الخطة كما كانت وقت إقفالها.")
            expect(panel).to_contain_text(record["fingerprint"])
            expect(panel.locator(".pr-others li")).to_have_count(1)
            fits(page, "plan")
            panel.locator(".pr-others button").click()
            expect(page.locator(MARK)).to_contain_text(SAYS["exploratory"])

            # 5. The chapter says when the analyses were fixed.
            shell.thesis(page, "فصل النتائج")
            expect(page.locator(".cw-paper")).to_contain_text("حُددت التحليلات في خطة بتاريخ")

            # 6. The pack for the supervisor holds the exact plan, whose fingerprint is its line in the list of checksums.
            pack = work / "pack.zip"
            app.pick(save=pack)
            shell.go(page, "outputs")
            page.locator(".out-tools .menu > button").first.click()
            page.locator('.out-tools .act-list [data-act="evidence"]').click()
            page.get_by_label("ضع إجابات كل المشاركين في الحزمة أيضًا").check()
            button("احفظ الحزمة").click()
            page.get_by_text(re.compile("نتائج معها كود R")).wait_for(timeout=180000)
            with zipfile.ZipFile(pack) as z:
                assert z.read("plans/01.json").decode() == record["text"]
                assert f"{record['fingerprint']}  plans/01.json" in z.read("manifest-sha256.txt").decode()
                readme = z.read("README.html").decode()
                assert record["fingerprint"] in readme and "استكشافي، ليس في أي خطة للدراسة" in readme
                states = [json.loads(z.read(n)).get("plan", {}).get("state") for n in sorted(z.namelist()) if n.endswith("settings.json")]
                assert states[-2:] == ["changed", "exploratory"], states
                study = json.loads(z.read("study.json"))
                promised = {m["id"]: m for m in study["research_plan_methods"]["list"]}
                assert {k: m["state"] for k, m in promised.items()} == {"pearson": "there", "logistic": "missing"} and promised["pearson"]["results"], promised
                assert study["research_plan_methods"]["unnamed"], "the comparison of groups is in no written plan"
                assert "أساليب خطة البحث المكتوبة" in readme and "ما قام به مساعد الذكاء الاصطناعي" in readme
                assert study["assistant"] == {"plans": [], "drafts": [], "earlier": 0, "unknown": False}, study["assistant"]

            # 6b. One result alone in Word says that nobody planned it.
            alone = work / "نتيجة.docx"
            app.pick(save=alone)
            app.entries.nth(planned + 1).click()
            page.locator(".out-acts .menu > button").first.click()
            page.locator('.out-acts .act-list [data-act="docx"]').click()
            expect(page.get_by_text(alone.name).first).to_be_visible(timeout=30000)
            said_alone = "\n".join(p.text for p in Document(alone).paragraphs)
            assert "لذلك تُعد نتيجته استكشافية" in said_alone, said_alone
            # 6c. The page of the analysis says it too, also when the same analysis runs a second time and the output keeps the first run.
            run(page, "compare_groups", nobody_asked)
            twice = work / "مرة ثانية.docx"
            app.pick(save=twice)
            button("احفظ في Word").click()
            expect(page.get_by_text(twice.name).first).to_be_visible(timeout=30000)
            assert "لذلك تُعد نتيجته استكشافية" in "\n".join(p.text for p in Document(twice).paragraphs)
            page.get_by_role("tab", name="معاينة النشر").click()
            expect(page.locator(".publish")).to_contain_text("لذلك تُعد نتيجته استكشافية")
            shell.go(page, "outputs")
            expect(app.entries).to_have_count(planned + 2)
            (SHOTS / "locked-pack.html").write_text(readme, encoding="utf-8")

            # 7. On another computer the file says the same.
            thesis = work / "رسالة.tsout"
            app.pick(save=thesis)
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            app.close()
            saved = json.loads(thesis.read_text(encoding="utf-8"))
            assert saved["plans"] == [record]

            def elsewhere(file, name):
                folder = work / name
                folder.mkdir()
                other = App(browser, folder)
                other.pick(open=file)
                shell.file_menu(other.page, "open")
                expect(other.page.locator(".top-thesis")).to_contain_text(file.stem)
                other.page.wait_for_timeout(500)
                return other

            other = elsewhere(thesis, "second")
            assert marks(other, planned + 2) == said
            other.close()

            # 8. Someone changes the plan in the file, so that the last analysis was always in it.
            text = saved["plans"][0]["text"]
            saved["plans"][0]["text"] = text.replace(json.dumps(locked["request"]), '"زيادة"', 1)
            assert saved["plans"][0]["text"] != text
            forged = work / "معدلة.tsout"
            forged.write_text(json.dumps(saved, ensure_ascii=False), encoding="utf-8")
            other = elsewhere(forged, "third")
            expect(show_plans(other.page).get_by_role("alert")).to_contain_text("تغيّرت هذه الخطة من خارج البرنامج بعد إقفالها")
            # Nothing calls a result planned any more: neither the mark beside it nor the results chapter.
            changed = marks(other, planned + 2)
            assert set(changed) == {None, "الخطة تغيّرت من خارج البرنامج"} and [m is None for m in changed] == [m is None for m in said], changed
            shell.thesis(other.page, "فصل النتائج")
            paper = other.page.locator(".cw-paper")
            expect(paper).to_contain_text("تغيّرت خطة يُقارن بها هذا التحليل من خارج البرنامج بعد إقفالها")
            expect(paper).not_to_contain_text("حُددت التحليلات في خطة بتاريخ")
            fits(other.page, "changed")
            paper.get_by_text("تغيّرت خطة يُقارن بها هذا التحليل").first.scroll_into_view_if_needed()
            other.page.screenshot(path=SHOTS / "locked-changed-chapter.png")
            other.close()

            # 9. A plan of an older version is only a note.
            old = SAVED / "2026-12-27-approved-plan.tsout"
            other = elsewhere(old, "fourth")
            count = len(json.loads(old.read_text(encoding="utf-8"))["items"])
            assert set(marks(other, count)) == {None, SAYS["unknown"]}
            expect(show_plans(other.page)).to_contain_text("لا يُعرف وقت اعتمادها")
            fits(other.page, "older")
            other.close()
        print("The locked plan: all checks passed. Pictures:", SHOTS)
    finally:
        for started in (vite, *App.running):
            started.terminate()


if __name__ == "__main__":
    main()
