import { documentText, type ChapterWords } from "../i18n/chapter";
import { numbersFollow } from "../i18n/direction";
import { whoIsOut } from "../i18n/questionnaire";
import { getLook, keepTogether, type Look } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { decide, isTold, resolve, type Chapter, type ChapterChange, type Hypothesis, type Linked } from "./chapter";
import { disagreeing, isLimited, leftOut, leftOutLine, plannedFor, rereadOf, testedTogether } from "./chapterCautions";
import { laterChanges } from "./chapterLater";
import { NOT_BESIDE, behind, besidePlan, lockedOn, wholeBehind, type Beside } from "./chapterPlan";
import { decisionWithReasons, reasonsOf, shortWithReasons } from "./chapterReasons";
import { isReliability, likeItems, shownOf, type Drawn, type Entry } from "./chapterTables";
import { findingsNamed, noEvidence, testName, type Finding } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { beforeNames } from "./publication";
import { LONGEST, columnsIn } from "./resultNames";
import { inThesisVoice } from "./thesisVoice";

type Locale = "ar" | "en";
type Table = AnalysisReport["tables"][number];

/** The SPSS name that stands after an Arabic title helps on the screen, but not in an Arabic thesis. */
const SPSS_NAME = / \([A-Za-z](?:[^()\u0600-\u06ff]|\([^()\u0600-\u06ff]*\))*\)(?=:|$)/;
const ADJUSTED = /\(Holm\)\.$|بطريقة هولم\.$/;

/** The sentences of a result. Of a table of correlations, only the pairs that the hypothesis is about. */
function sentences(result: DataAnalysisResult, chosen: string[] | null, locale: Locale, reportOf: ReportOf): string[] {
  const all = reportOf(result).paragraphs;
  const pairs = result.tables.find((t) => t.id === "correlation_pairs");
  if (!chosen || !pairs || chosen.length === 0 || chosen.length === pairs.rows.length) return all;
  const only = (t: typeof pairs) => ({ ...t, rows: t.rows.filter((r) => chosen.includes(r.label.key)) });
  const some = buildReport({ ...result, tables: result.tables.map((t) => (t === pairs ? only(t) : t)) }, locale).paragraphs;
  // How many relationships were tested together does not change with the ones that are shown.
  return [...some.filter((p) => !ADJUSTED.test(p)), ...all.filter((p) => ADJUSTED.test(p))];
}

/** What a change did to the data, as the chapter tells it. */
export function changeInWords({ people, out, back, scales, joined }: ChapterChange, feminine: boolean, locale: Locale): string[] {
  const d = documentText(locale, feminine);
  const comma = locale === "ar" ? "، " : ", ";
  const quoted = (names: string[]) => names.map((n) => (locale === "ar" ? `«${n}»` : `“${n}”`)).join(comma);
  return [
    ...(out.length > 0 ? [d.changedPeople(people.before, people.after, out.map((o) => `${whoIsOut(quoted([o.column]), o, locale)} (${o.count})`).join(comma))] : []),
    ...(back.length > 0 ? [d.changedBack(people.before, people.after, quoted(back))] : []),
    ...joined.map((j) => d.changedJoin(quoted([j.column]), quoted(j.texts), quoted([j.to]))),
    ...scales.map((s) => d.changedScale(s.name, quoted(s.removed), quoted(s.added))),
  ];
}

/** More names than this make a title of two lines, and the table names them anyway. */
const MOST_NAMES = 3;

/** What a result is about: all its columns where they fit in a title, and none where the title would only name some of them. */
function aboutOf(result: DataAnalysisResult, title: string, locale: Locale): string {
  const [about, columns] = [title.split(": ").slice(1).join(": "), columnsIn(result)];
  if (!about || columns.length === 0) return about;
  const all = columns.join(locale === "ar" ? "، " : ", ");
  return columns.length <= MOST_NAMES && all.length <= LONGEST ? all : "";
}

/** Of a description, the table of answers has the columns of groups only, and not the averages that the result is named after. */
function aboutTable({ headers, of }: Table, about: string, locale: Locale): string {
  if (!about || of?.id !== "statistics") return about;
  const names = headers.slice(1);
  const all = names.join(locale === "ar" ? "، " : ", ");
  return names.length <= MOST_NAMES && all.length <= LONGEST ? all : "";
}

