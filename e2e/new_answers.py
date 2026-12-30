#!/usr/bin/env python3
"""New answers that arrive after the results chapter is written: the app finds them by itself, says which numbers are old, and calculates these again.

The expected numbers are calculated here, from the file, without the app or R.
Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import csv
import os
import re
import statistics
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14761, 14762
MAN, WOMAN = "ذكر", "أنثى"


def people():
    """Made-up answers: one word among the ages, and hardly a difference between the two groups."""
    return [["ثلاثون" if i == 3 else 20 + i * 7 % 23, WOMAN if i % 2 else MAN, 50 + i * 11 % 29] for i in range(40)]


def later():
    """A week later: a new word, one answer in another spelling, and the women have much higher scores."""
    return [["خمسون" if i == 2 else 21 + i * 5 % 20, WOMAN if i % 2 else ("ذكـر" if i == 4 else MAN), 45 + i * 7 % 20 + 30 * (i % 2)] for i in range(20)]


def last():
    """The ones who came last. They arrive in a download under another name."""
    return [[30 + i * 3 % 11, WOMAN if i % 2 else MAN, 52 + i * 5 % 17] for i in range(16)]


def after():
    """The same questions to other people: no newer version of anything."""
    return [[41 + i * 5 % 19, MAN if i % 3 else WOMAN, 81 + i * 7 % 13] for i in range(30)]


def write(path, rows, end="\n"):
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f, lineterminator=end).writerows([["العمر", "النوع", "الدرجة"], *rows])


def welch(rows):
    """t and its degrees of freedom, as the app writes them."""
    a, b = ([r[2] for r in rows if (r[1] == WOMAN) == woman] for woman in (False, True))
    x, y = statistics.variance(a) / len(a), statistics.variance(b) / len(b)
    t = (statistics.mean(a) - statistics.mean(b)) / (x + y) ** 0.5
    df = (x + y) ** 2 / (x**2 / (len(a) - 1) + y**2 / (len(b) - 1))
    return f"{abs(t):.3f}", f"{df:.3f}"


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    first, both, data = people(), [*people(), *later()], work / "المعلمون.csv"
    write(data, first)
    ages = lambda rows: [{"ثلاثون": 30, "خمسون": 50}.get(r[0], r[0]) for r in rows]
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860}, device_scale_factor=2 if os.environ.get("SHOW") else 1)
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(10000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png", full_page=True)
            clean = lambda s: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", s).replace("\u00a0", " ")
            check = page.locator("section[aria-label='ما وجدناه']")
            result = page.locator("section[aria-label='النتيجة']")
            notice = page.locator(".data-notice")
            old = page.locator(".old-numbers")
            panel = page.locator("section[aria-label='أعد حساب النتائج القديمة']")
            asked = page.locator(".newer-file")
            word = lambda text: page.get_by_label(f"رقم «{text}»", exact=True)
            wide = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")

            def chapter():
                """The chapter, at the hypothesis that its result decides about."""
                shell.thesis(page, "اكتب فصل النتائج")
                shell.part(page, 0)

            def calculated():
                """Back to the chapter from the results that were calculated again."""
                panel.get_by_role("button", name="إلى فصل النتائج").click()
                shell.part(page, 0)

            def run():
                button("شغّل التحليل").click()
                expect(result).to_have_attribute("aria-busy", "false", timeout=60000)

            def look():
                """The person comes back to the window of the app."""
                with page.expect_response(lambda r: "files_now" in (r.request.post_data or "") or "files_now" in r.url):
                    page.evaluate("window.dispatchEvent(new Event('focus'))")

            def calculate(name):
                panel.get_by_role("button", name=name, exact=True).click()
                panel.get_by_text("انتهى حساب").wait_for(timeout=60000)

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()

            # 1. Two results, and a chapter in which the first one decides about a hypothesis.
            button("حدّد معناها: العمر").click()
            word("ثلاثون").fill("30")
            button("استخدم عمود «العمر» كأرقام").click()
            expect(check).to_contain_text("إجابات صحّحتها")
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V3")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            run()
            shell.pick(page, "descriptives")
            page.get_by_label("العمر", exact=True).check()
            run()
            shell.thesis(page, "اكتب فصل النتائج")
            page.get_by_label("أضف فروضك").fill("تختلف الدرجة باختلاف النوع")
            button("أضف").click()
            page.get_by_role("button", name=re.compile("^اربط")).first.click()
            t, df = welch(first)
            expect(page.locator(".ch-page")).to_contain_text("لا توجد أدلة كافية")
            assert t in clean(page.locator(".ch-page").inner_text())
            page.locator(".ch-comment").fill("لا فرق، لأن التدريب واحد.")

            # 2. Another saving of the same answers is no news.
            write(data, first, "\r\n")
            look()
            page.wait_for_timeout(3500)  # a file that was just written is read again
            look()
            expect(notice).to_have_count(0)
            expect(old).to_have_count(0)

            # 3. New answers are, on the page where the person is, and beside the numbers that they make old.
            write(data, both, "\r\n")
            look()
            expect(notice).to_contain_text("كان عدد صفوفه 40، وأصبح 60")
            expect(notice).to_contain_text("نتيجتان محفوظتان من النسخة القديمة")
            expect(old).to_have_count(1)
            expect(page.locator(".cw-paper .cw-note")).to_contain_text("من قبل أن تتغير البيانات")
            assert not wide()
            assert page.evaluate("document.scrollingElement.scrollHeight <= innerHeight"), "the window itself scrolls"
            shot("1-notice")

            # 4. After the app was closed too, before the data are open.
            page.wait_for_timeout(800)  # the thesis is kept by now
            page.reload()
            chapter()
            expect(notice).to_contain_text("نتيجتان محفوظتان")
            expect(old).to_have_count(1)

            # 5. The new version opens where the person looks through it. Only the new word is left to answer.
            notice.get_by_role("button", name="افتح النسخة الجديدة").click()
            expect(page.locator(".callout-lines", has_text="أرقام الكلام في «العمر»")).to_be_visible()
            expect(check).to_contain_text("الجديد: «خمسون»")
            expect(word("ثلاثون")).to_have_value("30")
            word("خمسون").fill("50")
            shot("2-new-word")
            button("استخدم عمود «العمر» كأرقام").click()
            expect(page.locator(".callout-lines", has_text="أرقام الكلام")).to_have_count(0)

            # 6. The other spelling makes a group of one person, so the calculation stops there and leads back to the answers.
            notice.get_by_role("button", name="أعد الحساب").click()
            panel.get_by_role("button", name="أعد حساب النتيجتين", exact=True).click()
            panel.get_by_text("توقف عند").wait_for(timeout=60000)
            shot("3-stopped")
            panel.get_by_role("button", name="راجع الإجابات").click()
            button("اجعلها إجابة واحدة: النوع، «ذكر»").click()
            button("التالي: أعد حساب النتائج القديمة").click()
            calculate("أعد حساب النتيجتين")
            expect(panel).to_contain_text("تغيّر القرار: الفرض الأول.")
            expect(panel).to_contain_text("كتبت تفسيرًا بكلامك في: الفرض الأول.")
            assert not wide()
            shot("4-calculated")

            # 7. The chapter has the numbers of all the answers, and nothing is old any more.
            calculated()
            t, df = welch(both)
            said = clean(page.locator(".ch-page").inner_text())
            assert t in said and df in said and "تدعم النتائج الفرض" in said, (t, df, said)
            expect(notice).to_have_count(0)
            expect(old).to_have_count(0)
            expect(page.locator(".cw-paper .cw-note")).to_have_count(0)

            # The words were written about the older numbers. The app says so until the person has looked.
            reread, line = page.locator(".callout", has_text="والقرار الآن ليس القرار الذي رأيته"), "كُتب التفسير التالي قبل أن تتغير الأرقام"
            expect(reread).to_contain_text("بعد أن كتبت تفسيرك")
            expect(page.locator(".cw-paper")).to_contain_text(line)
            shot("4b-read-again")
            page.locator(".cw-parts button", has_text="ما ينقص فصل النتائج").click()
            expect(page.locator(".cn")).to_contain_text("راجع من جديد: الفرض الأول")
            page.locator(".cn").get_by_role("button", name="افتحه في الفصل").click()
            reread.get_by_role("button", name="راجعته").click()
            expect(reread).to_have_count(0)
            expect(page.locator(".cw-paper")).not_to_contain_text(line)
            shell.go(page, "outputs")
            page.locator(".sidepanel .outline-item:not(.out-table)").last.click()
            said = clean(page.locator(".main-content").inner_text())
            for number in (statistics.mean(ages(both)), statistics.stdev(ages(both))):
                assert f"{number:.3f}" in said, (number, said)

            # 8. A decision about the people changes. The result says so itself, and the person chooses between the decisions of today and those of then.
            shell.go(page, "data")
            shell.side(page, "راجع البيانات")
            out = check.get_by_role("group", name="اترك أشخاصًا خارج التحليل")
            out.locator("input").last.fill("2, 3")
            out.get_by_role("button", name="اتركهم خارج التحليل").last.click()
            expect(out).to_contain_text("خارج التحليل: 2، وداخله: 58")
            expect(notice).to_contain_text("غيّرت قرارك في: من استبعدتهم. كل نتائجك المحفوظة من قبل هذا التغيير، وعددها 2.")
            chapter()
            expect(old).to_contain_text("غيّرت قرارك في: من استبعدتهم")
            old.get_by_role("button", name="أعد الحساب").click()
            today, then = panel.get_by_label("كما هو اليوم"), panel.get_by_label("كما كان عند كل نتيجة")
            expect(today).to_be_checked()
            shot("5-decisions")
            then.check()
            calculate("أعد حساب النتيجة")
            expect(panel.locator(".disclosure-hint")).to_have_text("كل الأرقام هي نفسها بالضبط.")
            calculated()
            old.get_by_role("button", name="أعد الحساب").click()
            calculate("أعد حساب النتيجة")
            calculated()
            expect(old).to_have_count(0)
            t, df = welch(both[2:])  # the names stand in row 1, so rows 2 and 3 are the first two people
            said = clean(page.locator(".ch-page").inner_text())
            assert t in said and df in said, (t, df, said)

            # 9. The next download has another name. The app asks what it is, and the work goes along with the answer.
            everyone, download = [*both, *last()], work / "المعلمون (1).csv"
            write(download, everyone)
            page.evaluate("(f) => window.dropped('drop', [f])", str(download))
            expect(asked).to_have_attribute("aria-label", "هل هذا نسخة أحدث من «المعلمون.csv»؟")
            expect(asked).to_contain_text("صفوف الملف القديم: 60. الموجود منها هنا: 60. الجديد: 16.")
            expect(asked.locator(".btn-primary")).to_have_text("نعم، نسخة أحدث")
            shot("6-newer")
            button("نعم، نسخة أحدث").click()
            expect(page.locator(".callout-lines", has_text="استبعاد الصفوف 2، 3")).to_be_visible()
            expect(notice).to_contain_text("نتيجتان محفوظتان من النسخة القديمة")
            notice.get_by_role("button", name="أعد الحساب").click()
            calculate("أعد حساب النتيجتين")
            calculated()
            expect(old).to_have_count(0)
            t, df = welch(everyone)
            said = clean(page.locator(".ch-page").inner_text())
            assert t in said and df in said, (t, df, said)

            # 10. A second measurement has the same columns too. It stands beside the first, and no result becomes old.
            second = work / "بعد التدريب.csv"
            write(second, after())
            page.evaluate("(f) => window.dropped('drop', [f])", str(second))
            expect(asked).to_have_attribute("aria-label", "هل هذا نسخة أحدث من «المعلمون (1).csv»؟")
            expect(asked.locator(".btn-primary")).to_have_text("لا، ملف آخر")
            shot("7-other")
            button("لا، ملف آخر").click()
            expect(page.locator("section[aria-labelledby=data-files-title]")).to_contain_text("المعلمون (1).csv")
            expect(page.locator("section[aria-labelledby=data-files-title]")).to_contain_text("بعد التدريب.csv")
            page.wait_for_timeout(500)
            expect(notice).to_have_count(0)

            # 11. The same in English, and in the dark theme.
            write(second, after()[:-1])
            look()
            page.locator("[data-language-switch]").click()
            expect(notice).to_contain_text("“بعد التدريب.csv” was changed after the app read it. It had 30 rows, and now it has 29.")
            assert not wide()
            shot("8-english")
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            shot("9-dark")
            button("Not now").click()
            expect(notice).to_have_count(0)
            assert not errors, errors
        print("passed", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    main()
