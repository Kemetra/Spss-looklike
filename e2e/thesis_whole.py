#!/usr/bin/env python3
"""What the text of a made-up thesis says beside the saved results: a right thesis gets no remark, and every planted fault is found.
The viva room then asks about the sentences that claim more than the study shows.

The study comes from the thesis map, with a pretend assistant on this computer. A comment of the supervisor then leaves
people out, so that every result has numbers of an earlier time. The Word files are written here with the numbers of the
app itself. Needs R, Playwright and python-docx for Python, and a debug build of preview_bridge.
"""
import hashlib
import json
import os
import subprocess
import tempfile
import threading
import urllib.request
from http.server import HTTPServer
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
import thesis_map as first
import thesis_requests as requests
from comments_studies import DIALOGS
from comments_to_replies import OUT, said, write_thesis
from dark_theme import FAINT
from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14823, 14824
CAUSE = "يؤدي المناخ المدرسي إلى الرضا الوظيفي."
EVERYBODY = "وتنطبق هذه النتائج على كل معلم في الدولة."


def write_chapters(path, chapters):
    doc = Document()
    for title, *texts in chapters:
        doc.add_heading(title, 1)
        for text in texts:
            doc.add_heading(text[3:], 2) if text.startswith("## ") else doc.add_paragraph(text)
    doc.save(path)


def chapters(numbers):
    """A short thesis that agrees with the results, with the statistics that the app shows."""
    r, t, f, people, before = (numbers[k] for k in ("r", "t", "f", "people", "before"))
    names = ("الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة")
    return [
        ("ملخص الدراسة", f"هدفت الدراسة إلى التعرف على أثر المناخ المدرسي في الرضا الوظيفي. وتكونت عينة الدراسة من ({people}) معلمًا.", "وتوصلت الدراسة إلى قبول الفرضيات الأولى والثانية والرابعة، ورفض الفرضية الثالثة."),
        ("الفصل الأول: مدخل الدراسة", "## فرضيات الدراسة", *(f"الفرضية {n}: {h}." for n, h in zip(names, first.HYPOTHESES))),
        ("الفصل الثاني: الدراسات السابقة", "تكونت عينة دراسة سابقة من (412) معلمًا، وبلغ معامل الارتباط 0.61، وقُبلت الفرضية الثالثة."),
        ("الفصل الثالث: منهج الدراسة", "## عينة الدراسة", f"شارك في الدراسة ({before}) معلمًا، ثم استُبعد من تقل خبرتهم عن سنة، فأصبحت العينة ({people}) معلمًا.",
         "## الأساليب الإحصائية", "استُخدم معامل ارتباط بيرسون، واختبار ت لعينتين مستقلتين، وتحليل التباين الأحادي."),
        ("الفصل الرابع: نتائج الدراسة", "## نتائج الفرضية الأولى", f"توجد علاقة موجبة بين المناخ المدرسي والرضا الوظيفي، {r}. وعليه تُقبل الفرضية.",
         "## نتائج الفرضية الثالثة", f"لم تظهر فروق في الرضا الوظيفي بين الذكور والإناث، {t}. ولذلك لم تتحقق الفرضية الثالثة.",
         "## نتائج الفرضية الرابعة", f"اختلف الرضا الوظيفي تبعًا للمؤهل العلمي، {f}. وبذلك نرفض الفرضية الصفرية ونقبل الفرضية البديلة."),
        ("الفصل الخامس: مناقشة النتائج", "تتفق النتيجة مع دراسة سابقة (سالم، 2019) بلغ فيها معامل الارتباط 0.55. ولا يعني ذلك أن المناخ المدرسي سبب للرضا الوظيفي."),
    ]


def numbers_of(items):
    """The statistics that the tables of the results give, as a researcher copies them."""
    def cells(analysis, table, columns, n=0):
        found = [i["result"] for i in items if i["kind"] == "analysis" and any(t["id"] == table for t in i["result"]["tables"]) and i["result"]["analysis"] == analysis][n]
        t = next(t for t in found["tables"] if t["id"] == table)
        at = [c["key"] for c in t["columns"]]
        return [t["rows"][0]["cells"][at.index(c)] for c in columns], found
    (r, n), result = cells("correlation", "correlation_pairs", ("r", "n"))
    (t, df), _ = cells("compare_groups", "t_test", ("t", "df"))
    (f, one, two), _ = cells("compare_groups", "welch_anova", ("f", "df1", "df2"))
    return {"r": f"ر({n - 2:.0f}) = {r:.3f}", "t": f"ت({df:.2f}) = {t:.2f}", "f": f"ف({one:.0f}، {two:.2f}) = {f:.2f}", "people": result["rowsUsed"]}


