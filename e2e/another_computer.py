#!/usr/bin/env python3
"""A whole study goes to another computer in one file: what goes along is the person's choice, it arrives whole in a new folder, and the numbers come out the same there.

Every computer is an app with a store of its own, and the folders of the first one are gone when the others open the study.
Needs R, Playwright for Python, and a debug build of preview_bridge. SHOTS=folder keeps the pictures.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import measurements
import older_files
import shell
from data_analysis import ROOT, wait
from older_files import App

older_files.BRIDGE, older_files.UI = 14981, 14982
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
# The folder of the first computer carries a name that must not travel.
OWNER = "Mona-Private"
MARKS = re.compile("[\u200e\u200f\u2066-\u2069]")


def answers(people, gap):
    return "score,sex,hours\n" + "".join(f"{60 + i * 7 % 11 + gap * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{2 + i * 3 % 7}.5\n" for i in range(people))


def said(page):
    return MARKS.sub("", page.locator(".thesis-notice").inner_text())


def button(on, name):
    return on.get_by_role("button", name=name, exact=True)


def fits(page, name):
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS / f"{name}.png")
    wide = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert wide <= 0, f"{name}: {wide} too wide"


def places(app):
    """Where the app keeps the data files of the open thesis, a moment after a change."""
    return [e["work"]["source"]["path"] for e in app.ask("load_outputs_draft")["shelf"]["all"]]


def drops(page, file):
    page.evaluate("(paths) => window.dropped('drop', paths)", [str(file)])


SLOWLY = """() => {
  const { invoke } = window.__TAURI_INTERNALS__;
  window.__TAURI_INTERNALS__.invoke = async (command, ...more) => {
    if (command === "open_study_pack") await new Promise((done) => setTimeout(done, 2000));
    return invoke(command, ...more);
  };
}"""


def opens(app, file, folder=None):
    app.pick(open=file, **({"folder": folder} if folder else {}))
    shell.file_menu(app.page, "open")


def main():
    work = Path(tempfile.mkdtemp())
    home = work / OWNER
    files = {home / "Downloads/answers.csv": (40, 3), home / "Desktop/second wave/answers.csv": (36, 6), home / "Documents/تجربة أولى.csv": (30, 9)}
    for file, (people, gap) in files.items():
        file.parent.mkdir(parents=True)
        file.write_text(answers(people, gap), encoding="utf-8")
    first, second, third = files
    thesis = home / "Documents/رسالتي.tsout"
    stick = work / "stick"
    stick.mkdir()
    light, full = stick / "رسالتي - من غير بيانات.tsmove", stick / "رسالتي.tsmove"
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(older_files.UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{older_files.UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))

            def computer(name):
                (work / name).mkdir()
                return App(browser, work / name)

            # 1. A study of three data files, two of them with one name.
            app = computer("first")
            page = app.page
            shell.go(page, "home")
            page.locator(".topbar .top-menu").click()
            expect(page.locator('.act-list [data-act="move"]')).to_have_attribute("aria-disabled", "true")
            page.keyboard.press("Escape")
            for file in files:
                opens(app, file)
                # The app asks whether a file with the same columns is a newer copy of another one.
                page.get_by_role("button", name=re.compile("^(لا، ملف آخر|استخدم هذا الملف)$")).click()
                expect(page.locator(".topbar")).to_contain_text(file.name)
                shell.pick(page, "compare_groups")
                page.locator("#da-outcome").select_option("V1")
                page.locator("#da-group").select_option("V2")
                page.locator("input[name=da-paired]").first.check()
                button(page, "شغّل التحليل").click()
                expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
            app.pick(save=thesis)
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            saved = json.loads(thesis.read_text(encoding="utf-8"))

            # 2. No answers of people go along unasked, and no folder of this computer is named.
            shell.file_menu(page, "move")
            dialog = page.get_by_role("dialog")
            boxes = dialog.get_by_role("checkbox")
            expect(boxes).to_have_count(4)
            assert not any(box.is_checked() for box in boxes.all())
            expect(dialog).to_contain_text("second wave")
            expect(dialog).to_contain_text("من غير ملفات البيانات تُقرأ النتائج هناك ولا تُحسب من جديد")
            fits(page, "1-nothing-chosen")
            app.pick(save=light)
            button(dialog, "اصنع الملف").click()
            expect(dialog).to_have_count(0)
            assert "ليس فيه: «answers.csv»، «answers.csv»، «تجربة أولى.csv»" in said(page), said(page)
            fits(page, "2-made")
            with zipfile.ZipFile(light) as z:
                assert z.namelist() == ["رسالتي.tsout", "study.json"], z.namelist()
                assert not [n for n in z.namelist() if OWNER in z.read(n).decode()]
                listed = json.loads(z.read("study.json"))
            assert [d["sha256"] for d in listed["data"]] == [None] * 3
            assert [r["id"] for r in listed["results"]] == [i["id"] for i in saved["items"]]

            # 3. The answers go along when the person says so and knows what that means.
            shell.file_menu(page, "move")
            make = button(dialog, "اصنع الملف")
            dialog.get_by_label("كلها").check()
            expect(make).to_be_disabled()
            expect(dialog).to_contain_text("في هذه الملفات إجابات كل شخص")
            fits(page, "3-chosen")
            dialog.get_by_label("أعرف أن فيه إجابات الأشخاص").check()
            app.pick(save=full)
            make.click()
            expect(dialog).to_have_count(0)
            assert "و3 ملفات بيانات" in said(page), said(page)
            with zipfile.ZipFile(full) as z:
                assert z.namelist() == ["رسالتي.tsout", "answers.csv", "answers (2).csv", "تجربة أولى.csv", "study.json"], z.namelist()
                assert z.read("answers (2).csv") == second.read_bytes()
            assert json.loads(thesis.read_text(encoding="utf-8")) == saved
            app.close()
            home.rename(work / "gone")

            # 4. On another computer it is compared with its list and stands in a new folder.
            app = computer("other")
            page = app.page
            there = work / "المستندات"
            there.mkdir()
            opens(app, full, there)
            notice = page.locator(".thesis-notice")
            expect(notice).to_contain_text("كاملة")
            expect(notice).to_contain_text("نفس إصدار R")
            assert str(there / "رسالتي") in said(page), said(page)
            assert sorted(f.name for f in (there / "رسالتي").iterdir()) == sorted(["رسالتي.tsout", "answers.csv", "answers (2).csv", "تجربة أولى.csv"])
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            fits(page, "4-arrived")
            assert older_files.look(app, saved, "the other computer") >= 3

            # 5. Calculated again there, file after file, every number is the same.
            button(notice, "أعد الحساب وقارن").click()
            for left in (2, 1, 0):
                button(page, "أعد حساب النتيجة").click()
                same = page.locator(".main-content p", has_text="كل الأرقام هي نفسها بالضبط.")
                expect(same).to_be_visible(timeout=60000)
                following = page.get_by_role("button", name=re.compile("^أكمل بنتائج"))
                expect(following).to_have_count(1 if left else 0)
                if left == 2:
                    fits(page, "5-same")
                if left:
                    following.click()

            # 6. The same file once more goes into a folder of its own, and the first one stays, with what was still being typed.
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            # Going to another thesis writes the open one once more, with a new time.
            work_in = lambda file: {k: v for k, v in json.loads(file.read_text(encoding="utf-8")).items() if k != "savedAt"}
            kept = work_in(there / "رسالتي/رسالتي.tsout")
            shell.go(page, "outputs")
            app.entries.first.click()
            typed = kept["items"][0]["title"] = "عنوان لم يُغادَر مكانه"
            page.locator(".out-title").fill(typed)
            page.evaluate(SLOWLY)
            app.pick(folder=there)
            drops(page, full)
            waiting = page.get_by_role("dialog", name="يفحص البرنامج كل ما في ملف الدراسة...")
            # The dialog takes the keyboard a moment after it is seen, and keeps it whatever is pressed.
            expect(waiting.locator(".dialog-card")).to_be_focused()
            page.keyboard.press("Escape")
            page.keyboard.press("Control+k")
            assert waiting.evaluate("(dialog) => dialog.contains(document.activeElement)")
            fits(page, "9-waiting")
            expect(notice).to_contain_text("رسالتي (2)")
            expect(waiting).to_have_count(0)
            assert not (gone := older_files.lost(kept, work_in(there / "رسالتي/رسالتي.tsout"))), gone

            # 7. A file that was cut off or changed on the way gives nothing, and the open thesis stays.
            before = sorted(there.iterdir())
            broken = stick / "تالفة.tsmove"
            whole = full.read_bytes()
            at = whole.index("أنثى".encode()) if "أنثى".encode() in whole else len(whole) // 3
            for bytes_, words in ((whole[: len(whole) // 2], "ليس ملف دراسة كاملًا"), (whole[:at] + bytes([whole[at] ^ 1]) + whole[at + 1 :], "ملف الدراسة تالف")):
                broken.write_bytes(bytes_)
                opens(app, broken, there)
                expect(page.get_by_role("alert")).to_contain_text(words)
                assert sorted(there.iterdir()) == before
                expect(page.locator(".top-thesis")).to_contain_text("رسالتي")
            fits(page, "6-damaged")
            app.close()

            # 8. Without its data files a study is read, and the app names every file that is missing.
            app = computer("third")
            page = app.page
            place = work / "بيانات لاحقة"
            place.mkdir()
            opens(app, light, place)
            notice = page.locator(".thesis-notice")
            expect(notice).to_contain_text("ليس في مكانه")
            text = said(page)
            assert "«answers.csv» (الأشخاص: 40)، «answers (2).csv» (الأشخاص: 36)، «تجربة أولى.csv»." in text, text
            assert "إصدار R" not in text
            expect(button(page, "أعد الحساب وقارن")).to_have_count(0)
            fits(page, "7-missing")
            assert older_files.look(app, saved, "without the data") >= 3
            # The person finds one of them again. The others lie in the same folder, under the names that the app told.
            later = work / "later"
            later.mkdir()
            for name, file in (("answers.csv", first), ("answers (2).csv", second), ("تجربة أولى.csv", third)):
                shutil.copy(work / "gone" / file.relative_to(home), later / name)
            shell.go(page, "data")
            app.pick(open=later / "تجربة أولى.csv")
            button(page, "تغيّر مكان الملف؟ حدّده").click()
            expect(notice).to_contain_text("answers (2).csv")
            page.wait_for_timeout(1500)
            assert set(places(app)) == {str(f) for f in later.iterdir()}, places(app)
            # Put beside the thesis under each other's names, the files are told apart by what is in them. One with other answers is not taken.
            opens(app, light, place)
            expect(notice).to_contain_text("ليس في مكانه")
            beside = place / "رسالتي (2)"
            shutil.copy(later / "answers.csv", beside / "answers (2).csv")
            shutil.copy(later / "answers (2).csv", beside / "answers.csv")
            (beside / "تجربة أولى.csv").write_text(answers(30, 1), encoding="utf-8")
            opens(app, beside / "رسالتي.tsout")
            expect(notice).to_contain_text("وجد البرنامج")
            text = said(page)
            assert "ليس في مكانه: «تجربة أولى.csv»." in text and "محتواه مختلف، فلم يستخدمه البرنامج: «تجربة أولى.csv»" in text, text
            fits(page, "10-other-contents")
            page.wait_for_timeout(1500)
            assert places(app) == [str(beside / "answers (2).csv"), str(beside / "answers.csv"), "تجربة أولى.csv"], places(app)
            app.close()

            # 9. An older copy of a file is not taken for it, although numbers from before came from that copy.
            older = work / "older"
            older.mkdir()
            (older / "تجربة أولى.csv").write_text(answers(12, 1), encoding="utf-8")
            had = json.loads(json.dumps(saved))
            result = next(i for i in had["items"] if i["made"]["work"]["source"]["path"] == str(third))
            before = json.loads(json.dumps(result))
            before["made"]["work"]["sha256"] = hashlib.sha256((older / "تجربة أولى.csv").read_bytes()).hexdigest()
            result["earlier"] = [{key: before[key] for key in ("result", "made", "addedAt")}]
            (older / "رسالتي.tsout").write_text(json.dumps(had), encoding="utf-8")
            app = computer("fourth")
            page = app.page
            opens(app, older / "رسالتي.tsout")
            expect(page.locator(".thesis-notice")).to_contain_text("ليس في مكانه")
            assert "ليس في مكانه: «answers.csv» (الأشخاص: 40)، «answers.csv» (الأشخاص: 36)، «تجربة أولى.csv»" in said(page), said(page)
            page.wait_for_timeout(1500)
            assert places(app) == [str(first), str(second), str(third)], places(app)

            # 10. A thesis that was only copied together with its data finds all of them, not just the open one.
            copied = work / "copied"
            copied.mkdir()
            shutil.copy(work / "gone/Documents/رسالتي.tsout", copied)
            for file in (first, third):
                shutil.copy(work / "gone" / file.relative_to(home), copied)
            opens(app, copied / "رسالتي.tsout")
            expect(page.locator(".thesis-notice")).to_contain_text("وجد البرنامج")
            text = said(page)
            assert "وجد البرنامج بجانب الرسالة: «answers.csv»" in text and text.count("answers.csv") == 2, text
            page.wait_for_timeout(1500)
            assert places(app) == [str(copied / "answers.csv"), str(second), str(copied / "تجربة أولى.csv")], places(app)

            # 11. The same in English, in a narrow window.
            page.get_by_role("button", name=re.compile("English")).first.click()
            page.set_viewport_size({"width": 820, "height": 700})
            shell.file_menu(page, "move")
            expect(page.get_by_role("dialog")).to_contain_text("It is not in its place, so it cannot go along")
            page.get_by_role("dialog").get_by_label("All of them").check()
            # The list belongs to the open thesis, so no other one is opened under it.
            here = places(app)
            drops(page, older / "رسالتي.tsout")
            fits(page, "8-english")
            expect(page.get_by_role("dialog")).to_be_visible()
            assert places(app) == here, places(app)
            page.keyboard.press("Escape")
            app.close()

            # 12. A file that was put together from two measurements stays behind, and the measurements come. The app puts it together again where the person says, and never in a folder of its own choice.
            home.mkdir()
            before, after, both = (home / f"{name}.xlsx" for name in ("القياس القبلي", "القياس البعدي", "قبل وبعد"))
            measurements.write(before, {"ردود": [measurements.HEAD, *[measurements.row(n, False) for n in range(1, 25)]]})
            measurements.write(after, {"ردود": measurements.second({4, 9})})
            app = computer("fifth")
            page = app.page
            opens(app, before)
            button(page, "استخدم هذا الملف").click()
            expect(page.locator(".topbar")).to_contain_text(before.name)
            opens(app, after)
            page.locator(".newer-file").get_by_role("button", name="نفس الأشخاص في قياس آخر").click()
            panel = page.locator(".ms-panel")
            panel.get_by_label("أول إجابات لهم").check()
            expect(panel).to_contain_text("في كل القياسات: 22")
            panel.get_by_label("نعم، هذا العمود يعني نفس الشخص").check()
            app.pick(save=both)
            button(page, "احفظ الملف الجديد وافتحه").click()
            expect(page.locator(".topbar")).to_contain_text(both.name)
            app.pick(save=home / "قياسان.tsout")
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis")).to_contain_text("محفوظة")
            shell.file_menu(page, "move")
            dialog = page.get_by_role("dialog")
            for name in (before.name, after.name):
                dialog.locator(".check-row", has_text=name).locator("input").check()
            dialog.get_by_label("أعرف أن فيه إجابات الأشخاص").check()
            app.pick(save=stick / "قياسان.tsmove")
            button(dialog, "اصنع الملف").click()
            expect(dialog).to_have_count(0)
            expect(page.locator(".thesis-notice", has_text="ليس فيه")).to_contain_text(both.name)
            app.close()
            shutil.rmtree(home)
            app = computer("sixth")
            page = app.page
            opens(app, stick / "قياسان.tsmove", place)
            expect(page.locator(".callout-warn.thesis-notice")).to_contain_text(both.name)
            shell.go(page, "data")
            button(page, f"ماذا تفعل بـ {both.name}").click()
            page.locator('.act-list [data-act="combine"]').click()
            again = page.locator(".ms-panel").get_by_role("button", name="اجمعها من جديد")
            here = set(os.listdir())
            page.evaluate("() => { window.pick.save = null; }")
            again.click()
            page.wait_for_timeout(500)
            expect(again).to_be_enabled()
            app.pick(save=later / "معًا.xlsx")
            again.click()
            expect(page.locator(".topbar")).to_contain_text("معًا.xlsx")
            assert (later / "معًا.xlsx").is_file() and set(os.listdir()) == here, os.listdir()
            # Nothing is missing any more, so the page does not ask for it.
            expect(page.locator(".callout-warn.thesis-notice")).to_have_count(0)
            page.wait_for_timeout(1500)
            assert str(later / "معًا.xlsx") in places(app) and both.name not in places(app), places(app)
            fits(page, "12-put-together-again")
            app.close()
        print("Another computer: all checks passed. Pictures:", SHOTS)
    finally:
        for started in (vite, *App.running):
            started.terminate()


if __name__ == "__main__":
    main()
