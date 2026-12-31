"""One invented study with everything that a question can meet, made by the app and by R: nothing in it is written by hand.

120 readers of 8 libraries said how they liked a reading club, and how many pages they read in a month before it and after it. The
second number is missing for some of them, so fewer people have both than answered. Of its five hypotheses

1. is answered by the correlation that it asks for,
2. compares two times of the same people, whom places hold together, and has a second test of the same answers beside the first,
3. asks for a mediator, and somebody linked a correlation to it,
4. has a result from before an axis was put together in another way,
5. had a result that was deleted.
"""
import random
import re

from playwright.sync_api import expect

import shell

WORDS = {
    "en": {
        "library": "Library", "libraries": [f"Library {c}" for c in "ABCDEFGH"], "axes": ("Enjoyment", "Ease", "Support"), "before": "Pages pretest", "after": "Pages posttest",
        "hypotheses": (
            "There is a positive relationship between Enjoyment and Ease",
            "There are differences in Pages between the pretest and the posttest",
            "Ease mediates the effect of Enjoyment on Pages posttest",
            "There is a positive relationship between Support and Enjoyment",
            "There is a positive relationship between Support and Ease",
        ),
        "file": "Use this file", "prepare": "Prepare the questionnaire", "make": "Make all 3 axes", "places": re.compile("^The people come from places"), "unit": "The column that names the place", "save": "Save the answer",
        "chapter": "Write the results chapter", "yours": "Add your hypotheses", "add": "Add", "run": "Run it", "agree": re.compile("^(I agree|Yes)"), "other": "Link another saved result",
        "calculate": "Run the analysis", "result": "Result", "see": "See the results", "edit": "Edit", "axis": "Save the axis",
    },
    "ar": {
        "library": "المكتبة", "libraries": [f"مكتبة {n}" for n in ("النخيل", "الزهور", "النهر", "الميدان", "السلام", "الوادي", "البستان", "المنار")], "axes": ("الاستمتاع", "السهولة", "الدعم"), "before": "الصفحات قبلي", "after": "الصفحات بعدي",
        "hypotheses": (
            "توجد علاقة موجبة بين الاستمتاع والسهولة",
            "توجد فروق في الصفحات بين القياس القبلي والقياس البعدي",
            "تتوسط السهولة أثر الاستمتاع في الصفحات بعدي",
            "توجد علاقة موجبة بين الدعم والاستمتاع",
            "توجد علاقة موجبة بين الدعم والسهولة",
        ),
        "file": "استخدم هذا الملف", "prepare": "جهّز الاستبيان", "make": "كوّن كل المحاور (3)", "places": re.compile("^الأشخاص من أماكن"), "unit": "العمود الذي يحدد المكان", "save": "احفظ الإجابة",
        "chapter": "اكتب فصل النتائج", "yours": "أضف فروضك", "add": "أضف", "run": "شغّله", "agree": re.compile("^موافق"), "other": "اربط نتيجة محفوظة أخرى",
        "calculate": "شغّل التحليل", "result": "النتيجة", "see": "شاهد النتائج", "edit": "عدّل", "axis": "احفظ المحور",
    },
}
READERS, PLACES = 120, 8


def answers(language):
    """The file of answers. The people of one library are a little alike, and every sixth or so did not come back after the club."""
    w, r = WORDS[language], random.Random(29)
    place = [r.gauss(0, 0.5) for _ in range(PLACES)]
    item = lambda level: str(min(5, max(1, round(3 + 0.9 * level + r.gauss(0, 0.6)))))
    lines = [",".join([w["library"], *(f"{a} {i}" for a in w["axes"] for i in (1, 2, 3)), w["before"], w["after"]])]
    for n in range(READERS):
        at = n % PLACES
        liking = place[at] + r.gauss(0, 0.9)
        ease = 0.5 * liking + r.gauss(0, 0.8)
        support = 0.4 * liking + 0.3 * ease + r.gauss(0, 0.8)
        before = 60 + 9 * place[at] + r.gauss(0, 14)
        after = "" if r.random() < 0.16 else f"{before + 6 + 5 * ease + r.gauss(0, 11):.1f}"
        lines.append(",".join([w["libraries"][at], *(item(x) for x in (liking, ease, support) for _ in range(3)), f"{before:.1f}", after]))
    return "\n".join(lines) + "\n"


def _approve(page, w):
    """The analysis that the words of a hypothesis ask for: it is shown, and runs after a yes."""
    page.get_by_role("button", name=w["agree"]).click()
    page.get_by_role("button", name=w["see"], exact=True).click(timeout=40000)
    page.locator(".tm-results").wait_for()


def make(app, work, language):
    """Goes the whole way through the app, and leaves the study open in it. Returns the file of answers."""
    w, page = WORDS[language], app.page
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)
    data = work / "club.csv"
    data.write_text(answers(language), encoding="utf-8")
    app.pick(open=data)
    shell.file_menu(page, "open")
    button(w["file"]).click()

    # The people come from libraries, and nine questions make three axes.
    shell.side(page, w["prepare"])
    section = page.locator("section", has=page.locator("#qn-design"))
    section.get_by_role("radio", name=w["places"]).check()
    section.get_by_label(w["unit"]).select_option(label=w["library"])
    button(w["save"], section).click()
    expect(section.get_by_role("radio")).to_have_count(0)
    page.wait_for_timeout(600)
    axes = page.locator("section", has=page.locator("#qn-axes"))
    button(w["make"], axes).click()
    support = axes.locator("li", has_text=w["axes"][2])
    support.wait_for()

    shell.thesis(page, w["chapter"])
    page.get_by_label(w["yours"]).fill("\n".join(w["hypotheses"]))
    button(w["add"]).click()
    # The third one stays without its own analysis.
    for n in (0, 1, 3, 4):
        shell.thesis(page, w["chapter"])
        button(w["run"], shell.part(page, n)).click()
        _approve(page, w)
    shell.thesis(page, w["chapter"])
    third = shell.part(page, 2)
    third.get_by_role("combobox", name=w["other"]).select_option(index=1)

    # The same two times once more, by ranks: another test of the same people stands beside the first one.
    shell.pick(page, "repeated")
    for name in (w["before"], w["after"]):
        box = page.locator(".an-form").get_by_label(name, exact=True)
        if not box.is_checked():
            box.check()
    page.locator("input[name=da-ranks]").nth(1).check()
    button(w["calculate"]).click()
    expect(page.locator(".an-answer")).to_be_visible(timeout=40000)
    expect(page.locator(f"section[aria-label='{w['result']}']")).to_have_attribute("aria-busy", "false", timeout=40000)
    shell.thesis(page, w["chapter"])
    shell.part(page, 1).get_by_role("combobox", name=w["other"]).select_option(index=4)

    # One question less in the last axis: what rests on it is old now. Then the result of the last hypothesis goes from the list.
    shell.side(page, w["prepare"])
    button(w["edit"], support).click()
    axes.get_by_label(f"{w['axes'][2]} 3", exact=True).first.uncheck()
    button(w["axis"], axes).click()
    page.wait_for_timeout(600)
    shell.go(page, shell.OUTPUT)
    expect(app.entries).to_have_count(9)  # each analysis with the note of its plan
    app.entries.nth(7).click()
    shell.result_menu(page, "remove")
    expect(app.entries).to_have_count(8)
    return data
