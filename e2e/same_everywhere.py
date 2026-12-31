#!/usr/bin/env python3
"""One result in every kind of file: each row, sentence, caution and note of the ready examples, and of tables that are put together from
several results, as the report has them, in Word, Excel, PDF and the page for a browser, for each purpose of a file and in both languages.
Then the slides, whose numbers must be numbers of the results.

The report on the page is the measure. Nothing here calculates. In a PDF the rows are looked for where they are drawn, see pdf_rows.py. At the
end each kind of fault is put into a PDF by hand, and the comparison has to find it.
Needs R, Playwright for Python, python-docx, openpyxl, python-pptx, lxml, pdftotext, and a debug build of preview_bridge. KEEP=folder keeps the files.
"""
import copy
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import openpyxl
from docx import Document
from docx.oxml.ns import qn
from lxml import html
from playwright.sync_api import expect, sync_playwright
from pptx import Presentation

import shell
from pdf_rows import WORD, Paper, continued, words_of
from data_analysis import DESKTOP, ROOT, wait

BRIDGE, UI = 14811, 14812
PRESETS = ("publication", "review", "evidence")
KINDS = ("docx", "xlsx", "pdf", "html")
MARKS = re.compile("[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]")
NUMBER = re.compile(r"(?<![\w.])[-−]?\d*\.?\d+(?:e[-+]?\d+)?", re.I)

