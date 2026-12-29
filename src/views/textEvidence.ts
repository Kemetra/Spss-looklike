import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { getLook, type Look } from "../look";
import { buildReport } from "./analysisReport";
import { isNumber, equationsIn, type Statistic } from "./equations";
import { statisticIn, type Place } from "./numberPlaces";
import type { NumberFit } from "./numbersInText";
import type { AnalysisItem } from "./outputs";
import { hasImpossibleSolution } from "./semReport";
import { withheldFrom } from "./studyDesign";
import { spelled } from "./thesisSentences";

/**
 * The road back from a sentence of a written thesis: for each number that fits, the table, the row and the column of the
 * saved result that hold it. Every cell that can be meant is named, and where none is sure only the result. Nothing is guessed.
 */

type Locale = "ar" | "en";

/** A cell as the result shows it on its page. `shown`: the number as it stands there. */
export interface CellNow {
  table: string;
  row: string;
  column: string;
  shown: string;
}
export interface NumberSource {
  item: AnalysisItem;
  /** More than one where the result has the same number twice for the same thing. Empty: the app cannot tell which cell is meant. */
  cells: CellNow[];
}
export interface SourcedNumber {
  text: string;
  sources: NumberSource[];
}
export interface SourcedSentence {
  heading: string;
  text: string;
  numbers: SourcedNumber[];
}

/* Numbers that are right and show nothing */

/** Averages and the like describe the answers, whatever a test makes of them. */
const DESCRIBES = new Set<Statistic>(["mean", "sd", "alpha"]);

/** Why the number at a place is no evidence; null when nothing speaks against it. */
export function whyWithheld({ item, statistic, row, names, implied }: Place): "rows" | "impossible" | null {
  if (DESCRIBES.has(statistic)) return null;
  const key = row.replace(/^finding\|/, "");
  if (withheldFrom(item.result)({ key, names: [...new Set([...names.flat(), ...implied])] })) return "rows";
  return hasImpossibleSolution(item.result) ? "impossible" : null;
}

