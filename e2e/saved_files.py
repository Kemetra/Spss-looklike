#!/usr/bin/env python3
"""The files that people hand in: results of the sample questionnaire in Word, Excel and PDF, with their drawings, in every look.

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
KINDS = {"docx": "Word", "xlsx": "Excel", "pdf": "PDF"}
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
        else:
            with zipfile.ZipFile(file) as z:
                pictures = [z.read(n) for n in z.namelist() if "/media/" in n]
                parts = [n for n in z.namelist() if re.search(r"word/document|sharedStrings|worksheets/sheet", n)]
                text = "".join(z.read(n).decode() for n in parts)
            # A drawing that failed would be white, which is a very small picture.
            assert pictures and all(len(p) > 8000 for p in pictures), (file, [len(p) for p in pictures])
            drawings[file.name] = len(pictures)
            assert "كيف تقرأ الرسم" in text or "How to read it" in text, file
            numbers = ("21.256", "3.238", "13.338") if file.suffix == ".docx" else ("21.25", "3.237", "13.33")
        for number in numbers:
            assert number in text, (file, number)
    assert len(set(drawings.values())) <= 1, drawings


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
            page = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_page(viewport={"width": 1280, "height": 860})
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
            assert not errors, errors
        check([f for f in work.iterdir() if f.suffix[1:] in KINDS])
        print("Saved files: done.", work)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