# The app's own functions write the files, as its buttons do. Each is also returned as the report that went in, and as the one it was made from.
SAVE = """async ([items, dests, locale, preset]) => {
  const [{ buildReport }, { publication, newChoice, asHandedIn, withPlanLine }, { saveReports, lookFor }, { getLook, numberTables }, { onPaper }, { sharedHeadings }] = await Promise.all(
    ['views/analysisReport.ts', 'views/publication.ts', 'views/saveReports.tsx', 'look.ts', 'views/paper.ts', 'components/ReportBody.tsx'].map((m) => import('/src/' + m)));
  const reports = (all) => items.map((i) => asHandedIn(buildReport(i.result, locale, all)));
  const told = {};
  for (const [kind, dest] of Object.entries(dests)) {
    const look = lookFor(kind, getLook());
    const room = (kind === 'html' || kind === 'xlsx') && preset === 'evidence';
    // Each file says of its result what it is beside the locked plan. These examples have none, so the line is made up.
    const made = reports(room).map((r) => numberTables(withPlanLine(publication(r, newChoice(preset)), locale === 'ar' ? 'سطر الخطة: ليس فيها.' : 'Line about the plan: not in it.'), look));
    await saveReports(dest, made, look);
    // The headings of a PDF are looked at too: a table with many columns has numbers for them on paper.
    const paper = (t) => ({ ...onPaper(t, locale), heads: sharedHeadings(onPaper(t, locale).headers) });
    told[kind] = kind === 'pdf' ? made.map((r) => ({ ...r, tables: r.tables.map(paper) })) : made;
  }
  return { told, whole: reports(true) };
}"""
SAVE_AS_IT_IS = """async ([reports, dest]) => {
  const [{ saveReports, lookFor }, { getLook }] = await Promise.all(["views/saveReports.tsx", "look.ts"].map((m) => import("/src/" + m)));
  await saveReports(dest, reports, lookFor("pdf", getLook()));
}"""
# Reports as they are, and their tables with the headings that a page gives them.
SAVE_TABLES = """async ([reports, dest, locale]) => {
  const [{ saveReports, lookFor }, { getLook }, { onPaper }, { sharedHeadings }] = await Promise.all(["views/saveReports.tsx", "look.ts", "views/paper.ts", "components/ReportBody.tsx"].map((m) => import("/src/" + m)));
  await saveReports(dest, reports, lookFor(dest.split(".").pop(), getLook()));
  return reports.map((r) => ({ ...r, tables: r.tables.map((t) => ({ ...onPaper(t, locale), heads: sharedHeadings(onPaper(t, locale).headers) })) }));
}"""
# Tables that are put together from several results: the comparison of the example with two other columns, in each of the three arrangements,
# and two versions of a model with their drawings: of the example, where the second has an item and an arrow less, and of one with an axis that is
# made of axes, where the second has other axes in it. In PLS-SEM these make it up, and are compared with the same ones as its sides too.
# Both models with such an axis go into the files by themselves as well.
JOINED = """async (items) => {
  const [{ reopen }, { api }, { firstPick, resultOf, sourceOf }, { sourcesOfTable }, { offered }, { buildReport }] = await Promise.all(
    ['views/repeat.ts', 'api/client.ts', 'views/joinedFit.ts', 'views/joinedReport.ts', 'views/joinedTable.ts', 'views/analysisReport.ts'].map((m) => import('/src/' + m)));
  const step = items.find((i) => i.result.tables.some((t) => t.id === 't_test'));
  const file = await reopen(step.made.work.source, step.made.work);
  const data = await api.prepareDataset(file.token, step.made.work.preparation);
  const others = data.columns.filter((c) => c.kind === 'numeric' && c.distinct > 10 && c.key !== step.made.request.outcome).slice(-2);
  const more = [];
  for (const c of others) more.push({ ...step, id: 'more-' + c.key, result: await api.runDataAnalysis({ ...step.made.request, token: data.token, outcome: c.key }) });
  const sources = [step, ...more].map(sourceOf);
  const read = sourcesOfTable({ sources, digits: null }, 'en', buildReport);
  const usual = firstPick(read);
  const as = (layout, table) => ({ layout, table, ...Object.fromEntries(Object.entries(offered(read, { layout, table })).filter(([what]) => what !== 'tables').map(([what, all]) => [what, all.map((c) => c.key)])) });
  const model = items.find((i) => i.result.analysis === 'pls' && i.result.structure?.paths.length > 1);
  const { structure } = model.made.request;
  const less = { ...structure, constructs: structure.constructs.map((c, i) => (i ? c : { ...c, items: c.items.slice(1) })), paths: structure.paths.slice(1) };
  const again = async (id, patch) => ({ ...model, id, title: null, made: null, result: await api.runDataAnalysis({ ...model.made.request, token: data.token, ...patch }) });
  const [first, second, third] = structure.constructs;
  const made = (parts, formative = false) => ({ constructs: [first, second, third, { ...first, name: 'Quality', items: [], parts, formative }, { ...first, name: 'Clear', items: third.items.slice(2) }].map((c, i) => (i === 2 ? { ...c, items: c.items.slice(0, 2) } : c)), paths: [[3, 4], ...(formative && !parts.includes(2) ? [[2, 4]] : [])], errors: [] });
  const whole = [await again('made-1', { analysis: 'sem', structure: made([0, 1, 2]) }), await again('made-2', { analysis: 'sem', structure: made([0, 1]) })];
  const pair = (of) => { const kept = of.map(sourceOf); return [kept, firstPick(sourcesOfTable({ sources: kept, digits: null }, 'en', buildReport))]; };
  const [versions, drawn] = pair([model, await again('version', { structure: less })]);
  const [holding, usualOf] = pair(whole);
  const staged = [await again('made-3', { analysis: 'pls', structure: made([0, 1, 2], true) }), await again('made-4', { analysis: 'pls', structure: made([0, 1], true) })];
  const [makes] = pair(staged);
  const [ways, usualWays] = pair([staged[0], await again('made-5', { analysis: 'pls', structure: made([0, 1, 2]) })]);
  const parts = (of, table, columns) => ({ layout: 'beside', table, columns, rows: offered(sourcesOfTable({ sources: of, digits: null }, 'en', buildReport), { layout: 'beside', table }).rows.map((r) => r.key) });
  const loadings = parts(holding, 'sem_parts', ['beta', 'boot_low', 'boot_high']);
  const tables = [[usual, null], [as('under', 'group_stats'), 2], [as('beside', 'group_stats'), 3], [drawn, null, versions], [usualOf, 2, holding], [loadings, 3, holding],
    [parts(makes, 'pls_weights', ['weight_b', 'boot_low', 'boot_high']), 2, makes], [usualWays, null, ways]];
  return [whole[0], staged[0], ...tables.map(([picked, digits, of], n) => {
    const joined = { sources: of ?? sources, picked, digits, title: n ? 'Table ' + n : '', note: 'A note of the researcher. 7 classes.' };
    return { ...step, id: 'joined-' + n, title: null, made: null, result: resultOf(joined) };
  })];
}"""
# Every number of such a table beside the result that it is from, as both reports write it.
AGAIN = """async ([items, locale]) => {
  const { buildReport } = await import('/src/views/analysisReport.ts');
  return items.flatMap(({ result }) => {
    const { joined } = result;
    const reports = new Map(joined.sources.map((s) => [s.id, buildReport(s.result, locale, false, joined.digits)]));
    return buildReport(result, locale).tables.flatMap((t) => t.from.flatMap((line, r) => line.flatMap((at, c) => {
      if (!at) return [];
      const own = reports.get(at.item).tables.filter((x) => x.title === at.table).flatMap((x) => x.rows.filter((row) => row[0] === at.row).map((row) => row[x.headers.indexOf(at.column, 1)]));
      return [[t.title, t.rows[r][c + 1], own]];
    })));
  });
}"""
SLIDES = """async ([items, dest, locale]) => {
  const [{ buildDeck }, { NO_PAPERS, readPapers }, { saveDeck }] = await Promise.all(['views/slides.ts', 'views/papers.ts', 'views/saveReports.tsx'].map((m) => import('/src/' + m)));
  const deck = buildDeck(items, NO_PAPERS ?? readPapers(null), locale);
  await saveDeck(dest, deck);
  return deck;
}"""


