import type { AnalysisReport, DataAnalysisResult, ExcludedPeople, ReportTable, ResultLabel } from "../types/dataAnalysis";
import { PERSON_TABLES } from "./furtherReport";
import { answersOf, partsOf, withoutOneAnswers, type Instead } from "./oneAnswer";
import type { AnalysisItem } from "./outputs";
import { numberOf } from "./repeat";

/** What single people said, inside results: which tables and texts hold it, and the same result without them. */

const labelsOf = (result: DataAnalysisResult): ResultLabel[] =>
  [...result.tables, ...(result.printout ?? [])].flatMap((t) => [...(t.subject ? [t.subject] : []), ...t.columns, ...t.rows.map((r) => r.label)]);

/** The answers that stand in a result as names of rows or columns, such as "V3=2", by the number of their column. */
function answersIn(result: DataAnalysisResult): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  // Its headings are the points of a scale, however long, and no words of people.
  if (result.analysis === "item_table") return found;
  const add = (column: string, name: string | undefined) => {
    const n = numberOf(column);
    if (n && name) found.set(n, (found.get(n) ?? new Set()).add(name));
  };
  for (const label of labelsOf(result)) {
    const answers = answersOf(label);
    if (answers) for (const { column, at } of answers) add(column, label.names[at]);
    else add(/^([VCRU]\d+(?:x\d+)?[abdg]?)=/.exec(label.key)?.[1] ?? "", label.names[0]);
  }
  // Some results name the answers here alone.
  for (const f of result.factors ?? []) for (const g of f.groups) add(f.key, g.text);
  return found;
}

/** Tables where a row tells what one row of the file holds: a person, a period, or a point of a drawing that stands where one person is. The core has the same list for the scripts. */
export const ROW_TABLES = [...PERSON_TABLES, "must_steps", "must_cells", "waiting_curve", "group_dots"];
export const tellsOne = (t: ReportTable) => t.people || t.onePerRow || ROW_TABLES.includes(t.of?.id ?? "");

/** More different answers than a person would choose from. */
const MOST_ANSWERS = 15;

/** The columns whose answers may be shown, and those that hold words that people wrote themselves, by name. */
export interface Known {
  clear: ReadonlySet<string>;
  written: ReadonlySet<string>;
}

/** So many different answers, or nearly one for each person who answered, are words of single people. */
export const isMany = (answers: number, people: number) => answers > MOST_ANSWERS || answers * 2 > people;

/** How many people gave the answers of a column: fewer than the result has, when the question could be left empty. */
function answeredBy(result: DataAnalysisResult, n: string): number {
  const counts = result.tables.flatMap((t) => {
    const at = t.columns.findIndex((c) => c.key === "n");
    const rows = t.rows.filter((r) => numberOf(/^([^=]*)=/.exec(r.label.key)?.[1] ?? "") === n);
    return at >= 0 && rows.length > 0 ? [rows.reduce((sum, r) => sum + (r.cells[at] ?? 0), 0)] : [];
  });
  return Math.min(result.rowsUsed, ...counts);
}

/** The words of single people in a result, and the columns that they come from: by number, and by name where it is known. */
export function wordsOf({ result, made }: Pick<AnalysisItem, "result" | "made">, { clear, written }: Known): { numbers: string[]; columns: string[]; words: string[] } {
  const numbers: string[] = [];
  const columns: string[] = [];
  const words: string[] = [];
  for (const [n, answers] of answersIn(result)) {
    const name = made?.work.columns[Number(n) - 1] ?? result.factors?.find((f) => numberOf(f.key) === n)?.name ?? result.tables.find((t) => t.subject && numberOf(t.subject.key) === n)?.subject?.names[0] ?? "";
    const own = written.has(name) || (!clear.has(name) && isMany(answers.size, answeredBy(result, n)));
    if (!own) continue;
    numbers.push(n);
    if (name) columns.push(name);
    words.push(...answers);
  }
  return { numbers, columns, words };
}