/** The thesis says it itself, in this sentence or elsewhere under the same heading. In the spelling of `Said.read`. */
const SAYS_SO = {
  impossible: /impossible|inadmissible|improper|heywood|negative (?:error )?variances?|no evidence|(?:not|cannot|n't) (?:be )?(?:interpret|trust|rel(?:y|ied))|مستحيل|حل غير مقبول|غير مقبول[هة]? احصائي|هيوود|تباين(?:ات)? (?:خطا )?سالب|ليست? دليل|لا يمكن (?:تفسير|الاعتماد)|لا (?:تفسر|يعتمد|يعتد)/,
  rows: /no evidence|not independent|non-?independen|dependen(?:t|ce) (?:of|between|among|observations|rows|answers|cases)|(?:not|cannot|n't) (?:be )?(?:interpret|trust|rel(?:y|ied))|ليست? دليل|(?:غير|ليست|عدم) (?:مستقل|استقلال)|لا يمكن (?:تفسير|الاعتماد)|لا (?:تفسر|يعتمد|يعتد)/,
};
export const saysSo = (why: "rows" | "impossible", read: string) => SAYS_SO[why].test(read);

/** Why the numbers of a sentence are no evidence. A number that a sound result has as well is one. */
export function withheldFit({ numbers }: NumberFit): { why: "rows" | "impossible"; item: AnalysisItem } | null {
  for (const { places } of numbers) {
    const whys = places.map(whyWithheld);
    if (whys.length > 0 && whys.every((w) => w !== null)) return { why: whys.includes("rows") ? "rows" : "impossible", item: places[0].item };
  }
  return null;
}

/* From a place to a cell */

type Raw = { table: string; subject: string; row: string; column: string };

/** The cells of a result that can be what one of its sentences says. */
function cellsBehind(p: Place): Raw[] {
  const own = new Set([...p.names.flat(), ...p.implied]);
  const said = equationsIn(spelled(p.shown)).find((e) => e.statistic === p.statistic);
  // The number of a sentence is a rounded one.
  const isSame = (value: number) => (said ? isNumber(said, value) : value.toFixed((String(p.value).split(".")[1] ?? "").length) === String(p.value));
  const named = p.names[0].length > 0 ? p.names : [[]];
  return p.item.result.tables.flatMap((t) =>
    t.rows.flatMap((row) => {
      const names = [...row.label.names, ...(t.subject?.names ?? [])];
      // A line without a name is that of the whole test.
      if (!names.every((n) => own.has(n)) || (names.length > 0 && !named.some((way) => way.every((n) => names.includes(n) || n === p.item.result.group)))) return [];
      return t.columns.flatMap((c, i) => {
        const value = row.cells[i];
        return typeof value === "number" && statisticIn(t.id, row.label.key, c.key) === p.statistic && isSame(value) ? [{ table: t.id, subject: t.subject?.key ?? "", row: row.label.key, column: c.key }] : [];
      });
    }),
  );
}

/** The tables of a result as its page shows them. */
const reports = new WeakMap<DataAnalysisResult, { look: Look } & Partial<Record<Locale, AnalysisReport["tables"]>>>();
function tablesOf(result: DataAnalysisResult, locale: Locale) {
  const look = getLook();
  let known = reports.get(result);
  if (known?.look !== look) reports.set(result, (known = { look }));
  if (!known[locale]) {
    const report = buildReport(result, locale);
    known[locale] = [...report.tables, ...(report.more?.tables ?? [])];
  }
  return known[locale];
}

/** The cell on the page of its result; null when the page has no such cell or more than one. */
function shownCell(result: DataAnalysisResult, raw: Raw, locale: Locale): CellNow | null {
  const table = result.tables.find((t) => t.id === raw.table && (t.subject?.key ?? "") === raw.subject);
  const value = table?.rows.find((r) => r.label.key === raw.row)?.cells[table.columns.findIndex((c) => c.key === raw.column)];
  if (typeof value !== "number") return null;
  const all = tablesOf(result, locale).flatMap((t) =>
    t.rows.flatMap((row, r) =>
      (t.of?.columns ?? []).flatMap((column, c) =>
        column === raw.column && t.numbers?.[r]?.[c] === value ? [{ table: t.title, row: row[0], column: t.headers[c + 1] ?? "", shown: row[c + 1] ?? "", about: t.about, isTable: t.of!.id === raw.table, isRow: t.of!.rows[r] === raw.row }] : [],
      ),
    ),
  );
  // The page calls some tables and rows by other keys than R does, as SPSS has them. The number is the whole one, and not the printed one.
  const found = [all.filter((f) => f.isTable && f.isRow), all.filter((f) => f.isRow), all.filter((f) => f.isTable)].find((some) => some.length > 0) ?? [];
  // Several tables of one kind, one for each thing that they are about.
  const mine = found.length > 1 && table?.subject ? found.filter((f) => table.subject!.names.some((n) => f.about?.includes(n))) : found;
  if (mine.length !== 1) return null;
  const { table: title, row, column, shown } = mine[0];
  return { table: title, row, column, shown };
}

/** With more cells than this, the list says nothing. */
const MOST = 3;
const sameCell = (a: CellNow, b: CellNow) => a.table === b.table && a.row === b.row && a.column === b.column;

/** Every result that a number can come from, each with its cell where only one can be meant. */
export function sourcesOf(places: Place[], locale: Locale): NumberSource[] {
  const items = [...new Set(places.map((p) => p.item))];
  return items.map((item) => {
    const own = places.filter((p) => p.item === item);
    const raw = own.flatMap((p) => (p.cell ? [p.cell] : []));
    const cells: CellNow[] = [];
    for (const r of raw.length > 0 ? raw : own.flatMap(cellsBehind)) {
      const cell = shownCell(item.result, r, locale);
      if (cell && !cells.some((c) => sameCell(c, cell))) cells.push(cell);
    }
    return { item, cells: cells.length > MOST ? [] : cells };
  });
}

export const evidenceOf = (fits: NumberFit[], locale: Locale): SourcedSentence[] => {
  const sentences = new Map<NumberFit["said"], SourcedSentence>();
  for (const { said, numbers } of fits) {
    const entry = sentences.get(said) ?? { heading: said.heading, text: said.text, numbers: [] };
    sentences.set(said, entry);
    entry.numbers.push(...numbers.map(({ text, places }) => ({ text, sources: sourcesOf(places, locale) })));
  }
  return [...sentences.values()];
};