def plain(text):
    """Words and numbers without the signs that nobody sees, on one line."""
    return re.sub(r"\s+", " ", MARKS.sub("", str(text)).replace("\u00a0", " ").replace("\u202f", " ")).strip()


tight = lambda text: re.sub(r"\s+", "", plain(text)).replace("،", ",")


def shown(cell):
    """A cell of Excel as a person reads it."""
    value, form = cell.value, cell.number_format
    if value is None:
        return ""
    if isinstance(value, str):
        return plain(value)
    form = re.sub(r"_.", "", form)
    # The second part of a format is for values below zero, and writes no sign by itself.
    if ";" in form and value < 0:
        value, form = -value, form.split(";")[1]
    if form.startswith('"'):
        return plain(form.strip('"'))
    if "E" in form:
        return f"{value:.1E}"
    digits, *after = form.split('"')
    whole, _, decimals = digits.partition(".")
    # Excel keeps fifteen digits and rounds halves away from zero.
    exact = Decimal(f"{value:.15g}").quantize(Decimal(1).scaleb(-len(decimals)), ROUND_HALF_UP)
    text = f"{exact:f}"
    if not whole:
        text = text.replace("0.", ".", 1)
    return plain(text + (after[0] if after else ""))


def rows_of(table):
    return [[plain(c) for c in row] for row in table["rows"]]


def word_rows(path):
    """The rows of a table that goes on in further parts are read across them. A part belongs to the table before it only under the title that says so, with the same names
    in the same order, and nothing else between the two."""
    doc = Document(path)
    # A title may be several lines: its number, its name and its English name. The number, or else the name, says that the table goes on.
    tables, title, before, between = [], [], None, False
    for block in doc.iter_inner_content():
        if hasattr(block, "text"):
            if block.style.style_id == "TableTitle":
                title.append(plain(block.text))
            elif plain(block.text):
                title, between = [], True
            continue
        head = [r._tr.trPr is not None and r._tr.trPr.find(qn("w:tblHeader")) is not None for r in block.rows]
        rows = [[plain(c.text) for c in row.cells] for row in block.rows]
        own = [row for row, h in zip(rows, head) if not h]
        tables.append([row for row, h in zip(rows, head) if h])
        # A part without its title is a fault, or is there twice. Its rows then have a cell more than the report.
        further = before and before[0] and not between and title in ([], *([plain(continued({"title": before[0][0]}, rtl)), *before[0][1:]] for rtl in (True, False)))
        if further and [r[0] for r in own] == [r[0] for r in before[1]]:
            for row, more in zip(before[1], own):
                row += more[1:] if title else [*more[1:], "a part without its title"]
        else:
            before = (title, own)
            tables.append(own)
        title, between = [], False
    return [row for t in tables for row in t], [plain(p.text) for p in doc.paragraphs]


def excel_rows(path):
    rows, lines = [], []
    for sheet in openpyxl.load_workbook(path):
        for row in sheet.iter_rows():
            cells = [shown(c) for c in row]
            while cells and not cells[-1]:
                cells.pop()
            rows.append(cells)
            lines.append(cells[0] if cells else "")
    return rows, lines


def page_rows(path):
    root = html.fromstring(path.read_bytes())
    # The mark beside a value under its usual guide belongs to the page, not to the value.
    said = lambda e: re.sub("[▾▴] ?", "", plain(" ".join(e.itertext())))
    return [[said(c) for c in row.xpath("./th|./td")] for row in root.iter("tr")], [said(e) for e in root.iter("p", "li", "h2", "h3", "h4", "button", "figcaption", "caption", "dd")]


def is_in(row, rows):
    """A row stands in the file with all its cells. Empty ones at its end may be missing."""
    want = [tight(c) for c in row]
    while want and not want[-1]:
        want.pop()
    # A value that nobody could calculate is empty in the report, so no file may write something there, such as 0.
    return any(r[: len(want)] == want and not any(r[len(want):]) for r in rows)


