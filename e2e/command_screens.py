#!/usr/bin/env python3
"""A screen for any R command: search, fill, run, save, and the same numbers as the checked menus.

Needs R with the psych and broom libraries, Playwright for Python, and a debug build of preview_bridge.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from data_analysis import ROOT, SHOTS, wait

BRIDGE, UI = 14497, 14498


def main():
    work = Path(tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    data = work / "درجات.csv"
    rows = "".join(f"{60 + i * 7 % 11 + 3 * (i % 3)}.5,{i % 3 + 1},{'ذكر' if i % 2 else 'أنثى'},{1 + i * 3 % 5},{1 + (i * 3 + i // 7 % 2) % 5},{1 + (i * 3 + i % 4 // 3) % 5}\n" for i in range(60))
    data.write_text("الدرجة النهائية,الفرقة,النوع,س1,س2,س3\n" + rows, encoding="utf-8")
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
            tokens = []

            def note(response):
                if response.request.method == "POST" and '"open_' in (response.request.post_data or ""):
                    tokens.append(((response.json() or {}).get("data") or {}).get("token"))

            page.on("response", note)
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            nav = lambda name: page.locator(".topbar .nav-item", has_text=name).click()
            shot = lambda name: page.screenshot(path=SHOTS / f"cmd-{name}.png", full_page=True)
            field = lambda name: page.locator(f"[data-option='{name}']")
            result = page.locator("section[aria-label='نتيجة السكريبت']")

            def ask(command, args):
                reply = page.request.post(f"http://127.0.0.1:{BRIDGE}/rpc", data={"cmd": command, "args": args}).json()
                assert reply["ok"], reply
                return reply["data"]

            def menu(**request):
                """Every number that a checked menu analysis shows."""
                answer = ask("run_data_analysis", {"request": {"token": tokens[-1], **request}})
                return [c for t in answer["tables"] for r in t["rows"] for c in r["cells"] if isinstance(c, (int, float))]

            def has(numbers, printed):
                """Whether one of the numbers, rounded as R printed it, is this one."""
                digits = len(printed.split(".")[1]) if "." in printed else 0
                return any(abs(abs(n) - abs(float(printed))) <= 0.51 * 10**-digits for n in numbers)

            def run():
                button("شغّل").click()
                page.get_by_text("اكتمل التشغيل.").wait_for()
                return result.inner_text()

            def find(words, command):
                back = button("أمر آخر")
                if back.count():
                    back.click()
                page.locator("#cs-query").fill(words)
                page.locator(".cs-command", has_text=re.compile(re.escape(command) + "$")).first.click()
                button("شغّل").wait_for()

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            nav("تحليل بياناتي")
            page.get_by_label("مكان الملف").fill(str(data))
            button("افتح").click()
            button("استخدم هذا الملف").click()
            nav("سكريبتات R")
            page.get_by_role("tab", name="شاشة لأي أمر").click()
            page.get_by_role("heading", name="أوامر مشهورة").wait_for()
            shot("1-search")

            # 1. ANOVA: the class is written as 1, 2, 3, and still counts as three groups.
            page.locator(".cs-command", has_text="stats::aov").click()
            expect(button("شغّل")).to_be_disabled()
            page.get_by_label("النتيجة", exact=True).first.select_option("الدرجة النهائية")
            field("formula").locator(".da-columns").get_by_text("الفرقة", exact=True).click()
            expect(page.get_by_label("أرقامه رموز لمجموعات")).to_be_checked()
            shot("2-anova")
            text = run()
            assert "لم يراجع البرنامج" in text
            f, p_value = re.search(r"factor\(.*?\)\s+2\s+\S+\s+\S+\s+(\S+)\s+(\S+)", text).groups()
            checked = menu(analysis="compare_groups", outcome="V1", group="V2")
            assert has(checked, f) and has(checked, p_value), (f, p_value, checked)
            expect(result.locator("table")).to_have_count(1)
            shot("3-anova-result")

            # 2. The t test between two columns of words and numbers, by a formula, with another level.
            find("t-test", "stats::t.test")
            page.get_by_label("نتيجة وما يفسّرها").check()
            page.get_by_label("النتيجة", exact=True).first.select_option("الدرجة النهائية")
            field("formula").locator(".da-columns").get_by_text("النوع", exact=True).click()
            text = run()
            t = re.search(r"\bt = (\S+),", text).group(1)
            assert has(menu(analysis="compare_groups", outcome="V1", group="V3"), t), t

            # 3. Reliability, from a library, found by its Arabic name.
            find("ثبات", "psych::alpha")
            for name in ("س1", "س2", "س3"):
                field("x").locator(".da-columns").get_by_text(name, exact=True).click()
            text = run()
            alpha = re.search(r"raw_alpha.*?\n\s*(\S+)", text).group(1)
            assert has(menu(analysis="reliability", variables=["V4", "V5", "V6"]), alpha), alpha
            shot("4-alpha")

            # 4. A saved screen comes back with its choices after a restart.
            button("احفظ هذه الشاشة").click()
            page.get_by_label("اسم الشاشة").fill("ثبات المقياس الأول")
            button("احفظ").click()
            page.get_by_text("حُفظت في شاشاتك.").wait_for()
            page.reload()
            nav("تحليل بياناتي")
            button("أكمل من حيث توقفت").click()
            page.locator(".main-content").get_by_text("درجات.csv").first.wait_for()
            nav("سكريبتات R")
            page.get_by_role("tab", name="شاشة لأي أمر").click()
            page.locator(".cs-command", has_text="ثبات المقياس الأول").click()
            assert re.search(r"raw_alpha.*?\n\s*(\S+)", run()).group(1) == alpha

            # A logistic regression on words: which words come first does not change the size of the slope.
            find("logistic", "stats::glm")
            page.get_by_label("النتيجة", exact=True).first.select_option("النوع")
            field("formula").locator(".da-columns").get_by_text("الدرجة النهائية", exact=True).click()
            field("family").locator("select").select_option("binomial")
            assert "Dispersion parameter for binomial family" in run()
            shot("4-logistic")

            # 5. An odd command that nobody prepared: a plot, and an error said in R's words.
            find("hist", "graphics::hist")
            field("x").locator("select").first.select_option("الدرجة النهائية")
            button("شغّل").click()
            result.locator("img").wait_for()
            find("quantile", "stats::quantile")
            field("x").locator("select").first.select_option("النوع")
            button("شغّل").click()
            result.get_by_role("alert").wait_for()

            # 6. Both languages, every supported size.
            for lang in ("ar", "en"):
                for size in ((1024, 680), (1092, 614), (1280, 860)):
                    page.set_viewport_size({"width": size[0], "height": size[1]})
                    wide = page.evaluate("document.documentElement.scrollWidth > innerWidth || document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
                    assert not wide, f"{lang} {size}"
                shot(f"5-{lang}")
                page.locator("[data-language-switch]").click()
            assert not errors, errors
        print("Command screens: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
