#!/usr/bin/env python3
"""The methods that a research plan names, beside those of the thesis map and of the chapter.

The plan promises more than its hypotheses need: some of it the app can add without a question, one test the map answers in another way, and
one test belongs to no hypothesis. Every number that is added is compared with one that this script calculates itself. Needs R, Node,
Playwright and python-docx for Python, and a debug build of preview_bridge. The plan and the answers are invented.
"""
import csv
import os
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from playwright.sync_api import expect, sync_playwright

import shell
from comments_studies import DIALOGS
from data_analysis import ROOT, SHOTS, wait
from thesis_map import SIZE

BRIDGE, UI = 14793, 14794
WORDS = {
    "ar": {
        "scales": [
            ("هدوء المكان", ["المكتبة هادئة في كل وقت", "أقرأ دون أن يقاطعني أحد", "الأبواب تُغلق بلا صوت"]),
            ("راحة المقاعد", ["المقعد مريح لساعات", "الطاولة في الارتفاع المناسب", "المسافة بين المقاعد كافية"]),
            ("عدد الزيارات", ["أزور المكتبة كل أسبوع", "أعود إليها بعد كل زيارة", "أفضّلها على القراءة في البيت"]),
        ],
        "group": ("نوع البطاقة", ["بطاقة طالب", "بطاقة زائر"]),
        "plan": ["توجد علاقة إيجابية بين هدوء المكان وعدد الزيارات", "توجد فروق في عدد الزيارات حسب نوع البطاقة"],
        "heading": "فرضيات البحث", "methods": "الأساليب الإحصائية", "part": "المحور {}: ",
        "said": {
            "alpha": "يُحسب معامل ألفا كرونباخ لكل محور.",
            "omega": "ويُحسب معامل أوميجا لكل محور.",
            "shape": "يُفحص التوزيع الطبيعي بالالتواء والتفرطح.",
            "factors": "يبيّن التحليل العاملي الاستكشافي انتماء الفقرات إلى محاورها.",
            "pearson": "يختبر معامل ارتباط بيرسون الفرضية الأولى.",
            "ranks": "ويُعرض معامل سبيرمان بين المحاور.",
            "mann": "يختبر مان ويتني الفرضية الثانية.",
            "chi": "يُستخدم مربع كاي للعلاقة بين نوع البطاقة ووقت الزيارة.",
            "never": "يُستخدم اختبار كروسكال واليس إذا زاد عدد المجموعات.",
        },
        "names": {"alpha": "معامل ألفا كرونباخ", "pearson": "معامل ارتباط بيرسون", "omega": "معامل أوميجا", "shape": "فحص التوزيع الطبيعي", "factors": "التحليل العاملي الاستكشافي", "ranks": "معامل ارتباط سبيرمان", "mann": "اختبار مان ويتني", "chi": "اختبار مربع كاي", "never": "كروسكال"},
    },
    "en": {
        "scales": [
            ("Quiet rooms", ["The library is quiet at all hours", "I read without being disturbed", "The doors close without a sound"]),
            ("Seat comfort", ["The chair is comfortable for hours", "The desk has the right height", "There is enough space between seats"]),
            ("Library visits", ["I come to the library every week", "I come back after each visit", "I would rather read here than at home"]),
        ],
        "group": ("Card type", ["Student card", "Visitor card"]),
        "plan": ["There is a positive relationship between quiet rooms and library visits", "Library visits differ by card type"],
        "heading": "Research hypotheses", "methods": "Statistical analysis", "part": "Section {}: ",
        "said": {
            "alpha": "Cronbach's alpha is calculated for each axis.",
            "omega": "McDonald's omega is calculated as well.",
            "shape": "Skewness and kurtosis show whether the answers follow a normal distribution.",
            "factors": "An exploratory factor analysis shows which items belong together.",
            "pearson": "Pearson's correlation tests the first hypothesis.",
            "ranks": "Spearman's correlation is reported between the axes.",
            "mann": "The Mann-Whitney test answers the second hypothesis.",
            "chi": "A chi-square test relates the card type to the time of the visit.",
            "never": "The Kruskal-Wallis test is used if there are more than two groups.",
        },
        "names": {"alpha": "Cronbach's alpha", "pearson": "Pearson's correlation", "omega": "McDonald's omega", "shape": "The check of a normal distribution", "factors": "Exploratory factor analysis", "ranks": "Spearman's correlation", "mann": "Mann-Whitney test", "chi": "Chi-square test", "never": "Kruskal"},
    },
}
mean = lambda v: sum(v) / len(v)


def shape(v):
    """Skewness and kurtosis with the corrections for a sample, as SPSS prints them."""
    n, m = len(v), mean(v)
    s2 = sum((x - m) ** 2 for x in v) / (n - 1)
    third, fourth = sum((x - m) ** 3 for x in v) / s2**1.5, sum((x - m) ** 4 for x in v) / s2**2
    return n * third / ((n - 1) * (n - 2)), n * (n + 1) * fourth / ((n - 1) * (n - 2) * (n - 3)) - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3))


