#!/usr/bin/env python3
"""How the answers were collected: said once, read by the analyses. A made-up study of 60 branches, where the manager and
the deputy of each answered, is only guessed at first; said to be pairs, its results stop being evidence and the results
chapter decides nothing from them; put in one row, or said to be separate people, it gets no warning at all. Whether chance
decided who came into which group is asked beside it: only after a yes may a thesis about these results speak of an effect.

Needs R, Playwright for Python, python-docx, and a debug build of preview_bridge.
"""
import os
import random
import re
import subprocess
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from two_languages import WINDOW

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14951, 14952
WORDS = {
    "en": {
        "file": "Use this file", "prepare": "Prepare the questionnaire", "title": "How were these answers collected?", "sign": "Several rows have the same “branch”",
        "pairs": re.compile("^Some rows are pairs"), "apart": re.compile("^Every row is another person"), "save": "Save the answer", "change": "Change the answer", "forget": "Take the answer back", "change_chance": "Say whether chance decided the groups",
        "said": "The answers were collected in pairs, by “branch” (60 in all)", "before": "will not count for or against a hypothesis", "none": "This result is no evidence for or against a hypothesis",
        "guess": "If they are pairs", "maybe": "so they may go together", "one": "Put them in one row", "done": "Each row is now one unit of “branch”. Units: 60",
        "write": "Write the results chapter", "add": "Add", "hypotheses": "Add your hypotheses", "text": "Managers and deputies differ in calm", "link": re.compile("^Link: "),
        "decided": "No decision",
        "claim": "The role led to higher calm.", "discussion": "Discussion", "check": "Check the numbers in my thesis", "word": "Open the Word file", "viva": "Prepare for the viva",
        "unsaid": "Not said yet: whether chance decided", "tell": "say so at the top of “Prepare the questionnaire”", "yes": re.compile("^Yes, as when lots are drawn"), "no": re.compile("^No, or the study has no such groups"),
        "column": "The column that names the group", "lots": "Chance decided who came into which group of “role” (random assignment).", "told": "that chance did not decide who came into which group",
        "clean": "No sentence was found that goes against a saved result", "ask": "Do your results show that one thing causes the other?", "cover": "Show the numbers and what to cover", "only": "Only for “role”, because chance formed these groups.",
    },
    "ar": {
        "file": "استخدم هذا الملف", "prepare": "جهّز الاستبيان", "title": "كيف جُمعت هذه الإجابات؟", "sign": "عدة صفوف لها نفس «branch»",
        "pairs": re.compile("^بعض الصفوف أزواج"), "apart": re.compile("^كل صف لشخص مختلف"), "save": "احفظ الإجابة", "change": "غيّر الإجابة", "forget": "تراجع عن الإجابة", "change_chance": "حدد هل كان التوزيع على المجموعات عشوائيًا",
        "said": "جُمعت الإجابات في أزواج، حسب «branch» (وعددها 60)", "before": "لن تُحسب نتيجته مع أي فرضية أو ضدها", "none": "هذه النتيجة ليست دليلًا مع أي فرضية أو ضدها",
        "guess": "إذا كانت أزواجًا", "maybe": "فقد تكون مرتبطة ببعضها", "one": "اجمعهما في صف واحد", "done": "كل صف الآن وحدة واحدة من «branch». عدد الوحدات: 60",
        "write": "اكتب فصل النتائج", "add": "أضف", "hypotheses": "أضف فروضك", "text": "توجد فروق في calm حسب role", "link": re.compile("^اربط: "),
        "decided": "لا يوجد قرار",
        "claim": "أدى role إلى ارتفاع calm.", "discussion": "مناقشة النتائج", "check": "راجع أرقام رسالتي", "word": "افتح ملف Word", "viva": "استعد للمناقشة",
        "unsaid": "لم يُذكر بعد: هل كان التوزيع", "tell": "فاذكر ذلك في أول «جهّز الاستبيان»", "yes": re.compile("^نعم، كما في القرعة"), "no": re.compile("^لا، أو لا توجد في الدراسة مجموعات كهذه"),
        "column": "العمود الذي يحدد المجموعة", "lots": "كان التوزيع على مجموعات «role» عشوائيًا.", "told": "أن التوزيع على المجموعات لم يكن عشوائيًا",
        "clean": "لم نجد جملة تخالف نتيجة محفوظة", "ask": "هل تدل نتائجك على أن أحد الأمرين سبب للآخر؟", "cover": "اعرض الأرقام وما ينبغي ذكره", "only": "فقط في «role»، لأن التوزيع على هذه المجموعات كان عشوائيًا.",
    },
}


