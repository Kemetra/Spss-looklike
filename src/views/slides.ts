import { documentText } from "../i18n/chapter";
import type { Bars, DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { resolve, type Chapter } from "./chapter";
import { isLimited, limitsOf } from "./chapterCautions";
import { decisionRow, partNames } from "./chapterReport";
import { figureWords } from "./figureWords";
import { findingsOf, countRange, peopleOf, testName } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { onSlides, overTime, sameWork, type Papers } from "./papers";
import { NOTHING_FROM_IT, explain } from "./plainReport";
import { hasImpossibleSolution } from "./semReport";
import { inThesisVoice } from "./thesisVoice";
import { planRecordText } from "../i18n/planRecord";
import { NOT_BESIDE, planLine, type Beside } from "./chapterPlan";

/** One slide, as `export_pptx.rs` writes it. */
export interface Slide {
  title: string;
  /** The first slide: large, with the lines under it. */
  cover: boolean;
  lines: string[];
  bars: Bars | null;
  table: { headers: string[]; rows: string[][] } | null;
  /** The drawing of the result, as it stands in the report. It becomes a picture when the slides are saved. */
  drawing: { type: "figure"; figure: ReportFigure; alt: string } | null;
  /** A small line at the bottom, for the numbers behind the slide. */
  note: string;
}
export interface Deck {
  locale: "ar" | "en";
  slides: Slide[];
}

const MOST_ROWS = 8;
const MOST_LINES = 4;

/** The height of a slide under its title, in points, and of what stands in it. PowerPoint makes a row as high as its words need. */
const ROOM = 340;
const HEADINGS = 38;
/** How many letters fit in a line of each column, as `export_pptx.rs` divides the table. */
const LETTERS = [52, 43, 13];
/** The same where a decision stands with its reason, and the last column is as wide as the first. */
const WITH_REASON = [40, 30, 40];
const LONG_ANSWER = 40;
const linesIn = (text: string, letters: number) => text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / letters)), 0);
const heightIn = (row: string[], letters: number[]) => Math.max(38, ...row.map((cell, c) => 7 + 18 * linesIn(cell, letters[c])));
/** A row with a short answer can stand on a slide of either kind. */
const rowHeight = (row: string[]) => Math.max(heightIn(row, WITH_REASON), row[2].length > LONG_ANSWER ? 0 : heightIn(row, LETTERS));
const lineHeight = (line: string) => 9 + 22 * linesIn(line, 88);

/** As many on each slide as it has room for. */
function pages<T>(all: T[], height: (x: T) => number, room: number): T[][] {
  const made: T[][] = [];
  let left = 0;
  for (const x of all) {
    if (made.length === 0 || height(x) > left) {
      made.push([]);
      left = room;
    }
    made.at(-1)!.push(x);
    left -= height(x);
  }
  return made;
}

/** The hypotheses of the results chapter, and the whole list that their results are in. */
export interface Tested {
  chapter: Chapter;
  items: OutputItem[];
}

export const testedIn = (chapter: Chapter | null | undefined): string[] => chapter?.hypotheses.flatMap((h) => h.results.map((r) => r.itemId)) ?? [];

/** What the people in the room should see of a result: the model where there is one, or else the first drawing of its report. */
function drawingOf(result: DataAnalysisResult, locale: "ar" | "en"): Slide["drawing"] {
  const figures = (buildReport(result, locale).figures ?? []).filter((f) => !f.again);
  const model = figures.find((f) => f.type === "paths" || f.type === "map" || (f.type === "structure" && !f.items));
  const figure = model ?? figures[0];
  if (!figure) return null;
  return { type: "figure", figure: figure.type === "structure" ? { ...figure, wide: true } : figure, alt: inThesisVoice(figureWords(figure, locale).title, locale) };
}

/** The notes that question the result itself. Whoever sees its answer on a slide has to see them too. */
const DOUBTS = ["file_weight", "rows_not_apart", "same_for_place", "places_ignored", "rows_counted", "rows_may_share", "matched_rows", "one_and_many", "part_of_whole", "same_answers", "held_shares", "rows_repeat", "nearly_exact", "few_people_used", "tiny_groups"];

/** Those notes in the words of the report: what it warns of with them and does not without them. */
function doubtsOf(result: DataAnalysisResult, locale: "ar" | "en"): string[] {
  const notes = result.notes.filter((n) => !DOUBTS.includes(n.code));
  if (notes.length === result.notes.length) return [];
  const others = new Set(buildReport({ ...result, notes }, locale).cautions);
  return (buildReport(result, locale).cautions ?? []).filter((c) => !others.has(c)).map((c) => inThesisVoice(c, locale));
}

/**
 * The slides of a defence from the chosen results: the hypotheses, a result for each, and what was decided, in the words of the chapter.
 * What the results mean for the field stays for the person to write.
 */