def ranked(v):
    """Ranks, with their middle for equal values."""
    at = {}
    for i, x in enumerate(sorted(v), 1):
        at.setdefault(x, []).append(i)
    return [mean(at[x]) for x in v]


def pearson(a, b):
    ma, mb = mean(a), mean(b)
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b)) ** 0.5


def write(lang, plan, questionnaire, answers):
    """Writes the three files, and returns the shape of each axis and the correlation by ranks of each two."""
    w = WORDS[lang]
    doc = Document()
    doc.add_heading(w["heading"], 1)
    for h in w["plan"]:
        doc.add_paragraph(h + ".")
    doc.add_heading(w["methods"], 1)
    doc.add_paragraph(" ".join(w["said"].values()))
    doc.save(plan)
    doc = Document()
    for part, (name, statements) in enumerate(w["scales"], 1):
        doc.add_heading(w["part"].format(part) + name, 1)
        for n, s in enumerate(statements, 1):
            doc.add_paragraph(f"{n}. {s}")
    doc.save(questionnaire)

    r = random.Random(31)
    people, cards = [], []
    for _ in range(160):
        card = r.random() < 0.5
        quiet, seat = r.gauss(0, 1), r.gauss(0, 1)
        visits = 0.6 * quiet + 0.2 * seat + 0.5 * card + r.gauss(0, 0.7)
        people.append([max(1, min(5, round(f * 0.9 + 3.3 + r.gauss(0, 0.4)))) for f in (quiet, seat, visits) for _ in range(3)])
        cards.append(w["group"][1][card])
    with open(answers, "w", newline="", encoding="utf-8-sig") as f:
        out = csv.writer(f)
        out.writerow([w["group"][0], *(s for _, statements in w["scales"] for s in statements)])
        out.writerows([c, *p] for c, p in zip(cards, people))
    scores = [[mean(p[i : i + 3]) for p in people] for i in (0, 3, 6)]
    return {"shape": [shape(s) for s in scores], "ranks": {(i, j): pearson(ranked(scores[i]), ranked(scores[j])) for i in range(3) for j in range(i + 1, 3)}}


def main():
    work = Path(tempfile.mkdtemp())
    vite = subprocess.Popen([ROOT / "node_modules/.bin/vite", "--port", str(UI), "--strictPort", "--host", "127.0.0.1"], cwd=ROOT, stdout=subprocess.DEVNULL)
    bridge = None
    try:
        wait(f"http://127.0.0.1:{UI}/")
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
            errors = []
            for lang in ("ar", "en"):
                files = {"plan": work / f"plan-{lang}.docx", "questionnaire": work / f"questions-{lang}.docx", "answers": work / f"answers-{lang}.csv"}
                expected = write(lang, **files)
                env = {**os.environ, "THESIS_STUDIO_BRIDGE_PORT": str(BRIDGE), "THESIS_STUDIO_DB_PATH": str(work / f"{lang}.sqlite")}
                bridge = subprocess.Popen([ROOT / "src-tauri/target/debug/preview_bridge"], env=env, stderr=subprocess.DEVNULL)
                wait(f"http://127.0.0.1:{BRIDGE}/health")
                page = browser.new_context(viewport={"width": 1366, "height": 840}, device_scale_factor=2).new_page()
                page.set_default_timeout(20000)
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
                if lang == "en":
                    page.locator("[data-language-switch]").click()
                walk(page, lang, files, expected, work / f"chapter-{lang}.docx")
                page.context.close()
                bridge.terminate()
                bridge.wait()
            assert not errors, errors
        print("The methods that the plan names, on the thesis map: all checks passed. Screenshots:", SHOTS)
    finally:
        for s in (vite, bridge):
            if s:
                s.terminate()


