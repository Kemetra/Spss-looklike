import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { getLook, type Look } from "../look";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { equationsIn, isNumber, type Equation, type Statistic } from "./equations";
import { placesOf, statisticIn, type Place } from "./numberPlaces";
import type { NumberFit } from "./numbersInText";
import type { AnalysisItem } from "./outputs";
import { hasImpossibleSolution, impossiblePart, isImpossiblePart } from "./semReport";
import { withheldBy, withheldFrom, type Reason, type Withheld } from "./studyDesign";
import { spelled } from "./thesisSentences";
import { sameNumbers } from "./repeat";
import { rulesOf } from "./engineRules";
import { LEAVES_OPEN, byOpenRules, isUnsettled } from "./unsettled";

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
  why?: Reason[];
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

/**
 * Why the number at a place is no evidence: every reason, and none when nothing speaks against it. No sentence is compared
 * with the measures of fit, so the parts of a model that `impossiblePart` knows have no place here.
 */
export function whyWithheld(p: Place): Reason[] {
  const { result } = p.item;
  if (DESCRIBES.has(p.statistic)) return [];
  // An equation of a longer model does not have to hold the outcome of the whole.
  const own = p.cell?.table === "model_fit" ? p.names[0] : [...p.names.flat(), ...p.implied];
  const names = [...new Set([...own, ...besides(p)])];
  const why: Reason[] = [...(withheldFrom(result)({ key: keyOf(p), names }) ? ["rows" as const] : []), ...(hasImpossibleSolution(result) ? ["impossible" as const] : [])];
  return why.length === 0 && isUnsettled(result, { key: keyOf(p), names }) ? ["unsettled"] : why;
}
const isNoEvidence = (places: Place[]) => places.length > 0 && places.every((p) => whyWithheld(p).length > 0);

/** What a result is worth: nothing in it is evidence, or not all of it. "unsettled_part": some of its relationships are not settled. */
export type Doubt = Withheld | "part" | "unsettled_part";
/** Whether a doubt is about some of the result only, so that no one reason stands for the whole of it. */
export const isInPart = (doubt: Doubt): doubt is "part" | "unsettled_part" => doubt === "part" || doubt === "unsettled_part";
/** Whether a part of it rests on columns that say the same about everybody in a place. */
const restsOnPlaces = (result: DataAnalysisResult) => withheldFrom(result)({ key: "model", names: [] });
/** Whether two results say the same: every number, and what each of them is worth as evidence. The rules for that can be newer than the numbers. */
export const sameAnswer = (a: DataAnalysisResult, b: DataAnalysisResult): boolean => {
  const worth = (r: DataAnalysisResult) => JSON.stringify(findingsOf(r, "en").map((f) => f.withheld ?? ""));
  return sameNumbers(a, b) && worth(a) === worth(b);
};
/** The same numbers by newer rules of the app: neither the data nor a decision of the person changed them. */
export const onlyNewerRules = (before: DataAnalysisResult, after: DataAnalysisResult): boolean => sameNumbers(before, after) && rulesOf(before) < rulesOf(after);
/** How much of what a result found is not settled. */
export const leftOpenIn = (result: DataAnalysisResult): "" | "unsettled" | "unsettled_part" => {
  if (!byOpenRules(result)) return "";
  const found = findingsOf(result, "en");
  const open = found.filter((f) => f.withheld === "unsettled").length;
  return open === 0 ? "" : open === found.length ? "unsettled" : "unsettled_part";
};
/** Whether a whole result, or a part of it, is no evidence. An evidence pack says it of each result. */
export const evidenceIn = (result: DataAnalysisResult): "" | Doubt =>
  withheldBy(withheldFrom(result)({ key: "", names: [] }), hasImpossibleSolution(result)) ?? (restsOnPlaces(result) || impossiblePart(result) ? "part" : leftOpenIn(result));

/** Whether a number of a table belongs to a relationship that is not settled, and to no other line of the table that is evidence. */
function isLeftOpenAt(result: DataAnalysisResult, table: string, column: string, value: number): boolean {
  if (!byOpenRules(result) || !result.notes.some((n) => LEAVES_OPEN.includes(n.code))) return false;
  const here = placesOf({ result } as AnalysisItem, result).filter((p) => p.cell?.table === table && p.cell.column === column && p.value === value);
  return here.length > 0 && here.every((p) => whyWithheld(p).includes("unsettled"));
}

