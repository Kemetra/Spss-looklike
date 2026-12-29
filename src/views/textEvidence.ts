import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { getLook, type Look } from "../look";
import { buildReport } from "./analysisReport";
import { equationsIn, isNumber, type Equation, type Statistic } from "./equations";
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
  /** The number stands there too, and is no evidence there. Another result that has it is sound. */
  why?: "rows" | "impossible";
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

/** They count the answers. */
const COUNTS = new Set(["n", "count", "percent", "valid_percent", "cum_percent", "median", "min", "max", "df", "df1", "df2"]);

/** With one equation in the result, its line in "model_fit" has the name of the outcome and is about all factors together. */
const isWholeFit = (result: DataAnalysisResult, table: string) => table === "model_fit" && result.tables.find((t) => t.id === "model_fit")?.rows.length === 1;

/** The finding that a line of a table belongs to, by the key that `withheldFrom` knows it by. */
function keyOf({ cell, row, names, item }: Place): string {
  if (!cell) return row.replace(/^finding\|/, "");
  const step = /^block_(?:steps|models)$/.test(cell.table) ? /^step(\d+)$/.exec(cell.row)?.[1] : undefined;
  if (step) return `step:${step}`;
  // Changes in the same people compare nobody with another place.
  if (cell.table === "mixed_changes") return `change:${cell.row}`;
  return names[0].length === 0 || isWholeFit(item.result, cell.table) ? "model" : cell.row;
}

/** The other columns that a line of a table rests on. */
function besides({ cell, names, around, item: { result } }: Place): string[] {
  if (names[0].length === 0) return around;
  if (!cell) return [];
  const namesIn = (table: string, fits: (key: string, subject?: string) => boolean) =>
    result.tables.flatMap((t) => (t.id === table ? t.rows.filter((r) => fits(r.label.key, t.subject?.key)).flatMap((r) => r.label.names) : []));
  // The fit of one equation rests on what stands in that equation, and not on the rest of the model.
  if (cell.table === "model_fit") return [...namesIn("coefficients", (_, subject) => subject === cell.row), ...(result.model?.moderator && namesIn("interaction", (key) => key.endsWith(`|${cell.row}`)).length > 0 ? [result.model.moderator] : [])];
  if (cell.table.endsWith("_r2")) return namesIn(cell.table.replace("_r2", "_paths"), (key) => key.endsWith(`|${cell.row}`));
  if (cell.table === "joint_explained") return namesIn("joint_paths", (key) => key.endsWith(`|${cell.row}`));
  if (!cell.table.endsWith("_total_indirect")) return [];
  // All ways from the first axis to the last, each with the axes between them.
  const [from, to] = cell.row.split("|");
  return namesIn(cell.table.replace("_total", ""), (key) => key.startsWith(`${from}|`) && key.endsWith(`|${to}`));
}

/** Why the number at a place is no evidence; null when nothing speaks against it. */
export function whyWithheld(p: Place): "rows" | "impossible" | null {
  const { result } = p.item;
  if (DESCRIBES.has(p.statistic)) return null;
  // An equation of a longer model does not have to hold the outcome of the whole.
  const own = p.cell?.table === "model_fit" ? p.names[0] : [...p.names.flat(), ...p.implied];
  const names = [...new Set([...own, ...besides(p)])];
  if (withheldFrom(result)({ key: keyOf(p), names })) return "rows";
  return hasImpossibleSolution(result) ? "impossible" : null;
}

/** The same for a number in a table of the thesis: `row` and `column` are keys of the saved table. */
export function whyCellWithheld(result: DataAnalysisResult, table: string, row: string, column: string): "rows" | "impossible" | null {
  const statistic = statisticIn(table, row, column);
  if (COUNTS.has(column) || (statistic && DESCRIBES.has(statistic))) return null;
  const at = result.tables.find((t) => t.id === table && t.rows.some((r) => r.label.key === row));
  const names = [...(at?.rows.find((r) => r.label.key === row)?.label.names ?? []), ...(at?.subject?.names ?? [])];
  if (withheldFrom(result)({ key: row, names })) return "rows";
  return hasImpossibleSolution(result) ? "impossible" : null;
}

/** Whether a whole result, or a part of it, is no evidence. An evidence pack says it of each result. */
export const evidenceIn = (result: DataAnalysisResult): "" | "impossible" | "rows" | "part" =>
  withheldFrom(result)({ key: "", names: [] }) ? "rows" : hasImpossibleSolution(result) ? "impossible" : withheldFrom(result)({ key: "model", names: [] }) ? "part" : "";

/**
 * The thesis says it itself, in this sentence or elsewhere under the same heading. In the spelling of `Said.read`. Only
 * words about the result, its solution or its rows count: "there was no evidence of a difference", "the assumption of
 * independence was met" and "commitment did not depend on trust" are ordinary sentences.
 */
