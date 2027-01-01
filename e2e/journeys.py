#!/usr/bin/env python3
"""How many steps a whole study takes: four made-up studies from the file to the thesis that is opened again, then an empty app and things that go wrong.

Every journey takes the shortest way that the pages offer, in both languages, and is counted while it is walked. What each column means, what was
found, and the numbers to compare a change with are in docs/plans/2026-12-27-steps-of-whole-journeys.md.

  python e2e/journeys.py             everything
  python e2e/journeys.py en pairs    only this language, or only these journeys

Needs R, Playwright for Python, and a debug build of preview_bridge. The table is also written to journeys.json in the folder of SHOTS.
"""
import csv
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, SHOTS, wait
from two_languages import WINDOW

BRIDGE, UI = 14965, 14966
# Seconds of the keystroke-level model (Card, Moran and Newell, 1980): decide, point, press and let go, one letter, a hand to the keyboard or back.
DECIDE, POINT, CLICK, LETTER, HAND = 1.35, 1.1, 0.2, 0.28, 0.4
AGREE = {
    "en": ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"],
    "ar": ["لا أوافق بشدة", "لا أوافق", "محايد", "أوافق", "أوافق بشدة"],
}
# The app says this where it does not name what is missing before an analysis can run.
VAGUE = {"en": "Complete the choices above this button first.", "ar": "أكمل الاختيارات التي فوق هذا الزر أولًا."}
MARKS = re.compile("[\u200e\u200f\u2066-\u2069]")

# In the middle of the place, is it this place that a person sees and would press?
SEEN = """e => { const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return 'scroll';
  const top = document.elementFromPoint(x, y);
  if (!top || e.contains(top) || top.contains(e) || [...(e.labels ?? [])].some((l) => l.contains(top))) return '';
  return top.closest('.thesis-notice') ? 'covered' : 'scroll'; }"""


class Person:
    """Somebody at the app who does one thing after the other. Each of them is a step, and what it cost is kept."""

    def __init__(self, page, name, lang):
        self.page, self.name, self.lang = page, name, lang
        self.steps, self.said, self.vague = [], [], []
        self.waited = self.hands = 0.0
        self.scrolls = self.covered = self.menus = 0

    def say(self, en, ar):
        return en if self.lang == "en" else ar

    def button(self, en, ar, inside=None):
        return (inside or self.page).get_by_role("button", name=self.say(en, ar), exact=True)

    def _look(self):
        """What the page says at this moment and did not say before."""
        for kind, places in (("error", "[role=alert]:visible, .callout-err:visible"), ("caution", ".callout-warn:visible")):
            for text in self.page.locator(places).all_inner_texts():
                text = " ".join(MARKS.sub("", text).split())
                if text and text not in [t for _, t, _ in self.said]:
                    self.said.append((kind, text, len(self.steps)))
        still = self.page.locator("#da-still:visible")
        if still.count() and still.inner_text() == VAGUE[self.lang]:
            title = self.page.locator(".an-title").first.inner_text()
            if title not in self.vague:
                self.vague.append(title)

    def until(self, place, timeout=180):
        """Waits for the app, and counts how long it took."""
        begin = time.perf_counter()
        expect(place).to_be_visible(timeout=timeout * 1000)
        self.waited += time.perf_counter() - begin
        return place

    def _reach(self, place, what):
        begin = time.perf_counter()
        expect(place).to_be_visible(timeout=60000)
        expect(place).to_be_enabled(timeout=60000)
        self.waited += time.perf_counter() - begin
        self._look()
        seen = place.evaluate(SEEN)
        self.scrolls += seen == "scroll"
        self.covered += seen == "covered"
        # The menu is the way on only where the page itself has none.
        self.menus += place.evaluate("e => !!e.closest('[data-menu]')")
        self.steps.append({"what": what, "seen": seen or "in view"})

    def press(self, place, what):
        self._reach(place, what)
        self.hands += DECIDE + POINT + CLICK
        place.click()

    def tick(self, place, what):
        self._reach(place, what)
        self.hands += DECIDE + POINT + CLICK
        place.check()

    def pick(self, place, what, **option):
        """A choice from a list: one press opens it and one takes the answer. It counts as one step."""
        self._reach(place, what)
        self.hands += DECIDE + 2 * (POINT + CLICK)
        place.select_option(**option)

    def write(self, place, text, what):
        self._reach(place, what)
        self.hands += DECIDE + POINT + CLICK + 2 * HAND + len(text) * LETTER
        place.fill(text)

    def paste(self, place, text, what):
        """Text that the person has in another file already."""
        self._reach(place, what)
        self.hands += DECIDE + POINT + CLICK + 2 * HAND + 2 * LETTER
        place.fill(text)

    def file(self, place, path, what, save=False):
        """A press that opens the file window of Windows, and the file that is chosen there: two steps."""
        self.page.evaluate("(p) => Object.assign(window.pick, p)", {"save" if save else "open": str(path)})
        self.press(place, what)
        self.steps.append({"what": "the file window", "seen": "in view"})
        self.hands += DECIDE + POINT + 2 * CLICK

    def counted(self):
        self._look()
        kinds = [k for k, _, _ in self.said]
        return {
            "journey": self.name, "language": self.lang, "steps": len(self.steps), "scrolls": self.scrolls, "covered": self.covered, "menu": self.menus,
            "vague": len(self.vague), "errors": kinds.count("error"), "cautions": kinds.count("caution"), "app": round(self.waited, 1), "hands": round(self.hands),
            "vagueAt": self.vague, "said": self.said, "way": self.steps,
        }


