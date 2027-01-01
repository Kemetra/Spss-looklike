#!/usr/bin/env python3
"""Working with a result that is there already, in both languages: its parts are copied for Word with what belongs to them, its choices open
again without touching it, and it says which hypothesis it answers.

Needs R, Playwright for Python, and a debug build of preview_bridge. The answers are invented.
"""
import os
import re
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import journeys as J
import shell
from data_analysis import ROOT, SHOTS, wait
from two_languages import WINDOW

BRIDGE, UI = 15101, 15102
MARKS = re.compile("[\u200e\u200f\u2066-\u2069]")
LOOKS = {"app": ("App", "البرنامج", "Arial"), "spss": ("SPSS", "SPSS", "Arial"), "apa": ("Research (APA)", "الأبحاث (APA)", "Times New Roman"), "thesis": ("Thesis", "الرسالة", "")}
CLIPBOARD = """async () => {
  const [item] = await navigator.clipboard.read(), found = {};
  for (const type of item.types) {
    const blob = await item.getType(type);
    found[type] = type.startsWith("image") ? [...new Uint8Array(await blob.arrayBuffer()).slice(0, 24)] : await blob.text();
  }
  return found;
}"""


def walk(me, work):
    page, say = me.page, me.say
    picture = lambda name: page.screenshot(path=SHOTS / f"work-{me.lang}-{name}.png")
    liking, ease = say("Satisfaction", "الرضا"), say("Ease of use", "سهولة الاستخدام")
    gender, year = say("Gender", "النوع"), say("Year", "السنة الدراسية")
    plain = lambda text: MARKS.sub("", text)
    change = lambda: page.locator(".out-acts button", has_text=say("Change the choices", "غيّر الاختيارات"))
    notice = lambda: page.get_by_role("group", name=say("Change the choices", "غيّر الاختيارات"))

    def numbers():
        """The tables of every result in Output."""
        shell.go(page, shell.OUTPUT)
        said = []
        for entry in J.entries(page).all():
            entry.click()
            expect(page.locator(".main-content .report-table table").first).to_be_attached()
            said.append(page.locator(".main-content .report-table table").all_inner_texts())
        return said

    def copy(place):
        page.evaluate("() => navigator.clipboard.writeText('before')")
        place.click()
        expect(place.locator("xpath=..").get_by_role("status")).to_contain_text("Ctrl+V")
        return page.evaluate(CLIPBOARD)

    J.open_file(me, J.survey(me.lang, work / "survey.csv"))
    me.press(page.get_by_role("button", name=re.compile("^" + say("Count it as no answer", "اعتبرها بلا إجابة"))), "an age of 230 is no answer")
    me.press(page.locator(".da-next button").last, "next: prepare the questionnaire")
    J.collected(me, "Every row", "كل صف")
    me.press(me.button("Approve these numbers", "اعتمد هذه الأرقام"), "approve the numbers of the words")
    J.make_axes(me, 2)
    J.make_axis(me, liking, turned=True)
    me.press(page.locator(".da-next button").last, "next: choose the analysis")
    me.press(page.locator(".cat-asked button").first, "the question: does it differ?")
    J.fill(me, "outcome", liking)
    J.fill(me, "group", gender)
    J.run(me)
    J.finished(me)

    # 1. The sentence, the drawing and a table, from the page of the analysis.
    answer = page.locator(".an-answer")
    lead = plain(answer.locator(".summary-lead").inner_text())
    got = copy(answer.locator(".summary-claim .copy-part button"))
    assert lead in plain(got["text/plain"]), (lead, got)
    assert f'dir="{say("ltr", "rtl")}"' in got["text/html"]
    picture("1-summary")
    drawing = copy(answer.locator(".da-figure-top .copy-part button").first)["image/png"]
    width, height = struct.unpack(">II", bytes(drawing[16:24]))
    assert width == round(16 / 2.54 * 300) and height > 300, (width, height)
    shell.tables(page)
    table = answer.locator(".report-table").nth(1)
    got = copy(table.locator(".copy-part button"))
    for cell in table.locator("td").all_inner_texts():
        assert plain(cell).strip() in plain(got["text/plain"]), (cell, got["text/plain"])
    assert "<table" in got["text/html"] and "border" in got["text/html"]
    picture("2-details")

    # 2. The same numbers in every look, in its own font, from Output.
    J.fill(me, "group", year)
    J.finished(me, year)
    me.press(page.locator(".an-back"), "back to all analyses")
    J.related(me, liking, ease)
    shell.go(page, shell.OUTPUT)
    expect(J.entries(page)).to_have_count(3)
    J.entries(page).first.click()
    shown = page.locator(".main-content .report-table").first
    seen = set()
    for look, (en, ar, font) in LOOKS.items():
        if not page.locator(".look-choice").first.is_visible():
            page.locator(".look-menu > summary").click()
        page.locator(".look-choice", has=page.get_by_text(say(en, ar), exact=True)).click()
        got = copy(shown.locator(".copy-part button"))
        assert font in got["text/html"], (look, got["text/html"][:600])
        seen.add(" ".join(sorted(re.findall(r"\d+\.\d+", plain(got["text/plain"])))))
        picture(f"3-look-{look}")
    assert len(seen) == 1, seen
    page.locator(".look-choice", has=page.get_by_text(say(*LOOKS["app"][:2]), exact=True)).click()

    # A dark screen does not go to the white page of Word.
    page.evaluate("document.documentElement.dataset.theme = 'dark'")
    dark = copy(shown.locator(".copy-part button"))["text/html"]
    picture("4-dark")
    page.evaluate("document.documentElement.dataset.theme = 'light'")
    assert dark == copy(shown.locator(".copy-part button"))["text/html"]

    # 3. The choices of the first result, which stands beside them. Nothing changes until Run, and Run adds another one.
    before = numbers()
    J.entries(page).first.click()
    change().click()
    expect(page.locator(".pane-setup")).to_be_visible()
    expect(page.locator("#da-group option:checked")).to_have_text(gender)
    J.finished(me, gender)
    picture("5-choices")
    page.locator("input[name=da-ranks]").last.check()
    page.wait_for_timeout(1500)
    shell.go(page, shell.OUTPUT)
    expect(J.entries(page)).to_have_count(3)
    shell.go(page, shell.ANALYSIS)
    J.run(me)
    J.finished(me)
    assert numbers()[:3] == before
    expect(J.entries(page)).to_have_count(4)

    # 4. An axis was deleted since: a notice says so first, and the place of that axis is empty.
    shell.side(page, say("Prepare the questionnaire", "جهّز الاستبيان"))
    axis = page.locator("section", has=page.locator("#qn-axes")).locator("li", has=page.locator("strong", has_text=liking))
    me.button("Delete", "احذف", axis).click()
    page.wait_for_timeout(800)
    shell.go(page, shell.OUTPUT)
    J.entries(page).first.click()
    change().click()
    expect(notice()).to_contain_text(say("the older preparation does not come back", "والتجهيز القديم لا يرجع"))
    picture("6-notice")
    me.button("Cancel", "إلغاء", notice()).click()
    expect(notice()).to_have_count(0)
    change().click()
    me.button("Open the choices", "افتح الاختيارات", notice()).click()
    expect(page.locator("#da-group option:checked")).to_have_text(gender)
    expect(page.locator("#da-outcome")).to_have_value("")
    expect(page.locator(".da-run .btn-primary:visible")).to_be_disabled()
    picture("7-empty-gap")

    # 5. Other data are open: the notice names the file of the result, and its choices open there.
    shell.go(page, shell.DATA)
    other = J.write(work / "other.csv", [["Mark", "Hours"], *([50 + i % 17, i % 9] for i in range(40))])
    page.evaluate("(p) => Object.assign(window.pick, { open: p })", str(other))
    me.button("Open another file", "افتح ملفًا آخر").first.click()
    me.button("Use this file", "استخدم هذا الملف").click()
    page.wait_for_timeout(1000)
    shell.go(page, shell.OUTPUT)
    J.entries(page).nth(1).click()
    change().click()
    expect(notice()).to_contain_text("survey")
    picture("8-other-file")
    me.button("Open the choices", "افتح الاختيارات", notice()).click()
    expect(page.locator("#da-group option:checked")).to_have_text(year, timeout=30000)

    # 6. The result says what it answers, and the way goes there and back.
    shell.go(page, shell.OUTPUT)
    J.entries(page).nth(1).click()
    expect(page.locator(".out-places")).to_have_count(0)
    page.locator(".next-steps button").last.click()
    page.locator("main textarea").first.fill(say("Male and female students differ in satisfaction", "توجد فروق في الرضا بين الذكور والإناث"))
    me.button("Add", "أضف").click()
    page.wait_for_timeout(500)
    J.link(me, 0, liking)
    page.locator("article.cw-part").first.locator("button.link, .ch-linked button").filter(has_text=liking).first.click()
    places = page.locator(".out-places")
    expect(places).to_contain_text(say("Answers: Hypothesis 1", "تجيب عن: الفرض الأول"))
    expect(places).to_contain_text(say("Back to: the results chapter", "ارجع إلى: فصل النتائج"))
    picture("9-answers")
    places.get_by_role("button").first.click()
    expect(page.locator("article.cw-part h2 > button").first).to_have_attribute("aria-expanded", "true")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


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
                context = browser.new_context(viewport={"width": 1366, "height": 768}, permissions=["clipboard-read", "clipboard-write"])
                context.add_init_script(f"localStorage.getItem('thesis-studio-locale') || localStorage.setItem('thesis-studio-locale', '{lang}')")
                context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page = context.new_page()
                page.set_default_timeout(20000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/", timeout=60000)
                page.locator(".home").wait_for(timeout=60000)
                try:
                    walk(J.Person(page, "work", lang), work)
                except Exception:
                    page.screenshot(path=SHOTS / f"work-{lang}-stuck.png")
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
    print("work with results: ok")


if __name__ == "__main__":
    main()