/** The heading of a result that describes the data, as a thesis has it. */
function headingOf({ title, result }: AnalysisItem, report: AnalysisReport, about: string, d: ChapterWords): string {
  if (title) return title;
  const plain = beforeNames(report.title, (text) => inThesisVoice(text, report.locale)).split(": ")[0];
  switch (result.analysis) {
    case "descriptives": {
      const averages = result.tables.find((t) => t.id === "descriptives")?.rows ?? [];
      if (averages.length === 0) return likeItems(report.tables.filter((t) => t.of?.id === "frequencies")) ? d.answers : d.sample;
      const axes = new Set(result.preparation.scores.map((s) => s.name));
      return averages.every((r) => axes.has(r.label.names[0])) && !result.tables.some((t) => t.id === "frequencies") ? d.variables : d.figures;
    }
    case "item_table":
      return d.items;
    case "reliability":
      return d.reliability;
    default:
      return about ? `${plain}: ${about}` : plain;
  }
}

/** Of findings about one same column, such as several factors of one outcome, the first name says which is which. */
function shortLabels(found: Finding[]): (string | undefined)[] {
  const names = found.map((f) => f.names);
  const same = names.every((n) => n.length === 2 && n[1] === names[0][1]) && new Set(names.map((n) => n[0])).size === names.length;
  return same ? names.map((n) => n[0]) : [];
}

/** Numbers one after the other. Where the next one begins with a word of Arabic, so does its comma. */
const numbersOf = (texts: (string | undefined)[]) =>
  keepTogether(texts.filter(Boolean).reduce((all: string, x) => (all ? `${all}${/^\p{Script=Arabic}/u.test(x!) ? "، " : ", "}${x}` : x!), ""));

/** "Hypothesis 1", "Question 1": each of the two has a count of its own. */
export function partNames(hypotheses: Hypothesis[], d: ChapterWords): string[] {
  const count = { hypothesis: 0, question: 0 };
  return hypotheses.map((h) => {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    return d[kind](++count[kind]);
  });
}

/** One row of the decisions: the hypothesis, its test, the numbers and the decision, with the reasons against it and a star where its result has a limit. Each finding has a line of its own. */
export function decisionRow(name: string, h: Hypothesis, linked: Linked[], locale: Locale, d: ChapterWords): string[] {
  const found = linked.flatMap((l) => l.chosen);
  const short = shortLabels(found);
  // Of several, the size stands in the text of the chapter.
  const stats = found.map((f, i) => (found.length > 1 ? `${short[i] ?? inThesisVoice(f.label, locale)}: ${numbersOf([f.stat])}` : numbersOf([f.stat, f.size])));
  const tests = [...new Set(linked.flatMap((l) => (l.chosen.length > 0 ? [testName(l.item.result, locale) ?? ""] : [])))].filter(Boolean).join(locale === "ar" ? "، " : ", ");
  const left = h.kind === "question" ? [] : leftOut(linked, h.text);
  const out = left.length;
  // The person can have chosen a test that the hypothesis does not name.
  const named = linked.flatMap(({ all, chosen }) => findingsNamed(all, h.text).filter((f) => chosen.includes(f))).length;
  const only = left.some((f) => f.between) ? ` (${d.eachAlone})` : out > 0 ? ` (${d.chosenOnly(named, named + out)})` : "";
  const decision = decide(h.kind, linked, h.text);
  const said = shortWithReasons(`${d.short(decision)}${only}`, reasonsOf(decision, linked, locale, d), d, decision.kind === "unsettled");
  return [`${name}: ${h.text.trim()}`, tests, stats.join("\n"), `${said}${isLimited(linked, locale) ? " *" : ""}`];
}

type ReportOf = (r: DataAnalysisResult) => AnalysisReport;
/** How many tables and drawings stand before those at the end. */
interface Count {
  tables: number;
  figures: number;
}

/** The report of each result, which does not change while the person writes in the chapter. */
const reports = new WeakMap<DataAnalysisResult, { look: Look; locale: Locale; report: AnalysisReport }>();


/** The results chapter as Word receives it and the page shows it. Every number comes from a saved result. */
export function buildChapter(chapter: Chapter, items: OutputItem[], look: Look, locale: Locale, planned = NOT_BESIDE): AnalysisReport {
  // The numbers are written as the look that is chosen now says.
  const now = getLook();
  const reportOf: ReportOf = (r) => {
    const known = reports.get(r);
    if (known && known.look === now && known.locale === locale) return known.report;
    const report = buildReport(r, locale);
    reports.set(r, { look: now, locale, report });
    return report;
  };
  const write = (before: Count) => writeChapter(chapter, items, look, locale, reportOf, before, planned);
  // The text names tables at the end, whose numbers are known only once all the others are counted.
  const first = write({ tables: 0, figures: 0 });
  return (first.more ? write(first.count) : first).report;
}

