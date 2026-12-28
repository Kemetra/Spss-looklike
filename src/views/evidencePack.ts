import { documentText } from "../i18n/chapter";
import { evidencePackText, type NoCode } from "../i18n/evidencePack";
import { sayWriter } from "../i18n/planRecord";
import { DEFAULT_LOOK } from "../look";
import type { AnalysisReport, DataAnalysisResult, Preparation, RCode, ReportTable, ResultLabel } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { codebookOf, differencesIn, usedBy, type Codebook, type Different } from "./codebook";
import { codebookRows } from "./codebookTable";
import { isTold, type Chapter, type ChapterChange } from "./chapter";
import { entriesOf, type ChapterEntry } from "./chapterEntries";
import { changeInWords } from "./chapterReport";
import { peopleOf } from "./findings";
import { PERSON_TABLES } from "./furtherReport";
import { rulesOf } from "./engineRules";
import { packedAssistant, type PackedAssistant } from "./evidenceAssistant";
import { insteadOf, packedMethods, type PackedMethods } from "./evidenceMethods";
import { packPage } from "./evidencePackPage";
import { packedPlans, packedStanding, type PackPlans, type PackedPlan, type PackedStanding } from "./evidencePlans";
import { reportsOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { tablesIn } from "./publication";
import { columnsOf, keysOf, numberOf, sameNumbers } from "./repeat";

type Locale = "ar" | "en";
export interface PackFile {
  name: string;
  text: string;
}
/** What came of the script of a result: the script, or why there is none. */
export type CodeOf = { code: RCode } | { why: NoCode };

export interface PackAsk {
  items: OutputItem[];
  chapter: Chapter | null;
  plans?: PackPlans;
  /** By the id of the result. */
  codes: Map<string, CodeOf>;
  /** Whether everybody's answers are in it. */
  answers: boolean;
  locale: Locale;
}

/** A result as the pack holds it. `n`: its folder. */
export interface PackedResult {
  n: string;
  title: string;
  item: AnalysisItem;
  report: AnalysisReport;
  people: string;
  cautions: string[];
  code: CodeOf;
  seeds: string[];
  /** Null when the study has no plan that could say something about it. */
  plan: PackedStanding | null;
  /** The methods that the written research plan names for its hypothesis, where this is another one. */
  instead: string[];
  /** The version of the codebook behind it. Without a script it is the one that was saved with the result, if any. */
  codebook: string | null;
  /** The version that was saved with the result; null in work from before there were any. */
  codebookThen: string | null;
}
/** What the columns meant for some of the results. */
export interface PackedBook {
  version: string;
  file: string;
  /** Their folders. */
  results: string[];
  /** What it says in another way than the version before it. */
  different: { name: string; what: Different[] }[];
}
export interface PackedChange {
  day: string;
  people: ChapterChange["people"];
  sentences: string[];
}
/** Everything that the first page says. */
export interface PackFacts {
  answers: boolean;
  results: PackedResult[];
  hypotheses: {
    name: string;
    text: string;
    decision: string;
    note: string;
    /** What was found, and its numbers, each of which reads from left to right. */
    found: { n: string; about: string; numbers: string[] }[];
  }[];
  changes: PackedChange[];
  codebooks: PackedBook[];
  /** Null when the study has no hypotheses, so that no written plan could be held against anything. */
  methods: PackedMethods | null;
  assistant: PackedAssistant;
  plans: { list: PackedPlan[]; old: boolean; unread: number; /** Changed after they were locked, so that nobody can read them any more. */ lost: number };
  left: string[];
}

export const analysesIn = (items: OutputItem[]) => items.filter((i): i is AnalysisItem => i.kind === "analysis");

/** Why a script that ran is not in the pack; null when it is. */
export function whyNoCode(item: AnalysisItem, code: RCode, answers: boolean): NoCode | null {
  if (code.numbers === 0 || code.same !== code.numbers) return "differs";
  if (!sameNumbers(item.result, code.result)) return "older";
  return !answers && code.pack?.written.length ? "written" : null;
}

/** The same for an error of the app; null for one that concerns all results, such as a missing R or a full disk. */
export function whyFailed(error: unknown): NoCode | null {
  const [marker, code] = (error instanceof Error ? error.message : String(error)).split("|");
  if (marker !== "data_error" || code === "r_missing" || code === "disk_full") return null;
  return code === "source_changed" ? "changed" : code === "file_not_found" ? "gone" : "failed";
}

/** Two savings of a result can hold its fields in another order, and the pack must not differ by that. */
const inOrder = (_: string, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v;
/** The signs that keep a number in its place in a line of Arabic. A program that reads the files has no use for them. */
const SIGNS = /[\u200e\u200f\u2066-\u2069]/g;
const json = (value: unknown) => `${JSON.stringify(value, inOrder, 1)}\n`;

const cell = (value: string | number | null | undefined) => {
  const text = String(value ?? "").replace(SIGNS, "").replace(/\s+/g, " ").trim();
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
/** With the mark at the start by which Excel knows that the letters are Arabic. */
const csv = (rows: (string | number | null | undefined)[][]) => `\ufeff${rows.map((r) => `${r.map(cell).join(",")}\r\n`).join("")}`;

const labelsOf = (result: DataAnalysisResult): ResultLabel[] =>
  [...result.tables, ...(result.printout ?? [])].flatMap((t) => [...(t.subject ? [t.subject] : []), ...t.columns, ...t.rows.map((r) => r.label)]);

/** The answers that stand in a result as names of rows or columns, such as "V3=2", by the number of their column. */
function answersIn(result: DataAnalysisResult): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const { key, names } of labelsOf(result)) {
    const [, column] = /^([VCRU]\d+(?:x\d+)?[abdg]?)=/.exec(key) ?? [];
    const n = column && numberOf(column);
    if (n && names[0]) found.set(n, (found.get(n) ?? new Set()).add(names[0]));
  }
  return found;
}

/** Tables where a row tells what one row of the file holds: a person, a period, or a point of a drawing that stands where one person is. The core has the same list for the scripts. */
export const ROW_TABLES = [...PERSON_TABLES, "must_steps", "must_cells", "waiting_curve", "group_dots"];
const tellsOne = (t: ReportTable) => t.people || t.onePerRow || ROW_TABLES.includes(t.of?.id ?? "");

/** The results behind an entry: those of a table that is put together, and otherwise its own. */
const behind = (item: AnalysisItem, all: AnalysisItem[]): AnalysisItem[] =>
  item.result.joined?.sources.map((s) => ({ ...item, id: s.id, result: s.result, made: all.find((i) => i.id === s.id)?.made ?? null })) ?? [item];

/**
 * A value far from all the others is the answer of one person. The caution stays, without the value. The name of the file can name
 * people too, and the settings behind a model would tell it.
 */
const privately = (result: DataAnalysisResult, hidden: string): DataAnalysisResult => ({
  ...result,
  fileName: "",
  notes: result.notes.map((n) => (n.code === "far_value" ? { ...n, detail: { ...n.detail, names: [n.detail.names[0], hidden] } } : n)),
  ...(result.joined ? { joined: { ...result.joined, sources: result.joined.sources.map((s) => ({ ...s, result: privately(s.result, hidden) })) } } : {}),
});

/** More different answers than a person would choose from. */
const MOST_ANSWERS = 15;

/** Which columns hold words that people wrote themselves, by name, as far as the scripts tell. */
function knownColumns(items: AnalysisItem[], codes: PackAsk["codes"]) {
  const [clear, written] = [new Set<string>(), new Set<string>()];
  for (const { id, made } of items) {
    const known = codes.get(id);
    const keys = known && "code" in known ? known.code.pack?.written : undefined;
    if (!made || !keys) continue;
    const names = keys.map((k) => made.work.columns[Number(numberOf(k)) - 1]);
    names.forEach((name) => written.add(name));
    columnsOf(made).forEach((name) => clear.add(name));
  }
  written.forEach((name) => clear.delete(name));
  return { clear, written };
}
type Known = ReturnType<typeof knownColumns>;

/** So many different answers, or nearly one for each person, are words of single people. */
const isMany = (answers: number, people: number) => answers > MOST_ANSWERS || answers * 2 > people;

/** The words of single people in a result, and the columns that they come from. */
function wordsOf({ result, made }: AnalysisItem, { clear, written }: Known): { columns: string[]; words: string[] } {
  const columns: string[] = [];
  const words: string[] = [];
  for (const [n, answers] of answersIn(result)) {
    const name = made?.work.columns[Number(n) - 1] ?? result.tables.find((t) => t.subject && numberOf(t.subject.key) === n)?.subject?.names[0] ?? "";
    const own = written.has(name) || (!clear.has(name) && isMany(answers.size, result.rowsUsed));
    if (!own) continue;
    if (name) columns.push(name);
    words.push(...answers);
  }
  return { columns, words };
}

const tablesOf = (report: AnalysisReport) => [...tablesIn(report, "evidence").map((t) => t.table), ...(report.printout?.tables ?? [])];

/** Without the tables that tell what single rows of the file hold, and without the tables, the cautions and the drawings that repeat one of `words`. */
function without(report: AnalysisReport, words: string[]): AnalysisReport {
  const tells = (text: string) => words.some((w) => (w.length > 2 ? text.includes(w) : text === w));
  const keep = (tables: ReportTable[]) => tables.filter((t) => !tellsOne(t) && ![t.title, ...t.headers, ...t.rows.flat()].some(tells));
  return {
    ...report,
    title: tells(report.title) ? report.title.split(": ")[0] : report.title,
    tables: keep(report.tables),
    ...(report.more ? { more: { ...report.more, tables: keep(report.more.tables) } } : {}),
    ...(report.printout ? { printout: { ...report.printout, tables: keep(report.printout.tables) } } : {}),
    cautions: report.cautions?.filter((c) => !tells(c)),
  };
}

/** Every cell in a row of its own, as it is shown and as a full number. */
const tablesFile = (report: AnalysisReport) =>
  csv([
    ["table", "title", "row", "column", "shown", "number", "row_key", "column_key"],
    ...tablesOf(report).flatMap((t, i) =>
      t.rows.flatMap((row, r) => row.slice(1).map((shown, c) => [i + 1, t.title, row[0], t.headers[c + 1], shown, t.numbers?.[r]?.[c], t.of?.rows[r], t.of?.columns[c]])),
    ),
  ]);

const seedsIn = (code: string) => [...new Set([...code.matchAll(/(?:set\.seed\(|_SEED *<- *)(\d+)L?/g)].map((m) => m[1]))].sort();

/** The preparation, as far as this result rests on it. `show`: whether the answers of a column may be named. */
function preparationFor(all: Preparation, keys: Set<string>, show: (key: string) => boolean, hidden: string) {
  const numbers = new Set([...keys].map(numberOf).filter(Boolean));
  const used = (key: string) => numbers.has(numberOf(key));
  const said = (key: string, text: string) => (show(key) ? text : hidden);
  return {
    left_out: all.excluded?.map((e) => (e.type === "answer" ? { ...e, text: said(e.column, e.text) } : e)) ?? [],
    changed_answers: (all.mends ?? []).filter((m) => used(m.column)).map((m) =>
      m.type === "same" ? { ...m, texts: m.texts.map((t) => said(m.column, t)), to: said(m.column, m.to) } : { ...m, answers: m.answers.map((a) => ({ ...a, text: said(m.column, a.text) })) },
    ),
    order_of_answers: (all.orders ?? []).filter((o) => used(o.column)).map((o) => ({ ...o, answers: o.answers.map((t) => said(o.column, t)) })),
    no_answer: all.missing.filter((m) => used(m.column)),
    codes: all.codings.map((c) => ({ ...c, columns: c.columns.filter(used) })).filter((c) => c.columns.length > 0)
      .map((c) => ({ ...c, answers: c.answers.map((a) => ({ ...a, text: said(c.columns[0], a.text) })) })),
    themes: (all.themes ?? []).filter((t) => used(t.column)).map((t) => ({ column: t.column, themes: t.codes.map((c) => c.name), answers_read: Object.keys(t.answers).length, second_reader: Object.keys(t.second).length })),
    scales: all.axes.filter((a) => keys.has(a.key)),
    two_people: all.joined ? { ...all.joined, first: said(all.joined.role, all.joined.first), second: said(all.joined.role, all.joined.second) } : null,
  };
}

/** How the answers were collected. A result from before the person said it is read by it, and its own preparation does not have it. */
function collectedIn({ result }: AnalysisItem) {
  const design = result.preparation.design;
  return design ? { rows: design.rows, by: design.unit, said: design.later ? "after the calculation" : "before the calculation" } : null;
}

/** What the columns meant when a result was calculated. */
function bookOf({ made }: AnalysisItem, code: CodeOf): Codebook | null {
  const columns = "code" in code ? code.code.pack?.columns : undefined;
  return made && columns ? codebookOf({ columns }, made.work.preparation ?? NO_PREPARATION, made.work.choices.noAnswer) : null;
}

/**
 * The columns that name families, teachers, schools or other places, as any result of the pack knows them. The person
 * can have said it after some of the results, and those results do not know it.
 */
function placesIn(items: AnalysisItem[]): Set<string> {
  const names = items.flatMap(({ made, result }) => {
    const { joined, design } = made?.work.preparation ?? NO_PREPARATION;
    const keys = [joined?.unit, design?.unit, made?.request.analysis === "nested" ? made.request.group : null];
    return [result.preparation.design?.unit, ...keys.map((key) => key && made?.work.columns[Number(numberOf(key)) - 1])];
  });
  return new Set(names.filter((name): name is string => !!name));
}

/** One file for each version, with the results that rest on every column. */
function codebooksOf(results: (PackedResult & { book: Codebook | null })[], { answers, locale }: PackAsk, { clear }: Known): { books: PackedBook[]; files: PackFile[] } {
  const versions = new Map<string, (PackedResult & { book: Codebook })[]>();
  for (const r of results) if (r.book && !versions.has(r.book.version)) versions.set(r.book.version, [{ ...r, book: r.book }]);
  // A result without a script can have been saved with the version of another one that has a script.
  for (const r of results) {
    const of = r.codebook ? versions.get(r.codebook) : undefined;
    if (of && of[0].n !== r.n) of.push({ ...r, book: of[0].book });
  }
  const all = [...versions.values()];
  const inOrder = (folders: string[]) => folders.sort();
  const places = placesIn(results.map((r) => r.item));
  /** Two books of different files say nothing about each other. */
  const dataOf = ([{ item }]: (typeof all)[number]) => JSON.stringify([item.made?.work.fileName, item.made?.work.sheet]);
  const books = all.map((of, i): PackedBook => {
    const before = all.slice(0, i).reverse().find((other) => dataOf(other) === dataOf(of));
    return {
      version: of[0].book.version,
      file: `codebook/${of[0].book.version}.csv`,
      results: inOrder(of.map((r) => r.n)),
      different: before ? differencesIn(before[0].book, of[0].book) : [],
    };
  });
  const files = all.map((of, i): PackFile => {
    const { book, code } = of[0];
    const used = of.flatMap(({ n, item: { made } }) => (made ? [{ n, keys: usedBy(keysOf(made.request, made.work.preparation ?? NO_PREPARATION), made.work.preparation ?? NO_PREPARATION) }] : []));
    const said = of.flatMap(({ item: { made } }) => (made ? [made.work.choices] : []));
    return {
      name: books[i].file,
      text: csv(
        codebookRows({
          book,
          columns: ("code" in code && code.code.pack?.columns) || [],
          locale,
          show: (name) => answers || clear.has(name),
          // A program can have numbered a column of names, and what several rows share can be the name of a family or a teacher.
          showNames: (c, role) => answers || (role?.type !== "unit" && ![c.name, c.code].some((name) => name && places.has(name)) && !isMany((c.allNames ?? c.answers).length, c.valid)),
          hidden: evidencePackText[locale].page.hidden,
          said: { noAnswer: Object.assign({}, ...said.map((c) => c.noAnswer)), roles: Object.assign({}, ...said.map((c) => c.roles)) },
          usedIn: ({ key }) => inOrder(used.filter((u) => u.keys.has(key)).map((u) => u.n)),
        }),
      ),
    };
  });
  return { books, files };
}

function settingsFile({ item, code, seeds, plan, instead, codebook, codebookThen }: PackedResult, results: PackedResult[], { answers, locale }: PackAsk, { clear }: Known, books: PackedBook[]): string {
  const { result, made } = item;
  const t = evidencePackText[locale];
  const keys = made && keysOf(made.request, made.work.preparation ?? NO_PREPARATION);
  const nameOf = (key: string) => made?.work.columns[Number(numberOf(key)) - 1] ?? "";
  const ran = "code" in code ? code.code : null;
  return json({
    analysis: result.analysis,
    ...(made && keys
      ? {
          request: { ...made.request, token: undefined },
          columns: Object.fromEntries([...keys].filter((k) => numberOf(k)).map((k) => [k, nameOf(k)])),
          preparation: preparationFor(made.work.preparation ?? NO_PREPARATION, keys, (key) => answers || clear.has(nameOf(key)), t.page.hidden),
        }
      : {}),
    ...(result.joined
      ? { made_of_results: result.joined.sources.map((s) => results.find((r) => r.item.id === s.id)?.n ?? null) }
      : {
          people: { used: result.rowsUsed, in_file: result.rowsTotal },
          collected: collectedIn(item),
          codebook: { version: codebook, file: books.find((b) => b.version === codebook)?.file ?? null, when_calculated: codebookThen },
          ...(plan ? { plan: { state: plan.code, number: plan.plan, differences: plan.differences } } : {}),
          ...(instead.length > 0 ? { research_plan_names: instead } : {}),
          data_file: { sha256: result.fileSha256, reading: made?.work.reading ?? null, letters: made?.work.encoding ?? null },
        }),
    calculated: { at: result.ranAt, thesis_studio: result.appVersion, r: result.rVersion, rules: result.joined ? rulesOf(result) : (result.engine ?? null) },
    code: ran ? { file: "code.R", numbers: ran.numbers, same: ran.same, checked_with_r: ran.result.rVersion, only_r: ran.readable, seeds, data_sha256: ran.pack?.dataSha256 ?? null } : { file: null, why: "why" in code ? t.why[code.why] : null },
  });
}

/** What a change says of single answers is not told unless the column holds none of people's own words. */
function changesOf({ chapter, answers, locale }: PackAsk, { clear }: Known): PackedChange[] {
  const hidden = evidencePackText[locale].page.hidden;
  const said = (column: string, text: string) => (answers || clear.has(column) ? text : hidden);
  return (chapter?.changes ?? []).filter((c) => c.seen && isTold(c)).map((c) => ({
    day: c.at.slice(0, 10),
    people: c.people,
    sentences: changeInWords(
      {
        ...c,
        out: c.out.map((o) => (o.side ? o : { ...o, text: said(o.column, o.text) })),
        joined: c.joined.map((j) => ({ ...j, texts: j.texts.map((x) => said(j.column, x)), to: said(j.column, j.to) })),
      },
      chapter!.feminine,
      locale,
    ),
  }));
}

function decisionIn({ h, decision }: ChapterEntry, feminine: boolean, locale: Locale): string {
  const p = evidencePackText[locale].page;
  if (h.kind === "question") return p.asked;
  return decision.kind === "undecided" ? p.undecided : documentText(locale, feminine).short(decision);
}

function hypothesesOf({ items, chapter, locale }: PackAsk, results: PackedResult[], words: string[]): PackFacts["hypotheses"] {
  if (!chapter) return [];
  const after = (chapter.changes ?? []).filter((c) => c.seen);
  const later = new Set(after.flatMap((c) => c.added));
  const other = new Set(after.flatMap((c) => c.replaced.flatMap((r) => (r.results.length > 0 ? [r.hypothesis] : []))));
  const d = documentText(locale, chapter.feminine);
  const tells = (text: string) => words.some((w) => w.length > 2 && text.includes(w));
  return entriesOf(chapter, items, locale).map((entry) => ({
    name: entry.name,
    text: entry.h.text,
    decision: decisionIn(entry, chapter.feminine, locale),
    note: later.has(entry.h.id) ? d.addedLater(entry.h.kind === "question" ? "question" : "hypothesis") : other.has(entry.h.id) ? d.otherAnalysis : "",
    found: entry.linked.flatMap(({ item, chosen }) => {
      const n = results.find((r) => r.item.id === item.id)?.n;
      if (!n) return [];
      const found = chosen.filter((f) => !tells(f.label)).map((f) => ({ n, about: f.label, numbers: [f.stat, f.size, ...(f.interval?.split("، ") ?? [])].filter((x): x is string => !!x) }));
      return found.length > 0 ? found : [{ n, about: "", numbers: [] }];
    }),
  }));
}

/** What the pack does without, in words. */
function leftOut(ask: PackAsk, single: string[], columns: string[]): string[] {
  const p = evidencePackText[ask.locale].page;
  const list = (names: string[]) => [...new Set(names)].join(ask.locale === "ar" ? "، " : ", ");
  const [scripts, spss] = (["script", "spss"] as const).map((kind) => ask.items.filter((i) => i.kind === kind).length);
  const analyses = analysesIn(ask.items);
  const earlier = analyses.reduce((n, i) => n + (i.earlier?.length ?? 0), 0);
  const drafts = analyses.filter((i) => i.aiDraft);
  const writers = [...new Set(drafts.flatMap((i) => (i.draftBy ? [sayWriter(i.draftBy, ask.locale)] : [])))].join(ask.locale === "ar" ? "؛ " : "; ");
  return [
    ...(ask.answers ? [] : [p.leftAnswers]),
    ...(single.length > 0 ? [p.leftPeople(list(single))] : []),
    ...(columns.length > 0 ? [p.leftWritten(list(columns))] : []),
    p.leftNames,
    p.leftWords,
    ...(drafts.length ? [p.leftDrafts(drafts.length, writers)] : []),
    ...(scripts ? [p.leftScripts(scripts)] : []),
    ...(spss ? [p.leftSpss(spss)] : []),
    ...(earlier ? [p.leftEarlier(earlier)] : []),
    ...(ask.answers ? [] : [p.small, p.rows]),
  ];
}

/** The files of the pack. The app adds the script that runs all the others and the list of checksums. */
export function packFiles(ask: PackAsk): PackFile[] {
  const { answers, locale, codes } = ask;
  const analyses = analysesIn(ask.items);
  const known = knownColumns(analyses, codes);
  const own = analyses.map((item) => {
    const found = answers ? [] : behind(item, analyses).map((i) => wordsOf(i, known));
    return { columns: found.flatMap((f) => f.columns), words: found.flatMap((f) => f.words) };
  });
  // The looks that number their tables or round more are for the thesis; here every number is told as the app shows it.
  const reports = reportsOf(answers ? analyses : analyses.map((i) => ({ ...i, result: privately(i.result, evidencePackText[locale].page.hidden) })), locale, DEFAULT_LOOK, 0, true, true);
  const single = answers ? [] : reports.flatMap((r) => tablesOf(r).filter(tellsOne).map((t) => t.title));

  const clear = answers ? null : known.clear;
  const folder = (i: number) => String(i + 1).padStart(2, "0");
  const folderOf = (item: AnalysisItem) => folder(analyses.indexOf(item));
  const named = ask.chapter?.named ?? [];
  const tested = new Set(ask.chapter?.hypotheses.flatMap((h) => h.results.map((r) => r.itemId)));
  const results = analyses.map((item, i): PackedResult & { book: Codebook | null } => {
    const report = answers ? reports[i] : without(reports[i], own[i].words);
    const code = codes.get(item.id) ?? { why: "failed" };
    const book = bookOf(item, code);
    const codebookThen = item.made?.work.codebook ?? null;
    return { book, instead: tested.has(item.id) ? insteadOf(named, item, locale) : [], codebook: book?.version ?? codebookThen, codebookThen, n: folder(i), title: report.title, item, report, people: peopleOf(item.result, locale), cautions: report.cautions ?? [], code, seeds: "code" in code ? seedsIn(code.code.code) : [], plan: ask.plans ? packedStanding(ask.plans, item, clear, evidencePackText[locale].page.hidden, locale) : null };
  });
  const locked = ask.plans ? packedPlans(ask.plans, analyses, folderOf, clear, locale) : { packed: [], files: [], unread: 0, lost: 0 };
  const { books, files: bookFiles } = codebooksOf(results, ask, known);
  const facts: PackFacts = {
    answers,
    results,
    hypotheses: hypothesesOf(ask, results, own.flatMap((o) => o.words)),
    changes: changesOf(ask, known),
    codebooks: books,
    methods: ask.chapter && ask.chapter.hypotheses.length > 0 ? packedMethods(named, analyses, folderOf, locale) : null,
    assistant: packedAssistant(ask.plans?.plans ?? [], ask.plans?.same ?? new Set(), ask.plans?.old ?? false, analyses, folderOf, locale),
    plans: { list: locked.packed, old: ask.plans?.old ?? false, unread: locked.unread, lost: locked.lost },
    left: leftOut(ask, single, [...own.flatMap((o) => o.columns), ...(answers ? [] : known.written)]),
  };
  return [
    { name: "README.html", text: packPage(facts, locale) },
    { name: "study.json", text: json({ format: "thesis-studio-evidence", v: 1, language: locale, answers, hypotheses: facts.hypotheses, plans: facts.plans.list, changes: facts.changes, codebooks: facts.codebooks, research_plan_methods: facts.methods, assistant: facts.assistant, left_out: facts.left }).replace(SIGNS, "") },
    {
      name: "results.csv",
      text: csv([
        ["result", "numbers", "sha256", "analysis", "title", "people", "codebook", "plan"],
        ...results.map(({ n, code, item, title, plan, codebook }) => [n, "code" in code ? code.code.numbers : 0, "code" in code ? code.code.pack?.dataSha256 : "", item.result.analysis, title, item.result.joined ? "" : item.result.rowsUsed, codebook, plan?.code]),
      ]),
    },
    ...locked.files,
    ...bookFiles,
    ...results.flatMap((r) => {
      const files: PackFile[] = [
        { name: "tables.csv", text: tablesFile(r.report) },
        { name: "settings.json", text: settingsFile(r, results, ask, known, books) },
      ];
      if ("code" in r.code) {
        files.push({ name: "code.R", text: r.code.code.code });
        if (answers && r.code.code.pack?.data) files.push({ name: "data.csv", text: r.code.code.pack.data });
      }
      return files.map((f) => ({ ...f, name: `results/${r.n}/${f.name}` }));
    }),
  ];
}
