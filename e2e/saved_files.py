#!/usr/bin/env python3
"""The files that people hand in: results of the sample questionnaire in Word, Excel, PDF and as a page for the browser, with their drawings, in every look.

Needs R, Playwright for Python, and a debug build of preview_bridge. KEEP=folder keeps the files.
"""
import os
import re
import sys
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import DESKTOP, ROOT, wait

BRIDGE, UI = 14661, 14662
LOOKS = {"app": "البرنامج", "spss": "SPSS", "apa": "الأبحاث (APA)", "thesis": "الرسالة"}
KINDS = {"docx": "Word", "xlsx": "Excel", "pdf": "PDF", "html": "HTML"}
QUESTIONS = ("صف الطلاب", "هل يختلف الرضا بين السنوات الدراسية؟", "هل تختلف هذه العلاقة بين الذكور والإناث؟", "هل يختلف الرضا حسب السنة والنوع معًا؟", "هل ترتبط السهولة بالرضا من خلال التفاعل؟")


def check(files):
    """The same drawings, words and numbers in each kind of file."""
    drawings = {}
    for file in files:
        if file.suffix == ".pdf":
            assert file.read_bytes().startswith(b"%PDF-"), file
            if not shutil.which("pdftotext"):
                continue
            text = subprocess.run(["pdftotext", "-layout", file, "-"], capture_output=True, check=True, text=True).stdout
            numbers = ("21.256", "3.238", "13.338", "< .001")
        elif file.suffix == ".html":
            text = file.read_text()
            pictures = re.findall(r'src="data:image/(?:png|svg\+xml);base64,([^"]+)"', text)
            assert all(len(p) > 10000 for p in pictures), (file, [len(p) for p in pictures])
            drawings[file.name] = len(pictures)
            numbers = ("21.256", "3.238", "13.338", "&lt; .001")
        else:
            with zipfile.ZipFile(file) as z:
                pictures = [z.read(n) for n in z.namelist() if n.endswith(".png")]
                lines = [z.read(n) for n in z.namelist() if n.endswith(".svg")]
                parts = [n for n in z.namelist() if re.search(r"word/document|sharedStrings|worksheets/sheet", n)]
                text = "".join(z.read(n).decode() for n in parts)
            # A drawing that failed would be white, which is a very small picture.
            assert pictures and all(len(p) > 8000 for p in pictures), (file, [len(p) for p in pictures])
            # Word holds each drawing as lines too, with the shapes of its letters.
            assert len(lines) == (len(pictures) if file.suffix == ".docx" else 0), (file, len(lines))
            assert all(b"<path" in p and b"<text" not in p for p in lines), file
            drawings[file.name] = len(pictures)
            assert "كيف تقرأ الرسم" in text or "How to read it" in text, file
            numbers = ("21.256", "3.238", "13.338") if file.suffix == ".docx" else ("21.25", "3.237", "13.33")
        for number in numbers:
            assert number in text, (file, number)
    assert len(set(drawings.values())) <= 1, drawings


def browse(browser, file):
    """The page as a person uses it: from the menu to a card, its tabs, a search, a row, a copy, the dark and the paper."""
    context = browser.new_context(viewport={"width": 1280, "height": 860}, permissions=["clipboard-read", "clipboard-write"])
    page = context.new_page()
    shell.reads_tables(page)
    errors, asked = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text))
    page.on("request", lambda r: r.url.startswith(("data:", "file:")) or asked.append(r.url))
    page.goto(file.as_uri())
    ar = file.name.startswith("ar")
    word = lambda en, arabic: arabic if ar else en
    expect(page.locator(".menu details")).to_have_count(len(QUESTIONS))
    wide = lambda: page.evaluate("document.documentElement.scrollWidth - innerWidth")
    assert wide() <= 0, (file, "wider than the window")
    # Each card is in the menu, and the menu says where the reader is.
    last = page.locator(".menu details").last
    last.locator("summary").click()
    last.locator("a").last.click()
    expect(page.locator(".menu a[aria-current]")).to_have_count(1)
    expect(last.locator("a").last).to_have_attribute("aria-current", "true")
    # One tab of a card shows at a time, also with the keys.
    card = page.locator(".card.has-tabs").first
    if card.count():
        tabs = card.get_by_role("tab")
        tabs.nth(0).focus()
        page.keyboard.press(word("ArrowRight", "ArrowLeft"))
        expect(tabs.nth(1)).to_be_focused()
        expect(tabs.nth(1)).to_have_attribute("aria-selected", "true")
        expect(card.locator(".pane:visible")).to_have_count(1)
    search = page.get_by_role("searchbox", name=word("Search the report", "ابحث في التقرير"))
    search.fill("zzz")
    expect(page.get_by_text(word("Nothing found", "لا توجد نتائج"))).to_be_visible()
    expect(page.locator(".menu a:visible")).to_have_count(0)
    search.fill("")
    # A name in the other language has marks around it that nobody sees, and they do not go along.
    page.locator("tbody tr:not(.group) > *").first.evaluate("cell => { cell.prepend('\u200e\u2067'); cell.append('\u2069'); }")
    page.get_by_role("button", name=word("Copy table", "نسخ الجدول")).first.click()
    expect(page.get_by_role("button", name=word("Copied", "تم النسخ"))).to_be_visible()
    copied = page.evaluate("navigator.clipboard.readText()")
    assert len({line.count("\t") for line in copied.splitlines()}) == 1 and "\t" in copied, copied
    assert not set(copied) & set("\u200e\u200f\u2066\u2067\u2068\u2069"), ascii(copied)
    page.get_by_role("button", name=word("Dark", "ألوان داكنة")).click()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    # Everything is on the paper, whatever the tabs hide.
    page.emulate_media(media="print")
    assert page.evaluate("[...document.querySelectorAll('.pane')].every((p) => p.offsetHeight > 0)"), file
    page.emulate_media(media="screen")
    page.set_viewport_size({"width": 390, "height": 844})
    assert wide() <= 0, (file, "wider than a phone")
    page.get_by_role("button", name=word("Contents", "المحتويات")).click()
    expect(page.locator(".menu")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator(".menu")).to_be_hidden()
    assert not errors and not asked, (file, errors, asked)
    context.close()


