#!/usr/bin/env python3
"""What could mislead about one result, in both languages: the answer about the same people stays with its groups, another choice never
takes the place of a result without a word, two results never share a name, and only what came of the last save is said.

Needs R, Playwright for Python, and a debug build of preview_bridge. The answers are invented.
"""
import os
import random
import re
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import journeys as J
import shell
from data_analysis import ROOT, SHOTS, wait
from two_languages import WINDOW

BRIDGE, UI = 15011, 15012
P = re.compile(r"p\s*[=<]\s*\.?0?\.\d+")
MARKS = re.compile("[\u200e\u200f\u2066-\u2069]")


def answers(path):
    """Before and after of the same people, one under the other, and their gender."""
    rnd, rows = random.Random(1), [["Gender", "Time", "Score"]]
    for _ in range(60):
        gender, before = rnd.choice(["F", "M"]), rnd.gauss(50, 8)
        rows += [[gender, "Before", round(before)], [gender, "After", round(before + 3 + rnd.gauss(0, 3))]]
    return J.write(path, rows)


def walk(me, work):
    page, say = me.page, me.say
    shown = page.locator(".an-answer")
    note = page.locator(".ways-note")
    picture = lambda name: page.screenshot(path=SHOTS / f"choice-{me.lang}-{name}.png")
    button = lambda en, ar, inside=page: inside.get_by_role("button", name=say(en, ar), exact=True)
    first = lambda: MARKS.sub("", P.search(shown.inner_text())[0])

    J.open_file(me, answers(work / "before-after.csv"))
    page.get_by_role("button", name=re.compile("^" + say("Choose the analysis", "اختر التحليل"))).first.click()
    page.locator(".cat-asked button").first.click()
    J.fill(me, "outcome", "Score")
    J.fill(me, "group", "Gender")
    page.get_by_text(say("No, different people", "لا، أشخاص مختلفون"), exact=True).click()
    J.run(me)
    J.finished(me)
    expect(shown.locator("p", has_text="Gender").first).to_be_visible()
    means = first()

    # 1. Ranks in the place of means: both are told of, here and in Output, and the earlier numbers open with one press.
    shell.choices(page)
    averages, ranks = page.locator("input[name=da-ranks]").first, page.locator("input[name=da-ranks]").last
    ranks.check()
    expect(note).to_contain_text(say("two ways: means, then ranks", "بطريقتين: المتوسطات، ثم الرتب"), timeout=60000)
    assert first() != means
    picture("1-told")
    button("Show the earlier result", "اعرض النتيجة السابقة", note).click()
    expect(J.entries(page)).to_have_count(1)
    earlier = page.locator("#out-earlier")
    expect(earlier.get_by_role("button").first).to_have_attribute("aria-expanded", "true")
    expect(earlier.get_by_role("button").first).to_be_focused()
    expect(earlier.get_by_role("button").first).to_contain_text(say("with means, beside the one with ranks", "(المتوسطات) بجانب النتيجة الآن (الرتب)"))
    assert means in MARKS.sub("", earlier.inner_text()), (means, earlier.inner_text())
    picture("2-earlier")
    # Closed by hand, and opened again by the same button.
    earlier.get_by_role("button").first.click()
    button("Show the earlier result", "اعرض النتيجة السابقة", note).click()
    expect(earlier.get_by_role("button").first).to_have_attribute("aria-expanded", "true")

    # 2. Back to the means: one entry still, and the ranks are told of.
    shell.go(page, shell.ANALYSIS)
    shell.choices(page)
    averages.check()
    page.wait_for_timeout(1500)
    assert first() == means
    expect(note).to_be_visible()

    # 3. Without updates, another level of confidence is asked for with Run: two entries, and each says which it is.
    page.get_by_role("checkbox", name=re.compile(say("Update", "حدّث|تحديث"))).first.uncheck()
    ranks.check()
    page.wait_for_timeout(300)
    J.run(me)
    J.finished(me)
    shell.go(page, shell.OUTPUT)
    expect(J.entries(page)).to_have_count(2)
    names = [MARKS.sub("", x) for x in J.entries(page).all_inner_texts()]
    assert say("(means)", "(المتوسطات)") in names[0] and say("(ranks)", "(الرتب)") in names[1], names
    picture("3-names")

    # 4. One true message of a save. The first goes well, the second is refused, the third, from another page, goes well.
    shell.go(page, shell.ANALYSIS)
    good, bad = work / "good.docx", work / "open-in-word.docx"
    bad.mkdir()
    (bad / "x").write_text("x")
    green, red = page.locator(".saved-files:visible"), page.locator("[role=alert]:visible")

    def save(place, path):
        page.evaluate("(path) => (window.pick.save = path)", str(path))
        place.click()

    word = page.locator(".rw-actions button", has_text="Word")
    save(word, good)
    expect(green).to_have_count(1)
    save(word, bad)
    expect(red).to_have_count(1)
    expect(green).to_have_count(0)
    picture("4-refused")
    shown.locator("[role=tab]").last.click()
    save(page.locator(".publish-files button").first, good)
    expect(green).to_have_count(1)
    expect(red).to_have_count(0)
    shell.go(page, shell.OUTPUT)
    page.locator(".out-acts .menu > button").first.click()
    save(page.locator(".out-acts .act-list [data-name]").first, bad)
    expect(red).to_have_count(1)
    expect(green).to_have_count(0)
    shell.go(page, shell.ANALYSIS)
    shown.locator("[role=tab]").first.click()
    save(word, good)
    expect(green).to_have_count(1)
    expect(red).to_have_count(0)
    # The data for SPSS, from the File menu: refused, and then a file of results that goes well.
    page.evaluate("(path) => (window.pick.save = path)", str(bad))
    shell.file_menu(page, "spss")
    expect(red).to_have_count(1)
    expect(green).to_have_count(0)
    save(word, good)
    expect(green).to_have_count(1)
    expect(red).to_have_count(0)

    # 5. Before and after are the same people: the answer about the men and women does not go along, and nothing runs until there is one.
    page.get_by_role("checkbox", name=re.compile(say("Update", "حدّث|تحديث"))).first.check()
    J.fill(me, "group", "Time")
    asked = page.locator("input[name=da-paired]")
    expect(asked).to_have_count(2)
    page.wait_for_timeout(2500)
    assert not any(asked.nth(i).is_checked() for i in range(2))
    expect(page.locator(".da-run .btn-primary:visible")).to_be_disabled()
    picture("5-asked-again")
    shell.go(page, shell.OUTPUT)
    expect(J.entries(page)).to_have_count(2)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def main():
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            for lang in ("ar", "en"):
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
                page.locator(".home").wait_for()
                try:
                    walk(J.Person(page, "choice", lang), work)
                except Exception:
                    page.screenshot(path=SHOTS / f"choice-{lang}-stuck.png")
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
    print("another choice: ok")


if __name__ == "__main__":
    main()