const RESULT = "(?:results?|numbers?|estimates?|coefficients?|models?|solutions?|findings?|tests?|p-?values?|they|these|this|it)";
const RESULT_AR = "(?:ب|في )?(?:نتائج |نتيجه )?(?:(?:هذه|هذا|تلك) (?:ال)?|ال)(?:نتيجه|نتائج|ارقام|رقم|نموذج|قيمه|قيم|معاملات|تقديرات|اختبار)";
/** "No evidence of a link" and "no evidence for the hypothesis" are findings. */
const OF_NOTHING = "(?! (?:of|that|on|about|in|against|for(?! or against))(?!\\p{L}))";
const ROWS = "(?:observations|rows|answers|cases|responses|data)";
const ROWS_AR = "(?:صفوف|اجابات|مشاهدات|بيانات|استجابات|قياسات|حالات|افراد|ازواج)";
/** Up to 40 letters without a denial. */
const NEAR_AR = "(?:(?!(?<!\\p{L})(?:غير|لا|ليست?|ليسوا)(?!\\p{L}))[^.،]){0,40}";
const BELONG = "(?=[^.;]{0,80}\\b(?:couples?|spouses?|famil(?:y|ies)|partners?|pairs?|household|twins?|same|one) ?)";
const NO_USE = [
  "\\bno evidence, because the (?:test|model|solution|rows|answers|people)",
  `(?<!\\bthere )\\b(?:is|are|was|were|as|gives?|gave|provides?|provided) no evidence${OF_NOTHING}`,
  `\\b${RESULT} (?:is|are) not evidence${OF_NOTHING}`,
  `\\b${RESULT} (?:cannot|can not|could not|should not|must not|can['’]t|shouldn['’]t) be (?:interpreted|trusted|relied (?:up)?on|taken as evidence|used as evidence)`,
  `\\bdo not rely on (?:this|these|the) ${RESULT}`,
  "(?:ليست?|لا (?:ت|ي)عد|لا (?:ت|ي)صلح) دليلا?(?! (?:كافي\\p{L}* )?علي)(?!\\p{L})",
  `لا (?:يمكن|يجوز|يصح|ينبغي) (?:تفسير|الاعتماد علي|الاستناد الي|الوثوق|الثقه) ${RESULT_AR}`,
  `لا (?:يعتد|يوثق) ${RESULT_AR}`,
  `لا (?:ي|ت|ن)عتمد علي ${RESULT_AR}`,
];
const NOT_ALLOWED = "(?:impossible|inadmissible|improper|not admissible|non-?admissible)";
const IMPOSSIBLE = [
  `\\b${NOT_ALLOWED} (?!to\\b)(?:\\p{L}+ )?(?:solutions?|estimates?)`,
  `\\b(?:solution|estimates?|model|matrix) (?:was|is|were|are) (?:${NOT_ALLOWED}|not positive definite)(?! to\\b)`,
  "\\bheywood",
  "\\bnegative (?:error |residual )?variances?",
  "\\bvariances? (?:of [^.]{1,40} )?(?:was|is|were|are|came out|became) (?:negative|below zero)",
  "(?<!\\p{L})[وف]?(?:ال)?حل(?:ول)? (?:(?:\\p{L}+ ){0,4}(?:ال)?نموذج )?(?:مستحيل|غير مقبول|غير ممكن)",
  "هيوود",
  "تباين(?:ات)?(?: \\p{L}+){0,2} (?:ال)?سالب(?!ه? الاتجاه)",
];
const NOT_ALONE = "(?:statistically |fully |mutually )?";
const NO_VARIABLE = "(?! (?:variable|predictor|of (?!each other|one another)))";
const TOGETHER = [
  `\\b(?:is|are|was|were|be) (?:${NOT_ALONE}non-?independent|not ${NOT_ALONE}independent)${NO_VARIABLE}`,
  `\\b(?:aren['’]t|weren['’]t|isn['’]t|wasn['’]t) ${NOT_ALONE}independent${NO_VARIABLE}`,
  `\\bnon-?independen(?:t|ce) (?:of |in )?(?:the )?${ROWS}`,
  `(?<!in)(?<!\\p{L})dependen(?:ce|cy) (?:of|between|among) (?:the )?(?:${ROWS}|people|partners|members)`,
  `(?<!\\p{L})dependent ${ROWS}`,
  `\\b${ROWS} (?:are|were) ${NOT_ALONE}dependent(?! (?:variable|on (?!each other|one another)))`,
  `\\bindependen(?:ce|t) (?:of )?(?:\\p{L}+ ){0,2}(?:was|is|were) (?:violated|not met|broken)`,
  "\\bviolat(?:e|es|ed) the (?:\\p{L}+ of )?independence",
  `\\b${BELONG}(?:${ROWS}|people|partners|members|spouses)\\b[^.;]{0,50} (?:are|were) (?:related|correlated|alike)(?! to\\b)(?! with (?!each other|one another))`,
  "عدم استقلال(?:يه)? (?!(?:ال)?متغير)",
  "لم يتحقق (?:شرط |افتراض )?(?:ال)?استقلال",
  "(?:شرط|افتراض) (?:ال)?استقلال(?:يه)?(?: \\p{L}+)? (?:غير متحقق|لم يتحقق)",
  `${ROWS_AR}${NEAR_AR} (?:(?:ال)?غير (?:ال)?مستقل|ليست (?:ب)?مستقل|ليسوا مستقل)`,
  `(?:صفوف|مشاهدات)${NEAR_AR} (?:مترابط|متشابه|مرتبطه ببعض)`,
  `${ROWS_AR}(?=[^.،]{0,80}(?:زوج|ازواج|اسره|اسر |عائل|شريك|طرفي|ببعض|علي بعض))${NEAR_AR} (?:مترابط|متشابه|مرتبطه ببعض|تعتمد علي بعض)`,
];
const SAYS_SO = { impossible: [...NO_USE, ...IMPOSSIBLE], rows: [...NO_USE, ...TOGETHER] };
const WORDS = { impossible: new RegExp(SAYS_SO.impossible.join("|"), "gu"), rows: new RegExp(SAYS_SO.rows.join("|"), "gu") };
/** "No negative variances were found" says that there is none. */
const DENIAL = /(?<!\p{L})(?:no|not|never|without|none|neither|nor|و?لا|و?لم|و?لن|و?ليست?|دون|بدون|عدم|غير)(?!\p{L})/u;
/** "It was checked whether they were not independent" leaves it open. */
const ASKED = /\b(?:whether|if)\b|(?<!\p{L})(?:هل|ما اذا)(?!\p{L})/u;
const AFTER = /^[^.;,،؛]{0,20} (?:did not (?:occur|appear)|(?:was|were) not (?:found|violated))/u;

