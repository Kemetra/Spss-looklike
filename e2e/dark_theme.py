#!/usr/bin/env python3
"""The dark theme: every page of it can be read, printed looks stay on white, saved files are the same as in the light one, and it follows Windows when asked.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 14731, 14732
PAGES = ("home", "map", "plan", "data", "analyse", "outputs", "writing", "scripts", "study", "checks", "settings")

# Every text in sight against the colour behind it. Words in a drawing stand on a shape and not in it, so theme.test.ts measures those colours.
FAINT = """() => {
  const parse = (c) => { const [r, g, b, a = 1] = c.match(/[\\d.]+/g).map(Number); return [r, g, b, a]; };
  const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
  const light = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const faint = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode.data.trim(), at = walk.currentNode.parentElement;
    if (!text || at.closest('svg, script, style, :disabled, [aria-disabled=true]') || !at.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const papers = [];
    let known = true;
    for (let e = at; e; e = e.parentElement) {
      if (getComputedStyle(e).backgroundImage.includes('gradient') || e.getAnimations().length) known = false;
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) papers.push(c);
      if (c[3] >= 1) break;
    }
    if (!known) continue;
    const paper = papers.reverse().reduce((under, c) => over(c, under), [255, 255, 255]);
    const [high, low] = [light(over(parse(getComputedStyle(at).color), paper)), light(paper)].sort((a, b) => b - a);
    if ((high + 0.05) / (low + 0.05) < 4.5) faint.push(`${((high + 0.05) / (low + 0.05)).toFixed(2)} ${at.className || at.tagName}: ${text.slice(0, 40)}`);
  }
  return faint;
}"""


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "رضا.csv"
    data.write_text("الدرجة,النوع\n" + "".join(f"{60 + i * 7 % 11 + 3 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'}\n" for i in range(40)), encoding="utf-8")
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
            # What the page looks like before the app itself has started.
            context.add_init_script("new MutationObserver((_, me) => { if (document.body) { window.first = document.documentElement.dataset.theme ?? 'light'; me.disconnect(); } }).observe(document, { childList: true, subtree: true })")
            page = context.new_page()
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            theme = lambda: page.evaluate("document.documentElement.dataset.theme ?? 'light'")
            press = lambda name: page.get_by_role("group", name="ألوان الشاشة").get_by_role("button", name=name, exact=True).click()
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            address = f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}"

            def readable(where):
                page.wait_for_timeout(350)
                faint = page.evaluate(FAINT)
                assert not faint, (where, faint)

            def saved(name):
                path = work / f"{name}.docx"
                page.evaluate("(p) => { window.pick.save = p; }", str(path))
                shell.file_menu(page, "docx")
                expect(page.locator(".thesis-notice")).to_contain_text(f"{name}.docx", timeout=30000)
                with zipfile.ZipFile(path) as z:
                    return {n: z.read(n) for n in z.namelist() if n.startswith("word/")}

            page.goto(address, timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            page.evaluate("(f) => window.dropped('drop', [f])", str(data))
            button("استخدم هذا الملف").click()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option(label="الدرجة")
            page.locator("#da-group").select_option(label="النوع")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)

            # 1. Light until the person says otherwise.
            assert theme() == "light"
            # One press in the frame turns the look, and the choice in the settings follows.
            page.locator(".top-theme").click()
            assert theme() == "dark"
            page.locator(".top-theme").click()
            assert theme() == "light"
            light = saved("light")
            assert any(n.startswith("word/media/") for n in light), sorted(light)
            shell.go(page, "settings")
            press("داكنة")
            assert theme() == "dark"

            # 2. The saved file is the same to the last dot of its drawing.
            dark = saved("dark")
            assert light.keys() == dark.keys() and all(light[n] == dark[n] for n in light), [n for n in light if light[n] != dark.get(n)]

            # 3. Every page can be read, in both languages. The start of the app is dark before the app has started.
            page.reload()
            page.locator(".home").wait_for()
            assert page.evaluate("window.first") == "dark" and theme() == "dark"
            for _ in range(2):
                for menu in PAGES:
                    shell.go(page, menu)
                    readable(menu)
                    shot(f"1-{page.evaluate('document.documentElement.lang')}-{menu}")
                page.locator("[data-language-switch]").click()

            # The mark of where one writes: R code has an editor of its own, whose mark is black unless told otherwise.
            shell.go(page, "scripts")
            caret = page.locator(".rs-editor .cm-content").first.evaluate("(e) => [getComputedStyle(e).caretColor, getComputedStyle(document.body).color]")
            assert caret[0] == caret[1], caret

            # 4. A look for printing stands on white, with its own black words.
            shell.go(page, "settings")
            page.locator(".look-choice", has_text="SPSS").click()
            shell.go(page, "outputs")
            sheet = page.locator(".look-spss").first
            sheet.locator("table").first.wait_for()
            assert sheet.evaluate("(e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]") == ["rgb(255, 255, 255)", "rgb(0, 0, 0)"]
            readable("spss")
            shot("2-spss")

            # 5. As Windows is, now and when that changes.
            shell.go(page, "settings")
            press("مثل ويندوز")
            for now in ("dark", "light", "dark"):
                page.emulate_media(color_scheme=now)
                page.wait_for_function("(t) => (document.documentElement.dataset.theme ?? 'light') === t", arg=now)
            press("فاتحة")
            assert theme() == "light"

            # 6. In the high contrast of Windows a chosen part is still seen as chosen.
            page.emulate_media(forced_colors="active")
            behind = lambda one: page.locator(one).first.evaluate("(e) => getComputedStyle(e).backgroundColor")
            assert behind('.tab-btn[aria-pressed="true"]') != behind('.tab-btn[aria-pressed="false"]')
            assert behind('.nav-item[aria-current="page"]') != behind(".nav-item:not([aria-current])")
            shot("3-high-contrast")
            assert not errors, errors
            print("ok")
    finally:
        for process in started:
            process.terminate()


if __name__ == "__main__":
    main()