def main():
    first.said = said
    model = HTTPServer(("127.0.0.1", 0), first.Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    work = Path(tempfile.mkdtemp())
    plan, answers, comments, thesis = work / "خطة.docx", work / "إجابات.csv", work / "تعليقات.docx", work / "رسالة خيالية.docx"
    first.write_plan(plan)
    requests.write_answers(answers)
    write_thesis(comments, [OUT])
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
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
            files = lambda file: page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", "", str(file)])
            part = page.locator("section[aria-label='ما يقوله النص'], section[aria-label='What the text says']")
            shot = lambda name: part.screenshot(path=SHOTS / f"whole-{name}.png")
            page.evaluate(
                """port => localStorage.setItem('thesis-studio-ai', JSON.stringify({ on: true, provider: 'local', models: { local: 'pretend-model' }, localPort: port }))""",
                model.server_port,
            )
            page.reload()

            def saved():
                page.wait_for_timeout(1200)
                ask = urllib.request.Request(f"http://127.0.0.1:{BRIDGE}/rpc", json.dumps({"cmd": "load_outputs_draft", "args": {}}).encode(), {"Content-Type": "application/json"})
                return json.load(urllib.request.urlopen(ask))["data"]["items"]

            # 1. The study, and the change that the supervisor asks for.
            shell.go(page, "map")
            files(plan)
            button("خطة البحث").click()
            page.get_by_text("من الخطة: «فرضيات البحث»").wait_for()
            files(answers)
            button("ملف البيانات").click()
            page.get_by_text("186 شخصًا").wait_for()
            button("أرسل وارسم الخريطة").click()
            page.get_by_text("5 فرضيات في خطتك").wait_for()
            for question in page.locator(".tm-question").all():
                question.locator("label").first.click()
            page.locator(".page-header .btn-primary").click()
            expect(page.locator(".tm-results button")).to_have_count(5, timeout=90000)
            old = numbers_of(saved())
            files(comments)
            shell.thesis(page, "تعليقات المشرف")
            button("افتح الملف الذي عليه التعليقات").click()
            button("اعرف ماذا يطلب التعليق المفتوح").click()
            button("أرسل واعرض ما تطلبه").click()
            button("ابدأ به").click()
            button("موافق، نفّذ التغييرات").click()
            button("اعرض الرد").wait_for(timeout=120000)
            now = {**numbers_of(saved()), "before": old["people"]}
            assert now["people"] < old["people"] and now["r"] != old["r"], (old, now)

            # 2. A thesis that agrees with the results gets no remark.
            right = chapters(now)
            write_chapters(thesis, right)
            contents = hashlib.sha256(thesis.read_bytes()).hexdigest()
            files(thesis)
            shell.thesis(page, "راجع أرقام رسالتي")
            button("افتح ملف Word").click()
            part.get_by_text("لم نجد جملة تخالف نتيجة محفوظة", exact=False).wait_for()
            expect(part.locator(".th-mentions li")).to_have_count(0)
            expect(part.get_by_text("تعذّر فحصها")).to_have_count(0)
            fits = int(part.locator(".th-totals li", has_text="موافق").locator("strong").inner_text())
            assert fits == 12, fits
            shot("1-right")

            # Each number that fits names its table, row and column, and the list goes into Word with the check.
            part.get_by_role("button", name="من أين جاءت الأرقام الموافقة").click()
            sources = part.locator(".th-sources tbody tr")
            expect(sources).to_have_count(3)
            bare = {k: now[k].split("= ")[1] for k in ("r", "t", "f")}
            for number in bare.values():
                row = sources.filter(has_text=number)
                expect(row).to_have_count(1)
                expect(row).to_contain_text(f"ن = {now['people']}")
                assert row.locator("td").nth(3).inner_text().count(" / ") == 2, row.inner_text()
                assert abs(float(row.locator("td").last.inner_text()) - float(number)) <= 0.0051, row.inner_text()
            shot("1-sources")
            sheet = work / "الفحص.docx"
            page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(sheet), str(thesis)])
            button("احفظ هذا الفحص في Word").click()
            expect(part.locator(".saved-files")).to_be_visible(timeout=60000)
            table = Document(sheet).tables[-1]
            told = [[c.text for c in r.cells] for r in table.rows]
            assert len(told) == 4 and all(number in row[1] and row[3].count(" / ") == 2 and row[4] for number, row in zip(bare.values(), told[1:])), told
            page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", "", str(thesis)])

            # 3. The same thesis with faults: each is found at its place, and nothing else is.
            faults = [
                (f"وتكونت عينة الدراسة من ({now['people']})", f"وتكونت عينة الدراسة من ({old['people']})", "محسوب قبل تغيير لاحق", "ملخص الدراسة", str(now["people"])),
                ("ورفض الفرضية الثالثة", "والفرضية الثالثة", "لا يوافق نتائجك", "ملخص الدراسة", "الفرضية الثالثة مدعومة"),
                ("معامل ارتباط بيرسون، واختبار ت", "معامل ارتباط سبيرمان، واختبار ت", "لا يوافق نتائجك", "الأساليب الإحصائية", "معامل ارتباط بيرسون"),
                (now["r"], old["r"], "محسوب قبل تغيير لاحق", "نتائج الفرضية الأولى", now["r"].split("= ")[1]),
                ("ولا يعني ذلك أن المناخ المدرسي سبب للرضا الوظيفي.", f"وقد تحققت الفرضية الخامسة. {CAUSE} {EVERYBODY}", "لا توجد له نتيجة", "الفصل الخامس: مناقشة النتائج", "الفرضية الخامسة"),
            ]
            # Two sentences that say more than the study shows, beside the last fault.
            wide = [
                (CAUSE, "النتيجة تُظهر أن «المناخ المدرسي» و«الرضا الوظيفي» يتغيران معًا"),
                (EVERYBODY, f"نتائجك مأخوذة من عينة عددها {now['people']}"),
            ]
            wrong = json.dumps(right, ensure_ascii=False)
            for true, false, *_ in faults:
                assert wrong.count(true) == 1, true
                wrong = wrong.replace(true, false)
            assert hashlib.sha256(thesis.read_bytes()).hexdigest() == contents
            write_chapters(thesis, json.loads(wrong))
            contents = hashlib.sha256(thesis.read_bytes()).hexdigest()
            button("اقرأ الملف من جديد").click()
            rows = part.locator(".th-mentions li")
            expect(rows).to_have_count(len(faults) + len(wide))
            for sentence, reason in wide:
                row = rows.filter(has=page.locator("blockquote", has_text=sentence))
                expect(row).to_have_count(1)
                expect(row.locator(".th-mark")).to_have_text("أكثر مما تُظهره الدراسة")
                expect(row).to_contain_text(reason)
            for _, false, state, place, reason in faults[:-1] + [(faults[-1][0], "وقد تحققت الفرضية الخامسة.", *faults[-1][2:])]:
                row = rows.filter(has=page.locator(".sheet-meta", has_text=place)).filter(has=page.locator(".th-mark", has_text=state)).filter(has_text=reason)
                expect(row).to_have_count(1)
                expect(row.locator("blockquote")).to_contain_text(false.split(" = ")[-1])
            assert hashlib.sha256(thesis.read_bytes()).hexdigest() == contents

            # 4. Both languages, a small window, large text, and the dark.
            for lang in ("ar", "en"):
                for width, height, zoom in ((1366, 840, 100), (1024, 680, 130), (1024, 680, 150)):
                    page.set_viewport_size({"width": width, "height": height})
                    page.evaluate(first.SIZE, zoom)
                    page.wait_for_timeout(150)
                    area = "document.querySelector('.work-area')"
                    assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), (lang, width, zoom)
                    shot(f"2-wrong-{lang}-{width}-{zoom}")
                page.locator("[data-language-switch]").click()
            page.set_viewport_size({"width": 1366, "height": 840})
            page.evaluate(first.SIZE, 100)
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            page.wait_for_timeout(350)
            assert (faint := page.evaluate(FAINT)) == [], faint
            shot("2-wrong-dark")
            page.evaluate("delete document.documentElement.dataset.theme")

            # 5. The result behind a remark opens with the keyboard.
            link = rows.filter(has_text="سبيرمان").get_by_role("button")
            link.focus()
            page.keyboard.press("Enter")
            expect(page.locator(".nav-item[aria-current]")).to_contain_text("المخرجات")
            expect(page.locator(".sidepanel [aria-current]")).to_contain_text("المناخ المدرسي")

            # 6. The viva room asks about both sentences, and names the result behind each.
            shell.thesis(page, "استعد للمناقشة")
            card = page.locator("article")
            for sentence, ask, source in ((CAUSE, "هل تُظهر دراستك أن أحد الأمرين سبب للآخر؟", "الوساطة"), (EVERYBODY, "ما الذي يسمح لك بقول ذلك عن الجميع؟", str(now["people"]))):
                page.locator(".pick").get_by_role("button", name=sentence).click()
                expect(card.get_by_role("heading").first).to_contain_text(sentence)
                expect(card.get_by_role("heading").first).to_contain_text(ask)
                button("اعرض الأرقام وما ينبغي ذكره").click()
                expect(card.locator(".vv-source").first).to_contain_text(source)
                expect(card.locator(".vv-source .link").first).to_be_visible()
                page.screenshot(path=SHOTS / f"whole-3-viva-{'cause' if sentence == CAUSE else 'everybody'}.png")
            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
        model.shutdown()
    print(f"The text of a thesis: all checks passed. {fits} statements of the right one fit, {len(faults)} planted faults and {len(wide)} claims that go too far were found. Screenshots: {SHOTS}")


if __name__ == "__main__":
    main()