/** Another model, or one that was given up or repaired, is not the one whose numbers stand here; and "would be a problem" says nothing of it. */
const ELSEWHERE =
  /\b(?:first|previous|initial|earlier|original|alternative|another|other|rejected|competing|preliminary|pilot) (?:\p{L}+ ){0,2}(?:models?|solutions?|analys[ie]s|versions?|stud(?:y|ies))\b|\b(?:dropped|discarded|abandoned|replaced|fixed|constrained|re-?specified|re-?estimated|removed|solved|resolved)\b|(?<!\p{L})[وف]?(?:ال)?(?:نموذج|حل|تحليل|دراسه) (?:ال)?(?:اول|اولي|سابق|سابقه|بديل|مبدئي|اخر|منافس)(?!\p{L})|(?<!\p{L})[وف]?(?:تم )?(?:استبعاد|استبعد|استبعدنا|حذف|حذفنا|تثبيت|ثبتنا|معالجه|عولج|استبدال)/u;
/** "A negative variance would be a problem." What follows a comma only says where it came from: "appeared, which may be due to the small sample". */
const SUPPOSED = /^(?:(?!,|،|\b(?:which|because|and|perhaps)\b|(?<!\p{L})(?:لان|بسبب|مما)(?!\p{L})).)*(?:\b(?:would|might|may|could(?! not)|if|when)\b|(?<!\p{L})[وف]?(?:لو|اذا|قد (?:يكون|تكون|ينتج|تنتج|يظهر|تظهر|يدل|تدل))(?!\p{L}| (?:سببه|بسبب|نتيجه)))/u;
/** The same in another sentence under the heading. */
export const saysSoNearby = (why: "rows" | "impossible", read: string) => !ELSEWHERE.test(read) && !SUPPOSED.test(read) && saysSo(why, read);

export function saysSo(why: "rows" | "impossible", read: string): boolean {
  for (const m of read.matchAll(WORDS[why])) {
    // Of the same part of the sentence.
    const before = read.slice(Math.max(0, m.index - 80), m.index).split(/[.;:,،؛()]|(?<!\p{L})(?:but|because|since|so|لكن|لان|لانها|حيث|بسبب)(?!\p{L})| and (?=(?:the|a|an|its|it|they|these|this|gave|led|is|are|was|were|had|produced|showed|one|no) )| و(?=ال|ظهر|كان|فيه)/u).at(-1)!;
    if (!DENIAL.test(before) && !ASKED.test(before) && !AFTER.test(read.slice(m.index + m[0].length, m.index + m[0].length + 60))) return true;
  }
  return false;
}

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

