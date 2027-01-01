#!/usr/bin/env python3
"""Names for the numbers of groups, such as 1 = Male, in both languages: from the line beside the question to the tables, the saved thesis and back,
with the same numbers all the way.

Needs R, Playwright for Python, and a debug build of preview_bridge. The answers are invented.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import journeys as J
import shell
from data_analysis import ROOT, SHOTS, wait
from two_languages import WINDOW

BRIDGE, UI = 15113, 15114


clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")


def coded(me, path):
    """Two groups that the file writes as 1 and 2."""
    rows = [[1 + i % 2, 20 + i * 7 % 23, 50 + i * 11 % 29 + 6 * (i % 2) + 0.5] for i in range(40)]
    return J.write(path, [[me.say("Gender", "النوع"), me.say("Age", "العمر"), me.say("Score", "الدرجة")], *rows])


def walk(me, work):
    page, say = me.page, me.say
    picture = lambda name: page.screenshot(path=SHOTS / f"names-{me.lang}-{name}.png")
    button = lambda en, ar, inside=page: inside.get_by_role("button", name=say(en, ar), exact=True)
    gender, score, male, female = say("Gender", "النوع"), say("Score", "الدرجة"), say("Male", "ذكر"), say("Female", "أنثى")
    result, thesis = page.locator(".an-answer"), work / "thesis.tsout"
    give = button("Give them names", "اكتب أسماءها")
    form = page.locator("#qn-names")
    field = lambda n: form.get_by_label(re.compile("^" + say(f"Name for {n},", f"اسم الرقم {n}،")))

    def tables():
        """Every table of the result, row by row."""
        J.run(me)
        J.finished(me)
        shell.tables(page)
        return [[clean(c) for c in row.locator("th, td").all_inner_texts()] for row in result.locator(".report-table tbody tr").all()]

    # 1. The question says that its groups are numbers, and the result without names shows them like this.
    J.open_file(me, coded(me, work / "coded.csv"))
    shell.side(page, say("Prepare the questionnaire", "جهّز الاستبيان"))
    J.collected(me, "Every row", "كل صف")
    shell.analyses(page)
    page.locator('.cat-entry[data-kind="compare_groups"]').click()
    J.fill(me, "outcome", score)
    J.fill(me, "group", gender)
    expect(give).to_be_visible()
    picture("1-asked")
    bare = tables()
    assert any("1" in row[:2] for row in bare), bare

    # 2. The way there opens the column. One name for two numbers cannot be saved.
    picture("1-result")
    give.click()
    expect(form.locator("select")).to_have_value("V1")
    expect(field(1)).to_be_visible()
    field(1).fill(male)
    field(2).fill(male)
    save = button("Save the names", "احفظ الأسماء", form)
    expect(save).to_be_disabled()
    expect(form).to_contain_text(say("Two numbers have the same name", "رقمان لهما الاسم نفسه"))
    field(2).fill(female)
    picture("2-names")
    field(2).press("Enter")
    expect(form).to_contain_text(say("The names were saved", "حُفظت الأسماء"))

    # 3. The same question with the names: every number stays.
    shell.go(page, shell.ANALYSIS)
    named = tables()
    expect(give).to_have_count(0)
    picture("3-named")
    text = clean(result.inner_text())
    assert male in text and female in text, text
    assert say("The researcher named the numbers", "لها أسماء كتبها الباحث") in text, text
    call = lambda cell: re.sub(rf"(?<!\w){female}(?!\w)", "2", re.sub(rf"(?<!\w){male}(?!\w)", "1", cell))
    assert [[call(c) for c in row] for row in named] == bare, (bare, named)

    # 4. The saved thesis keeps them.
    J.save_thesis(me, thesis)
    assert male in thesis.read_text(encoding="utf-8")
    page.reload()
    page.locator(".home").wait_for()
    shell.resume(page)
    shell.side(page, say("Check the data", "راجع البيانات"))
    done = page.locator("section", has_text=say("Names of the numbers:", "أسماء الأرقام:")).last
    expect(done).to_contain_text(female)
    done.scroll_into_view_if_needed()
    picture("4-check")

    # 5. They can be taken back, and the numbers stand there again.
    page.locator("li", has_text=say("Names of the numbers:", "أسماء الأرقام:")).get_by_role("button").click()
    expect(page.get_by_text(say("Names of the numbers:", "أسماء الأرقام:"))).to_have_count(0)
    shell.pick(page, "compare_groups")
    expect(give).to_be_visible()

    # 6. One question asked twice: with a name in only one of the two columns, the same people are still compared with themselves.
    page.reload()
    page.locator(".home").wait_for()
    shell.forget(page)
    before, after = say("Before", "قبل"), say("After", "بعد")
    twice = [[1 + (i % 3 == 0), 1 + (i % 4 == 0), i] for i in range(40)]
    J.open_file(me, J.write(work / "twice.csv", [[before, after, say("Number", "رقم")], *twice]))
    shell.analyses(page)
    page.locator('.cat-entry[data-kind="association"]').click()
    J.fill(me, "outcome", before)
    J.fill(me, "group", after)
    page.locator("input[name=da-twice]").first.check()
    bare = tables()
    give.click()
    expect(field(1)).to_be_focused()
    field(1).fill(say("Yes", "نعم"))
    field(2).fill(say("No", "لا"))
    field(2).press("Enter")
    expect(form).to_contain_text(say("The names were saved", "حُفظت الأسماء"))
    shell.go(page, shell.ANALYSIS)
    expect(page.locator("input[name=da-twice]").first).to_be_checked()
    numbers = lambda rows: [[c for c in row[1:] if re.fullmatch(r"[-<.\d%() ]+", c)] for row in rows]
    assert numbers(tables()) == numbers(bare), bare
    picture("6-twice")


def main():
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for lang in sys.argv[1:] or ("ar", "en"):
                work = Path(tempfile.mkdtemp())
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                context = browser.new_context(viewport={"width": 1366, "height": 768})
                context.add_init_script(f"localStorage.getItem('thesis-studio-locale') || localStorage.setItem('thesis-studio-locale', '{lang}')")
                context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page = context.new_page()
                page.set_default_timeout(20000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/", timeout=60000)
                page.locator(".home").wait_for(timeout=60000)
                try:
                    walk(J.Person(page, "names", lang), work)
                except Exception:
                    page.screenshot(path=SHOTS / f"names-{lang}-stuck.png")
                    raise
                assert not errors, errors
                context.close()
                bridge.terminate()
                bridge.wait()
            browser.close()
    finally:
        if bridge:
            bridge.terminate()
        vite.terminate()
    print("shorter start: ok")


if __name__ == "__main__":
    main()
