#!/usr/bin/env python3
"""Two languages and one file for each thesis: names, the supervisor's words, two copies at once, next steps, dragging, and moving between theses.

Needs R, Playwright for Python, and a debug build of preview_bridge. SHOW=folder keeps the pictures.
"""
import json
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

BRIDGE, UI = 14671, 14672
# The window of the app: it answers the file windows, and it passes on files that are dropped on it.
WINDOW = """([url]) => { let next = 1; const heard = {}, calls = {};
  window.pick = {}; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.tell = (event) => (heard[event] ?? []).forEach((id) => calls[id]({ event, id, payload: null }));
  // The page listens a moment after it is seen, later still on a busy computer. A person is rarely faster than that; a script is, and its file would be lost.
  // React's double start makes two listeners for a moment, and the file would come twice: so it waits for one.
  const listens = async (event) => { for (let n = 0, calm = 0; n < 200 && calm < 2; n++) { calm = heard[event]?.length === 1 ? calm + 1 : 0; await new Promise((go) => setTimeout(go, 50)); } if (heard[event]?.length !== 1) throw new Error(`${heard[event]?.length ?? 0} listeners for ${event}`); return heard[event]; };
  window.dropped = async (type, paths) => (await listens('tauri://drag-' + type)).forEach((id) => calls[id]({ event: type, id, payload: { paths, position: { x: 5, y: 5 } } }));
  window.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main', windowLabel: 'main' } },
    transformCallback: (f) => { calls[next] = f; return next++; },
    invoke: async (command, args) => {
      if (command === 'plugin:dialog|save') return window.pick.save;
      if (command === 'plugin:dialog|open') return args.options?.directory ? window.pick.folder : window.pick.open;
      if (command === 'plugin:event|listen') { (heard[args.event] ??= []).push(args.handler); return args.handler; }
      // React starts the page twice while it is developed. Without this, each file would be dropped twice.
      if (command === 'plugin:event|unlisten') { heard[args.event] = heard[args.event].filter((id) => id !== args.eventId); return null; }
      if (command.startsWith('plugin:')) return null;
      if (command === 'finish_closing') { window.letGo = args.kept; return null; }
      if (window.failing?.includes(command)) throw 'Database error: attempt to write a readonly database';
      const reply = await fetch(url + '/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: command, args }) });
      const answer = await reply.json(); if (!answer.ok) throw answer.error; return answer.data; } } }"""


# Every interval, range, date and number with a sign that stands in one line with Arabic, and how its signs follow one
# another from left to right on the page: "العمر 18-25" may not be drawn as 25-18. Marks for the direction are left out.
DRAWN = r"""() => { const marks = /[\u200e\u200f\u2066-\u2069]/, found = [];
  const numbers = /\[[-−]?\.?\d[\d.]*, [-−]?\.?\d[\d.]*\]|[-−]?\.?\d(?:[\d.:\/]*\d)?%?(?:\s?[-–—]\s?[-−]?\.?\d(?:[\d.:\/]*\d)?%?)+|(?<![\p{L}\p{N}] ?)[-−+]\.?\d(?:[\d.]*\d)?/gu;
  for (const el of document.querySelectorAll('p, th, td, li, h1, h2, h3, h4, dt, dd, figcaption, summary, button, svg text')) {
    if (!el.getClientRects().length) continue;
    const letters = [], walk = document.createTreeWalker(el, 4, (n) => (n.parentElement.closest('title, style, option') ? 2 : 1));
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.length; i++) {
      if (marks.test(n.data[i])) continue;
      const range = document.createRange(); range.setStart(n, i); range.setEnd(n, i + 1);
      letters.push([n.data[i], range.getClientRects()[0]]); }
    const text = letters.map((l) => l[0]).join('');
    if (!/[\u0600-\u06ff]/.test(text)) continue;
    for (const m of text.matchAll(numbers)) {
      const part = letters.slice(m.index, m.index + m[0].length).filter(([l, box]) => box && l.trim());
      const lines = part.map(([, box]) => box.top + box.height / 2);
      // What goes on in a second line has no single order from left to right.
      if (!part.length || Math.max(...lines) - Math.min(...lines) > 6) continue;
      found.push([el.tagName.toLowerCase(), m[0].replace(/\s/g, ''), part.sort((a, b) => a[1].left - b[1].left).map((l) => l[0]).join('')]); } }
  return found; }"""


