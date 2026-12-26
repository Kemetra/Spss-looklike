import { documentText } from "../i18n/chapter";
import { whoIsOut } from "../i18n/questionnaire";
import { keepTogether, type Look } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { decide, isPrivate, isTold, resolve, tableKeys, type Chapter, type ChapterChange, type Linked } from "./chapter";
import { testName } from "./findings";
import type { OutputItem } from "./outputs";
import { titleOf } from "./outputExport";
import { inThesisVoice } from "./thesisVoice";

type Locale = "ar" | "en";
type Table = AnalysisReport["tables"][number];

/** The SPSS name that stands after an Arabic title helps on the screen, but not in an Arabic thesis. */
const SPSS_NAME = / \([A-Za-z](?:[^()\u0600-\u06ff]|\([^()\u0600-\u06ff]*\))*\)(?=:|$)/;
const ADJUSTED = /\(Holm\)\.$|بطريقة هولم\.$/;

/** The sentences of a result. Of a table of correlations, only the pairs that the hypothesis is about. */
function sentences(result: DataAnalysisResult, chosen: string[] | null, locale: Locale): string[] {
  const all = buildReport(result, locale).paragraphs;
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

/** The results chapter as Word receives it and the page shows it. Every number comes from a saved result. */
export function buildChapter(chapter: Chapter, items: OutputItem[], look: Look, locale: Locale): AnalysisReport {
  const d = documentText(locale, chapter.feminine);
  const comma = locale === "ar" ? "، " : ", ";
  const voice = (text: string) => keepTogether(inThesisVoice(text, locale));
  /** Numbers one after the other. Where the next one begins with a word of Arabic, so does its comma. */
  const numbersOf = (texts: (string | undefined)[]) =>
    keepTogether(texts.filter(Boolean).reduce((all: string, x) => (all ? `${all}${/^\p{Script=Arabic}/u.test(x!) ? "، " : ", "}${x}` : x!), ""));
  const blocks: ReportBlock[] = [];
  const heading = (level: 2 | 3, text: string) => blocks.push({ type: "heading", level, text });
  const say = (text: string, tone?: "strong" | "note") => {
    // A sentence that only advises the person leaves nothing behind in the voice of a thesis.
    if (text) blocks.push({ type: "text", text, ...(tone ? { tone } : {}) });
  };

  const before = resolve(chapter.before, items, "", locale);
  const parts = chapter.hypotheses.map((h) => ({ h, linked: resolve(h.results, items, h.text, locale) }));
  const everything = [...before, ...parts.flatMap((p) => p.linked)];
  const results = [...new Map(everything.map((l) => [l.item.id, l.item.result])).values()];

  /** A footnote that several results share stands once, at the end. So does the line about the file and the version of R. */
  const uses = new Map<string, number>();
  const notesOf = (r: DataAnalysisResult) => buildReport(r, locale).footnotes.map(voice);
  for (const r of results) for (const note of new Set(notesOf(r))) uses.set(note, (uses.get(note) ?? 0) + 1);
  const isOwn = (r: DataAnalysisResult, note: string) => uses.get(note) === 1 && note !== notesOf(r).at(-1);

  const told = new Set<string>();
  const drawn = new Set<string>();
  let [tables, figures] = [0, 0];
  const [word, drawing] = locale === "ar" ? ["جدول", "شكل"] : ["Table", "Figure"];
  const numberOf = (n: number) => (chapter.number.trim() ? `${chapter.number.trim()}-${n}` : String(n));
  /** Where each table already stands: `${entry}|${table}` to its place in the count. */
  const placed = new Map<string, number>();
  const nameOf = (n: string, what = word) => (locale === "ar" ? `${what} \u200e(${n})\u200e` : `${what} ${n}`);
  const put = (table: Table, about: string) => {
    const n = ++tables;
    const plain = voice(table.title.replace(SPSS_NAME, ""));
    const title = about && !plain.includes(": ") ? `${plain}: ${about}` : plain;
    blocks.push({ type: "table", own: true, ...table, term: undefined, title: look.style === "apa" ? `${nameOf(numberOf(n))}\n${title}` : `${nameOf(numberOf(n))}: ${title}` });
    return n;
  };
  /** Puts the tables of a result that are not in the chapter yet, and names all of them. */
  const show = ({ link, item }: Linked): { numbers: number[]; put: () => void } => {
    const report = buildReport(item.result, locale);
    const about = ["pls", "sem"].includes(item.result.analysis) ? "" : report.title.split(": ").slice(1).join(": ");
    const wanted = tableKeys(item.result).flatMap((key, i) => (link.skip.includes(key) || isPrivate(item.result, i) ? [] : [{ id: `${item.id}|${key}`, table: report.tables[i] }]));
    let next = tables;
    const numbers = wanted.map(({ id }) => placed.get(id) ?? ++next);
    return {
      numbers,
      put: () => {
        // Each drawing of a result stands once, before its tables. One that only repeats another stays out.
        if (wanted.length > 0 && !drawn.has(item.id)) (report.figures ?? []).filter((f) => !f.again).forEach((figure) => blocks.push({ type: "figure", figure, name: nameOf(numberOf(++figures), drawing) }));
        drawn.add(item.id);
        for (const { id, table } of wanted) if (!placed.has(id)) placed.set(id, put(table, about));
        for (const note of notesOf(item.result)) if (isOwn(item.result, note) && !told.has(note)) say(note, "note");
        notesOf(item.result).forEach((note) => told.add(note));
      },
    };
  };
  /** "Tables 4-3 to 4-7": three or more in a row are written as a range. */
  const listed = (numbers: number[]) => {
    const runs = [...numbers].sort((a, b) => a - b).reduce<number[][]>((all, n) => (all.at(-1)?.at(-1) === n - 1 ? [...all.slice(0, -1), [...all.at(-1)!, n]] : [...all, [n]]), []);
    return runs.flatMap((run) => (run.length > 2 ? [d.range(numberOf(run[0]), numberOf(run.at(-1)!))] : run.map((n) => nameOf(numberOf(n))))).join(comma);
  };

  const names = [...new Set(results.map((r) => testName(r, locale) ?? buildReport(r, locale).title))];
  if (names.length > 0) {
    heading(2, d.methods);
    say(d.methodsIntro);
    names.forEach((name) => say(`• ${name}.`));
    if (parts.length > 0) say(d.level);
  }

  if (before.length > 0) {
    heading(2, d.before);
    for (const linked of before) {
      heading(3, titleOf(linked.item, locale));
      const shown = show(linked);
      if (shown.numbers.length > 0) say(d.shownIn(listed(shown.numbers)));
      shown.put();
      sentences(linked.item.result, null, locale).forEach((p) => say(voice(p)));
    }
  }

  // A change that touched only one hypothesis is told there.
  const after = (chapter.changes ?? []).filter((c) => c.seen);
  const changed = after.filter(isTold);
  if (changed.length > 0) {
    heading(2, d.changes);
    for (const change of changed) {
      changeInWords(change, chapter.feminine, locale).forEach((sentence) => say(sentence));
      say(d.changedWhy(change.why.trim()));
    }
  }
  const later = new Set(after.flatMap((c) => c.added));
  const other = new Set(after.flatMap((c) => c.replaced.flatMap((r) => (r.results.length > 0 ? [r.hypothesis] : []))));

  const summary: string[][] = [];
  const said = new Set<string>(before.map((l) => l.item.id));
  const count = { hypothesis: 0, question: 0 };
  if (parts.length > 0) {
    const kinds = new Set(parts.map(({ h }) => h.kind === "question"));
    heading(2, kinds.size > 1 ? d.both : kinds.has(true) ? d.questions : d.tests);
  }
  for (const { h, linked } of parts) {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    const name = d[kind](++count[kind]);
    heading(3, name);
    say(d.says(kind, h.text.trim()));
    if (later.has(h.id)) say(d.addedLater(kind));
    else if (other.has(h.id)) say(d.otherAnalysis);
    if (linked.length === 0) say(d.toTest);

    for (const one of linked) {
      const { item, all, chosen } = one;
      const shown = show(one);
      const test = testName(item.result, locale);
      if (test) say(d.usedFor(test, listed(shown.numbers)));
      else if (shown.numbers.length > 0) say(d.shownIn(listed(shown.numbers)));
      if (item.why?.trim()) say(d.why(item.why.trim()));
      shown.put();
      // The sentences about pairs are chosen for this hypothesis. The others describe the whole result, so they stand once.
      const picked = item.result.analysis === "correlation";
      if (picked || !said.has(item.id)) sentences(item.result, picked ? chosen.map((f) => f.key) : null, locale).forEach((p) => say(voice(p)));
      said.add(item.id);
      // With one test, the sentence above holds its answer already; here are the numbers behind it.
      for (const f of chosen) say(`${all.length > 1 || linked.length > 1 ? inThesisVoice(f.label, locale) : d.result}: ${numbersOf([f.stat, f.size, f.interval])}${comma}${f.clear ? d.clear : d.unclear}.`);
    }

    const decision = decide(h.kind, linked, h.text);
    if (h.kind !== "question") {
      say(`${d.decisionLabel}: ${d.decision(decision)}`, "strong");
      const stats = linked.flatMap((l) => l.chosen.map((f) => {
        const numbers = numbersOf([f.stat, f.size]);
        return l.chosen.length + linked.length > 2 ? `${inThesisVoice(f.label, locale)}: ${numbers}` : numbers;
      }));
      summary.push([`${name}: ${h.text.trim()}`, [...new Set(linked.flatMap((l) => (l.chosen.length > 0 ? [testName(l.item.result, locale) ?? ""] : [])))].filter(Boolean).join(comma), stats.join(locale === "ar" ? "؛ " : "; "), d.short(decision)]);
    }
    const own = h.comment.split("\n").filter((line) => line.trim());
    if (own.length > 0) own.forEach((line) => say(line.trim()));
    else say(d.toWrite);
  }

  if (summary.length > 0) {
    heading(2, d.summary);
    put({ title: d.summaryTable, headers: d.summaryHeads, rows: summary }, "");
  }

  const rest = [...new Set(results.flatMap((r) => notesOf(r).filter((note) => !isOwn(r, note))))];
  if (rest.length > 0) {
    heading(2, d.notes);
    rest.forEach((note) => say(note, "note"));
  }
  return { locale, title: chapter.title.trim() || d.title, paragraphs: [], tables: [], footnotes: [], blocks };
}