def values(report):
    """The numbers of a report, cell by cell, with the empty cells among them. Words are of a language, numbers are not."""
    return [[NUMBER.findall(c) or bool(c) for c in row[1:]] for t in report["tables"] for row in rows_of(t)]


def in_parts(paper, row):
    """A row stands in a PDF, whole or shared out among the parts of a table, each with the name of the row."""
    at = 1
    while at < len(row):
        ends = [end for end in range(len(row), at, -1) if len([c for c in row[at:end] if c]) > 2 or at > 1 and end == len(row)]
        at = next((end for end in ends if paper.row([row[0], *row[at:end]])[1]), None)
        if at is None:
            return False
    return True


def compare(name, reports, whole, path):
    """What the report has and the file has not."""
    wrong = []
    kind = path.suffix[1:]
    tables = [t for r in reports for t in [*r["tables"], *((r.get("printout") or {}).get("tables", []) if kind in ("html", "xlsx") else [])]]
    texts = [(what, x) for r in reports for what in ("paragraphs", "footnotes") for x in r[what]]
    texts += [("title", r["title"]) for r in reports] + [("table", t["title"]) for t in tables if kind != "html"] + [("note", t["note"]) for t in tables if t.get("note")]
    # The page for a browser puts its tables on cards, under the names of the cards.
    # What the reader has to know is in every file, whatever was chosen.
    texts += [("caution", c) for r in whole for c in r.get("cautions") or []]
    people = [t for r in whole for t in [*r["tables"], *(r.get("more") or {"tables": []})["tables"], *(r.get("printout") or {"tables": []})["tables"]] if t.get("people")] if whole else []
    if kind == "pdf":
        paper = Paper(words_of(path), reports[0]["locale"] == "ar")
        wrong += paper.tables(tables)
        # The same sentence stands under many results, so each is looked for between the title of its own result and the next one. The titles
        # are found from the end, because the list at the start of the file has them too.
        end = (10**6, 0.0)
        for n in reversed(range(len(reports))):
            r = reports[n]
            # A table of several results has the title of its result once more.
            again = sum(plain(t["title"]) == plain(r["title"]) for t in r["tables"])
            over = [p.at for p in paper.places(r["title"]) if p.at < end]
            if len(over) <= again:
                wrong.append(("title", r["title"]))
                continue
            start = over[-1 - again]
            said = [(what, x) for what in ("paragraphs", "footnotes") for x in r[what]] + [("note", t["note"]) for t in r["tables"] if t.get("note")] + [("caution", x) for x in (whole[n].get("cautions") or [] if whole else [])]
            # A sentence that the report has twice has to stand there twice. A caution is one of the sentences already.
            times = Counter(plain(x) for what, x in said if what != "caution")
            wrong += [(what, x) for what, x in said if plain(x) and len({p.at for p in paper.places(x) if start < p.at < end}) < max(1, times[plain(x)])]
            end = start
        return wrong + [("people", t["title"]) for t in people if any(in_parts(paper, row) for row in t["rows"] if len([c for c in row[1:] if c]) > 2)]
    rows, lines = {"docx": word_rows, "xlsx": excel_rows, "html": page_rows}[kind](path)
    rows = [[tight(c) for c in r] for r in rows]
    known = {tuple(r) for r in rows}
    for t in tables:
        for row in rows_of(t):
            if tuple(tight(c) for c in row) not in known and not is_in(row, rows):
                near = [r for r in rows if r and tight(row[0]) in r[:2]][:2]
                wrong.append(("row", t["title"], row, near))
    all_text = "\n".join(tight(l) for l in lines) + "\n".join(tight(" ".join(r)) for r in rows)
    # A title may stand on two lines: its English name in brackets, or its columns, go under it.
    parts = lambda what, x: re.split(r": | \(", plain(x)) if what in ("title", "table") else [x]
    wrong += [(what, x) for what, x in texts if not all(tight(part).rstrip(")") in all_text for part in parts(what, x))]
    for t in people:
        if any(is_in(row, rows) for row in rows_of(t) if len([c for c in row[1:] if c]) > 2):
            wrong.append(("people", t["title"]))
    return wrong


