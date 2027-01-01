#!/usr/bin/env python3
"""The way from a file to the first result, in both languages: two ways to begin, what the next step is, one question about a reversed item,
and nothing that has to be found again after a look at another page.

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

BRIDGE, UI = 15103, 15104


def walk(me, work):
    page, say = me.page, me.say
    picture = lambda name: page.screenshot(path=SHOTS / f"start-{me.lang}-{name}.png")
    button = lambda en, ar, inside=page: inside.get_by_role("button", name=say(en, ar), exact=True)
    liking, gender = say("Satisfaction", "الرضا"), say("Gender", "النوع")
    back_to_question = ("Back to your question", "ارجع إلى سؤالك")
    slot = lambda name: page.locator(f".qs-slot[data-slot={name}]")
    is_open = lambda name: expect(slot(name)).to_have_attribute("aria-expanded", "true")

    def at_top():
        page.wait_for_timeout(200)
        assert page.evaluate("document.querySelector('.work-area').scrollTop") == 0

    # 1. The question about the file stands before its table. Then there are two ways to begin.
    me.file(page.locator("main .btn-primary").first, J.survey(me.lang, work / "survey.csv"), "open a file")
    use = button("Use this file", "استخدم هذا الملف")
    use.wait_for()
    assert use.bounding_box()["y"] < page.locator(".da-look").bounding_box()["y"]
    picture("1-file")
    use.click()
    ways = page.locator(".data-ways section")
    expect(ways).to_have_count(2)
    at_top()
    picture("2-two-ways")

    # 2. Hypotheses: the field is open and waits for them. The numbers that the words got stand where the map is approved.
    button("Paste the hypotheses", "الصق الفرضيات").click()
    field = page.locator(".tm-paste textarea")
    expect(field).to_be_focused()
    field.fill(say("Male and female students differ in satisfaction", "توجد فروق في الرضا بين الذكور والإناث"))
    button("Use this text", "استخدم هذا النص").click()
    page.locator(".tm-send .btn-primary").click()
    page.locator(".tm-lane").first.wait_for(timeout=60000)
    expect(page.locator(".tm-scales")).to_be_visible()
    expect(page.locator(".tm-scales")).to_contain_text(say("Agree", "أوافق"))
    picture("3-map")

    # 3. By oneself: the first gap is open, and it says which columns are not in it and why.
    shell.go(page, "data")
    button("Choose the analysis", "اختر التحليل", ways.nth(1)).click()
    page.locator(".cat-asked button").first.click()
    is_open("outcome")
    expect(page.locator(".qs-note")).to_contain_text("8")
    picture("4-gap")
    page.locator(".qs-list [role=option]").first.click()
    is_open("group")
    page.keyboard.press("Escape")
    expect(page.locator(".qs-list")).to_have_count(0)
    slot("outcome").click()
    page.locator(".qs-note button").click()

    # 4. The questionnaire, one question about the reversed item, and the way back to the question that was left.
    J.collected(me, "Every row", "كل صف")
    button("Approve these numbers", "اعتمد هذه الأرقام").click()
    J.make_axes(me, 2)
    asked = page.get_by_role("group", name=liking, exact=True)
    asked.wait_for()
    asked.scroll_into_view_if_needed()
    assert len(set(asked.get_by_role("button").evaluate_all("(all) => all.map((e) => e.className)"))) == 1, "one answer looks better than the others"
    picture("5-reversed")
    J.answer_reversed(me, liking)
    expect(asked).to_have_count(0)
    page.locator(".da-next button", has_text=say(*back_to_question)).click()
    expect(slot("outcome")).to_be_visible()

    # 5. The list: the words of a person find the analysis, and the search is still there after another page.
    shell.analyses(page)
    expect(page.locator(".cat-open")).to_contain_text(say("Open question:", "السؤال المفتوح:"))
    search = page.get_by_role("searchbox")
    search.fill(say("t-test", "اختبار ت"))
    expect(page.locator(".cat-entry").first).to_have_attribute("data-kind", "compare_groups")
    picture("6-search")
    shell.go(page, "data")
    shell.go(page, shell.ANALYSIS)
    expect(search).to_have_value(say("t-test", "اختبار ت"))
    search.press("Enter")
    J.fill(me, "outcome", liking)
    is_open("group")
    J.fill(me, "group", gender)
    expect(page.locator(".qs-list")).to_have_count(0)
    J.run(me)
    J.finished(me)

    # 6. A result: the list names it and leads back, its open tab stays, and My data shows one way on.
    tabs = page.locator(".an-answer [role=tab]")
    tabs.nth(1).click()
    shell.go(page, "data")
    expect(ways).to_have_count(0)
    shell.go(page, shell.ANALYSIS)
    expect(tabs.nth(1)).to_have_attribute("aria-selected", "true")
    page.locator(".an-back").click()
    line = page.locator(".cat-open")
    expect(line).to_contain_text(say("Open result:", "النتيجة المفتوحة:"))
    picture("7-list")
    line.get_by_role("button").click()
    expect(tabs.nth(1)).to_have_attribute("aria-selected", "true")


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
                    walk(J.Person(page, "start", lang), work)
                except Exception:
                    page.screenshot(path=SHOTS / f"start-{lang}-stuck.png")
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
