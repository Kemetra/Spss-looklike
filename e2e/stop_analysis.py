#!/usr/bin/env python3
"""A calculation that takes long is stopped: an analysis, an update of it, a repeat, and a plan, in both languages.

Needs R, Playwright for Python, and a debug build of preview_bridge. Not for Windows: a small program stands before R and waits.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

import shell
from data_analysis import ROOT, wait

SHOTS = Path(os.environ.get("SHOTS") or tempfile.mkdtemp())
BRIDGE, UI = 14941, 14942


def slow_r(work):
    """The real R, which begins an analysis only after a long wait as long as the file `slow` is there."""
    slow, waiting = work / "slow", work / "waiting"
    place = work / "bin" / "Rscript"
    place.parent.mkdir()
    place.write_text(f"""#!/bin/sh
case "$*" in *analyze_data.R*|*planning.R*)
  if [ -e '{slow}' ]; then sleep 300 & echo $! >> '{waiting}'; wait; fi ;;
esac
exec '{shutil.which("Rscript")}' "$@"
""", encoding="utf-8")
    place.chmod(0o755)
    return slow, waiting


def is_alive(pid):
    try:
        return Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0] != "Z"
    except FileNotFoundError:
        return False


def main():
    work = Path(tempfile.mkdtemp())
    slow, waiting = slow_r(work)
    temporary = work / "tmp"
    temporary.mkdir()
    env = {**os.environ, "PATH": f"{work / 'bin'}:{os.environ['PATH']}", "TMPDIR": str(temporary), "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            page = browser.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=2)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            shot = lambda name: page.screenshot(path=SHOTS / f"stop-{name}.png")
            bar = page.locator(".stop-bar")
            runs = lambda: waiting.read_text().split() if waiting.exists() else []

            def ended(before):
                """R and what it started are gone, and so are the files of the run."""
                assert len(runs()) == before + 1, runs()
                until = time.time() + 10
                while is_alive(runs()[-1]) or list(temporary.glob("thesis-studio-run-*")):
                    assert time.time() < until, "something of the stopped run is left"
                    time.sleep(0.1)

            # 1. An analysis. Nothing of it comes to the page or to the output.
            shell.go(page, shell.ANALYSIS)
            page.get_by_role("button", name="جرّب استبيانًا جاهزًا").click()
            slow.touch()
            shell.example(page, "هل يختلف الرضا بين الذكور والإناث؟")
            bar.wait_for()
            shot("1-running")
            bar.get_by_role("button", name="أوقف").click()
            page.get_by_text("أوقفت الحساب، ولم يُحفظ منه شيء.").wait_for()
            expect(bar).to_have_count(0)
            expect(page.locator(".an-result-title")).to_have_count(0)
            ended(0)
            shot("2-stopped")

            # 2. The same analysis can run again. An update of it that is stopped does not begin again by itself.
            slow.unlink()
            page.locator(".da-run .btn-primary").click()
            page.locator(".an-result-title").wait_for()
            slow.touch()
            shell.choices(page)
            other = page.locator("#da-outcome option:not(:checked):not([value=''])", has_text="متوسط").first
            first, left = page.locator("#da-outcome").input_value(), other.get_attribute("value")
            page.locator("#da-outcome").select_option(left)
            bar.wait_for()
            shot("3-update")
            before = len(runs())
            bar.get_by_role("button", name="أوقف").click()
            page.get_by_text("أوقفت الحساب، ولم يُحفظ منه شيء.").wait_for()
            time.sleep(2)
            assert len(runs()) == before, "a stopped update began again"
            expect(bar).to_have_count(0)
            shot("4-update-stopped")

            # Whoever goes back to choices that have a result sees it without R, and a calculation of choices that were left ends by itself.
            title, asked = page.locator(".an-result-title"), page.locator("#da-outcome")
            asked.select_option(first)
            title.wait_for()
            assert len(runs()) == before, "R worked again for a result that was there"
            asked.select_option(left)
            bar.wait_for()
            until = time.time() + 10
            while len(runs()) == before:
                assert time.time() < until, "R did not begin"
                time.sleep(0.1)
            asked.select_option(first)
            expect(bar).to_have_count(0)
            title.wait_for()
            ended(before)
            expect(page.get_by_text("أوقفت الحساب، ولم يُحفظ منه شيء.")).to_have_count(0)
            shot("4-back-again")

            # 3. A repeat stops at once too, and goes on later with the result that was stopped.
            shell.go(page, shell.OUTPUT)
            shell.more(page, "كرّرها على ملف آخر")
            page.get_by_role("button", name="اقرأ نفس الملف من جديد").click()
            page.get_by_role("button", name="كرّر ").last.click()
            repeat = page.locator("section[aria-label='كرّر هذه التحليلات']")
            stop = repeat.get_by_role("button", name="أوقف", exact=True)
            stop.wait_for()
            shot("5-repeat")
            stop.click()
            repeat.get_by_text("توقف التكرار.").wait_for()
            shot("6-repeat-stopped")
            slow.unlink()
            repeat.get_by_role("button", name="أكمل").click()
            repeat.get_by_text("انتهى التكرار").wait_for()
            slow.touch()

            # 4. English.
            page.locator("[data-language-switch]").click()
            shell.go(page, shell.ANALYSIS)
            page.locator(".da-run .btn-primary").click()
            bar.get_by_role("button", name="Stop").wait_for()
            shot("7-english")
            bar.get_by_role("button", name="Stop").click()
            page.get_by_text("You stopped the calculation.").wait_for()
            shot("8-english-stopped")

            # 5. A plan for a study.
            shell.go(page, "plan")
            page.get_by_role("tab").nth(1).click()
            before = len(runs())
            page.get_by_role("button", name="Calculate", exact=True).click()
            bar.get_by_role("button", name="Stop").click()
            page.get_by_text("You stopped the calculation.").wait_for()
            assert len(runs()) == before + 1 and not is_alive(runs()[-1])
            shot("9-plan-stopped")

            assert not errors, errors
            browser.close()
    finally:
        for s in started:
            s.terminate()
    print(f"OK: pictures in {SHOTS}")


if __name__ == "__main__":
    sys.exit(main())
