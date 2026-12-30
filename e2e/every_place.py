#!/usr/bin/env python3
"""Every place of the app and everything that can be pressed or filled in there, held against the list in every_place.json.

A new layout may move things. It may not lose one: a name that the list has for a place and the page no longer shows, shows less often, or
shows as something that cannot be used now, stops the script. It does not press each button, so it does not see one that stopped working.
A thing that could not be used and now can is called lost too, under its old name; look at the line for the new one.
What is new on a page is printed and stops nothing. Every page is also reached by its name in the search box, and its title is compared.

  python e2e/every_place.py              compares, in both languages
  python e2e/every_place.py --write      writes the list again, after a change that was made on purpose

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOTS=folder keeps a picture of each place, and
SIZE=1024x680, THEME=dark and TEXT=150 set the window, the colours and the size of the letters. On every page it is looked at whether something
is wider than the page.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait
from two_languages import WINDOW

BRIDGE, UI = 15981, 15982
BRIDGE_EN = 15983
LIST = Path(__file__).with_suffix(".json")
DATA = ROOT / "docs/superpowers/plans/2026-12-26-new-look/study.csv"
MENUS = ("home", "map", "plan", "data", "analyse", "outputs", "writing", "scripts", "study", "checks", "settings")
SHOTS = Path(os.environ["SHOTS"]) if os.environ.get("SHOTS") else None
WIDTH, HEIGHT = map(int, os.environ.get("SIZE", "1366x840").split("x"))
CHOSEN = {"thesis-studio-theme": os.environ.get("THEME", "light"), "thesis-studio-text-size": os.environ.get("TEXT", "100")}
WIDER = "[document.documentElement, ...document.querySelectorAll('.topbar, .sidebar, .work-area, .main-content')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className || 'the window')"

# The name of each thing in sight, as a screen reader says it. Counts and dates differ from day to day, so digits become #.
THINGS = r"""(where) => {
  const clean = (s) => (s ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\d+([.,:]\d+)*/g, '#').replace(/\s+/g, ' ').trim();
  const named = (e) => clean(e.getAttribute('aria-label') || [...(e.labels ?? [])].map((l) => l.textContent).join(' ') || e.textContent || e.title || e.placeholder);
  const all = [...document.querySelectorAll(where)].flatMap((root) => [...root.querySelectorAll('button, a[href], input, select, textarea, summary, [role=tab], [role=menuitem], [role=separator]')]);
  const times = {};
  for (const e of new Set(all)) {
    if (!e.checkVisibility({ checkVisibilityCSS: true })) continue;
    const thing = `${e.getAttribute('role') ?? e.type ?? e.tagName.toLowerCase()}: ${named(e).slice(0, 90)}${e.disabled || e.getAttribute('aria-disabled') === 'true' ? ' (cannot be used now)' : ''}`;
    times[thing] = (times[thing] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(times).sort(([a], [b]) => (a < b ? -1 : 1)));
}"""


# Which R libraries can be installed, and whether there is one to update, depends on the computer and not on the page.
LIBRARY = re.compile(r"^button: (Install|نزّل) ")
UPDATES = re.compile(r"^(button: (?:Update the libraries|حدّث المكتبات)) \(cannot be used now\)$")
LIBRARIES = "scripts, empty: tab 3"


def of_the_page(place, things):
    if place != LIBRARIES:
        return things
    return {UPDATES.sub(r"\1", thing): times for thing, times in things.items() if not LIBRARY.match(thing)}


class Walk:
    def __init__(self, page, lang):
        self.page, self.lang, self.seen, self.titles, self.wide = page, lang, {}, {}, []

    def note(self, place, where=".main-content, .sidepanel"):
        self.page.wait_for_timeout(350)
        self.seen[place] = of_the_page(place, self.page.evaluate(THINGS, where))
        assert self.seen[place], f"nothing to press at {place}"
        if where.startswith(".main"):
            title = self.page.locator("h1, .an-title, .qs").first
            self.titles[place] = " ".join(title.inner_text().split()) if title.count() else ""
        wider = self.page.evaluate(WIDER)
        if wider:
            self.wide.append(f"{self.lang}, {place}: {', '.join(wider)}")
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            self.page.screenshot(path=SHOTS / f"{self.lang}-{place.replace(' ', '-').replace(':', '')}.png")

    def tabs(self, place, inside):
        """Every tab of a page."""
        tabs = self.page.locator(f"{inside} [role=tab]")
        for i in range(tabs.count()):
            tabs.nth(i).click()
            self.note(f"{place}: tab {i + 1}")
        if tabs.count():
            tabs.first.click()

    def menu(self, place, button):
        button.click()
        self.note(place, ".act-list")
        self.page.keyboard.press("Escape")


def walk(page, lang):
    w = Walk(page, lang)
    w.note("top bar, empty", ".topbar")
    w.note("menu", ".sidebar")
    for menu in MENUS:
        shell.go(page, menu)
        w.note(f"{menu}, empty")
        if menu in ("plan", "scripts", "study"):
            w.tabs(f"{menu}, empty", ".main-content")

    shell.go(page, "data")
    page.evaluate("(f) => window.dropped('drop', [f])", str(DATA))
    page.get_by_role("button", name=re.compile("^(استخدم هذا الملف|Use this file)$")).click()
    shell.go(page, "data")
    w.note("data")
    w.tabs("data", ".main-content")
    shell.analyses(page)
    w.note("analyse, the list")
    shell.pick(page, "compare_groups")
    w.note("analyse, the choices")
    page.locator("#da-outcome").select_option(label="رضا الطلاب")
    page.locator("#da-group").select_option(label="نوع الدراسة")
    page.locator("input[name=da-paired]").first.check()
    page.locator(".da-run .btn-primary:visible, .qs-end .btn-primary:visible, .pane-top .btn-primary:visible").first.click()
    expect(page.locator(".an-answer section[aria-busy]")).to_have_attribute("aria-busy", "false", timeout=60000)
    page.locator(".an-answer .save-drawing > summary").first.click()
    w.note("save a drawing", ".save-drawing[open]")
    # What is said there of the size of the letters is no button, and it can be lost as well.
    said = page.locator(".save-drawing[open]").first.inner_text()
    w.titles["save a drawing"] = re.sub(r"\d+", "#", " ".join(said.split()))
    page.keyboard.press("Escape")
    w.tabs("result", ".an-answer")

    for menu in ("home", "map", "plan", "outputs", "writing"):
        shell.go(page, menu)
        w.note(menu)
    shell.go(page, "outputs")
    w.tabs("outputs", ".main-content")
    more = page.locator(".main-content .menu > button")
    for i in range(more.count()):
        w.menu(f"outputs: menu {i + 1}", more.nth(i))
    w.menu("the File menu", page.locator(".topbar .top-menu"))
    w.note("top bar", ".topbar")

    shell.go(page, "writing")
    tools = page.locator(".writing-group button")
    count = tools.count()
    for i in range(count):
        shell.go(page, "writing")
        tools.nth(i).click()
        w.note(f"writing: tool {i + 1}")
    shell.go(page, "study")
    page.locator("[data-demo]").first.click()
    page.locator(".study-pages").wait_for()
    for i in range(4):
        page.locator(".study-pages button").nth(i).click()
        w.note(f"study: page {i + 1}")

    # The search box leads to each page by its name.
    page.locator("body").click(position={"x": 2, "y": 2})
    words = {"ar": ["البداية", "خريطة الرسالة", "قبل التوزيع", "بياناتي", "التحليل", "المخرجات", "الرسالة", "اكتب فصل النتائج", "راجع أرقام رسالتي", "الأسماء والكلمات", "تعليقات المشرف", "ما بقي ذكره", "أوراق الرسالة", "الدراسات السابقة", "استعد للمناقشة", "قارن نسختين", "سكريبتات R", "دراسة في مجلد", "كيف تأكدنا", "الإعدادات"],
             "en": ["Start", "Thesis map", "Plan", "My data", "Analysis", "Output", "Thesis", "Write the results", "Check the numbers", "Names and words", "supervisor's comments", "left to report", "Papers of the thesis", "Earlier studies", "Prepare for the viva", "Compare two versions", "R scripts", "Study in a folder", "How we checked", "Settings"]}[lang]
    for word in words:
        page.keyboard.press("Control+k")
        page.keyboard.type(word)
        first = page.locator(".find-list [role=option]").first
        assert first.count(), f"the search box finds nothing for {word}"
        label = " ".join(first.inner_text().split())
        page.keyboard.press("Enter")
        w.note(f"search: {label}")
        w.seen.pop(f"search: {label}")
    return w


def look(lang, port, work, errors):
    """The whole walk in one language, with an app of its own."""
    garden = shutil.copytree(ROOT / "fixtures/garden_fictional", work / f"garden-{lang}")
    demo = f"Demo: Home Gardening={garden}"
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(port), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite"), "THESIS_STUDIO_DEMO_FIXTURES": demo}
    bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{port}/health")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": WIDTH, "height": HEIGHT})
            context.add_init_script(f"for (const [k, v] of Object.entries({json.dumps(CHOSEN)})) localStorage.setItem(k, v)")
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{port}'])")
            page = context.new_page()
            page.set_default_timeout(15000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{port}", timeout=60000)
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)
            if lang == "en":
                page.locator("[data-language-switch]").click()
            w = walk(page, lang)
            return {"things": w.seen, "titles": w.titles}, w.wide
    finally:
        bridge.terminate()


def main():
    write = "--write" in sys.argv
    work, errors = Path(tempfile.mkdtemp()), []
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with ThreadPoolExecutor(2) as pool:
            both = list(pool.map(look, ("ar", "en"), (BRIDGE, BRIDGE_EN), (work, work), (errors, errors)))
            now, wide = {"ar": both[0][0], "en": both[1][0]}, both[0][1] + both[1][1]
    finally:
        vite.terminate()
    assert not errors, errors
    if write:
        LIST.write_text(json.dumps(now, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    known = json.loads(LIST.read_text(encoding="utf-8"))
    lost = [f"{lang}, {place}: {thing}" for lang in known for place, things in known[lang]["things"].items() for thing, times in things.items() if now[lang]["things"].get(place, {}).get(thing, 0) < times]
    lost += [f"{lang}, title of {place}: {title!r} is now {now[lang]['titles'].get(place)!r}" for lang in known for place, title in known[lang]["titles"].items() if title != now[lang]["titles"].get(place)]
    new = [f"{lang}, {place}: {thing}" for lang in now for place, things in now[lang]["things"].items() for thing, times in things.items() if known[lang]["things"].get(place, {}).get(thing, 0) < times]
    print(*[f"new   {x}" for x in new], *[f"LOST  {x}" for x in lost], *[f"WIDER {x}" for x in wide], sep="\n")
    total = sum(sum(things.values()) for lang in known.values() for things in lang["things"].values())
    print(f"{sum(len(l['things']) for l in now.values())} places, {total} things in the list, {len(lost)} lost, {len(new)} new")
    # The list was written in the usual window. A smaller one may fold what is there twice, so there it only tells.
    assert not wide and (not lost or any(os.environ.get(k) for k in ("SIZE", "THEME", "TEXT")))


if __name__ == "__main__":
    main()