def wait(url):
    for _ in range(150):
        try:
            return urllib.request.urlopen(url, timeout=1)
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(url)


def branches():
    """Two made-up people of each branch, who are alike because they work in one place."""
    rnd = random.Random(11)
    rows = ["branch,role,calm,trust,age"]
    for b in range(60):
        place = rnd.gauss(0, 1)
        for role in ("manager", "deputy"):
            calm = 6 + place + rnd.gauss(0, 1) + (1.2 if role == "manager" else 0)
            rows.append(f"B{b + 1:02},{role},{calm:.2f},{5 + 0.5 * calm + rnd.gauss(0, 1):.2f},{rnd.randint(25, 60)}.5")
    return "\n".join(rows) + "\n"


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
                shot = lambda name, whole=True: page.screenshot(path=SHOTS / f"design-{language}-{name}.png", full_page=whole)
                page.goto(f"http://127.0.0.1:{UI}/")
                page.locator(".home").wait_for()
                data = work / f"{language}.csv"
                data.write_text(branches(), encoding="utf-8")
                page.evaluate("(f) => window.dropped('drop', [f])", str(data))
                page.locator("section.sheet .btn-primary", has_text=w["file"]).click()
                answer = page.locator(".an-answer")

                def run():
                    page.locator(".da-run .btn-primary:visible").first.click()
                    expect(page.locator(".an-answer [role=tab]").first).to_be_visible(timeout=60000)
                    expect(answer.locator("[aria-busy=true]")).to_have_count(0, timeout=60000)

                # 1. Nobody has said it: the form asks, and the result guesses without deciding.
                shell.pick(page, "correlation")
                form = page.locator(".an-form")
                asked = form.locator("details", has=page.locator("summary", has_text=w["title"]))
                expect(asked).to_have_attribute("open", "")
                expect(asked).to_contain_text(w["sign"])
                assert asked.locator("input:checked").count() == 0
                for name in ("calm", "trust"):
                    form.get_by_label(name).check()
                run()
                expect(answer).to_contain_text(w["maybe"])
                expect(answer).not_to_contain_text(w["none"])
                shot("1-guess")

                # 2. The person says it in the page of preparing. The result that was there says that it is from before.
                shell.side(page, w["prepare"])
                section = page.locator("section", has=page.locator("#qn-design"))
                section.get_by_role("radio", name=w["pairs"]).check()
                expect(section.locator("select option:checked")).to_have_text("branch")
                shot("2-question")
                section.get_by_role("button", name=w["save"]).click()
                expect(section).to_contain_text(w["said"])
                shot("3-said")

                # The result from before the answer is read by it too: the list of results says that it is no evidence.
                shell.go(page, shell.OUTPUT)
                expect(page.locator("main")).to_contain_text(w["none"])
                expect(page.locator("main")).not_to_contain_text(w["maybe"])
                shot("3-earlier-result")
                # So does the Word file, from the File menu too.
                word = work / f"{language}.docx"
                page.evaluate("(p) => { window.pick.save = p; }", str(word))
                shell.file_menu(page, "docx")
                expect(page.locator(".thesis-notice")).to_contain_text(word.name, timeout=30000)
                with zipfile.ZipFile(word) as z:
                    assert w["none"] in re.sub("<[^>]+>|[\u200e\u200f]", "", z.read("word/document.xml").decode())

                # 3. Before a run the form warns; after it, the first sentence says that this is no evidence.
                shell.pick(page, "correlation")
                expect(page.locator(".an-page .callout-warn:visible", has_text=w["before"]).first).to_be_visible()
                run()
                expect(answer).to_contain_text(w["none"])
                shell.pick(page, "compare_groups")
                expect(page.locator(".callout-warn:visible", has_text=w["before"]).first).to_be_visible()
                form.locator("#da-outcome").select_option(label="calm")
                form.locator("#da-group").select_option(label="role")
                assert page.locator("input[name=da-paired]").count() == 0
                shot("4-form")
                run()
                expect(answer).to_contain_text(w["none"])
                shot("5-result")

                # 4. The results chapter decides nothing from it.
                shell.go(page, shell.OUTPUT)
                shell.thesis(page, w["write"])
                page.get_by_label(w["hypotheses"]).fill(w["text"])
                page.get_by_role("button", name=w["add"], exact=True).click()
                card = shell.part(page, 0)
                card.get_by_role("button", name=w["link"]).first.click()
                expect(card.get_by_role("status").first).to_contain_text(w["decided"])
                shot("6-chapter")

                # 5. The two people of a branch in one row: the step begins with what was said, and no warning is left.
                shell.side(page, w["prepare"])
                step = page.locator("#qn-join")
                expect(step).to_have_attribute("open", "")
                assert [s.locator("option:checked").inner_text() for s in step.locator("select").all()][:2] == ["branch", "role"]
                step.get_by_role("button", name=w["one"]).click()
                page.get_by_text(w["done"]).wait_for()
                # The results from the separate rows are still no evidence.
                shell.go(page, shell.OUTPUT)
                shell.thesis(page, w["write"])
                expect(shell.part(page, 0).get_by_role("status").first).to_contain_text(w["decided"])
                shot("7-chapter-after-joining")
                # Chance and the groups can be told of here too, by the columns of the file.
                shell.side(page, w["prepare"])
                section = page.locator("section", has=page.locator("#qn-design"))
                section.get_by_role("button", name=w["change_chance"]).click()
                section.get_by_role("radio", name=w["yes"]).check()
                section.get_by_label(w["column"]).select_option(label="role")
                shot("7-chance-in-one-row")
                section.get_by_role("button", name=w["save"]).click()
                expect(section).to_contain_text(w["lots"])
                page.get_by_text(w["done"]).wait_for()
                shell.pick(page, "correlation")
                assert page.locator(".callout-warn:visible", has_text=w["before"]).count() == 0
                shot("7-one-row")

                # 6. Another file with the same table, whose people are said to be separate: no warning, and no second question.
                shell.side(page, w["prepare"])
                page.locator(".qn button", has_text=re.compile("one row per person|صف لكل شخص")).click()
                section = page.locator("section", has=page.locator("#qn-design"))
                expect(section).to_contain_text(w["lots"])
                section.get_by_role("button", name=w["change"]).click()
                section.get_by_role("button", name=w["forget"]).click()
                section.get_by_role("radio", name=w["apart"]).check()
                section.get_by_role("button", name=w["save"]).click()
                expect(section.get_by_role("radio")).to_have_count(0)
                shell.pick(page, "compare_groups")
                assert page.locator(".callout-warn:visible", has_text=w["before"]).count() == 0
                form.locator("#da-outcome").select_option(label="calm")
                form.locator("#da-group").select_option(label="role")
                assert page.locator("input[name=da-paired]").count() == 0
                run()
                for words in (w["none"], w["guess"], w["maybe"]):
                    expect(answer).not_to_contain_text(words)
                shot("8-apart")

                # 7. A thesis says that the one led to the other. Only when the person says that chance formed the groups may it stand.
                thesis = work / f"thesis-{language}.docx"
                document = Document()
                document.add_heading(w["discussion"], 1)
                document.add_paragraph(w["claim"])
                document.save(thesis)
                page.evaluate("(p) => { window.pick.open = p; }", str(thesis))
                shell.thesis(page, w["check"])
                page.get_by_role("button", name=w["word"], exact=True).click()
                remark = page.locator(".th-mentions li", has=page.locator("blockquote", has_text=w["claim"]))
                expect(remark).to_contain_text(w["tell"])
                shot("9-remark")

                def say(which):
                    shell.side(page, w["prepare"])
                    section = page.locator("section", has=page.locator("#qn-design"))
                    if which == "yes":
                        expect(section).to_contain_text(w["unsaid"])
                    section.get_by_role("button", name=w["change"]).click()
                    section.get_by_role("radio", name=w[which]).check()
                    if which == "yes":
                        expect(section.get_by_role("button", name=w["save"])).to_be_disabled()
                        section.get_by_label(w["column"]).select_option(label="role")
                    shot(f"10-chance-{which}")
                    section.get_by_role("button", name=w["save"]).click()
                    expect(section.get_by_role("radio")).to_have_count(0)
                    return section

                expect(say("yes")).to_contain_text(w["lots"])
                shell.go(page, shell.OUTPUT)
                shell.thesis(page, w["check"])
                expect(page.locator("main")).to_contain_text(w["clean"])
                expect(remark).to_have_count(0)
                shell.thesis(page, w["viva"])
                page.locator(".pick").get_by_role("button", name=w["ask"]).click()
                page.get_by_role("button", name=w["cover"], exact=True).click()
                expect(page.locator("article")).to_contain_text(w["only"])
                shot("11-viva")
                say("no")
                shell.go(page, shell.OUTPUT)
                shell.thesis(page, w["check"])
                expect(remark).to_contain_text(w["told"])
                shot("12-remark-after-no")

                page.set_viewport_size({"width": 900, "height": 800})
                for menu in (shell.DATA, shell.ANALYSIS):
                    shell.go(page, menu)
                    assert not page.evaluate("document.documentElement.scrollWidth > innerWidth"), menu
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