/** "p < .001" fits many lines at once. */
const isLimit = (e: Equation | undefined): e is Equation => e?.statistic === "p" && (e.bound === "<" || e.value <= 0.001);
const rowOf = (result: DataAnalysisResult, raw: Raw) => {
  const table = result.tables.find((t) => t.id === raw.table && (t.subject?.key ?? "") === raw.subject);
  return { table, row: table?.rows.find((r) => r.label.key === raw.row) };
};
/** The numbers of a sentence that a line of a table holds. */
const heldBy = (result: DataAnalysisResult, raw: Raw, told: Equation[]) => {
  const { table, row } = rowOf(result, raw);
  return told.filter((e) => table?.columns.some((c, i) => statisticIn(raw.table, raw.row, c.key) === e.statistic && typeof row?.cells[i] === "number" && isNumber(e, row.cells[i] as number)));
};

/**
 * The cells that are left for a p that is only a limit. When lines about different things have it, the other numbers of the
 * sentence decide, and without them nothing does.
 */
function meantBy(result: DataAnalysisResult, cells: Raw[], limit: Equation, sentence: Equation[]): Raw[] {
  const aboutOf = (raw: Raw) => {
    const { table, row } = rowOf(result, raw);
    const names = [...(row?.label.names ?? []), ...(table?.subject?.names ?? [])];
    return names.length > 0 ? names : [`#${raw.row}`];
  };
  const others = sentence.filter((e) => e.statistic !== "p");
  const scored = cells.map((raw) => ({ raw, about: aboutOf(raw), score: heldBy(result, raw, others).length }));
  const most = Math.max(0, ...scored.map((x) => x.score));
  const best = scored.filter((x) => x.score === most);
  const kept = best.map((x) => x.raw);
  if (most > 0 || best.length === 0) return kept;
  // "Trust" and "trust with commitment" are about the same thing.
  const widest = best.reduce((a, b) => (b.about.length > a.about.length ? b : a)).about;
  if (!best.every((x) => x.about.every((n) => widest.includes(n)))) return [];
  if (!widest[0].startsWith("#")) return kept;
  // Another line without a name, such as a second test of the same model, can be meant as well.
  const hasLimit = result.tables.some((t) =>
    t.rows.some(
      ({ label, cells: values }) =>
        label.names.length === 0 &&
        !label.key.endsWith("constant") &&
        `#${label.key}` !== widest[0] &&
        t.columns.some((c, i) => statisticIn(t.id, label.key, c.key) === "p" && typeof values[i] === "number" && isNumber(limit, values[i] as number)),
    ),
  );
  return hasLimit ? [] : kept;
}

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
      if (row.label.key.endsWith("constant") || (whole && isNamed && !isWholeFit(p.item.result, t.id))) return [];
      if (isNamed && (!names.every((n) => own.has(n)) || (!whole && !p.names.some((way) => way.every((n) => names.includes(n) || n === p.item.result.group))))) return [];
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
  const { table, row: line } = rowOf(result, raw);
  const value = line?.cells[table!.columns.findIndex((c) => c.key === raw.column)];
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
export function sourcesOf(places: Place[], locale: Locale, number = "", sentence = ""): NumberSource[] {
  const said = equationsIn(spelled(number)).find((e) => e.statistic === places[0]?.statistic);
  const items = [...new Set(places.map((p) => p.item))];
  return items.map((item) => {
    const own = places.filter((p) => p.item === item);
    const raw = own.flatMap((p) => (p.cell ? [p.cell] : []));
    const all = raw.length > 0 ? raw : own.flatMap(cellsBehind);
    const cells: CellNow[] = [];
    for (const r of isLimit(said) ? meantBy(item.result, all, said, equationsIn(sentence)) : all) {
      const cell = shownCell(item.result, r, locale);
      if (cell && !cells.some((c) => sameCell(c, cell))) cells.push(cell);
    }
    const whys = own.map(whyWithheld);
    const why = whys.every((w) => w !== null) ? whys[0] : null;
    return { item, cells: cells.length > MOST ? [] : cells, ...(why && { why }) };
  });
}

export const evidenceOf = (fits: NumberFit[], locale: Locale): SourcedSentence[] => {
  const sentences = new Map<NumberFit["said"], SourcedSentence>();
  for (const { said, numbers } of fits) {
    const entry = sentences.get(said) ?? { heading: said.heading, text: said.text, numbers: [] };
    sentences.set(said, entry);
    entry.numbers.push(...numbers.map(({ text, places }) => ({ text, sources: sourcesOf(places, locale, text, said.read) })));
  }
  return [...sentences.values()];
};