export function buildDeck(chosen: AnalysisItem[], papers: Papers, locale: "ar" | "en", tested: Tested | null = null, beside: Beside = NOT_BESIDE): Deck {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const comma = L(", ", "، ");
  const oldWords = (item: AnalysisItem) => {
    const only = beside.oldOnly?.(item);
    return only === "check" ? L("Old check, same numbers", "الفحص قديم والأرقام كما هي") : only === "rule" ? L("Old rule, same numbers", "القاعدة قديمة والأرقام كما هي") : L("Old numbers", "أرقام قديمة");
  };
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const slide = (title: string, more: Partial<Slide>): Slide => ({ title, cover: false, lines: [], bars: null, table: null, drawing: null, note: "", ...more });
  const shown = onSlides(chosen, papers, testedIn(tested?.chapter));

  const d = documentText(locale, tested?.chapter.feminine ?? false);
  const names = partNames(tested?.chapter.hypotheses ?? [], d);
  const parts = (tested?.chapter.hypotheses ?? []).map((h, i) => ({ h, name: names[i], linked: resolve(h.results, tested!.items, h.text, locale, h.kind) }));
  /** What rests on a result, and the findings that count there. */
  const restsOn = (item: AnalysisItem) => parts.flatMap(({ name, linked }) => linked.filter((l) => l.item.id === item.id).map((l) => ({ name, keys: l.chosen.map((f) => f.key) })));
  const numbered = (title: string, i: number, all: number) => (all > 1 ? `${title} ${L(`(${i + 1} of ${all})`, `(${i + 1} من ${all})`)}` : title);
  const kinds = new Set(parts.map(({ h }) => h.kind === "question"));
  const asked = pages(parts.map(({ h, name }) => `${name}: ${h.text.trim()}`), lineHeight, ROOM).map((lines, i, all) => slide(numbered(d.stated(kinds), i, all.length), { lines }));
  // A hypothesis that was stated and not tested yet says so here, as it does in the chapter.
  const stated = parts.filter(({ h }) => h.kind !== "question");
  const decided = stated.some(({ linked }) => linked.length > 0) ? stated : [];
  const [hypothesis, , numbersHead, decision] = d.summaryHeads;
  const limitsTitle = L("What limits the results", "ما يحد من النتائج");
  const decisions = pages(
    decided.map(({ h, name, linked }) => decisionRow(name, h, linked, locale, d)).map(([what, , stats, short]) => [what, stats, short]),
    rowHeight,
    ROOM - HEADINGS,
  ).map((rows, i, all) => slide(numbered(d.summaryTable, i, all.length), { table: { headers: [hypothesis, numbersHead, decision], rows }, note: rows.some((r) => r[2].endsWith(" *")) ? `* ${limitsTitle}` : "" }));
  const inTable = new Set(decided.flatMap(({ linked }) => linked.map((l) => l.item.id)));

  const works = sameWork(chosen);
  const people = [...new Set(works.filter((w) => !w.items.every(overTime)).map((w) => w.people))];
  const scores = [...new Set(works.flatMap((w) => w.preparation.scores.filter((s) => !s.total).map((s) => quote(s.name))))];
  const tests = [...new Set(shown.flatMap((i) => testName(i.result, locale) ?? []))];

  const results = shown.flatMap((item) => {
    const { result } = item;
    const { ask, bars, say, silent } = explain(result, locale);
    const for_ = restsOn(item);
    const counts = new Set(for_.flatMap((x) => x.keys));
    const all = findingsOf(result, locale);
    // Beside a hypothesis stand the numbers that it rests on.
    const findings = counts.size > 0 ? all.filter((f) => counts.has(f.key)) : all;
    const main = findings.filter((f) => f.main);
    const test = testName(result, locale);
    // Numbers that cannot be right together answer nothing, however clear one of them looks.
    const impossible = hasImpossibleSolution(result);
    // One number stands in the note; several need a table.
    const lines = findings.map((f) => [f.label, f.stat, f.withheld === "unsettled" ? L("Not settled", "لم تُحسم") : f.withheld ? L("No evidence", "ليست دليلًا") : f.clear ? L("Yes", "نعم") : L("No", "لا")]);
    // Bars can be changed in PowerPoint, so a result that has them needs no picture.
    const drawing = bars ? null : drawingOf(result, locale);
    const doubts = [...doubtsOf(result, locale), ...(impossible ? [NOTHING_FROM_IT[locale]] : [])];
    // Under a table there is less room for its rows when a doubt stands there too.
    const under = drawing ? 0 : doubts.reduce((h, x) => h + lineHeight(x), 0);
    const rows = !bars && lines.length > 1 ? pages(lines.slice(0, MOST_ROWS), rowHeight, ROOM - HEADINGS - under)[0] : null;
    const why = [...new Set(for_.map((x) => x.name))].join(d.and);
    // The room sees at once that a result was not planned, or is old. The words for it stand with the limits.
    const state = beside.standing(item)?.state;
    const mark = [state && state !== "planned" ? planRecordText[locale].state[state] : null, beside.stale.has(item.id) ? oldWords(item) : null].filter(Boolean).join(comma) || null;
    const numbers = result.rowsUsed > 0 ? (ar && !countRange(result) ? `\u200en = ${peopleOf(result, locale)}\u200e` : `n = ${peopleOf(result, locale)}`) : null;
    // What a dashed arrow or a hollow circle means stands on the slide too. In an impossible solution it means nothing, and nor does a solid one.
    const reading = drawing && !impossible && drawing.figure.type !== "map" ? [figureWords(drawing.figure, locale).reading.join(" ")].filter(Boolean) : [];
    const whole = slide(rows && drawing ? `${ask} ${L("(the numbers)", "(الأرقام)")}` : ask, {
      lines: rows ? (drawing ? [] : doubts) : [...doubts, ...(impossible || (silent && drawing) ? [] : say.slice(0, MOST_LINES)), ...reading],
      bars,
      drawing: rows ? null : drawing,
      table: rows && { headers: [L("Question", "السؤال"), L("Numbers", "الأرقام"), L("Clear?", "واضح؟")], rows },
      note: [mark, why, rows && findings.length > rows.length ? L(`${findings.length - rows.length} more in the thesis`, `والباقي في الرسالة: ${findings.length - rows.length}`) : null, test, main.length === 1 ? main[0].stat : null, numbers].filter(Boolean).join(comma),
    });
    // From the back of a room, a table of numbers needs a slide of its own.
    return rows && drawing ? [slide(ask, { drawing, lines: [...doubts, ...reading], note: [mark, why, test, numbers].filter(Boolean).join(comma) }), whole] : [whole];
  });

  // Two tests of one model ask the same question, so the name of the test tells them apart.
  const rest = shown.filter((i) => !inTable.has(i.id)).map(({ result }) => ({ ...explain(result, locale), test: testName(result, locale) }));
  const said = rest.map(({ ask, clear, test }) => {
    const again = rest.filter((r) => r.ask === ask).length > 1 && test;
    const answer = clear === null ? "" : clear ? L("a clear answer", "نتيجة واضحة") : L("no clear answer", "لا توجد نتيجة واضحة");
    return [again ? `${ask} (${test})` : ask, answer].filter(Boolean).join(" - ");
  });

  // What limits a result is seen by everyone who sees the result: each sentence once, with all that it is about.
  const limits = new Map<string, string[]>();
  const unplanned = (item: AnalysisItem) => {
    const only = beside.oldOnly?.(item);
    const state = beside.standing(item)?.state;
    return [state && state !== "planned" ? planLine(item, beside.standing, locale, beside.called) : "", beside.stale.has(item.id) ? (only ? d.oldOnly[only] : d.oldNumbers) : ""];
  };
  for (const item of [...new Set([...shown, ...decided.flatMap(({ linked }) => (isLimited(linked, locale) ? linked.map((l) => l.item) : []))])])
    for (const text of [...limitsOf(item.result, locale).map((t) => inThesisVoice(t, locale).trim()), ...unplanned(item)].filter(Boolean)) {
      const parts = restsOn(item).map((x) => x.name);
      limits.set(text, [...(limits.get(text) ?? []), ...(parts.length > 0 ? parts : [explain(item.result, locale).ask])]);
    }
  const limited = pages([...limits].map(([text, of]) => `${[...new Set(of)].join(comma)}${/[?؟]$/.test(of.at(-1)!) ? "" : ":"} ${text}`), lineHeight, ROOM).map((lines, i, all) => slide(numbered(limitsTitle, i, all.length), { lines }));

  return {
    locale,
    slides: [
      slide(papers.study.trim() || L("[Title of the study]", "[عنوان الدراسة]"), { cover: true, lines: [papers.author.trim() || L("[Name]", "[الاسم]"), papers.place.trim() || L("[University and faculty]", "[الجامعة والكلية]")] }),
      slide(L("The study", "الدراسة"), {
        lines: [
          L("[The question of the study in one sentence]", "[سؤال الدراسة في جملة واحدة]"),
          ...(people.length > 0 ? [L(`People: ${people.join(" / ")}`, `عدد الأشخاص: ${people.join(" / ")}`)] : []),
          ...(scores.length > 0 && scores.length <= 8 ? [L(`Measured: ${scores.join(comma)}`, `ما جرى قياسه: ${scores.join(comma)}`)] : []),
          ...(tests.length > 0 ? [L(`Methods: ${tests.join("; ")}`, `الأساليب: ${tests.join("؛ ")}`)] : []),
        ],
      }),
      ...asked,
      ...results,
      ...decisions,
      ...limited,
      slide(decisions.length > 0 ? L("What the results mean", "ماذا تعني النتائج") : L("What the results say", "ماذا تقول النتائج"), {
        lines: [
          ...new Set(said),
          L("[What this means for the field, and its limits]", "[ما يعنيه ذلك للمجال، وحدود الدراسة]"),
        ],
      }),
      slide(L("Thank you", "شكرًا لكم"), { cover: true, lines: [L("Questions are welcome", "أرحب بأسئلتكم")] }),
    ],
  };
}