def model_page(page, work):
    """A model of axes: the page starts with its drawing, and the answers of each person are there only when asked for."""
    shell.go(page, "data")
    shell.example(page, "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟")
    page.wait_for_timeout(200)
    expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=60000)
    shell.go(page, "outputs")
    out = work / "out.html"
    texts = []
    for name, entry in (("with", "HTML مع إجابات كل شخص"), ("without", "HTML")):
        out.unlink(missing_ok=True)
        shell.export_all(page, entry)
        for _ in range(600):
            if out.exists() and out.read_text().rstrip().endswith("</html>"):
                break
            page.wait_for_timeout(100)
        (work / "model").mkdir(exist_ok=True)
        texts.append(out.rename(work / "model" / f"ar-{name}.html").read_text())
    # A card that holds only the answers of people goes with them.
    for text, there in zip(texts, (True, False)):
        assert ("Indicator data (standardized)" in text) == there
        assert "معاملات المسار" in text and "توزيع أوزان الفقرات" in text


def model_browse(browser, file):
    page = browser.new_page(viewport={"width": 1024, "height": 860})
    shell.reads_tables(page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(file.as_uri())
    assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, (file, "wider than the window")
    # The last result of the page is the model.
    page.locator(".menu details").last.locator("summary").click()
    card = page.locator(".card", has=page.get_by_role("heading", name="توزيع أوزان الفقرات")).last
    tabs = card.get_by_role("tab")
    expect(tabs).to_have_count(3)
    tabs.nth(2).click()
    expect(card.locator(".pane:visible")).to_have_count(1)
    expect(card.locator(".pane:visible img")).to_have_count(1)
    assert not errors, (file, errors)
    page.close()


def main_tables(page, work):
    """The number of pages, before anything is saved, is the number in the file, and the file without the detailed tables says what it leaves out."""
    out = work / "out.pdf"
    out.unlink(missing_ok=True)
    shell.all_act(page, "pages")
    said = page.locator("[role=status]", has_text="عدد الصفحات في ملف PDF")
    expect(said).to_be_visible(timeout=60000)
    everything, short = (int(n) for n in re.findall(r"\d+", said.inner_text())[:2])
    assert not out.exists() and short < everything, (short, everything)
    for name, act, pages in (("all", "pdf", everything), ("main", "pdf-main", short)):
        shell.all_act(page, act)
        expect(page.locator("[role=status]", has_text="out.pdf")).to_be_visible(timeout=60000)
        file = out.rename(work / "model" / f"{name}.pdf")
        if shutil.which("pdfinfo"):
            there = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", file], capture_output=True, check=True, text=True).stdout).group(1))
            assert there == pages, (name, there, pages)


def main():
    work = Path(os.environ.get("KEEP") or tempfile.mkdtemp())
    looks = os.environ.get("ONLY", " ".join(LOOKS)).split()
    kinds = os.environ.get("KINDS", " ".join(KINDS)).split()
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(Path(tempfile.mkdtemp()) / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860})
            shell.reads_tables(page)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.evaluate(DESKTOP.replace("return dest;", "return dest + args.options.defaultPath.match(/[.][a-z]+$/)[0];"), [f"http://127.0.0.1:{BRIDGE}", str(work / "out")])
            shell.go(page, "data")
            button("جرّب استبيانًا جاهزًا").click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            for question in QUESTIONS:
                shell.example(page, question)
                page.wait_for_timeout(200)
                expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=60000)
            shell.go(page, "outputs")
            expect(page.locator(".sidepanel .outline-item:not(.out-table)")).to_have_count(len(QUESTIONS))
            for lang in ("ar", "en"):
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                    looks = looks[:1]
                for look in looks:
                    page.locator(".look-menu > summary").click()
                    page.locator(".look-choice").nth(list(LOOKS).index(look)).click()
                    page.locator(".look-menu > summary").click()
                    for kind in kinds:
                        out = work / f"out.{kind}"
                        out.unlink(missing_ok=True)
                        shell.export_all(page, KINDS[kind])
                        expect(page.locator("[role=status]", has_text=f"out.{kind}")).to_be_visible(timeout=60000)
                        for _ in range(100):
                            if out.exists():
                                break
                            page.wait_for_timeout(100)
                        page.wait_for_timeout(300)
                        out.rename(work / f"{lang}-{look}.{kind}")
            if "html" in kinds:
                page.locator("[data-language-switch]").click()
                model_page(page, work)
                main_tables(page, work)
            assert not errors, errors
            for file in sorted(work.glob("*.html")):
                browse(browser, file)
            for file in sorted((work / "model").glob("*.html")):
                model_browse(browser, file)
        check([f for f in work.iterdir() if f.suffix[1:] in KINDS])
        print("Saved files: done.", work)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