function writeChapter(chapter: Chapter, items: OutputItem[], look: Look, locale: Locale, reportOf: ReportOf, end: Count, { standing, stale, called }: Beside): { report: AnalysisReport; count: Count; more: boolean } {
  const d = documentText(locale, chapter.feminine);
  const comma = locale === "ar" ? "، " : ", ";
  const voice = (text: string) => keepTogether(inThesisVoice(text, locale));
  // In an English title such an ending is part of a name, such as "Trust (before)".
  const withoutSpss = (title: string) => (locale === "ar" ? title.replace(SPSS_NAME, "") : title);
  const blocks: ReportBlock[] = [];
  const heading = (level: 2 | 3, text: string) => blocks.push({ type: "heading", level, text });
  const say = (text: string, tone?: "strong" | "note") => {
    // A sentence that only advises the person leaves nothing behind in the voice of a thesis.
    if (text) blocks.push({ type: "text", text: locale === "ar" ? numbersFollow(text) : text, ...(tone ? { tone } : {}) });
  };

  const before = resolve(chapter.before, items, "", locale, "question");
  const parts = chapter.hypotheses.map((h) => ({ h, linked: resolve(h.results, items, h.text, locale, h.kind) }));
  const everything = [...before, ...parts.flatMap((p) => p.linked)];
  const results = [...new Map(everything.map((l) => [l.item.id, l.item.result])).values()];

  /** A footnote that several results share stands once, at the end. So does the line about the file and the version of R. */
  const uses = new Map<string, number>();
  const notes = new Map<DataAnalysisResult, string[]>();
  const notesOf = (r: DataAnalysisResult) => notes.get(r) ?? notes.set(r, reportOf(r).footnotes.map(voice)).get(r)!;
  for (const r of results) for (const note of new Set(notesOf(r))) uses.set(note, (uses.get(note) ?? 0) + 1);
  const isOwn = (r: DataAnalysisResult, note: string) => uses.get(note) === 1 && note !== notesOf(r).at(-1);

  const told = new Set<string>();
  const count: Count = { tables: 0, figures: 0 };
  /** The tables and drawings at the end, under the result that they belong to. */
  const atEnd: { title: string; blocks: ReportBlock[] }[] = [];
  const last: Count = { ...end };
  const [word, drawing] = locale === "ar" ? ["جدول", "شكل"] : ["Table", "Figure"];
  const numberOf = (n: number) => (chapter.number.trim() ? `${chapter.number.trim()}-${n}` : String(n));
  /** Where each table and each drawing already stands, by its name to its place in the count. */
  const placed = new Map<string, number>();
  const nameOf = (n: string, what = word) => (locale === "ar" ? `${what} \u200e(${n})\u200e` : `${what} ${n}`);
  const named = (title: string, about: string) => (about && !title.includes(": ") ? `${title}: ${about}` : title);
  const tableBlock = (table: Table, about: string, n: number): ReportBlock => {
    const plain = voice(withoutSpss(table.title));
    const title = named(plain, about);
    return { type: "table", own: true, ...table, term: undefined, title: look.style === "apa" ? `${nameOf(numberOf(n))}\n${title}` : `${nameOf(numberOf(n))}: ${title}` };
  };
  const figureBlock = ({ figure, about }: Drawn, n: number): ReportBlock => ({ type: "figure", figure: figure.title ? { ...figure, title: named(figure.title, about) } : figure, name: nameOf(numberOf(n), drawing) });
  const about = (r: DataAnalysisResult) => (["pls", "sem"].includes(r.analysis) ? "" : aboutOf(r, reportOf(r).title, locale));
  /** Finds a place for the tables and drawings that are not in the chapter yet, and names all of them. */
  const show = (list: Linked[]): { where: string; details: string; put: () => void } => {
    const { first, entries } = shownOf(list, reportOf, about, chapter.appendix === true, d);
    const place = (id: string, kind: keyof Count, detail: boolean) => {
      const known = placed.get(id);
      const n = known ?? ++(detail ? last : count)[kind];
      placed.set(id, n);
      return { n, isNew: known === undefined };
    };
    const [blocksHere, blocksLater]: [ReportBlock[], ReportBlock[]] = [[], []];
    const [tables, figures, details]: [number[], number[], number[]] = [[], [], []];
    const draw = (drawn: Drawn, detail: boolean) => {
      const { n, isNew } = place(drawn.id, "figures", detail);
      if (!detail) figures.push(n);
      if (isNew) (detail ? blocksLater : blocksHere).push(figureBlock(drawn, n));
    };
    /** A note that explains one table, which it names first, goes with that table. */
    const movedNotes = new Set<string>();
    const enter = (e: Entry) => {
      const { n, isNew } = place(e.id, "tables", e.detail);
      (e.detail ? details : tables).push(n);
      if (isNew) (e.detail ? blocksLater : blocksHere).push(tableBlock(e.table, aboutTable(e.table, e.about, locale), n));
      if (e.detail && isNew) {
        const name = `${voice(withoutSpss(e.table.title)).split(": ")[0]}: `;
        for (const note of list.flatMap((l) => notesOf(l.item.result).filter((n) => isOwn(l.item.result, n)))) {
          if (!note.startsWith(name) || movedNotes.has(note)) continue;
          movedNotes.add(note);
          blocksLater.push({ type: "text", text: note, tone: "note" });
        }
      }
      e.figures.forEach((f) => draw(f, e.detail));
    };
    first.forEach((f) => draw(f, false));
    entries.forEach(enter);
    if (blocksLater.length > 0) {
      const [{ item }] = list;
      atEnd.push({ title: list.length > 1 ? headingOf(item, reportOf(item.result), "", d) : headingFor(item), blocks: blocksLater });
    }
    return {
      where: d.withDrawings(listed(tables), listed(figures, drawing)),
      details: details.length > 0 ? d.detailsIn(listed(details)) : "",
      put: () => {
        blocks.push(...blocksHere);
        for (const { item } of list) {
          // Where several results share one table, a note says which of them it is about.
          const of = list.length > 1 && about(item.result) ? `${about(item.result)}: ` : "";
          for (const note of notesOf(item.result)) if (isOwn(item.result, note) && !told.has(note) && !movedNotes.has(note)) say(`${of}${note}`, "note");
          notesOf(item.result).forEach((note) => told.add(note));
        }
      },
    };
  };
  const headingFor = (item: AnalysisItem) => headingOf(item, reportOf(item.result), about(item.result), d);
  /** "Tables 4-3 to 4-7": three or more in a row are written as a range. */
  const listed = (numbers: number[], what = word) => {
    const runs = [...new Set(numbers)].sort((a, b) => a - b).reduce<number[][]>((all, n) => (all.at(-1)?.at(-1) === n - 1 ? [...all.slice(0, -1), [...all.at(-1)!, n]] : [...all, [n]]), []);
    return runs.flatMap((run) => (run.length > 2 ? [d.range(numberOf(run[0]), numberOf(run.at(-1)!), what === drawing)] : run.map((n) => nameOf(numberOf(n), what)))).reduce((all, name, i, every) => (i === 0 ? name : `${all}${i === every.length - 1 ? d.and : comma}${name}`), "");
  };
  const joined = (...parts: string[]) => parts.filter(Boolean).join(" ");

  const tests = [...new Set(results.map((r) => testName(r, locale) ?? reportOf(r.joined?.sources[0].result ?? r).title))];
  if (tests.length > 0) {
    heading(2, d.methods);
    say(d.methodsIntro);
    tests.forEach((name) => say(`• ${name}.`));
    const many = testedTogether(parts);
    if (parts.length > 0) say(many > 0 ? `${d.level} ${d.many(many)}` : d.level);
    lockedOn(parts.flatMap(({ linked }) => linked.flatMap(({ item }) => [item, ...wholeBehind(item, items)])), standing, locale).forEach((sentence) => say(sentence));
  }

  if (before.length > 0) {
    heading(2, d.before);
    // The reliability of several axes is one part, with one table.
    const together = chapter.appendix ? before.filter(isReliability) : [];
    let above = "";
    for (const linked of before) {
      const list = together.length > 1 && together.includes(linked) ? together : [linked];
      if (list[0] !== linked) continue;
      const title = headingFor(linked.item);
      if (title !== above) heading(3, title);
      above = title;
      const shown = show(list);
      if (shown.where) say(joined(d.shownIn(shown.where), shown.details));
      if (list.some(({ item }) => stale.has(item.id))) say(d.oldNumbers);
      shown.put();
      for (const { item } of list) sentences(item.result, null, locale, reportOf).forEach((p) => say(voice(p)));
    }
  }

  // A change that touched only one hypothesis is told there.
  const after = (chapter.changes ?? []).filter((c) => c.seen);
  const changed = after.filter(isTold);
  const names = partNames(chapter.hypotheses, d);
  const by = laterChanges(chapter, parts.map(({ linked }, i) => ({ name: names[i], linked })), d, locale);
  if (changed.length + by.length > 0) {
    heading(2, d.changes);
    for (const change of changed) {
      changeInWords(change, chapter.feminine, locale).forEach((sentence) => say(sentence));
      say(d.changedWhy(change.why.trim()));
    }
    by.forEach((sentence) => say(sentence));
  }
  const later = new Set(after.flatMap((c) => c.added));
  const other = new Set(after.flatMap((c) => c.replaced.flatMap((r) => (r.results.length > 0 ? [r.hypothesis] : []))));

  const summary: string[][] = [];
  const said = new Set<string>(before.map((l) => l.item.id));
  if (parts.length > 0) {
    const kinds = new Set(parts.map(({ h }) => h.kind === "question"));
    heading(2, kinds.size > 1 ? d.both : kinds.has(true) ? d.questions : d.tests);
  }
  for (const [at, { h, linked }] of parts.entries()) {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    const name = names[at];
    heading(3, name);
    say(d.says(kind, h.text.trim()));
    if (later.has(h.id)) say(d.addedLater(kind));
    else if (other.has(h.id)) say(d.otherAnalysis);
    if (linked.length === 0) say(h.lacks ? d.lacks(h.lacks) : d.toTest);

    // What was said beside the plan already: a result can also stand behind a table, or behind two.
    const spoken = new Set(linked.map((l) => l.item.id));
    for (const one of linked) {
      const { item, all, chosen } = one;
      const shown = show([one]);
      const test = testName(item.result, locale);
      if (test) say(joined(d.usedFor(test, shown.where), shown.details));
      else if (shown.where) say(joined(d.shownIn(shown.where), shown.details));
      if (stale.has(item.id)) say(d.oldNumbers);
      const planned = plannedFor(chapter, item, locale);
      if (planned) say(d.planned(planned));
      const beside = (one: AnalysisItem) => besidePlan(one, standing, { hypothesis: later.has(h.id), analysis: other.has(h.id) }, locale, called, chapter.changes);
      say(beside(item));
      // A table from several results is no analysis of its own, so each result behind it says what it is beside the plan.
      for (const { own, name } of behind(item, items)) {
        if (spoken.has(own.id)) continue;
        spoken.add(own.id);
        const told = beside(own);
        if (told) say(`${inThesisVoice(name ?? own.title ?? reportOf(own.result).title, locale)}: ${told}`);
      }
      if (item.why?.trim()) say(d.why(item.why.trim()));
      shown.put();
      // The sentences about pairs are chosen for this hypothesis. The others describe the whole result, so they stand once.
      const picked = item.result.analysis === "correlation";
      if (picked || !said.has(item.id)) sentences(item.result, picked ? chosen.map((f) => f.key) : null, locale, reportOf).forEach((p) => say(voice(p)));
      said.add(item.id);
      // With one test, the sentence above holds its answer already; here are the numbers behind it.
      for (const f of chosen) say(`${all.length > 1 || linked.length > 1 ? inThesisVoice(f.label, locale) : d.result}: ${numbersOf([f.stat, f.size, f.interval])}${comma}${f.withheld ? noEvidence(f.withheld, locale) : f.clear ? d.clear : d.unclear}.`);
    }

    disagreeing(linked, d, locale).forEach((sentence) => say(sentence));
    const decision = decide(h.kind, linked, h.text);
    if (h.kind !== "question") {
      say(leftOutLine(linked, h.text, d, locale));
      say(`${d.decisionLabel}: ${decisionWithReasons(decision, reasonsOf(decision, linked, locale, d), d)}`, "strong");
      summary.push(decisionRow(name, h, linked, locale, d));
    }
    const own = h.comment.split("\n").filter((line) => line.trim());
    if (rereadOf(h, chapter, items, locale)?.words) say(d.olderWords);
    if (own.length > 0) own.forEach((line) => say(line.trim()));
    else say(d.toWrite);
  }

  if (summary.length > 0) {
    heading(2, d.summary);
    blocks.push(tableBlock({ title: d.summaryTable, headers: d.summaryHeads, rows: summary }, "", ++count.tables));
    if (parts.some(({ h, linked }) => h.kind !== "question" && isLimited(linked, locale))) say(d.limited, "note");
  }

  const rest = [...new Set(results.flatMap((r) => notesOf(r).filter((note) => !isOwn(r, note))))];
  if (rest.length > 0) {
    heading(2, d.notes);
    rest.forEach((note) => say(note, "note"));
  }
  if (atEnd.length > 0) {
    heading(2, d.details);
    for (const part of atEnd) {
      heading(3, part.title);
      blocks.push(...part.blocks);
    }
  }
  return { report: { locale, title: chapter.title.trim() || d.title, paragraphs: [], tables: [], footnotes: [], blocks }, count, more: atEnd.length > 0 };
}
