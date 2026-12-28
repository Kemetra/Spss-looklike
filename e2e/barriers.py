#!/usr/bin/env python3
"""Barriers for people who use a keyboard or a screen reader, or who see little: axe-core looks at every page, in both languages, light and dark.

It looks at each page of an empty app, at the way of a questionnaire from the file to the chapter, and at the form of every analysis in the list. Anything new
that it finds stops the script. What it cannot decide, mostly the contrast of text over another layer, does not: that is counted and written to
barriers.json in the folder of SHOTS, for a person to look at. It finds only what a program can see, such as a button without a name or pale text, so it does not show that the
app is free of barriers. axe-core (MPL-2.0) comes with axe-playwright-python (MIT). Both are used only here and are not part of the app.

  python e2e/barriers.py [en|ar]

Needs R, Playwright and axe-playwright-python for Python, and a debug build of preview_bridge.
"""
import json
import re

from axe_playwright_python.sync_playwright import Axe

import journeys
import shell
from data_analysis import SHOTS

journeys.BRIDGE, journeys.UI = 14963, 14964
AXE = Axe()
RULES = {"runOnly": {"type": "tag", "values": ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]}}
# What axe-core says and what is no barrier here, each as narrow as its reason.
KNOWN = {
    # The cards of the thesis map show a hint, such as "Word file". A screen reader hears it as the description, after the name that is also on the card.
    "label-content-name-mismatch": "(e) => e.matches('.tm-file > button') && e.ariaLabel.includes(e.querySelector('strong').innerText.trim())",
    # The corner of a table, above the names of its rows, is empty as in SPSS and in APA.
    "empty-table-header": "(e) => e.matches('thead > tr:first-child > th:first-child')",
    # In a list of columns the whole row is the label of its box and can be pressed. axe-core measures only what the box has free around it, also where
    # the button to run the analysis, which stays in sight, lies over the end of the list.
    "target-size": "(e) => e.matches('label.da-check > input') && e.offsetHeight >= 16 && e.parentElement.offsetHeight >= 24",
}
found, unsure, looked = {}, {}, []


def look(page, where):
    page.wait_for_timeout(300)
    for theme in ("light", "dark"):
        page.evaluate("(dark) => { if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }", theme == "dark")
        page.wait_for_timeout(200)
        said = AXE.run(page, options=RULES).response
        # A page that was not there yet would have nothing wrong with it.
        assert len(said["passes"]) > 20, f"{where}: axe-core saw almost nothing"
        looked.append((where, theme))
        for rule in said["violations"]:
            for node in rule["nodes"]:
                known = KNOWN.get(rule["id"])
                if known and page.locator(node["target"][0]).first.evaluate(known):
                    continue
                found.setdefault((rule["id"], node["html"][:200]), {"rule": rule["help"], "impact": rule["impact"], "why": node["failureSummary"], "at": []})["at"].append(f"{where}, {theme}")
        for rule in said["incomplete"]:
            for node in rule["nodes"]:
                unsure.setdefault((rule["id"], node["html"][:200]), f"{where}, {theme}")
    page.evaluate("() => { delete document.documentElement.dataset.theme; }")


def pages(me, work, new):
    p = me.page
    for menu in ("home", "map", "plan", "data", "analyse", "outputs", "writing", "scripts", "study", "checks", "settings"):
        shell.go(p, menu)
        look(p, f"{me.lang} {menu}, empty")

    shell.go(p, "scripts")
    me.press(p.get_by_role("tab", name=me.say("A screen for any command", "شاشة لأي أمر")), "a screen for any command")
    p.locator("#cs-query").fill("quade")
    me.press(p.locator(".cs-command", has_text="stats::quade.test"), "a command")
    me.press(me.button("Where this method comes from, and a test case", "مصدر هذه الطريقة ومثال لتجربتها"), "a method of one's own")
    me.press(me.button("Add a test case", "أضف مثالًا"), "add a test case")
    p.get_by_label(me.say("The table of the example", "جدول المثال")).fill("A\tB\n5\t4\n1\t3")
    look(p, f"{me.lang} method of one's own")

    p = me.page = new()
    liking, ease = me.say("Satisfaction", "الرضا"), me.say("Ease of use", "سهولة الاستخدام")
    journeys.open_file(me, journeys.survey(me.lang, work / "survey.csv"))
    look(p, f"{me.lang} check the data")
    me.press(p.locator(".da-next button").last, "next: prepare the questionnaire")
    look(p, f"{me.lang} prepare the questionnaire")
    journeys.collected(me, "Every row", "كل صف")
    me.press(me.button("Approve these numbers", "اعتمد هذه الأرقام"), "approve the numbers of the words")
    journeys.make_axis(me, liking, turned=True)
    journeys.make_axis(me, ease)
    me.press(p.locator(".da-next button").last, "next: choose the analysis")
    look(p, f"{me.lang} list of analyses")
    kinds = p.locator(".cat-entry").evaluate_all("(all) => [...new Set(all.map((e) => e.dataset.kind))]")
    assert len(kinds) > 30
    for kind in kinds:
        shell.pick(p, kind)
        look(p, f"{me.lang} form of {kind}")
    shell.analyses(p)
    me.press(p.locator(".cat-asked button").first, "the question: does it differ?")
    me.press(p.locator(".qs-slot[data-slot=outcome]"), "open the gap")
    look(p, f"{me.lang} list in the question")
    p.keyboard.press("Escape")
    journeys.fill(me, "outcome", liking)
    journeys.fill(me, "group", me.say("Gender", "النوع"))
    journeys.run(me)
    journeys.finished(me)
    look(p, f"{me.lang} result")
    shell.tables(p)
    look(p, f"{me.lang} result with its tables")
    p.locator(".an-answer").get_by_role("tab").first.click()
    journeys.chapter(me, [me.say("Male and female students differ in satisfaction", "توجد فروق في الرضا بين الذكور والإناث")])
    look(p, f"{me.lang} chapter")
    for menu in ("home", "map", "plan", "outputs"):
        shell.go(p, menu)
        look(p, f"{me.lang} {menu}, with a study")
    me.press(p.locator(".topbar").get_by_role("button", name=me.say("Ask or change", "اسأل أو اطلب"), exact=True), "ask or change")
    look(p, f"{me.lang} ask or change")


if __name__ == "__main__":
    journeys.main({"pages": pages})
    (SHOTS / "barriers.json").write_text(json.dumps({"found": [{"id": rule, "html": html, **more} for (rule, html), more in found.items()], "undecided": [{"id": rule, "html": html, "at": at} for (rule, html), at in unsure.items()]}, ensure_ascii=False, indent=1), encoding="utf-8")
    for (rule, html), more in found.items():
        print(f"{rule} ({more['impact']}): {more['rule']}\n  {html}\n  {re.sub(chr(10) + ' *', ' ', more['why'])}\n  {len(more['at'])} times, first at: {more['at'][0]}")
    print(f"Barriers: axe-core looked {len(looked)} times and found {len(found)}. It could not decide about {len(unsure)}, which are for a person to look at.")
    assert not found