# The made-up studies


def answer(rnd, level, spread=0.8):
    return min(5, max(1, round(3.4 + 0.8 * level + rnd.gauss(0, spread))))


def write(path, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(rows)
    return path


def survey(lang, path):
    """160 students, two axes of four questions answered in words. One question is worded in reverse, and one age is a slip of the hand."""
    rnd, en = random.Random(7), lang == "en"
    axes = {
        "Satisfaction" if en else "الرضا": ["I am glad I used the site", "It met my needs", "I would use it again", "I find the site confusing"] if en else ["أنا سعيد باستخدام الموقع", "الموقع يلبي حاجتي", "سأستخدمه مرة أخرى", "أجد الموقع مربكًا"],
        "Ease of use" if en else "سهولة الاستخدام": ["The menus are clear", "I find things quickly", "The pages open fast", "The words are simple"] if en else ["القوائم واضحة", "أجد ما أريد بسرعة", "الصفحات تفتح بسرعة", "الكلمات بسيطة"],
    }
    sexes, years = (["Female", "Male"], ["First", "Second", "Third"]) if en else (["أنثى", "ذكر"], ["الأولى", "الثانية", "الثالثة"])
    rows = [[*(["Time", "Gender", "Age", "Year"] if en else ["الوقت", "النوع", "العمر", "السنة الدراسية"]), *(f"{axis} [{q}]" for axis, questions in axes.items() for q in questions)]]
    for i in range(160):
        ease = rnd.gauss(0, 1)
        liking = 0.6 * ease + 0.35 * (i % 3) - 0.3 + rnd.gauss(0, 0.7)
        likes = [answer(rnd, liking) for _ in range(4)]
        likes[3] = 6 - likes[3]
        person = [f"2026-01-{1 + i // 24:02} {i % 24:02}:10", sexes[rnd.random() < 0.5], rnd.randint(18, 27), years[i % 3]]
        rows.append([*person, *(AGREE[lang][a - 1] for a in [*likes, *(answer(rnd, ease) for _ in range(4))])])
    rows[25][2] = 230
    return write(path, rows)


def families(lang, path):
    """A mother and a father in each of 60 families, one under the other."""
    rnd, en = random.Random(11), lang == "en"
    axes = {
        "Trust" if en else "الثقة": ["I rely on my colleague", "We keep our promises", "I hide problems from my colleague"] if en else ["أعتمد على زميلي", "نفي بوعودنا", "أخفي المشكلات عن زميلي"],
        "Support" if en else "الدعم": ["I get help in time", "My effort is seen", "We share the work"] if en else ["أجد المساعدة في وقتها", "جهدي مقدّر", "نتقاسم العمل"],
    }
    rows = [[*(["Family", "Role"] if en else ["الأسرة", "الصفة"]), *(f"{axis} [{q}]" for axis, questions in axes.items() for q in questions)]]
    for b in range(60):
        place = rnd.gauss(0, 0.8)
        for k, role in enumerate(["Mother", "Father"] if en else ["الأم", "الأب"]):
            level = place + rnd.gauss(0, 0.6) + 0.4 * (k == 0)
            trust = [answer(rnd, level) for _ in range(3)]
            trust[2] = 6 - trust[2]
            support = 0.5 * level + rnd.gauss(0, 0.8)
            rows.append([f"{'Family' if en else 'أسرة'} {b + 1}", role, *trust, *(answer(rnd, support, 0.6) for _ in range(3))])
    return write(path, rows)


# What leads to each axis: 18 arrows between 12 axes in four layers.
ARROWS = {5: [1, 2], 6: [2, 3], 7: [3, 4], 8: [4, 1], 9: [5, 6], 10: [6, 7], 11: [7, 8], 12: [9, 10, 11, 5]}


def axes_file(path):
    rnd = random.Random(5)
    rows = [[f"A{a}_{i}" for a in range(1, 13) for i in (1, 2, 3)]]
    for _ in range(300):
        level = {}
        for a in range(1, 13):
            level[a] = sum(0.42 * level[b] for b in ARROWS.get(a, [])) + rnd.gauss(0, 0.8 if a in ARROWS else 1)
        rows.append([answer(rnd, level[a], 0.6) for a in range(1, 13) for _ in range(3)])
    return write(path, rows)


# The parts that the journeys share


def open_file(me, path):
    me.file(me.page.locator("main .btn-primary").first, path, "open a file")
    me.press(me.button("Use this file", "استخدم هذا الملف"), "use this file")


def collected(me, en, ar):
    """The question on which the right analysis depends."""
    me.tick(me.page.get_by_role("radio", name=re.compile("^" + me.say(en, ar))), "how the answers were collected")
    me.press(me.button("Save the answer", "احفظ الإجابة"), "save this answer")


def make_axis(me, name, turned=False):
    me.press(me.page.get_by_role("button", name=re.compile("^" + me.say(f"Review “{name}”", f"راجع «{name}»"))), f"review the axis {name}")
    me.press(me.button("Save the axis", "احفظ المحور"), "save the axis")
    if turned:
        me.press(me.button("Turn them round and save", "اقلبها واحفظ"), "turn the reversed question round")
    me.until(me.page.locator("#qn-axes").locator("xpath=ancestor::section").locator("strong", has_text=name).first)


def make_axes(me, count):
    """All axes that the names of the columns show, with one press. What needs a person's look stays behind."""
    both = me.button("Make both axes", "كوّن المحورين")
    me.press(both if count == 2 else me.button(f"Make all {count} axes", f"كوّن كل المحاور ({count})"), "make all the axes")


def answer_reversed(me, name):
    """The one question about an axis that has an item worded in reverse."""
    me.press(me.page.get_by_role("group", name=name, exact=True).get_by_role("button", name=me.say("Yes, turn it round and save the axis", "نعم، اقلبها واحفظ المحور"), exact=True), "turn the reversed item round and save")
    me.until(me.page.locator("#qn-axes").locator("xpath=ancestor::section").locator("strong", has_text=name).last)


def finished(me, name=None):
    """The result is there and belongs to these columns."""
    answer_ = me.page.locator(".an-answer")
    me.until(answer_.locator("[role=tab]").first)
    if name:
        me.until(answer_.locator("p", has_text=name).first)
    begin = time.perf_counter()
    expect(answer_.locator("[aria-busy=true]")).to_have_count(0, timeout=180000)
    me.waited += time.perf_counter() - begin


def run(me):
    me.press(me.page.locator(".da-run .btn-primary:visible"), "run")


def open_gap(me, slot):
    """The list of a gap. In a question that was just begun, the next empty one is open by itself."""
    gap = me.page.locator(f".qs-slot[data-slot={slot}]")
    gap.wait_for()
    me.page.wait_for_timeout(150)
    if gap.get_attribute("aria-expanded") != "true":
        me.press(gap, f"open the gap {slot}")


def fill(me, slot, name):
    """A gap in the question: open its list, take the column."""
    open_gap(me, slot)
    me.press(me.page.locator(".qs-list [role=option]").filter(has=me.page.get_by_text(name, exact=True)), f"take {name}")


def related(me, *names):
    """The question of how columns go together, to its result."""
    me.press(me.page.locator(".cat-asked button").nth(1), "the question: how are they related?")
    open_gap(me, "chosen")
    expect(me.page.locator(".qs-list input:checked")).to_have_count(0)
    for name in names:
        me.tick(me.page.locator(".qs-list").get_by_label(name, exact=True), f"take {name}")
    me.press(me.page.locator(".qs-list").get_by_role("button", name=me.say("Done", "تم"), exact=True), "close the list")
    run(me)
    finished(me)


def chapter(me, hypotheses):
    """From the result to the results chapter, with the hypotheses of the research plan. Returns how many of them the app matched by itself."""
    me.press(me.page.locator(".next-steps button").last, "link it to its hypothesis")
    me.paste(me.page.locator("main textarea").first, "\n".join(hypotheses), "paste the hypotheses")
    me.press(me.button("Add", "أضف"), "add them")
    expect(me.page.locator("article.cw-part")).to_have_count(len(hypotheses))
    together = me.page.get_by_role("button", name=re.compile("^" + me.say("Link the chosen ones", "اربط ما اخترته")))
    me.page.wait_for_timeout(300)
    matched = 0
    if together.count():
        matched = int(re.search(r"\d+", MARKS.sub("", together.inner_text()))[0])
        me.press(together, "link the results that fit")
    return matched


def waiting(me):
    """The hypotheses that have no result yet."""
    return me.page.locator("article.cw-part").filter(has=me.page.locator("h2", has_text=re.compile(me.say("Not tested yet", "لم [يت]ُختبر بعد"))))


def link(me, hypothesis, result):
    """A hypothesis that has no result yet: open it, and take the result that the app offers there, or look for it in the list. Says whether it was offered."""
    part = me.page.locator("article.cw-part").nth(hypothesis)
    head = part.locator("h2 > button")
    me.page.wait_for_timeout(300)
    if head.get_attribute("aria-expanded") == "false":
        me.press(head, f"open hypothesis {hypothesis + 1}")
        me.page.wait_for_timeout(300)
    offered = part.locator(".ch-suggest .row-wrap", has_text=result).get_by_role("button")
    if offered.count():
        me.press(offered.first, f"link the result that the app offers for hypothesis {hypothesis + 1}")
        return True
    results_ = part.locator("select").last
    names = [MARKS.sub("", x) for x in results_.locator("option").all_inner_texts()]
    me.pick(results_, f"find the result for hypothesis {hypothesis + 1} in the list", index=next(i for i, x in enumerate(names) if result in x))
    return False


def decided(me, count):
    """No hypothesis is left without a decision."""
    expect(me.page.locator("article.cw-part")).to_have_count(count)
    expect(waiting(me)).to_have_count(0)


def hand_in(me, work, name):
    """The chapter in Word, and the thesis as a file."""
    word, thesis = work / f"{name}.docx", work / f"{name}.tsout"
    me.file(me.button("Save it in Word", "احفظه في Word"), word, "save the chapter in Word", save=True)
    me.until(me.page.get_by_text(word.name).first)
    save_thesis(me, thesis)
    with zipfile.ZipFile(word) as z:
        assert len(z.read("word/document.xml")) > 5000
    return thesis


def save_thesis(me, thesis, known=False):
    place = me.page.locator(".topbar").get_by_role("button", name=me.say("Save the changes" if known else "Save the thesis", "احفظ التغييرات" if known else "احفظ الرسالة"), exact=True)
    if known:
        me.press(place, "save the changes")
    else:
        me.file(place, thesis, "save the thesis", save=True)
    me.until(me.page.locator(".top-thesis").get_by_text(me.say("Saved", "محفوظة")))


def entries(page):
    return page.locator(".sidepanel .outline-item:not(.out-table)")


def results(page):
    """Every result with what it says, to compare before and after. This looks and is no step."""
    shell.go(page, shell.OUTPUT)
    said = []
    for entry in entries(page).all():
        entry.click()
        # A note, such as the one about a change after the results, has words in place of a table.
        words = page.locator(".main-content table, .main-content textarea")
        expect(words.first).to_be_attached()
        said.append(words.evaluate_all("(all) => all.map((e) => e.value ?? e.innerText)"))
    assert said and all(said)
    return said


# The four studies


def questionnaire(me, work, new):
    """Answers in words to numbers and two axes, three analyses, the chapter, the file, and all of it again in an app that knows nothing."""
    p = me.page
    liking, ease = me.say("Satisfaction", "الرضا"), me.say("Ease of use", "سهولة الاستخدام")
    open_file(me, survey(me.lang, work / "survey.csv"))
    me.press(p.get_by_role("button", name=re.compile("^" + me.say("Count it as no answer", "اعتبرها بلا إجابة"))), "an age of 230 is no answer")
    me.press(p.locator(".da-next button").last, "next: prepare the questionnaire")
    collected(me, "Every row", "كل صف")
    me.press(me.button("Approve these numbers", "اعتمد هذه الأرقام"), "approve the numbers of the words")
    make_axes(me, 2)
    answer_reversed(me, liking)
    me.press(p.locator(".da-next button").last, "next: choose the analysis")
    me.press(p.locator(".cat-asked button").first, "the question: does it differ?")
    fill(me, "outcome", liking)
    fill(me, "group", me.say("Gender", "النوع"))
    run(me)
    finished(me)
    fill(me, "group", me.say("Year", "السنة الدراسية"))
    finished(me, me.say("Year", "السنة الدراسية"))
    me.press(p.locator(".an-back"), "back to all analyses")
    related(me, liking, ease)
    hypotheses = [
        me.say("There is a relationship between ease of use and satisfaction", "توجد علاقة بين سهولة الاستخدام والرضا"),
        me.say("Male and female students differ in satisfaction", "توجد فروق في الرضا بين الذكور والإناث"),
        me.say("Satisfaction differs between the years of study", "توجد فروق في الرضا بين السنوات الدراسية"),
    ]
    assert chapter(me, hypotheses) == 3
    decided(me, 3)
    thesis = hand_in(me, work, "survey")
    return again(me, thesis, new)


def again(me, thesis, new, people=None):
    """The saved thesis in an app without any memory of it: the same results and the same numbers, of so many people."""
    before = results(me.page)
    assert people is None or str(people) in re.split(r"\s+", " ".join(before[-1])), f"The last result is not about {people} people"
    me.page = new()
    me.file(me.page.locator("main .btn-primary").first, thesis, "open the saved thesis")
    me.until(me.page.locator(".top-thesis").get_by_text(thesis.stem))
    me.press(me.page.locator('main button', has=me.page.get_by_text(me.say("All your results in one list", "كل نتائجك في قائمة واحدة"))), "go to the results")
    me.until(entries(me.page).first)
    assert results(me.page) == before
    return thesis


def pairs(me, work, new):
    """Two people of one family: said, put in one row, compared with each other, and handed in."""
    p = me.page
    trust, support = me.say("Trust", "الثقة"), me.say("Support", "الدعم")
    open_file(me, families(me.lang, work / "families.csv"))
    me.press(p.locator(".da-next button").last, "next: make the axes")
    collected(me, "Some rows are pairs", "بعض الصفوف أزواج")
    make_axes(me, 2)
    answer_reversed(me, trust)
    me.press(me.button("Put them in one row (step 3)", "اجعلهم في صف واحد (الخطوة 3)"), "go to the step that joins them")
    me.press(me.button("Put them in one row", "اجمعهما في صف واحد"), "put them in one row")
    me.press(p.locator("main .btn-primary").first, "choose the analysis")
    me.press(p.locator('.cat-entry[data-kind="repeated"]'), "same people, more than once")
    columns = p.locator(".da-columns")
    me.press(me.button(trust, trust), f"compare the two people in {trust}")
    for role in (me.say("Mother", "الأم"), me.say("Father", "الأب")):
        expect(columns.get_by_label(f"{trust} ({role})", exact=True)).to_be_checked()
    listed = columns.locator("input[type=checkbox]").count()
    run(me)
    finished(me)
    me.press(p.locator(".an-back"), "back to all analyses")
    related(me, trust, support)
    matched = chapter(me, [me.say("Mothers and fathers differ in trust", "توجد فروق بين الأم والأب في الثقة"), me.say("Trust is related to support", "توجد علاقة بين الثقة والدعم")])
    if matched == 0:
        # With only one result that fits, the app offers it inside the hypothesis and not above the list.
        matched = link(me, 0, me.say("Comparison", "مقارنة")) + link(me, 1, me.say("Relationship", "العلاقة"))
    decided(me, 2)
    hand_in(me, work, "families")
    again(me, work / "families.tsout", new)
    return {"columns to choose two from": listed, "hypotheses matched by the app, of 2": matched}


def supervisor(me, work, new):
    """The finished questionnaire comes back: leave out everybody below 20. Without the assistant, by hand."""
    p, thesis = me.page, work / "survey.tsout"
    me.file(p.locator("main .btn-primary").first, thesis, "open the saved thesis")
    me.until(p.locator(".top-thesis").get_by_text(thesis.stem))
    me.press(p.locator(".topbar").get_by_role("button", name=me.say("Ask or change", "اسأل أو اطلب"), exact=True), "ask or change")
    p.wait_for_timeout(200)
    p.screenshot(path=SHOTS / f"journeys-{me.lang}-ask.png")
    me.paste(p.locator(".rq-pop").get_by_role("textbox"), me.say("Leave out the students who are younger than 20", "استبعد الطلاب الأصغر من 20 سنة"), "paste the comment")
    me.press(p.locator(".rq-pop button").last, "go on")
    me.press(me.button("Choose the changes", "اختر التغييرات"), "choose the changes by hand")
    me.press(me.button("Leave people out", "استبعد أشخاصًا"), "leave people out")
    me.pick(p.locator(".ch-editor select").first, "the column", label=me.say("Age", "العمر"))
    me.write(p.get_by_label(me.say("Leave out everyone below", "استبعد من هم أقل من")), "20", "below which age")
    me.write(p.get_by_role("textbox", name=re.compile("^" + me.say("The reason", "السبب"))), me.say("My supervisor asked for it", "طلبه المشرف"), "the reason")
    agree = me.button("I agree, make the changes", "موافق، نفّذ التغييرات")
    # Saved again by another program meanwhile, with its columns in another order: nothing is done, and the page says why.
    answers, before = work / "survey.csv", p.locator(".tm-page").inner_text()
    as_read = answers.read_bytes()
    with open(answers, encoding="utf-8-sig", newline="") as f:
        turned = [row[::-1] for row in csv.reader(f)]
    with open(answers, "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(turned)
    agree.click()
    said = p.locator(".callout-err[role=alert]")
    expect(said).to_contain_text(me.say("The data file was saved again after the app read it", "حُفظ ملف البيانات من جديد بعد أن قرأه البرنامج"))
    p.screenshot(path=SHOTS / f"journeys-{me.lang}-newer-file.png")
    assert p.locator(".tm-page").inner_text().replace(said.inner_text(), "").split() == before.split(), "the change is not as it was"
    answers.write_bytes(as_read)
    me.press(agree, "agree")
    see = me.button("See the results", "شاهد النتائج")
    me.until(see)
    p.screenshot(path=SHOTS / f"journeys-{me.lang}-changed.png")
    titles = [MARKS.sub("", x) for x in p.locator("main li strong").all_inner_texts()]
    me.press(see, "see the results")
    word = work / "after.docx"
    me.file(me.button("Save the chapter in Word", "احفظ الفصل في Word"), word, "save the chapter in Word", save=True)
    me.until(p.get_by_text(word.name).first)
    save_thesis(me, thesis, known=True)
    with open(work / "survey.csv", encoding="utf-8-sig", newline="") as f:
        left = sum(int(row[2]) >= 20 for row in list(csv.reader(f))[1:])
    again(me, thesis, new, left)
    # Three columns or more in the name of an analysis of two: something of another analysis stuck to it.
    comma = me.say(", ", "، ")
    assert titles and not [x for x in titles if len(x.split(comma)) > 2], titles


def model(me, work, new):
    """Twelve axes and eighteen arrows, with a hypothesis for each arrow."""
    p = me.page
    open_file(me, axes_file(work / "model.csv"))
    me.press(p.locator(".da-next button").last, "next: make the axes")
    collected(me, "Every row", "كل صف")
    make_axes(me, 12)
    me.press(p.locator(".da-next button").last, "next: choose the analysis")
    me.press(p.locator('.cat-entry[data-kind="pls"]'), "several axes")
    me.press(p.get_by_role("button", name=re.compile("^" + me.say("Use the axes I prepared", "استخدم المحاور التي جهّزتها"))), "use the twelve axes")
    leads = p.get_by_role("group", name=me.say("What leads to what", "ما الذي يؤدي إلى ماذا"), exact=True).locator("details")
    for to, sources in ARROWS.items():
        me.press(leads.nth(to - 1).locator("summary"), f"open what leads to A{to}")
        for a in sources:
            me.tick(leads.nth(to - 1).get_by_role("checkbox", name=f"A{a}", exact=True), f"A{a} leads to A{to}")
    run(me)
    finished(me)
    p.screenshot(path=SHOTS / f"journeys-{me.lang}-model.png")
    hypotheses = [me.say(f"A{a} affects A{to}", f"يؤثر A{a} في A{to}") for to, sources in ARROWS.items() for a in sources]
    matched = chapter(me, hypotheses)
    decided(me, 18)
    hand_in(me, work, "model")
    again(me, work / "model.tsout", new)
    return {"hypotheses matched by the app, of 18": matched}


# An empty app, and things that go wrong


def empty(me, work, new):
    """From each page of an app without a file: how many presses until the window to open one, by the buttons of the page alone."""
    found = {}
    file_buttons = re.compile(me.say("^(Open a file|Open a data file|Data file|Go to Analysis|Choose study folder|Thesis map)", "^(افتح ملفًا|افتح ملف بيانات|ملف البيانات|اذهب إلى التحليل|اختر مجلد الدراسة)"))
    for menu in ("home", "map", "plan", "data", "analyse", "outputs", "writing", "scripts"):
        me.page = new()
        me.page.evaluate("""() => { window.asked = 0; const go = window.__TAURI_INTERNALS__.invoke;
            window.__TAURI_INTERNALS__.invoke = (c, a) => { if (c === 'plugin:dialog|open') window.asked++; return go(c, a); }; }""")
        if menu != "home":
            shell.go(me.page, menu)
        me.page.wait_for_timeout(300)
        presses = 0
        while presses < 4 and not me.page.evaluate("window.asked"):
            ways = me.page.locator("main button:enabled:visible").filter(has_text=file_buttons)
            if ways.count() == 0:
                break
            me.press(ways.first, f"{menu}: a way to a file")
            me.page.wait_for_timeout(300)
            presses += 1
        found[menu] = presses if me.page.evaluate("window.asked") else "no way on the page"
    assert [menu for menu, way in found.items() if isinstance(way, str)] == ["plan"], found
    return {"presses to the window that opens a file": found}


def wrong(me, work, new):
    """Four things that go wrong. Each has to be said in words, and the person has to get on from there."""
    p, held = me.page, {}

    def trouble(what, words=None):
        """The app said something new. Counted are the steps from there until the person is on the way again."""
        news = p.locator("[role=alert]:visible, .thesis-notice:visible").filter(has_text=re.compile(words) if words else re.compile(r"\S"))
        me.until(news.first)
        text = " ".join(MARKS.sub("", news.first.inner_text()).split())
        held[what] = {"said": text, "at": len(me.steps)}
        me._look()

    def on_again(what):
        held[what]["steps to get on"] = len(me.steps) - held[what].pop("at")

    # 1. A file that is no table.
    picture = work / "answers.csv"
    picture.write_bytes(b"%PDF-1.4 no table")
    me.file(p.locator("main .btn-primary").first, picture, "open a file that is no table")
    trouble("no table")
    small = write(work / "small.csv", [["mark", "group", "same"], *([i % 7 + 1 + (i % 2), "a" if i % 2 else "b", 4] for i in range(40))])
    open_file(me, small)
    on_again("no table")

    # 2. An analysis that cannot be calculated: everybody gave the same answer.
    me.press(p.locator(".da-next button").last, "next: choose the analysis")
    me.press(p.locator(".cat-asked button").first, "the question: does it differ?")
    fill(me, "outcome", "same")
    fill(me, "group", "group")
    me.tick(p.locator("input[name=da-paired]").first, "different people")
    me.tick(p.locator(".da-role input").first, "the numbers are amounts")
    run(me)
    trouble("nothing to analyse", "same")
    fill(me, "outcome", "mark")
    me.tick(p.locator(".da-role input").first, "the numbers are amounts")
    run(me)
    finished(me)
    on_again("nothing to analyse")

    # 3. The folder for the thesis is not there any more.
    thesis = work / "small.tsout"
    save = p.locator(".topbar").get_by_role("button", name=me.say("Save the thesis", "احفظ الرسالة"), exact=True)
    me.file(save, work / "gone" / "small.tsout", "save where no folder is", save=True)
    trouble("cannot be saved", me.say("could not be saved", "تعذر حفظ|تعذر الحفظ"))
    me.file(me.button("Save in another place", "احفظها في مكان آخر"), thesis, "save in another place", save=True)
    me.until(p.locator(".top-thesis").get_by_text(me.say("Saved", "محفوظة")))
    on_again("cannot be saved")
    before = results(p)

    # 4. The thesis is opened after its data went to another folder.
    moved = work / "elsewhere"
    moved.mkdir()
    small.rename(moved / small.name)
    p = me.page = new()
    me.file(p.locator("main .btn-primary").first, thesis, "open the thesis without its data")
    trouble("data moved", me.say("data file", "ملف بيانات"))
    where = me.button("Show where it is", "حدد مكانه")
    # Whoever closes the file window has lost nothing. This is a check and no step of the way.
    p.evaluate("() => Object.assign(window.pick, { open: null })")
    where.click()
    p.wait_for_timeout(300)
    expect(where).to_be_visible()
    me.file(where, moved / small.name, "show where the data are")
    me.until(p.locator("main .da-next, main .an-answer, main .home-file .btn-primary").first)
    on_again("data moved")
    assert results(p) == before
    return held


JOURNEYS = {"questionnaire": questionnaire, "pairs": pairs, "supervisor": supervisor, "model": model, "empty": empty, "wrong": wrong}


def main(journeys=JOURNEYS):
    asked = sys.argv[1:]
    if strange := [a for a in asked if a not in journeys and a not in AGREE]:
        sys.exit(f"No such journey or language: {', '.join(strange)}")
    languages = [a for a in asked if a in AGREE] or list(AGREE)
    names = [a for a in asked if a in journeys] or list(journeys)
    if "supervisor" in names and "questionnaire" not in names:
        names.insert(0, "questionnaire")  # its thesis is the one that comes back
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    running, table, errors = {}, [], []
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))

            def new(lang):
                """The app on a computer that has never seen it."""
                stop()
                store = Path(tempfile.mkdtemp()) / "db.sqlite"
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(store)}
                running["bridge"] = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                context = running["context"] = browser.new_context(viewport={"width": 1366, "height": 768})
                context.add_init_script(f"localStorage.getItem('thesis-studio-locale') || localStorage.setItem('thesis-studio-locale', '{lang}')")
                context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
                page = context.new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/", timeout=60000)
                page.locator(".home").wait_for()
                page.wait_for_timeout(400)
                return page

            def stop():
                if context := running.pop("context", None):
                    context.close()
                if bridge := running.pop("bridge", None):
                    bridge.terminate()
                    bridge.wait()

            running["stop"] = stop
            for lang in languages:
                work = Path(tempfile.mkdtemp())
                for name in names:
                    me = Person(new(lang), name, lang)
                    try:
                        more = journeys[name](me, work, lambda: new(lang))
                    except Exception:
                        me.page.screenshot(path=SHOTS / f"journeys-{lang}-{name}-stuck.png")
                        print(f"{lang} {name}: stuck after step {len(me.steps)}, {me.steps[-1]['what'] if me.steps else 'the start'}", flush=True)
                        raise
                    row = {**me.counted(), "found": more if isinstance(more, dict) else {}}
                    table.append(row)
                    print(" ".join(f"{k}={row[k]}" for k in ("language", "journey", "steps", "scrolls", "covered", "menu", "vague", "errors", "cautions", "app", "hands")), row["found"] or "", flush=True)
            stop()
        (SHOTS / "journeys.json").write_text(json.dumps(table, ensure_ascii=False, indent=1), encoding="utf-8")
        assert not errors, errors
        print("Journeys: every one came to its end. The table:", SHOTS / "journeys.json")
    finally:
        if bridge := running.pop("bridge", None):
            bridge.terminate()
        vite.terminate()


if __name__ == "__main__":
    main()