# A row of an English PDF whose name goes on to a second line right after a plus sign, as it was drawn once. Whether a line ends there depends on the
# fonts of the computer, so its words and their places stand here.
RECIPE = ["\u200eمتوسط السهولة \u200e+\u200e متوسط التفاعل \u200e+\u200e no النوع", "0.858", "0.748", "0.233", "0.233", "13"]
RECIPE_DRAWN = [
    (76.0, 291.2, 105.8, 301.2, "ةلوهسلا"), (108.6, 291.2, 145.0, 301.2, "طسوتم \u200e+\u200e"), (147.8, 291.2, 174.8, 301.2, "لعافتلا"), (177.5, 291.2, 213.9, 301.2, "طسوتم \u200e+\u200e"),
    (76.0, 306.7, 87.1, 316.1, "no"), (89.9, 306.2, 108.4, 316.2, "عونلا"),
    (249.8, 299.2, 274.9, 308.6, "0.858"), (310.8, 299.2, 335.8, 308.6, "0.748"), (362.2, 299.2, 387.2, 308.6, "0.233"), (427.2, 299.2, 452.2, 308.6, "0.233"), (491.3, 299.2, 502.4, 308.6, "13"),
]  # fmt: skip


def a_name_on_two_lines():
    """The row is found where it is drawn, and not when something in it stands elsewhere."""
    word = '<word xMin="{}" yMin="{}" xMax="{}" yMax="{}">{}</word>'
    paper = lambda drawn: Paper('<page width="595.3" height="841.9">' + "".join(word.format(*w) for w in drawn), False)

    def changed(a, b):
        texts = [w[4] for w in RECIPE_DRAWN]
        texts[a], texts[b] = texts[b], texts[a]
        return [(*w[:4], text) for w, text in zip(RECIPE_DRAWN, texts)]

    assert paper(RECIPE_DRAWN).row(RECIPE)[1], "a right row is not found"
    for what, drawn in {"two names": changed(0, 2), "two numbers": changed(6, 7), "a name and the one with no": changed(2, 5)}.items():
        assert not paper(drawn).row(RECIPE)[1], f"{what} changed places, and the row is found"


def planted(reports):
    """The reports with faults that would change what a reader takes from them, and the words by which the comparison has to name each."""
    reports = copy.deepcopy(reports)
    tables = iter([t for r in reports for t in r["tables"] if len(t["rows"]) > 2 and len(t["headers"]) > 4 and not any(h["parts"] for h in t["heads"])])
    known = []

    def spoil(kind, what, change, fits=lambda t: True):
        table = next(t for t in tables if fits(t))
        change(table)
        known.append((kind, what, table["title"]))

    def cell(turn):
        def change(table):
            row = next(r for r in table["rows"] if any(re.fullmatch(r"-\d.*", c) for c in r))
            c = next(c for c, x in enumerate(row) if re.fullmatch(r"-\d.*", x))
            row[c] = turn(row[c])

        return change

    below = lambda t: any(re.fullmatch(r"-\d.*", c) for r in t["rows"] for c in r)

    def swap(rows, a, b):
        rows[a], rows[b] = rows[b], rows[a]

    full = lambda t: len(set(t["rows"][0][1:3])) == 2 and all(t["rows"][0]) and t["rows"][0] != t["rows"][1]
    spoil("a sign is lost", "row", cell(lambda x: x[1:]), below)
    # In an Arabic file a sign that is written behind its number is drawn in front of it, so it is no fault there.
    if reports[0]["locale"] == "en":
        spoil("a sign stands behind its number", "row", cell(lambda x: x[1:] + "-"), below)
    spoil("two numbers of a row change places", "row", lambda t: swap(t["rows"][0], 1, 2), full)
    spoil("two rows change places", "row", lambda t: swap(t["rows"], 0, 1), full)
    spoil("a number is missing", "row", lambda t: t["rows"][0].__setitem__(2, ""), full)
    spoil("two headings change places", "heading", lambda t: swap(t["headers"], 1, 2), lambda t: full(t) and t["headers"][1] != t["headers"][2])
    spoil("a row too many", "a row too many", lambda t: t["rows"].insert(0, [t["rows"][1][0], *(f"{n}.777" for n in range(1, len(t["headers"])))]), full)
    # The names of a recipe have a plus sign with its marks between them.
    recipe = re.compile("^([\u200e\u200f])(.+?)( \\1\\+\\1 )(.+?)(?= \\1\\+|$)")
    table = next(t for t in tables if any(recipe.match(row[0]) for row in t["rows"]))
    row = next(row for row in table["rows"] if recipe.match(row[0]))
    row[0] = recipe.sub(r"\1\4\3\2", row[0])
    known.append(("two names of a recipe change places", "row", table["title"]))
    # Two numbers of a sentence, each still a number of it.
    apart = re.compile(r"(?<![\d.-])(\d+\.\d+)(?![\d.])(.*?)(?<![\d.-])(\d+\.\d+)(?![\d.])", re.S)
    r, n, x, m = next((r, n, x, m) for r in reports for n, x in enumerate(r["paragraphs"]) if (m := apart.search(x)) and m[1] != m[3])
    r["paragraphs"][n] = x[: m.start()] + m[3] + m[2] + m[1] + x[m.end() :]
    known.append(("two numbers of a sentence change places", "paragraphs", x))
    # A date or an interval in a sentence, turned round.
    for r in reports:
        for what in ("paragraphs", "footnotes"):
            for n, x in enumerate(r[what]):
                if found := re.search(r"(\d{4})-(\d\d)-(\d\d)", x):
                    r[what][n] = x.replace(found[0], f"{found[3]}-{found[2]}-{found[1]}")
                    return reports, [*known, ("a date is turned round", "footnotes", x)]
    raise AssertionError("no date")


