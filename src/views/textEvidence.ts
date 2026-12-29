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

/** The finding that a line of a table belongs to, by the key that `withheldFrom` knows it by. */
function keyOf({ cell, row, names, item }: Place): string {
  if (!cell) return row.replace(/^finding\|/, "");
  const step = /^block_(?:steps|models)$/.test(cell.table) ? /^step(\d+)$/.exec(cell.row)?.[1] : undefined;
  if (step) return `step:${step}`;
  // Changes in the same people compare nobody with another place.
  if (cell.table === "mixed_changes") return `change:${cell.row}`;
  // With one equation in the result, its fit is that of all factors together.
  const isWhole = names[0].length === 0 || (cell.table === "model_fit" && item.result.tables.find((t) => t.id === "model_fit")?.rows.length === 1);
  return isWhole ? "model" : cell.row;
}

/** The other columns that a line of a table rests on. */
function besides(p: Place): string[] {
  const { cell, names, around } = p;
  if (names[0].length === 0 || cell?.table === "model_fit" || cell?.table.endsWith("_r2") || cell?.table === "joint_explained") return around;
  if (!cell || !/_total_indirect$/.test(cell.table)) return [];
  // All ways from the first axis to the last, each with the axes between them.
  const ends = cell.row.split("|");
  const routes = p.item.result.tables.find((t) => t.id === cell.table.replace("_total", ""))?.rows ?? [];
  return routes.flatMap(({ label }) => (label.key.startsWith(`${ends[0]}|`) && label.key.endsWith(`|${ends[1]}`) ? label.names : []));
}

/** Why the number at a place is no evidence; null when nothing speaks against it. */
export function whyWithheld(p: Place): "rows" | "impossible" | null {
  const { result } = p.item;
  if (DESCRIBES.has(p.statistic)) return null;
  const names = [...new Set([...p.names.flat(), ...p.implied, ...besides(p)])];
  if (withheldFrom(result)({ key: keyOf(p), names })) return "rows";
  return hasImpossibleSolution(result) ? "impossible" : null;
}

/**
 * The thesis says it itself, in this sentence or elsewhere under the same heading. In the spelling of `Said.read`. Only
 * words about the result, its solution or its rows count: "there was no evidence of a difference", "the assumption of
 * independence was met" and "commitment did not depend on trust" are ordinary sentences.
 */
