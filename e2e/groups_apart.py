#!/usr/bin/env python3
"""The same analysis for each group of a column: the groups are shown first, every group gets a result of its own with
its name in the title, a group that is too small is named, and the form asks the same as before.

Needs R, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14907, 14908
WORDS = {
    "ar": {"title": "لكل مجموعة على حدة", "column": "أي عمود فيه المجموعات؟", "run": "شغّل التحليل لكل مجموعة (العدد 2)", "done": "النتائج التي حُسبت: 2 من 2",
           "small": "لن تُحسب، لأن فيها أقل من شخصين: سوق.", "show": "اعرض النتائج", "alone": "وحدها", "place": "المكان", "names": ["ميناء", "تل", "سوق"]},
    "en": {"title": "For each group apart", "column": "Which column has the groups?", "run": "Run it for 2 groups", "done": "Results made: 2 of 2 groups",
           "small": "Left out, because fewer than two people are in it: market.", "show": "Show the results", "alone": "alone", "place": "place", "names": ["harbour", "hill", "market"]},
}


def wait(url):
    for _ in range(150):
        try:
            return urllib.request.urlopen(url, timeout=1)
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(url)


def visitors(w):
    """81 made-up visitors of three places; one place has a single visitor, and three people did not say how calm they were."""
    rows = [f"{w['place']},age,calm"]
    for i in range(81):
        name = w["names"][2 if i == 0 else i % 2]
        rows.append(f"{name},{20 + i * 7 % 40}.5,{'' if i % 27 == 5 else (i * 11 % 50) / 10 + (i % 2) * (i * 7 % 40) / 10}")
    return "\n".join(rows) + "\n"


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
            for language, w in WORDS.items():
                page = browser.new_context(viewport={"width": 1280, "height": 860}, device_scale_factor=2).new_page()
                page.add_init_script(f"localStorage.setItem('thesis-studio-locale', '{language}')")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                shell.go(page, shell.DATA)
                # The work of the first language waits on the page of the second one.
                if language != next(iter(WORDS)):
                    shell.forget(page)
                data = work / f"{language}.csv"
                data.write_text(visitors(w), encoding="utf-8")
                page.locator(".da-open input.input, form input.input").first.fill(str(data))
                page.locator("form button[type=submit]").first.click()
                page.locator("section.sheet .btn-primary", has_text="استخدم هذا الملف" if language == "ar" else "Use this file").click()
                shell.pick(page, "correlation")
                for name in ("age", "calm"):
                    page.locator(".an-form").get_by_role("checkbox", name=name, exact=True).check()
                apart = page.locator("details", has=page.locator("summary", has_text=w["title"]))
                apart.locator("summary").click()
                apart.get_by_label(w["column"]).select_option(label=w["place"])
                rows = apart.locator("tbody tr")
                expect(rows).to_have_count(3)
                shown = {r.locator("th").inner_text().strip(): [c.inner_text() for c in r.locator("td").all()] for r in rows.all()}
                counts = {n: [str(sum(line.startswith(n + ",") for line in visitors(w).splitlines())), str(sum(line.startswith(n + ",") and not line.endswith(",") for line in visitors(w).splitlines()))] for n in w["names"]}
                assert shown == counts, (shown, counts)
                expect(apart.get_by_text(w["small"])).to_be_visible()
                assert apart.locator("table").evaluate("t => t.scrollWidth <= t.closest('details').clientWidth + 1"), "the table is wider than the form"
                apart.screenshot(path=SHOTS / f"groups-apart-1-form-{language}.png")
                apart.get_by_role("button", name=w["run"]).click()
                expect(apart.get_by_text(w["done"])).to_be_visible(timeout=60000)
                # Nothing was calculated for everybody: the form still waits for Run.
                assert page.locator(".an-answer table").count() == 0
                apart.get_by_role("button", name=w["show"]).click()
                for name in w["names"][:2]:
                    page.get_by_text(f"({w['place']}: {name})").first.click()
                    expect(page.locator("main").get_by_text(w["alone"]).first).to_be_visible()
                page.screenshot(path=SHOTS / f"groups-apart-2-results-{language}.png", full_page=True)
                assert page.get_by_text(f"({w['place']}: {w['names'][2]})").count() == 0
                page.set_viewport_size({"width": 900, "height": 800})
                assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
                assert errors == [], errors
                page.close()
                print(f"{language}: ok")
            browser.close()
    finally:
        for s in started:
            s.kill()
    print("pictures:", SHOTS)


if __name__ == "__main__":
    main()