def walk(page, lang, files, expected, chapter):
    say = lambda ar, en: ar if lang == "ar" else en
    w = WORDS[lang]
    names, said = w["names"], w["said"]
    axes = [name for name, _ in w["scales"]]
    button = lambda name, inside=page: inside.get_by_role("button", name=name, exact=True)

    def give(label, file):
        page.evaluate(DIALOGS, [f"http://127.0.0.1:{BRIDGE}", str(chapter), str(file)])
        button(label).click()
        button(f"{label}: {file.name}").wait_for()

    def fits(name, what):
        """On a small window, with large text, and in the dark, with this part in the picture."""
        for width, height, zoom, theme in ((1366, 840, 100, "light"), (1024, 680, 100, "light"), (1024, 680, 130, "light"), (1024, 680, 150, "light"), (1366, 840, 100, "dark")):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate(SIZE, zoom)
            page.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
            page.wait_for_timeout(150)
            what.evaluate("e => e.scrollIntoView({ block: 'start' })")
            area = "document.querySelector('.work-area')"
            assert not page.evaluate(f"{area}.scrollWidth > {area}.clientWidth"), f"{name} {lang} {width} {zoom}"
            page.screenshot(path=SHOTS / f"promised-{lang}-{name}-{width}-{zoom}-{theme}.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 840})
        page.evaluate(SIZE, 100)
        page.evaluate("document.documentElement.setAttribute('data-theme', 'light')")

    def tables():
        """The tables of the chapter as it is saved now, each as rows of texts without marks of direction."""
        chapter.unlink(missing_ok=True)
        button(say("احفظ الفصل في Word", "Save the chapter in Word")).click()
        for _ in range(150):
            if chapter.exists():
                break
            page.wait_for_timeout(200)
        page.wait_for_timeout(300)
        clean = lambda text: re.sub(r"[\u200e\u200f\u2066-\u2069]", "", text).replace("\u2212", "-").replace("\u00a0", " ").strip()
        return [[[clean(c.text) for c in r.cells] for r in t.rows] for t in Document(chapter).tables]

    shell.go(page, "map")
    give(say("خطة البحث", "Research plan"), files["plan"])
    give(say("ملف البيانات", "Data file"), files["answers"])
    give(say("الاستبيان", "Questionnaire"), files["questionnaire"])

    # 1. The list says what is on the map, what is added, and what only the person can add, each with the words of the plan.
    button(say("ارسم الخريطة", "Draw the map")).click()
    listed = page.get_by_role("region", name=say("ما تقول خطتك إنها ستستخدمه", "What your plan says it will use"))
    there = listed.locator(".tm-ready")
    expect(there).to_contain_text(names["alpha"])
    expect(there).to_contain_text(names["pearson"])
    line = lambda key: listed.locator(".tm-named > li").filter(has=page.get_by_text(names[key], exact=True))
    for key in ("omega", "shape", "factors", "ranks"):
        expect(line(key).get_by_role("checkbox")).to_be_checked()
        expect(line(key).locator("blockquote")).to_have_text(said[key])
    expect(line("mann")).to_contain_text(say("بطريقة أخرى: اختبار ت", "in another way: "))
    expect(line("chi")).to_contain_text(say("لا تُختبر به أي فرضية", "No hypothesis on the map is tested with it"))
    expect(listed.get_by_role("checkbox")).to_have_count(4)
    # A test that is used only under a condition was not promised.
    expect(listed).not_to_contain_text(names["never"])
    fits("1-list", listed)

    # 2. In Arabic the person takes off one, and it is not made or spoken of again. In English all of them wait for the chapter.
    if lang == "ar":
        line("factors").get_by_role("checkbox").uncheck()
    else:
        page.locator(".tm-before input").uncheck()
        expect(listed.get_by_role("checkbox")).to_have_count(0)
    page.locator(".tm-question label").first.click()
    page.locator(".page-header .btn-primary").click()
    results = page.locator(".tm-results button")
    expect(results).to_have_count(2, timeout=180000)
    needs = page.locator("#chapter-needs")
    promised = say("ذكرته خطتك.", "Your plan names it.")
    if lang == "ar":
        expect(needs).not_to_contain_text(promised)
    else:
        expect(needs.get_by_text(promised)).to_have_count(4)
        assert not re.search("Skewness|Spearman|Omega", str(tables())), "made without the approval"
        fits("2-needs", needs)
        button("Add to the chapter", needs).click()
        page.get_by_role("heading", name="What will change?").wait_for()
        # A correlation by ranks is another test than the one that the first hypothesis has.
        expect(page.locator(".ch-list").first).not_to_contain_text("You have this analysis already")
        fits("3-change", page.locator(".ch-list").first)
        button("I agree, make the changes").click()
        button("See the results").click(timeout=180000)
        expect(needs).not_to_contain_text(promised)

    # 3. The numbers are those of this script.
    made = tables()
    used = {axes[0]: 0, axes[2]: 2}
    cell = lambda head, name: next(rows[at] for t in made if any(head in c for c in t[0]) for rows in [{r[0]: r for r in t}] for at in rows if at == name)
    for name, i in used.items():
        row = cell(say("الالتواء", "Skewness"), name)
        assert abs(float(row[1]) - expected["shape"][i][0]) < 0.00051 and abs(float(row[3]) - expected["shape"][i][1]) < 0.00051, (row, expected["shape"][i])
        assert 0.8 < float(cell(say("أوميغا", "Omega"), name)[1]) < 1
    rho = next(t for t in made if any(say("معامل سبيرمان", "Spearman's rho") in c for c in t[0]))
    assert abs(float(rho[2][1]) - expected["ranks"][0, 2]) < 0.00051, (rho, expected["ranks"])
    loadings = [t for t in made if len([r for r in t if r[0] in w["scales"][0][1] + w["scales"][2][1]]) == 6]
    assert bool(loadings) == (lang == "en"), (loadings, [t[0] for t in made])

    # 4. A test that only the person can add is named with the plan's words, until the person says that it is not needed. The one that has
    # another in its place was decided on the map.
    expect(needs).to_contain_text(names["chi"])
    expect(needs).to_contain_text(said["chi"])
    expect(needs).not_to_contain_text(names["mann"])
    fits("4-left", needs)
    button(f"{say('لا أحتاجه', 'It is not needed')}: {names['chi']}", needs).click()
    expect(needs).not_to_contain_text(names["chi"])


if __name__ == "__main__":
    sys.exit(main())