def divided_table(page, work, lang):
    """A table that no page can hold goes on in further parts. It is right as the app writes it, and a fault in any part of it is found and named."""
    ar = lang == "ar"
    group = lambda g: [f"متوسط المستشفى {g}", f"المستشفى {g}، فترة الثقة 95%: من", f"المستشفى {g}، فترة الثقة 95%: إلى"] if ar else [f"Average of hospital {g}", f"Hospital {g} 95% CI, Lower", f"Hospital {g} 95% CI, Upper"]
    names = ["السهولة", "التفاعل", "الرضا", "الولاء"] if ar else ["Ease", "Interaction", "Satisfaction", "Loyalty"]
    # An Arabic title has its English name under it, on a line of its own.
    title = "جدول واسع (A Wide Table)" if ar else "A wide table"
    right = {"title": title, **({"term": "A Wide Table"} if ar else {}), "headers": ["", *(h for g in range(1, 8) for h in group(g))], "rows": [[name, *(f"{'-' if (r + c) % 3 == 0 else ''}{r + 1}.{100 + c}" for c in range(21))] for r, name in enumerate(names)]}
    last = {"title": "بعده" if ar else "After it", "headers": ["", "N"], "rows": [["س" if ar else "x", "7"]]}
    report = lambda table: [{"locale": lang, "title": "تقرير" if ar else "Report", "paragraphs": [], "footnotes": [], "tables": [table, last]}]

    def save(name, change=None):
        table = copy.deepcopy(right)
        if change:
            change(table)
        dest = work / f"{lang}-{name}.pdf"
        return page.evaluate(SAVE_TABLES, [report(table), str(dest), lang]), words_of(dest)

    told, words = save("divided")
    table = told[0]["tables"][0]
    look = lambda words: Paper(words, ar).tables(told[0]["tables"])
    paper = Paper(words, ar)
    parts = [p.at for p in paper.cells(continued(table, ar))]
    assert len(parts) >= 2, (lang, "the table is not divided, so nothing is tried here", len(parts))
    assert not look(words), (lang, look(words))

    def column(turn, c):
        def change(table):
            for row in [table["headers"], *table["rows"]]:
                turn(row, c)

        return change

    def cell(turn, c):
        return lambda table: table["rows"][2].__setitem__(c, turn(table["rows"][2][c]))

    def swap(row, c):
        row[c], row[c + 1] = row[c + 1], row[c]

    # Nor is a column wrong that has a heading and nothing under it, wherever a part ends.
    def emptied(c):
        def change(table):
            for row in table["rows"]:
                row[c] = ""

        return change

    for c in range(1, len(right["headers"])):
        told_empty, drawn = save("divided-empty", emptied(c))
        found = Paper(drawn, ar).tables(told_empty[0]["tables"])
        assert not found, (lang, "an empty column", c, found)

    head = right["headers"]
    # Each stands once in the first part, in the middle and in the last one.
    for c in (1, 10, 19):
        negative = next(x for x in range(c, c + 3) if right["rows"][2][x].startswith("-"))
        faults = {
            "a sign is lost": (cell(lambda x: x[1:], negative), "row", None),
            "another number": (cell(lambda x: x[:-1] + str((int(x[-1]) + 5) % 10), c), "row", None),
            "a number is missing": (cell(lambda x: "", c), "row", None),
            "two numbers of a row change places": (lambda t, c=c: swap(t["rows"][1], c), "row", None),
            "two headings change places": (lambda t, c=c: t["headers"].__setitem__(c, "شيء آخر" if ar else "Another thing"), "heading", head[c]),
            "a column is missing": (column(lambda row, c: row.pop(c), c), "a column is missing", head[c]),
            "a column twice": (column(lambda row, c: row.insert(c, row[c]), c), "a column too many", head[c]),
        }
        for name, (change, kind, what) in faults.items():
            found = look(save("divided-planted", change)[1])
            assert any(x[0] == kind and x[1] == title and (what is None or x[2] == what) for x in found), (lang, name, head[c], found)
    # What only the file can get wrong: a row, or the whole of a part, is not drawn in the last part, or is there twice.
    at = parts[-1]
    pages = words.split("<page ")
    on_line = lambda y: lambda m: abs((float(m[2]) + float(m[4])) / 2 - y) < 6
    row = paper.row([names[1]], at)[0]
    under = lambda m: (float(m[2]) + float(m[4])) / 2 > at[1] - 6

    def without(where, which):
        kept = list(pages)
        kept[where + 1] = WORD.sub(lambda m: "" if m[2] and which(m) else m[0], kept[where + 1])
        return "<page ".join(kept)

    for name, spoiled in {"a row is missing in the last part": without(row[0], on_line(row[1])), "the last part is missing": without(at[0], under), "the title of the last part is missing": without(at[0], on_line(at[1]))}.items():
        assert any(x[0] in ("row", "a column is missing") and x[1] == title for x in look(spoiled)), (lang, name, look(spoiled))
    # The same in Word.
    file = work / f"{lang}-divided.docx"
    in_word = page.evaluate(SAVE_TABLES, [report(right), str(file), lang])
    assert not compare("divided", in_word, [], file), (lang, compare("divided", in_word, [], file))
    assert len(Document(file).tables) == len(parts) + 2, (lang, "not divided in Word")

    def drop(element):
        element.getparent().remove(element)

    def twice(table):
        for row in table.rows:
            row._tr.append(copy.deepcopy(row._tr.tc_lst[-1]))

    def titles(doc):
        return [p for p in doc.paragraphs if plain(p.text) == plain(continued(table, ar))]

    def write(cell, text):
        cell.paragraphs[0].runs[0].text = text

    in_file = {
        "another number": lambda doc: write(doc.tables[-2].rows[-1].cells[-1], "9.999"),
        "a number is missing": lambda doc: write(doc.tables[-2].rows[-1].cells[-1], ""),
        "another name": lambda doc: write(doc.tables[-2].rows[-1].cells[0], names[0]),
        "a row is missing": lambda doc: drop(doc.tables[-2].rows[-1]._tr),
        "a column twice": lambda doc: twice(doc.tables[-2]),
        "the last part is missing": lambda doc: drop(doc.tables[-2]._tbl),
        "the last part twice": lambda doc: doc.tables[-2]._tbl.addnext(copy.deepcopy(doc.tables[-2]._tbl)),
        "the title of the last part is missing": lambda doc: drop(titles(doc)[-1]._p),
    }
    for name, change in in_file.items():
        doc = Document(file)
        change(doc)
        doc.save(work / f"{lang}-divided-planted.docx")
        assert any(x[0] == "row" and x[1] == title for x in compare("divided", in_word, [], work / f"{lang}-divided-planted.docx")), (lang, "Word", name)
    print(f"Found in a divided table ({lang}), in its first, a middle and its last part: {'; '.join(faults)}; a row, a part or a title that is not there.")