const RESULT = "(?:results?|numbers?|estimates?|coefficients?|models?|solutions?|findings?|tests?|p-?values?|they|these|it)";
const RESULT_AR = "(?:هذه |هذا |تلك |ب)?(?:ال)?(?:نتيجه|نتائج|ارقام|رقم|نموذج|قيم|معاملات|تقديرات|اختبار)";
const NO_USE = [
  "\\bno evidence, because the (?:test|model|solution|rows|answers|people)",
  "(?<!\\bthere )\\b(?:is|are|was|were|as|gives?|gave|provides?|provided) no evidence(?! (?:of|that|on|about|in)\\b)",
  `\\b${RESULT} (?:cannot|can not|could not|should not|must not|can['’]t|shouldn['’]t) be (?:interpreted|trusted|relied (?:up)?on|taken as evidence|used as evidence)`,
  `\\bdo not rely on (?:this|these|the) ${RESULT}`,
  "ليست? دليلا?(?! علي)(?!\\p{L})",
  `لا (?:يمكن|يجوز|يصح|ينبغي) (?:تفسير|الاعتماد علي|الاستناد الي) ${RESULT_AR}`,
  `لا (?:ي|ت|ن)عتمد علي ${RESULT_AR}`,
];
const IMPOSSIBLE = [
  "\\b(?:impossible|inadmissible|improper|not admissible|non-?admissible) (?!to\\b)(?:\\p{L}+ )?(?:solutions?|estimates?|values?)",
  "\\b(?:solution|estimates?|model|matrix) (?:was|is|were|are) (?:impossible|inadmissible|improper|not admissible|not positive definite)(?! to\\b)",
  "\\bheywood",
  "\\bnegative (?:error |residual )?variances?",
  "\\bvariances? (?:of [^.]{1,40} )?(?:was|is|were|are|came out|became) negative",
  "حل(?:ول)? (?:\\p{L}+ )?(?:مستحيل|غير مقبول|غير ممكن)",
  "هيوود",
  "تباين(?:ات)?(?: \\p{L}+){0,2} (?:ال)?سالب",
];
const TOGETHER = [
  "\\b(?:is|are|was|were|be|aren['’]t|weren['’]t|isn['’]t|wasn['’]t)(?: not)? (?:statistically |fully |mutually )?(?:non-?independent|not independent)(?! (?:variable|predictor|of (?!each other|one another)))",
  "\\b(?:are|were|is|was|be) not (?:statistically |fully |mutually )?independent(?! (?:variable|predictor|of (?!each other|one another)))",
  "\\bnon-?independen(?:t|ce) (?:of |in )?(?:the )?(?:observations|rows|answers|cases|responses|data)",
  "(?<!in)(?<!\\p{L})dependen(?:ce|cy) (?:of|between|among) (?:the )?(?:observations|rows|answers|cases|responses|people|partners|members)",
  "(?<!\\p{L})dependent (?:observations|rows|answers|cases|responses|data)",
  "\\bindependence (?:of \\p{L}+ )?(?:was|is|were) (?:violated|not met|broken)",
  "\\b(?:answers|responses|rows|people|observations|partners|members)\\b[^.]{0,50} (?:are|were) (?:related|correlated|alike)(?! to\\b)(?! with (?!each other|one another))",
  "عدم استقلال(?:يه)? (?!(?:ال)?متغير)",
  "(?:صفوف|اجابات|مشاهدات|بيانات|استجابات|قياسات|حالات|افراد)[^.،]{0,40} (?:(?:ال)?غير (?:ال)?مستقل|ليست (?:ب)?مستقل|ليسوا مستقل|مترابط|متشابه|مرتبطه ببعض)",
];
const SAYS_SO = { impossible: new RegExp([...NO_USE, ...IMPOSSIBLE].join("|"), "u"), rows: new RegExp([...NO_USE, ...TOGETHER].join("|"), "u") };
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

/**
 * The cells of a result that can be what one of its sentences says. The sentence has more numbers than this one, such as
 * "B = 0.66, t = 5.95, p < .001", and the line that holds the most of them is meant: many lines have a p below .001.
 */
function cellsBehind(p: Place): Raw[] {
  const whole = p.names[0].length === 0;
  const own = new Set([...p.names.flat(), ...p.implied]);
  const told = equationsIn(spelled(p.shown));
  const said = told.find((e) => e.statistic === p.statistic);
  // The number of a sentence is a rounded one.
  const isSame = (value: number) => (said ? isNumber(said, value) : value.toFixed((String(p.value).split(".")[1] ?? "").length) === String(p.value));
  const lines = p.item.result.tables.flatMap((t) =>
    t.rows.flatMap((row) => {
      const names = [...row.label.names, ...(t.subject?.names ?? [])];
      const isNamed = names.length > 0;
      if (row.label.key.endsWith("constant") || (whole && isNamed)) return [];
      if (isNamed && (!names.every((n) => own.has(n)) || !p.names.some((way) => way.every((n) => names.includes(n) || n === p.item.result.group)))) return [];
      const numbers = t.columns.flatMap((c, i) => {
        const [value, statistic] = [row.cells[i], statisticIn(t.id, row.label.key, c.key)];
        return typeof value === "number" && statistic ? [{ value, statistic, column: c.key }] : [];
      });
      const cells = numbers.filter((n) => n.statistic === p.statistic && isSame(n.value)).map((n): Raw => ({ table: t.id, subject: t.subject?.key ?? "", row: row.label.key, column: n.column }));
      const score = told.filter((e) => numbers.some((n) => n.statistic === e.statistic && isNumber(e, n.value))).length;
      return cells.length > 0 ? [{ cells, score, isNamed }] : [];
    }),
  );
  const most = Math.max(...lines.map((l) => l.score));
  const best = lines.filter((l) => l.score === most);
  // A line without a name is that of the whole test, and says less than one with the names of the sentence.
  const named = best.filter((l) => l.isNamed);
  return (named.length > 0 ? named : best).flatMap((l) => l.cells);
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
