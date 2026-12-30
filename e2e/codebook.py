#!/usr/bin/env python3
"""What the columns of a file mean, from the questionnaire to the supervisor. In a made-up study of 60 families, where the
mother and the father each answered, 99 is no answer, one item is worded in reverse and a column of numbers has no names.
The person says what is not clear; then the table of definitions, the Word file and the pack of evidence say the same,
also with both parents in one row, and the pack tells which version of the meanings stands behind each result.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import csv
import io
import json
import os
import random
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW, words_of

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14971, 14972
ITEMS = ["The house is calm", "We eat together", "We talk in the evening", "We quarrel"]
AXIS, REVERSED = "Calm home", ITEMS[-1]
WORDS = {
    "en": {
        "file": "Use this file", "check": "Check the data", "missing": "Count it as no answer", "prepare": "Prepare the questionnaire",
        "review": f"Review “{AXIS}” (4 items)", "turn": f"Worded in reverse: {REVERSED}", "axis": "Save the axis", "design": "Save the answer",
        "pairs": re.compile("^Some rows are pairs"), "one": "Put them in one row", "joined": "Each row is now one unit of “family”. Units: 60",
        "papers": "Papers of the thesis", "definitions": "Definitions", "preview": "Preview", "write": "Write what the columns mean", "two": "2 columns are not clear yet", "clear": "Every column has a meaning",
        "names": "Its numbers have no names (1, 2, 3)", "meaning": "What “{}” asks or measures", "unit": "What “{}” is counted in", "save": "Save the meanings", "saved": "Saved.",
        "word": "Save in Word", "age": ["Age of the parent", "years"], "sector": "Work: 1 = public, 2 = private, 3 = none",
        "hours": "Hours of sleep in a night", "range": "A number (years)", "way": "Reversed", "version": r"Version of these definitions: ([0-9A-F]{4}-[0-9A-F]{4})",
        "pack": "Evidence pack for your supervisor", "savePack": "Save the pack", "done": re.compile("^Saved"),
        "role": "says which of the two people a row is about: father, mother", "turned": f"{AXIS} (turned round)",
        "made": f"The mean of: {', '.join(ITEMS[:3])}, {REVERSED} (turned round). From 1 to 5",
    },
    "ar": {
        "file": "استخدم هذا الملف", "check": "راجع البيانات", "missing": "اعتبرها بلا إجابة", "prepare": "جهّز الاستبيان",
        "review": f"راجع «{AXIS}» (الفقرات: 4)", "turn": f"صياغتها عكسية: {REVERSED}", "axis": "احفظ المحور", "design": "احفظ الإجابة",
        "pairs": re.compile("^بعض الصفوف أزواج"), "one": "اجمعهما في صف واحد", "joined": "كل صف الآن وحدة واحدة من «family». عدد الوحدات: 60",
        "papers": "أوراق الرسالة", "definitions": "جدول التعريفات", "preview": "معاينة", "write": "اكتب معنى الأعمدة", "two": "عمودان غير واضحين بعد", "clear": "كل عمود له معنى",
        "names": "أرقامه بلا أسماء (1، 2، 3)", "meaning": "عمّ يسأل «{}» أو ماذا يقيس", "unit": "وحدة قياس «{}»", "save": "احفظ المعاني", "saved": "تم الحفظ.",
        "word": "احفظ في Word", "age": ["عمر أحد الوالدين", "سنة"], "sector": "العمل: ١ حكومي، ٢ خاص، ٣ لا يعمل",
        "hours": "ساعات النوم في الليلة", "range": "رقم (سنة)", "way": "معكوسة", "version": r"نسخة هذه التعريفات: ([0-9A-F]{4}-[0-9A-F]{4})",
        "pack": "حزمة أدلة لمشرفك", "savePack": "احفظ الحزمة", "done": re.compile("^تم الحفظ"),
        "role": "يبيّن أي الشخصين يخصه الصف: father، mother", "turned": f"{AXIS} (معكوسة)", "made": f"متوسط: {'، '.join(ITEMS[:3])}، {REVERSED} (معكوسة). من 1 إلى 5",
    },
}
plain = lambda text: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", text)


def families():
    """Two made-up parents of each family, who are alike because they live in one house."""
    rnd = random.Random(5)
    rows = [["family", "parent", "age", "sector", *(f"{AXIS} [{i}]" for i in ITEMS)]]
    for f in range(60):
        house = rnd.gauss(0, 0.8)
        for parent in ("mother", "father"):
            level = house + rnd.gauss(0, 0.5)
            answer = lambda: min(5, max(1, round(3.2 + level + rnd.gauss(0, 0.6))))
            age = 99 if f in (7, 21, 40) and parent == "father" else 30 + (f * 7 + len(parent) + rnd.randint(0, 5)) % 25
            rows.append([f"F{f + 1:02}", parent, age, rnd.randint(1, 3), answer(), answer(), answer(), 6 - answer()])
    return "\n".join(",".join(map(str, r)) for r in rows) + "\n"


def main():
    work = Path(tempfile.mkdtemp())
    started = [subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)]

    def app(language):
        """The app with a database of its own, so that no work of the other language waits in it."""
        env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{language}.sqlite")}
        started.append(subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL))
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        return started[-1]

    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for language, w in WORDS.items():
                bridge = app(language)
                page = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2).new_page()
                page.add_init_script(f"localStorage.setItem('thesis-studio-locale', '{language}')")
                page.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page.set_default_timeout(15000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                button = lambda name: page.get_by_role("button", name=name, exact=True)
                shot = lambda name: page.screenshot(path=SHOTS / f"codebook-{language}-{name}.png", full_page=True)
                page.goto(f"http://127.0.0.1:{UI}/")
                page.locator(".home").wait_for()
                data = work / f"{language}.csv"
                data.write_text(families(), encoding="utf-8")
                page.evaluate("(f) => window.dropped('drop', [f])", str(data))
                page.locator("section.sheet .btn-primary", has_text=w["file"]).click()

                def correlate(*names):
                    shell.pick(page, "correlation")
                    form = page.locator(".an-form")
                    chosen = form.locator("input[type=checkbox]:checked")
                    while chosen.count():
                        chosen.first.uncheck()
                    for name in names:
                        form.get_by_role("checkbox", name=name).check()
                    page.locator(".da-run .btn-primary:visible").first.click()
                    expect(page.locator(".an-answer [role=tab]").first).to_be_visible(timeout=60000)
                    expect(page.locator(".an-answer [aria-busy=true]")).to_have_count(0, timeout=60000)

                # 1. What the person says while preparing: 99 is no answer, one item is worded in reverse, and the rows are pairs.
                shell.side(page, w["check"])
                page.get_by_role("button", name=w["missing"]).first.click()
                shell.side(page, w["prepare"])
                button(w["review"]).click()
                page.get_by_label(w["turn"]).check()
                button(w["axis"]).click()
                section = page.locator("section", has=page.locator("#qn-design"))
                section.get_by_role("radio", name=w["pairs"]).check()
                button(w["design"]).click()
                correlate(re.compile("^age"), re.compile(f"^{AXIS}$"))

                # 2. Both parents of a family in one row. The columns of the file are not in the data any more as they were.
                shell.side(page, w["prepare"])
                button(w["one"]).click()
                page.get_by_text(w["joined"]).wait_for()
                correlate(re.compile("^age.*mother"), re.compile("^age.*father"))

                # 3. The table of definitions asks only about what is not clear, and proposes nothing.
                def definitions():
                    shell.go(page, shell.OUTPUT)
                    shell.thesis(page, w["papers"])
                    page.get_by_role("tab", name=w["definitions"], exact=True).click()

                definitions()
                paper = page.get_by_role("region", name=w["preview"])
                fold = page.locator(".disclosure", has=page.locator(".disclosure-btn", has_text=w["write"]))
                expect(fold).to_contain_text(w["two"])
                fold.locator(".disclosure-btn").click()
                assert w["names"] in plain(fold.inner_text()), fold.inner_text()
                expect(fold.locator("li")).to_have_count(2)
                assert [b.input_value() for b in fold.locator("input").all()] == ["", "", "", ""]
                expect(button(w["save"])).to_be_disabled()
                shot("1-asked")
                old = re.search(w["version"], plain(paper.inner_text())).group(1)
                fold.get_by_label(re.compile(w["meaning"].format(".?age.?"))).fill(w["age"][0])
                fold.get_by_label(re.compile(w["unit"].format(".?age.?"))).fill(w["age"][1])
                fold.get_by_label(re.compile(w["meaning"].format(".?sector.?"))).fill(w["sector"])
                button(w["save"]).click()
                expect(fold.get_by_role("status")).to_have_text(w["saved"])
                expect(fold).to_contain_text(w["clear"])

                # 4. The table says it, and so does the Word file. Each parent still has the columns that they answered.
                expect(paper).to_contain_text(w["age"][0])
                shot("2-table")
                version = re.search(w["version"], plain(paper.inner_text())).group(1)
                assert version != old
                word = work / f"{language}.docx"
                page.evaluate("(p) => { window.pick.save = p; }", str(word))
                button(w["word"]).click()
                page.get_by_text(re.compile(re.escape(word.name))).first.wait_for()
                for told in (plain(paper.inner_text()), plain(words_of(word))):
                    for words in (w["age"][0], w["range"], w["sector"], "99", w["way"], version):
                        assert words in told, (words, told)

                # 5. A new result rests on the new meanings. The pack without answers has one codebook for each version.
                correlate(re.compile("^age.*mother"), re.compile(f"^{AXIS}.*father"))
                pack = work / f"{language}.zip"
                page.evaluate("(p) => { window.pick.save = p; }", str(pack))
                shell.go(page, shell.OUTPUT)
                shell.export_all(page, w["pack"])
                panel = page.locator(f"section[aria-label='{w['pack']}']")
                panel.get_by_role("button", name=w["savePack"]).click()
                panel.get_by_text(w["done"]).wait_for(timeout=180000)
                with zipfile.ZipFile(pack) as z:
                    text = lambda name: z.read(name).decode("utf-8-sig")
                    books = json.loads(text("study.json"))["codebooks"]
                    told = [json.loads(text(f"results/0{n}/settings.json"))["codebook"] for n in (1, 2, 3)]
                    table = {r["column"]: r for r in csv.DictReader(io.StringIO(text(f"codebook/{version}.csv")))}
                    page_text = text("README.html")
                settings = [t["version"] for t in told]
                assert [b["version"] for b in books] == settings and settings[1:] == [old, version], (books, settings)
                # The pack reads the data again and finds the version that the app saved with each result.
                assert [t["when_calculated"] for t in told] == settings, told
                assert [[(d["name"], d["what"]) for d in b["different"]] for b in books] == [[], [("parent", ["role"])], [("age", ["meaning", "unit"]), ("sector", ["meaning"])]], books
                assert all(v in page_text for v in settings)
                assert (table["age"]["meaning"], table["age"]["unit"], table["age"]["no_answer"]) == (*w["age"], "99"), table["age"]
                turned = table[REVERSED]
                assert turned["axes"] == w["turned"] and table["parent"]["role"] == w["role"], (turned, table["parent"])
                assert table[AXIS]["made"].startswith(w["made"]), table[AXIS]
                assert all(r["not_said"] == "" for r in table.values()), table

                # 6. The words are still there after the app was closed.
                page.reload()
                shell.resume(page)
                definitions()
                expect(paper).to_contain_text(w["age"][0])
                assert re.search(w["version"], plain(paper.inner_text())).group(1) == version

                # 7. In another file nothing is decided but the meaning of one column. It is there again too.
                other = work / f"{language}-other.csv"
                other.write_text("person,hours\n" + "".join(f"P{n:02},{4 + n % 5}\n" for n in range(1, 41)), encoding="utf-8")
                shell.go(page, shell.DATA)
                # The app calculates the open result once more after it was started, and takes no file until that is done.
                use = page.locator("section.sheet .btn-primary", has_text=w["file"])
                for _ in range(20):
                    page.evaluate("(f) => window.dropped('drop', [f])", str(other))
                    page.wait_for_timeout(500)
                    if use.count():
                        break
                use.click()
                expect(page.locator("section.sheet .btn-primary", has_text=w["file"])).to_have_count(0)
                definitions()
                fold.locator(".disclosure-btn").click()
                fold.get_by_label(re.compile(w["meaning"].format(".?hours.?"))).fill(w["hours"])
                button(w["save"]).click()
                expect(fold.get_by_role("status")).to_have_text(w["saved"])
                # The work is written down a moment after the last change.
                page.wait_for_timeout(1000)
                page.reload()
                shell.resume(page)
                definitions()
                expect(paper).to_contain_text(w["hours"])
                page.set_viewport_size({"width": 900, "height": 800})
                fold.locator(".disclosure-btn").click()
                page.locator(".pp-meanings").or_(fold.get_by_role("button").first).first.wait_for()
                assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
                shot("3-small")
                assert errors == [], errors
                page.close()
                bridge.kill()
                bridge.wait()
                print(f"{language}: ok")
            browser.close()
    finally:
        for s in started:
            s.kill()
    print("pictures:", SHOTS)


if __name__ == "__main__":
    main()