/** Without the tables that tell what single rows of the file hold, and without the tables, the cautions and the drawings that repeat one of `words`. */
export function without(report: AnalysisReport, words: string[]): AnalysisReport {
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

/** The columns of a result whose answers are choices: whoever gave them numbers or an order, or put them on an axis, has said so. By name. */
function choicesIn(made: AnalysisItem["made"]): Set<string> {
  const known = (keys: string[]) => keys.map((key) => made?.work.columns[Number(numberOf(key)) - 1] ?? "");
  const preparation = made?.work.preparation;
  return new Set([...(preparation?.codings ?? []).flatMap((c) => known(c.columns)), ...known((preparation?.orders ?? []).map((o) => o.column)), ...known((preparation?.axes ?? []).flatMap((a) => a.items))].filter(Boolean));
}

/** Here the names are the points of a scale, or the options that people compared. */
const OF_CHOICES = ["item_table", "preferences"];

/** The result for the optional assistant before it is written out: with other words for an answer that one person gave. The columns that `withoutPeople` takes out as a whole stay, so that it finds them; with `whole` their answers get other words here, for sentences that nobody goes through afterwards. `names`: every answer that must not be read, also in what the person called the result. */
export function withoutRareAnswers({ result, made }: Pick<AnalysisItem, "result" | "made">, instead: Instead, whole = false) {
  const clear = choicesIn(made);
  const { numbers, columns, words } = wordsOf({ result, made }, { clear, written: new Set() });
  const isOwn = (column: string) => numbers.includes(numberOf(column) ?? "");
  const leave = (column: string) => OF_CHOICES.includes(result.analysis) || clear.has(column) || (!whole && isOwn(column)) || clear.has(made?.work.columns[Number(numberOf(column)) - 1] ?? "");
  const found = withoutOneAnswers(result, leave, instead, isOwn);
  // An answer whose people were left out of everything: the report says how many they were.
  const out = result.preparation.excluded;
  // In another language the result calls its columns by other names than the file.
  const called = new Set([
    ...columns,
    ...(result.factors ?? []).flatMap((f) => (isOwn(f.key) ? [f.name] : [])),
    ...labelsOf(result).flatMap((l) => (partsOf(l) ?? []).flatMap((p) => (!p.answer && isOwn(p.column) ? [l.names[p.at]] : []))),
  ]);
  const isWritten = (a: ExcludedPeople["answers"][number]) => !a.side && called.has(a.column);
  const isRare = (a: ExcludedPeople["answers"][number]) => isWritten(a) || (a.count === 1 && !a.side && !clear.has(a.column));
  if (!out?.answers.some(isRare)) return { ...found, names: [...found.names, ...words] };
  const answers = out.answers.map((a) => (isRare(a) ? { ...a, text: (isWritten(a) ? instead.own : instead.one)(null) } : a));
  return { ...found, names: [...found.names, ...words, ...out.answers.filter(isRare).map((a) => a.text)], hidden: true, result: { ...found.result, preparation: { ...result.preparation, excluded: { ...out, answers } } } };
}

/**
 * A result for the optional assistant: without what single people said, in tables and in sentences. An answer that is a number is found by
 * its place in a table, because the same digits stand in many others. `hidden`: whether something was taken out.
 */
export function withoutPeople(report: AnalysisReport, { result, made }: Pick<AnalysisItem, "result" | "made">): { report: AnalysisReport; hidden: boolean } {
  const { numbers, words } = wordsOf({ result, made }, { clear: choicesIn(made), written: new Set() });
  const isOwn = (key: string) => {
    const [, column] = /^([VCRU][^=]*)=/.exec(key) ?? [];
    return column !== undefined && numbers.includes(numberOf(column) ?? "");
  };
  const kept = without({ ...report, tables: report.tables.filter((t) => ![...(t.of?.rows ?? []), ...(t.of?.columns ?? [])].some(isOwn)) }, words.filter((w) => /\p{L}/u.test(w)));
  const said = words.filter((w) => /\p{L}/u.test(w) && w.length > 2);
  const plain = (texts: string[]) => texts.filter((text) => !said.some((w) => text.includes(w)));
  const [paragraphs, footnotes] = [plain(report.paragraphs), plain(report.footnotes)];
  return { report: { ...kept, paragraphs, footnotes }, hidden: words.length > 0 };
}