def in_order(page, *wanted):
    """Each number of the page is drawn as it is written, and the wanted ones are there: (element, number)."""
    found = page.evaluate(DRAWN)
    turned = [f for f in found if f[1] != f[2]]
    assert not turned, turned
    seen = {(tag, number) for tag, number, _ in found}
    assert set(wanted) <= seen, (set(wanted) - seen, seen)
    # A number that is kept in its order looks like the words around it: no rule for a "span" takes it for something else.
    odd = page.evaluate("""() => [...document.querySelectorAll('.from-right')].map((m) => m.previousElementSibling).filter((n) => {
      const [own, around] = [getComputedStyle(n), getComputedStyle(n.parentElement)];
      return own.display !== 'inline' || ['color', 'fontSize', 'fontWeight'].some((k) => own[k] !== around[k]); }).map((n) => n.parentElement.outerHTML)""")
    assert not odd, ascii(odd)


def words_of(file):
    with zipfile.ZipFile(file) as z:
        return re.sub(r"<[^>]+>", "\n", z.read("word/document.xml").decode())


def main():
    work = Path(tempfile.mkdtemp())
    shots = Path(os.environ.get("SHOW") or tempfile.mkdtemp())
    env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / "db.sqlite")}
    one, two, bad = work / "رضا.csv", work / "second.csv", work / "صورة.png"
    one.write_text("الدرجة,النوع,العمر\n" + "".join(f"{60 + i * 7 % 11 + 8 * (i % 2)}.5,{'ذكر' if i % 2 else 'أنثى'},{20 + i * 5 % 17}\n" for i in range(40)), encoding="utf-8")
    two.write_text("hours,mark\n" + "".join(f"{i % 9},{50 + 3 * (i % 9) + i % 4}\n" for i in range(40)), encoding="utf-8")
    bad.write_bytes(b"x")
    ages = work / "ages.csv"
    ages.write_text('"الدرجة [0.5, 9.5]",الفئة\n' + "".join(f"{2 + i * 7 % 5 + 2 * (i % 2)}.{i * 3 % 10},{'العمر 26–35' if i % 2 else 'العمر 18-25'}\n" for i in range(60)), encoding="utf-8")
    stick = work / "stick"
    stick.mkdir()
    first, second = stick / "رسالة الرضا.tsout", work / "Second thesis.tsout"
    started = [
        subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL),
        subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL),
    ]
    try:
        wait(f"http://127.0.0.1:{BRIDGE}/health")
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            context = p.chromium.launch(executable_path=os.environ.get("CHROMIUM")).new_context(viewport={"width": 1280, "height": 860})
            context.add_init_script(f"({WINDOW})(['http://127.0.0.1:{BRIDGE}'])")
            page = context.new_page()
            shell.reads_tables(page)
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            button = lambda name: page.get_by_role("button", name=name, exact=True)
            shot = lambda name: page.screenshot(path=shots / f"{name}.png")
            pick = lambda **files: page.evaluate("(p) => Object.assign(window.pick, p)", {k: str(v) for k, v in files.items()})
            overflow = lambda: page.evaluate("document.querySelector('.work-area').scrollWidth > document.querySelector('.work-area').clientWidth")
            answer = page.locator(".an-answer section[aria-busy]")
            settled = lambda: expect(answer).to_have_attribute("aria-busy", "false", timeout=60000)
            drag_files = lambda kind, *files: page.evaluate("([kind, paths]) => window.dropped(kind, paths)", [kind, [str(f) for f in files]])
            entries = page.locator(".sidepanel .outline-item:not(.out-table)")

            def drag(column, place, let_go=True):
                chip = page.locator(".tray-column:not(.tray-flying), .da-columns[data-drags] .da-check", has_text=column).first.bounding_box()
                page.mouse.move(chip["x"] + 10, chip["y"] + 8)
                page.mouse.down()
                box = page.locator(f'[data-drop="{place}"]').bounding_box()
                page.mouse.move(box["x"] + box["width"] / 2, box["y"] + min(box["height"] / 2, 60), steps=8)
                if let_go:
                    page.mouse.up()

            tick = lambda column: page.locator(".da-columns").get_by_label(column, exact=True).check()

            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.locator(".home").wait_for()
            page.wait_for_timeout(500)

            # 1. A file from outside: what cannot be opened is said, a data file opens.
            drag_files("enter", bad)
            page.locator(".drop-window").wait_for()
            shot("drop")
            drag_files("drop", bad)
            expect(page.locator(".drop-window")).to_have_count(0)
            expect(page.locator(".thesis-notice")).to_contain_text("صورة.png")
            drag_files("drop", one)
            button("استخدم هذا الملف").click()

            # 2. Columns go to their places with the mouse. A column of words is no result, and the lists show the same.
            shell.pick(page, "compare_groups")
            drag("النوع", "outcome")
            expect(page.locator(".tray [role=status]")).to_contain_text("لا يناسب")
            expect(page.locator("#da-outcome")).to_have_value("")
            drag("الدرجة", "outcome")
            expect(page.locator("#da-outcome")).to_have_value("V1")
            drag("النوع", "group", let_go=False)
            expect(page.locator("[data-takes=over]")).to_have_count(1)
            shot("drag")
            page.keyboard.press("Escape")
            page.mouse.up()
            expect(page.locator("#da-group")).to_have_value("")
            drag("النوع", "group")
            expect(page.locator("#da-group")).to_have_value("V2")
            page.locator("input[name=da-paired]").first.check()
            button("شغّل التحليل").click()
            settled()

            # 3. The next steps lead to the tab and to the chapter.
            steps = page.locator(".an-answer .next-steps li")
            expect(steps).to_have_count(3)
            shell.answer(page)
            page.locator(".next-steps").first.scroll_into_view_if_needed()
            shot("steps")
            page.locator('.next-steps [data-step="shake"] button').click()
            expect(page.locator('.an-answer [role=tab][aria-selected=true]')).to_have_text("الفحوص والأدلة")
            expect(page.locator(".tool-row > button[aria-expanded=true]")).to_contain_text("رج النتيجة")
            # The list of columns gives its names to the other places of the form too.
            shell.pick(page, "regression")
            drag("العمر", "outcome")
            expect(page.locator("#da-outcome")).to_have_value("V3")
            shell.pick(page, "correlation")
            tick("الدرجة")
            tick("العمر")
            expect(page.locator(".da-columns input:checked")).to_have_count(2)
            button("شغّل التحليل").click()
            settled()
            page.locator('.next-steps [data-step="chapter"] button').click()
            page.locator(".main-content h1").wait_for()

            # 4. Names in both languages and a word of the supervisor, in two files with the same numbers.
            shell.thesis(page, "الأسماء والكلمات")
            cell = lambda name: page.get_by_label(f"بالإنجليزية: {name}", exact=True)
            for name, english in (("الدرجة", "Score"), ("النوع", "Gender"), ("العمر", "Age"), ("ذكر", "Male"), ("أنثى", "Female")):
                cell(name).fill(english)
            # A column copied from a sheet goes into the cells under one another, and can be taken back. Enter goes to the next row.
            rows = page.locator(".words-table tbody tr")
            values = lambda: [rows.nth(i).locator("textarea").nth(1).input_value() for i in range(rows.count())]
            typed = values()
            rows.nth(1).locator("textarea").nth(1).evaluate("""(cell) => {
                const clipboardData = new DataTransfer();
                clipboardData.setData('text', 'First\\r\\nSecond\\r\\n');
                cell.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
            }""")
            expect(page.get_by_text("الخانات التي مُلئت: 2.")).to_be_visible()
            assert values() == [typed[0], "First", "Second", *typed[3:]], values()
            button("تراجع").click()
            assert values() == typed, values()
            rows.nth(0).locator("textarea").nth(1).press("Enter")
            expect(rows.nth(1).locator("textarea").nth(1)).to_be_focused()
            shot("names")
            assert not overflow()
            page.locator(".file-language select").select_option("both")
            shell.go(page, "outputs")
            entries.first.click()
            pick(save=work / "نتيجة.docx")
            shell.export_one(page, "Word")
            page.get_by_text("تم الحفظ").wait_for()
            files = sorted(work.glob("*.docx"))
            assert len(files) == 2, files
            texts = [words_of(f) for f in files]
            arabic, english = sorted(texts, key=lambda t: "Gender" in t)
            assert "النوع" in arabic and "Gender" not in arabic
            assert "Gender" in english and "Male" in english and not re.search("[\u0600-\u06ff]", english.replace("رضا.csv", "")), re.findall(".*[\u0600-\u06ff].*", english)[:5]
            numbers = lambda t: sorted(re.findall(r"\d+\.\d{3}", t))
            assert numbers(arabic) == numbers(english) and len(numbers(arabic)) > 10

            # 5. A thesis is a file. A new one asks first, because this one has none yet.
            shell.go(page, "home")
            shot("home")
            pick(save=first)
            button("رسالة جديدة").click()
            page.get_by_role("dialog").wait_for()
            shot("ask")
            box = page.locator(".dialog-backdrop").bounding_box()
            assert (box["x"], box["width"]) == (0, 1280), box
            button("احفظ ثم أكمل").click()
            page.get_by_text("رسالة جديدة مفتوحة").wait_for()
            assert first.exists() and "Score" in first.read_text(encoding="utf-8")
            assert len(json.loads(first.read_text(encoding="utf-8"))["items"]) == 2
            shell.go(page, "outputs")
            expect(entries).to_have_count(0)
            drag_files("drop", two)
            button("استخدم هذا الملف").click()
            shell.pick(page, "descriptives")
            tick("mark")
            button("شغّل التحليل").click()
            settled()
            shell.go(page, "home")
            pick(save=second)
            shell.file_menu(page, "save")
            expect(page.locator(".top-thesis bdi")).to_have_text("Second thesis")

            # 6. Back to the first: the changes of this one are saved first, and data, results and names come together.
            shell.thesis(page, "الأسماء والكلمات")
            page.get_by_label("بالعربية: mark", exact=True).fill("الدرجة النهائية")
            shell.go(page, "home")
            shot("recent")
            page.locator(".recent-open", has_text="رسالة الرضا").click()
            expect(page.locator(".thesis-notice")).to_contain_text("حُفظت التغييرات في Second thesis")
            expect(page.locator(".top-thesis bdi")).to_have_text("رسالة الرضا")
            expect(page.locator(".home-file")).to_contain_text("رضا.csv")
            assert "الدرجة النهائية" in second.read_text(encoding="utf-8")
            shell.go(page, "outputs")
            expect(entries).to_have_count(2)
            shell.thesis(page, "الأسماء والكلمات")
            expect(page.get_by_label("بالإنجليزية: الدرجة", exact=True)).to_have_value("Score")

            # 7. A thesis whose data moved still opens, and says so. A broken file leaves this one alone.
            two.rename(work / "moved.csv")
            drag_files("drop", second)
            expect(page.locator(".thesis-notice")).to_contain_text("تعذر العثور على ملف بياناتها")
            shot("moved")
            broken = work / "broken.tsout"
            broken.write_text("{}", encoding="utf-8")
            drag_files("drop", broken)
            expect(page.locator(".thesis-notice[role=alert]")).to_be_visible()
            expect(page.locator(".top-thesis bdi")).to_have_text("Second thesis")
            kept = json.loads(second.read_text(encoding="utf-8"))
            assert kept["work"]["source"]["path"] == str(two), kept["work"]
            page.locator(".recent-open", has_text="رسالة الرضا").click()
            expect(page.locator(".top-thesis bdi")).to_have_text("رسالة الرضا")

            # Its place is gone, such as a memory stick: the person hears it, and can still go on.
            stick.rename(work / "away")
            button("رسالة جديدة").click()
            page.get_by_role("dialog").wait_for()
            expect(page.locator(".thesis-notice[role=alert]")).to_be_visible()
            button("تراجع").click()
            expect(page.locator(".top-thesis bdi")).to_have_text("رسالة الرضا")
            (work / "away").rename(stick)

            # 8. In English, and in a small window.
            page.locator("[data-language-switch]").click()
            for size in ((1024, 680), (1280, 860)):
                page.set_viewport_size({"width": size[0], "height": size[1]})
                for menu in ("home", "outputs", "analyse"):
                    shell.go(page, menu)
                    page.wait_for_timeout(200)
                    assert not overflow(), (size, menu)
            shell.go(page, "outputs")
            entries.first.click()
            expect(page.locator(".main-content .report-table").first).to_contain_text("Male")
            shot("english")
            shell.go(page, "home")
            shot("home-english")

            # 9. Ranges, intervals and signs inside Arabic names, in both languages: on the page, in its drawings and in the web report.
            drag_files("drop", ages)
            button("Use this file").click()
            shell.pick(page, "compare_groups")
            page.locator("#da-outcome").select_option("V1")
            page.locator("#da-group").select_option("V2")
            page.locator("input[name=da-paired]").first.check()
            button("Run the analysis").click()
            settled()
            names = ("18-25", "26–35")
            for language in ("en", "ar"):
                if language == "ar":
                    page.locator("[data-language-switch]").click()
                shell.go(page, "outputs")
                entries.last.click()
                page.locator(".main-content svg text").first.wait_for()
                shot(f"ranges-{language}")
                everywhere = [(tag, n) for tag in ("p", "th", "text") for n in names]
                in_order(page, *everywhere, ("h3", "[0.5,9.5]"), ("text", "[0.5,9.5]"))
                page.locator(".main-content .fig-tool[aria-label*='0.5']").first.click()
                page.locator(".large-drawing[open]").wait_for()
                in_order(page, ("h2", "[0.5,9.5]"))
                shot(f"ranges-large-{language}")
                page.keyboard.press("Escape")
                if language == "en":
                    copied = page.evaluate("""() => { const r = document.createRange(); r.selectNodeContents([...document.querySelectorAll('.main-content th')].find((t) => t.textContent.includes('18-25'))); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return s.toString(); }""")
                    assert copied.strip() == "العمر 18-25", ascii(copied)
                report = work / f"ranges-{language}.html"
                pick(save=report)
                shell.export_one(page, "HTML")
                for _ in range(100):
                    if report.exists() and report.stat().st_size:
                        break
                    page.wait_for_timeout(200)
                web = context.new_page()
                web.goto(report.as_uri())
                web.locator("h1").wait_for()
                in_order(web, *[(tag, n) for tag in ("p", "th") for n in names], ("h3", "[0.5,9.5]"))
                # The check itself finds a range that is turned round.
                web.locator("h3").first.evaluate("(h) => { h.textContent = 'العمر 18-25'; }")
                assert ["h3", "18-25", "25-18"] in web.evaluate(DRAWN)
                web.screenshot(path=shots / f"ranges-web-{language}.png")
                web.close()
            assert not errors, errors
        print("Two languages: all checks passed. Pictures:", shots)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