/** The same for one number of a table, as it is saved, with everything that speaks against it. An average or a count describes the answers whatever the result is worth. */
export const doubtOf = (result: DataAnalysisResult, table: string, column: string, value: number): (Doubt | "impossible_part")[] => {
  const statistic = statisticIn(table, "", column);
  if (COUNTS.has(column) || (statistic && DESCRIBES.has(statistic))) return [];
  const whole = withheldBy(withheldFrom(result)({ key: "", names: [] }), hasImpossibleSolution(result));
  if (whole === "both") return [whole];
  // Rows that hang together weaken every number, those of a part included.
  const some: (Doubt | "impossible_part")[] = whole ? [whole] : [];
  if (whole !== "rows" && restsOnPlaces(result)) some.push("part");
  // Only a number that no sound row of the table has too, such as the same degrees of freedom at another step.
  const [apart, sound] = impossiblePart(result) ? [true, false].map((is) => result.tables.flatMap((t) => (t.id === table ? t.rows.filter((r) => isImpossiblePart(result, table, r.label.key) === is).flatMap((r) => r.cells) : []))) : [[], []];
  if (apart.includes(value) && !sound.includes(value)) some.push("impossible_part");
  return some.length === 0 && isLeftOpenAt(result, table, column, value) ? ["unsettled_part"] : some;
};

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
  "\\bno evidence, because the (?:result|test|model|solution|rows|answers|people)",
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
/** Nobody has to say "not settled" in these words: the reason itself is enough. */
const UNSETTLED = [
  `\\b(?:${RESULT}|relationships?|hypothes[ie]s|questions?|effects?|links?) (?:\\p{L}+ )?(?:is|are|was|were|remains?|stays?) (?:not settled|unsettled|left open|inconclusive)`,
  "\\b(?:one|a single) (?:person|participant|respondent|case|observation) (?:alone )?(?:decides?|decided|determines?|determined|drives?|drove|holds?|accounts? for)",
  "\\b(?:rests?|rested|depends?|depended|relies|relied|hinges?|hinged) (?:up)?on (?:only )?(?:one|a single) (?:person|participant|respondent|case|observation)",
  "\\b(?:shares?|shared|have|has) (?:some of )?the same (?:items|answers|questions)",
  "\\b(?:is|are|was|were) (?:a )?part of the (?:total|scale|score)",
  "\\b(?:may be|be|is|was|just|merely|only) (?:only |just |merely )?a curve",
  "\\b(?:ceiling|floor) effects?|\\bends? of the scale",
  "\\bitem overlap|\\boverlapping items|\\bpart-whole",
  "(?:لم (?:ت|ي)حسم|غير محسوم)",
  "(?:مجرد|سببه) انحناء|طرف المقياس",
  "(?:يحسم|تحسم|حسم|يعتمد|تعتمد|اعتمد|يقوم|تقوم)\\p{L}* [^.،]{0,30}(?:شخص|مشارك|مبحوث|حاله) واحده? ",
  "(?:الاجابات|الفقرات|الاسئله|العبارات) (?:نفسها|ذاتها) (?:داخله|موجوده|مشتركه|تدخل)",
  "جزءا? من (?:ال)?(?:درجه|محور|مقياس|مجموع) ",
];
const SAYS_SO = { impossible: [...NO_USE, ...IMPOSSIBLE], rows: [...NO_USE, ...TOGETHER], unsettled: [...NO_USE, ...UNSETTLED] };
const WORDS = Object.fromEntries(Object.entries(SAYS_SO).map(([why, some]) => [why, new RegExp(some.join("|"), "gu")])) as Record<Reason, RegExp>;
/** "No negative variances were found" says that there is none. */
const DENIAL = /(?<!\p{L})(?:no|not|never|without|none|neither|nor|و?لا|و?لم|و?لن|و?ليست?|دون|بدون|عدم|غير)(?!\p{L})/u;
/** "It was checked whether they were not independent" leaves it open. */
const ASKED = /\b(?:whether|if)\b|(?<!\p{L})(?:هل|ما اذا)(?!\p{L})/u;
const AFTER = /^[^.;,،؛]{0,20} (?:did not (?:occur|appear)|(?:was|were) not (?:found|violated))/u;

export function saysSo(why: Reason, read: string): boolean {
  for (const m of read.matchAll(WORDS[why])) {
    // Of the same part of the sentence.
    const before = read.slice(Math.max(0, m.index - 80), m.index).split(/[.;:,،؛()]|(?<!\p{L})(?:but|because|since|so|لكن|لان|لانها|حيث|بسبب)(?!\p{L})| and (?=(?:the|a|an|its|it|they|these|this|gave|led|is|are|was|were|had|produced|showed|one|no) )| و(?=ال|ظهر|كان|فيه)/u).at(-1)!;
    if (!DENIAL.test(before) && !ASKED.test(before) && !AFTER.test(read.slice(m.index + m[0].length, m.index + m[0].length + 60))) return true;
  }
  return false;
}

/** A number that is no evidence, by one result that has it: every reason, and those of them that the thesis does not say. */
export type WithheldNumber = { text: string; item: AnalysisItem; why: Reason[]; left: Reason[] };

/**
 * The numbers of a sentence that are no evidence. A number that a sound result has as well is evidence. When several results
 * have a number, the thesis can mean any of them: one of which it says every reason is enough. Otherwise the result that has
 * the most of these numbers is meant.
 */
export function withheldIn({ numbers }: NumberFit, isSaid: (why: Reason) => boolean): WithheldNumber[] {
  const against = numbers.filter(({ places }) => isNoEvidence(places));
  const shared = (item: AnalysisItem) => against.filter(({ places }) => places.some((p) => p.item === item)).length;
  return against.map(({ text, places }) => {
    const ways = places
      .map((p) => ({ text, item: p.item, why: whyWithheld(p) }))
      .map((way) => ({ ...way, left: way.why.filter((why) => !isSaid(why)) }))
      .sort((a, b) => shared(b.item) - shared(a.item) || a.left.length - b.left.length);
    return ways.find((way) => way.left.length === 0) ?? ways[0];
  });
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
    const why = isNoEvidence(own) ? [...new Set(own.flatMap(whyWithheld))] : null;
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
