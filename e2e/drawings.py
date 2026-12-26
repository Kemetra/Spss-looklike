#!/usr/bin/env python3
"""The buttons of a drawing: it opens in the whole window and is sized with the keyboard, and it is saved as SVG, PNG and PDF with a size on paper.
The numbers of a saved drawing are those of the tables, and it is the same in the light and the dark theme. The slides of a defence hold the drawing of a model as a picture of lines.

Needs R, Playwright for Python, python-pptx, and a debug build of preview_bridge.
"""
import os
import re
import struct
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

import shell
from data_analysis import DESKTOP, ROOT, SHOTS, wait

BRIDGE, UI = 14741, 14742
WORDS = {
    "ar": {"try": "جرّب استبيانًا جاهزًا", "ask": "هل يختلف الرضا بين السنوات الدراسية؟", "larger": "اعرضه أكبر", "save": "احفظ الرسم", "saved": "تم الحفظ:", "model": "كيف ترتبط المحاور الثلاثة وفقراتها في نموذج واحد؟", "papers": "أوراق الرسالة", "slides": "عرض المناقشة"},
    "en": {"try": "Try a sample questionnaire", "ask": "Does satisfaction differ between study years?", "larger": "See it larger", "save": "Save the drawing", "saved": "Saved:", "model": "How do the three axes and their items fit in one model?", "papers": "Papers of the thesis", "slides": "Defence slides"},
}
NUMBER = re.compile(r"-?\d*\.\d+")


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            drawn = {}
            for lang, theme in (("ar", "light"), ("ar", "dark"), ("en", "light")):
                w, folder = WORDS[lang], work / f"{lang}-{theme}"
                folder.mkdir()
                context = browser.new_context(viewport={"width": 1280, "height": 860})
                page = context.new_page()
                page.add_init_script(f"localStorage.setItem('thesis-studio-theme', '{theme}')")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if page.evaluate("document.documentElement.lang") != lang:
                    page.locator("[data-language-switch]").click()
                if drawn:
                    shell.forget(page)
                page.get_by_role("button", name=w["try"]).first.click()
                shell.example(page, w["ask"])
                shell.answer(page)
                figure = page.locator(".an-answer .da-figure:visible").first
                figure.wait_for(timeout=60000)
                # From here on the page saves as the installed program does.
                page.evaluate(DESKTOP.replace("return dest;", "return dest + '/' + args.options.defaultPath;"), [f"http://127.0.0.1:{BRIDGE}", str(folder)])

                # 1. The whole window, with the keyboard alone.
                larger = figure.get_by_role("button", name=re.compile(f"^{w['larger']}"))
                larger.focus()
                page.keyboard.press("Enter")
                stage = page.locator("dialog.large-drawing")
                stage.wait_for()
                width = lambda: stage.locator("svg").last.bounding_box()["width"]
                whole = width()
                page.keyboard.press("+")
                page.keyboard.press("+")
                page.wait_for_timeout(150)
                assert width() > whole * 1.5, (width(), whole)
                page.screenshot(path=SHOTS / f"drawing-large-{lang}-{theme}.png")
                page.keyboard.press("0")
                page.wait_for_timeout(150)
                assert abs(width() - whole) < 1
                page.keyboard.press("Escape")
                expect(stage).to_have_count(0)
                expect(larger).to_be_focused()

                # 2. A file of each kind, 16 cm wide.
                menu = figure.locator(".save-drawing")
                for kind in ("SVG", "PNG 300", "PNG 600", "PDF"):
                    menu.locator("summary").click()
                    if kind == "SVG":
                        page.screenshot(path=SHOTS / f"drawing-menu-{lang}-{theme}.png")
                    menu.locator("button", has_text=kind).click()
                    news = figure.locator(".save-drawing-state")
                    expect(news).to_contain_text(w["saved"], timeout=20000)
                    if kind == "PNG 300":
                        [png] = folder.glob("*.png")
                        head = png.read_bytes()[:200]
                        assert struct.unpack(">I", head[16:20])[0] == round(16 / 2.54 * 300)
                        at = head.index(b"pHYs") + 4
                        assert abs(struct.unpack(">I", head[at:at + 4])[0] * 0.0254 - 300) < 0.1
                    # The news stays while the pointer is on it, because it holds two buttons.
                    page.mouse.move(5, 5)
                    expect(news).to_be_empty(timeout=25000)
                assert struct.unpack(">I", png.read_bytes()[16:20])[0] == round(16 / 2.54 * 600)
                [svg] = folder.glob("*.svg")
                text = svg.read_text(encoding="utf-8")
                [pdf] = folder.glob("*.pdf")
                size = re.search(rb"/MediaBox\s*\[\s*0 0 ([\d.]+)", pdf.read_bytes())
                assert abs(float(size[1]) - 16 / 2.54 * 72) < 0.5, size
                root = ET.fromstring(text)
                assert root.get("width") == "16cm", root.attrib
                assert not re.search(r"var\(|foreignObject|class=|color-mix|https?://(?!www\.w3\.org/)", text), text[:600]
                drawing = [t for e in root.iter() if e.tag.endswith(("}text", "}tspan")) for t in (e.text, e.tail) if t]
                shell.tables(page)
                signs = lambda texts: {n for t in texts for n in NUMBER.findall(t.replace("−", "-"))}
                numbers, cells = signs(drawing), signs(page.locator(".an-answer table td").all_text_contents())
                axis = numbers - cells
                assert len(numbers & cells) >= 3, (numbers, cells)
                print(lang, theme, svg.name, "beside the numbers of the tables:", sorted(axis))
                drawn[lang, theme] = text

                # 3. The model on a slide, before the table of its tests.
                if theme == "light":
                    shell.example(page, w["model"])
                    # The tables are still in front from the step before.
                    shell.answer(page)
                    page.locator(".an-answer .xp-axis").first.wait_for(timeout=90000)
                    shell.thesis(page, w["papers"])
                    page.get_by_role("tab", name=w["slides"], exact=True).click()
                    slides = page.locator(".pp-slide")
                    # The one of the first language is still among the results.
                    models = 1 if lang == "ar" else 2
                    expect(slides.filter(has=page.locator(".pp-drawing svg.path-diagram"))).to_have_count(models)
                    slides.filter(has=page.locator(".pp-drawing")).first.scroll_into_view_if_needed()
                    page.screenshot(path=SHOTS / f"drawing-slides-{lang}.png")
                    page.get_by_role("button", name=re.compile("PowerPoint")).click()
                    page.get_by_text(re.compile(r"\.pptx")).first.wait_for(timeout=30000)
                    [deck] = folder.glob("*.pptx")
                    pictures = [[s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.PICTURE] for slide in Presentation(deck).slides]
                    drawings = [i for i, on in enumerate(pictures) if on]
                    assert len(drawings) == models, drawings
                    for at in drawings:
                        assert "svgBlip" in pictures[at][0]._element.xml
                        assert any(s.has_table for s in Presentation(deck).slides[at + 1].shapes)
                assert not errors, errors
                context.close()
            assert drawn["ar", "light"] == drawn["ar", "dark"]
        print("Drawings: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