def main():
    a_name_on_two_lines()
    work = Path(os.environ.get("KEEP") or tempfile.mkdtemp())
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
            page.goto(f"http://127.0.0.1:{UI}/?bridge=http://127.0.0.1:{BRIDGE}")
            page.evaluate(DESKTOP, [f"http://127.0.0.1:{BRIDGE}", ""])
            shell.go(page, "data")
            page.get_by_role("button", name="جرّب استبيانًا جاهزًا", exact=True).click()
            page.get_by_text("هذه إجابات خيالية").wait_for()
            shell.analyses(page)
            questions = page.locator(".da-examples button").all_text_contents()
            for question in questions:
                shell.example(page, question)
                page.wait_for_timeout(200)
                expect(page.locator("section[aria-label='النتيجة']")).to_have_attribute("aria-busy", "false", timeout=90000)
            page.wait_for_timeout(1200)
            items = [i for i in page.evaluate("async () => (await window.__TAURI_INTERNALS__.invoke('load_outputs_draft', {})).items") if i["kind"] == "analysis"]
            assert len(items) == len(questions), (len(items), len(questions))
            wrong, cells = {}, 0
            by_factors, by_scores, *together = page.evaluate(JOINED, items)
            assert len(together[0]["result"]["joined"]["sources"]) == 3, together[0]["result"]["joined"]["sources"]
            for lang in ("ar", "en"):
                found = page.evaluate(AGAIN, [together, lang])
                assert len(found) > 20 and not [x for x in found if x[1] not in x[2]], [x for x in found if x[1] not in x[2]][:5]
            print("Tables of several results:", len(together))
            drawn = page.evaluate("async (all) => { const { buildReport } = await import('/src/views/analysisReport.ts'); return all.map((i) => buildReport(i.result, 'en')).map((r) => [r.figures?.map((f) => f.type) ?? [], r.tables[0].rows.map((x) => x[0]), r.figures?.map((f) => f.constructs.filter((c) => c.gone).map((c) => c.note)) ?? [], r.figures?.map((f) => f.constructs.length) ?? []]); }", together[3:])
            for figures, rows, *_ in drawn:
                assert figures == ["structure", "structure"] and any("†" in name for name in rows), (figures, rows)
            # An axis that is inside another one in the first version, and stands by itself in the second: the first drawing says where it is.
            # The other two pairs have the same axes on both sides, so nothing is missing in them.
            inside = [["inside “Quality”"], []]
            assert [gone for *_, gone, _ in drawn] == [[[], []], inside, inside, inside, [[], []]], drawn
            assert [n for *_, n in drawn] == [[3, 3], [3, 3], [3, 3], [3, 3], [2, 2]], drawn
            items += [by_factors, by_scores, *together]
            numbers = {}
            for lang in ("ar", "en"):
                for preset in PRESETS:
                    dests = {k: str(work / f"{lang}-{preset}.{k}") for k in KINDS}
                    made = page.evaluate(SAVE, [items, dests, lang, preset])
                    for kind, dest in dests.items():
                        name = f"{lang}-{preset}.{kind}"
                        cells += sum(len(r) for x in made["told"][kind] for t in x["tables"] for r in t["rows"])
                        if found := compare(name, made["told"][kind], made["whole"], Path(dest)):
                            wrong[name] = found
                numbers[lang] = [values(r) for r in made["whole"]]
                spoiled, faults = planted(made["told"]["pdf"])
                page.evaluate(SAVE_AS_IT_IS, [spoiled, str(work / f"{lang}-planted.pdf")])
                found = compare("planted", made["told"]["pdf"], [], work / f"{lang}-planted.pdf")
                missed = [f for f in faults if not any(x[0] == f[1] and x[1] == f[2] for x in found)]
                assert not missed, (lang, missed)
                assert len({x[1] for x in found}) == len(faults), (lang, found)
                print(f"Found in a PDF ({lang}) when it is put there: {'; '.join(kind for kind, *_ in faults)}.")
                divided_table(page, work, lang)
                deck = page.evaluate(SLIDES, [items, str(work / f"{lang}.pptx"), lang])
                known = {n for r in made["whole"] for t in [*r["tables"], *(r.get("more") or {"tables": []})["tables"]] for row in rows_of(t) for c in row for n in NUMBER.findall(c)}
                # A slide in plain words writes two digits.
                known |= {f"{Decimal(str(n)).quantize(Decimal('0.01'), ROUND_HALF_UP)}" for r in made["whole"] for t in r["tables"] for row in t.get("numbers") or [] for n in row if n is not None}
                known |= {n for r in made["whole"] for x in [*r["paragraphs"], *r["footnotes"], r["title"]] for n in NUMBER.findall(plain(x))}
                for n, slide in enumerate(Presentation(work / f"{lang}.pptx").slides, 1):
                    said = [s.text_frame.text for s in slide.shapes if s.has_text_frame] + [c.text for s in slide.shapes if s.has_table for r in s.table.rows for c in r.cells]
                    for x in said:
                        if lost := {m for m in NUMBER.findall(plain(x)) if m not in known}:
                            wrong.setdefault(f"{lang}.pptx", []).append((n, sorted(lost), plain(x)[:200]))
            other = [(items[n]["result"]["analysis"], [(x, y) for x, y in zip(a, b) if x != y][:3]) for n, (a, b) in enumerate(zip(numbers["ar"], numbers["en"])) if a != b]
            if other:
                wrong["ar beside en"] = other
            for name, found in wrong.items():
                print(name, len(found), *found[: int(os.environ.get("MOST", 12))], sep="\n   ")
            assert not wrong, {k: len(v) for k, v in wrong.items()}
        print(f"The same in every file: {cells} cells in {len(PRESETS) * len(KINDS) * 2} files.", work)
    finally:
        for s in started:
            s.terminate()


if __name__ == "__main__":
    sys.exit(main())
