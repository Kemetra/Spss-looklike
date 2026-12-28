#!/usr/bin/env python3
"""A model that is changed on its drawing, with the mouse and with the keyboard alone, and two versions of it side by side, on the page and in Word;
then the same for a model with an axis that is made of other axes, in CB-SEM and in PLS-SEM.

Needs Playwright for Python, R and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14797, 14798
clean = lambda s: re.sub(r" +", " ", re.sub("[\u200e\u200f\u2066-\u2069]", "", s)).strip()


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1366, "height": 900})
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            draw = page.locator(".model-editor")
            does = lambda name: draw.get_by_role("button", name=name, exact=True).click()
            axis = lambda name: draw.locator(".model-axis", has_text=name)
            arrow = lambda a, b: draw.get_by_role("button", name=f"سهم من «{a}» إلى «{b}»", exact=True)
            said = draw.locator("[aria-live]")
            leads = lambda a, b: page.get_by_role("group", name=f"يؤدي إلى «{b}»").get_by_role("checkbox", name=a)
            result = page.locator("section[aria-label='النتيجة']")
            settled = lambda: expect(result).to_have_attribute("aria-busy", "false", timeout=120000)

            def calculate():
                page.get_by_role("button", name="شغّل التحليل", exact=True).click()
                page.wait_for_timeout(500)
                expect(page.get_by_role("button", name="جارٍ الحساب")).to_have_count(0, timeout=120000)
                settled()

            focus = lambda: page.evaluate("document.activeElement.getAttribute('aria-label') || document.activeElement.innerText")

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            shell.go(page, "data")
            page.get_by_role("button", name="جرّب استبيانًا جاهزًا", exact=True).click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            shell.example(page, "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟")
            settled()
            page.get_by_label("حدّث النتيجة وحدها عندما أغيّر اختيارًا").uncheck()

            # 1. With the mouse: what the method cannot calculate is refused with its reason, and nothing changes.
            axis("الرضا").click()
            does("سهم إلى...")
            axis("السهولة").click(force=True)
            expect(said).to_contain_text("«السهولة» يؤدي إلى «الرضا» بالفعل")
            expect(draw.locator(".model-arrow")).to_have_count(3)
            arrow("السهولة", "الرضا").focus()
            page.keyboard.press("Delete")
            expect(leads("السهولة", "الرضا")).not_to_be_checked()
            axis("الرضا").click()
            does("سهم إلى...")
            axis("السهولة").click(force=True)
            expect(said).to_contain_text("يغلق دائرة")
            shot("1-circle")

            # 2. What the lists change, the drawing shows, and one way back leads through both.
            leads("السهولة", "الرضا").check()
            expect(arrow("السهولة", "الرضا")).to_have_count(1)
            does("تراجع")
            does("تراجع")
            expect(leads("السهولة", "الرضا")).to_be_checked()
            expect(draw.locator(".model-undo")).to_have_attribute("aria-disabled", "true")

            # 3. The keyboard alone: an arrow is turned, and another one is taken away.
            axis("السهولة").focus()
            page.keyboard.press("ArrowDown")
            page.keyboard.press("ArrowDown")
            page.keyboard.press("ArrowDown")
            assert focus() == "سهم من «التفاعل» إلى «الرضا»", focus()
            page.keyboard.press("Enter")
            assert clean(focus()) == "اعكسه", focus()
            page.keyboard.press("Enter")
            assert focus() == "سهم من «الرضا» إلى «التفاعل»", focus()
            arrow("السهولة", "الرضا").focus()
            page.keyboard.press("Delete")
            expect(leads("الرضا", "التفاعل")).to_be_checked()
            expect(leads("السهولة", "الرضا")).not_to_be_checked()
            shot("2-changed")

            # 4. R calculates the model as it is drawn, and the earlier result stays in the list.
            calculate()
            shell.go(page, "outputs")
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")
            expect(entries).to_have_count(2)

            # 5. Both versions side by side: what differs, with the numbers of each.
            page.get_by_role("button", name="قارنه بنسخة أخرى من هذا النموذج", exact=True).click()
            panel = page.locator(".join")
            expect(panel.locator(".join-models .path-diagram")).to_have_count(2)
            panel.get_by_role("button", name="أضفه إلى النتائج", exact=True).click()
            expect(entries).to_have_count(3)
            shown = page.locator(".join-models")
            left, right = [d.bounding_box() for d in shown.locator(".path-diagram").all()]
            assert abs(left["y"] - right["y"]) < 2 and abs(left["x"] - right["x"]) > 200, (left, right)
            words = [clean(x) for x in page.locator("main p").all_inner_texts()]
            assert "أسهم في «النموذج 1» فقط: «السهولة» ← «الرضا»." in words, words
            assert any(x.startswith("سهم معكوس الاتجاه: «التفاعل» ← «الرضا» في «النموذج 1»") for x in words), words
            table = [[clean(c) for c in r.locator("th, td").all_inner_texts()] for r in page.locator("main table").first.locator("tbody tr").all()]
            numbers = [[clean(n) for n in d.locator(".path-number").all_text_contents()] for d in shown.locator(".path-diagram").all()]
            for version, column in enumerate((1, 3)):
                beside = sorted(r[column] for r in table if r[column])
                assert sorted(numbers[version]) == beside and len(beside) == (3, 2)[version], (numbers, table)
            assert not page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            shot("3-two-versions")

            # 6. The Word file has both drawings and the same numbers.
            to = work / "نسختان.docx"
            page.evaluate("(p) => Object.assign(window.pick, { save: p })", str(to))
            page.locator(".out-acts .btn", has_text="احفظ هذه في").click()
            page.locator(".out-acts .act-list button:visible", has_text="Word").first.click()
            for _ in range(100):
                if to.exists() and to.stat().st_size > 0:
                    break
                page.wait_for_timeout(200)
            with zipfile.ZipFile(to) as word:
                body = clean(re.sub("<[^>]+>", " ", word.read("word/document.xml").decode()))
                pictures = [n for n in word.namelist() if n.startswith("word/media/") and n.endswith(".png")]
            assert len(pictures) == 2, pictures
            for number in {n for r in table for n in (r[1], r[3]) if n}:
                assert number in body, number

            # 7. An axis that is made of two others: its thin arrows are no hypotheses, and no arrow goes to the axes inside it.
            shell.analyses(page)
            shell.example(page, "هل تقيس الفقرات محاورها الثلاثة فعلًا؟")
            page.get_by_role("button", name="أضف محورًا", exact=True).click()
            whole = page.locator(".da-construct").last
            whole.get_by_role("textbox").fill("التجربة")
            whole.get_by_role("textbox").press("Enter")
            whole.get_by_label(re.compile("^هذا المحور يتكوّن من محاور أخرى")).check()
            expect(draw.get_by_role("button", name="محور «التجربة», يحتاج إلى محورين", exact=True)).to_have_count(1)
            for name in ("السهولة", "التفاعل"):
                whole.get_by_role("checkbox", name=name, exact=True).check()
            thin = draw.locator("[data-at^=part-]")
            expect(thin).to_have_count(2)
            thin.first.focus()
            page.keyboard.press("Enter")
            assert clean(focus()) == "اختر محاوره", focus()
            expect(said).to_contain_text("هذا السهم الرفيع ليس فرضية")
            expect(draw.get_by_role("button", name="احذفه", exact=True)).to_have_count(0)
            axis("الرضا").click()
            does("سهم إلى...")
            axis("السهولة").click(force=True)
            expect(said).to_contain_text("«السهولة» داخل «التجربة»، فلا يبدأ منه سهم ولا يصل إليه")
            shot("5-axis-of-axes")
            axis("التجربة").click()
            does("سهم إلى...")
            axis("الرضا").click()
            expect(arrow("التجربة", "الرضا")).to_have_count(1)
            calculate()

            # 8. The next version differs only inside one of these axes, so the numbers of the axis above it are marked too.
            first = page.locator(".da-construct").first
            if not first.locator("details").evaluate("d => d.open"):
                first.locator("summary").click()
            first.get_by_role("checkbox", name="سهولة 1: ").uncheck()
            calculate()
            shell.go(page, "outputs")
            page.get_by_role("button", name="قارنه بنسخة أخرى من هذا النموذج", exact=True).click()
            panel.get_by_role("button", name="أضفه إلى النتائج", exact=True).click()
            expect(shown.locator(".path-diagram")).to_have_count(2)
            for d in shown.locator(".path-diagram").all():
                widths = d.locator("path[marker-end]").evaluate_all("all => all.map((p) => p.getAttribute('stroke-width'))")
                assert sorted(widths) == ["1.2", "1.2", "2"], widths
                assert all("†" in n for n in d.locator(".path-number").all_text_contents()), d.locator(".path-number").all_text_contents()
            expect(page.locator("main")).to_contain_text("كل نسخة تقيس «السهولة»، «التجربة» بطريقتها")
            shot("6-axis-of-axes-versions")

            # 9. In PLS-SEM the same axes can make it up, and then their thin arrows go to it. What is left out for such a model stays written.
            shell.analyses(page)
            shell.example(page, "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟")
            page.get_by_role("button", name="أضف محورًا", exact=True).click()
            whole = page.locator(".da-construct").last
            whole.get_by_role("textbox").first.fill("التجربة")
            whole.get_by_role("textbox").first.press("Enter")
            whole.get_by_label(re.compile("^هذا المحور يتكوّن من محاور أخرى")).check()
            for name in ("السهولة", "التفاعل"):
                whole.get_by_role("checkbox", name=name, exact=True).check()
            axis("التجربة").click()
            does("سهم إلى...")
            axis("الرضا").click()
            expect(arrow("التجربة", "الرضا")).to_have_count(1)
            left_out = page.get_by_text("لا يقارن البرنامج بين مجموعتين")
            expect(left_out).to_be_visible()
            calculate()
            whole.get_by_label(re.compile("^هذه المحاور هي التي تكوّنه")).check()
            draw.get_by_role("button", name="سهم رفيع: «السهولة» يساهم في تكوين «التجربة»", exact=True).click()
            expect(said).to_contain_text("وهل محاوره هي التي تكوّنه، من القائمة بالأعلى")
            expect(left_out).to_be_visible()
            shot("7-made-up-by-its-axes")
            calculate()
            shell.go(page, "outputs")
            page.get_by_role("button", name="قارنه بنسخة أخرى من هذا النموذج", exact=True).click()
            panel.get_by_role("button", name="أضفه إلى النتائج", exact=True).click()
            expect(page.locator("main")).to_contain_text("«التجربة» تكوّنه محاوره في نسخة، وهو ما تشترك فيه في الأخرى.")
            captions = [clean(c) for c in shown.locator("figcaption").all_inner_texts()]
            assert "وعليه تشبعه" in captions[0] and "وعليه وزنه" in captions[1], captions
            shown.evaluate("e => e.scrollIntoView()")
            shot("8-sides-or-makers")

            # 10. English and dark, in a small window.
            page.locator("[data-language-switch]").click()
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
            page.set_viewport_size({"width": 1024, "height": 768})
            expect(page.get_by_text(re.compile("is made up by its axes in one version"))).to_be_visible()
            shown.evaluate("e => e.scrollIntoView()")
            shot("9-versions-en-dark")
            assert not errors, errors
            print("all checks passed")
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
