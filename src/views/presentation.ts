import type { AnalysisKind, AnalysisReport, DataAnalysisResult, ReportFigure, ReportTable } from "../types/dataAnalysis";
import { sayLevelIn } from "./chosenSettings";
import { findingsOf, countRange, pairCounts, peopleOf, SIZES } from "./findings";

/**
 * How one finished result is laid out for reading: its model in one line, the few numbers that carry it, and its tables in parts.
 * Every number is a cell of a table of the report, letter for letter. Nothing is calculated, rounded or left out here:
 * what has no place of its own stands with the rest.
 */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export interface KeyNumber {
  name: string;
  /** The symbol, such as R². */
  term?: string;
  value: string;
  /** "95% CI [0.31, 0.63]", or what belongs beside the number. */
  beside?: string;
}

/** What a line of the model says: the result, and what stands behind it. */
export interface ModelLine {
  outcome: string;
  from: string[];
}

export interface Part {
  id: string;
  title: string;
  cards: { id: string; title: string; term?: string; tables: ReportTable[]; figures: ReportFigure[] }[];
}

interface Wanted {
  table: string;
  column: string;
  /** The key of the row; the first one without it. */
  row?: string;
  name: Pair;
  term?: string;
  /** The symbol by the key of the row, where the kind of number depends on the test. */
  terms?: Record<string, string>;
  /** Columns with the two ends of the interval. */
  range?: [low: string, high: string];
  /** How sure the interval is, in percent, where it is not 95. */
  level?: number;
  /** Other cells of the row, named: `F(3, 116) = 14.358`. */
  beside?: [name: string, column: string, row?: string][];
  /** Another table that takes its place where the report has it. */
  unless?: string;
  /** The same for another row of its own table. */
  unlessRow?: string;
}

const R2: Pair = ["Variance explained", "التباين المفسَّر"];
const FIT: Wanted[] = [
  { table: "sem_fit", column: "value", row: "cfi", name: ["Comparative fit", "المطابقة المقارنة"], term: "CFI" },
  { table: "sem_fit", column: "value", row: "tli", name: ["Tucker-Lewis index", "مؤشر تاكر لويس"], term: "TLI" },
  { table: "sem_fit", column: "value", row: "rmsea", name: ["Misfit per degree of freedom", "خطأ الاقتراب"], term: "RMSEA", range: ["ci_low", "ci_high"], level: 90 },
  // Only for answers taken as an order, where it is the one that is judged.
  { table: "sem_fit", column: "value", row: "usrmr", name: ["Average misfit, unbiased", "متوسط البواقي غير المتحيز"], term: "SRMR", range: ["ci_low", "ci_high"], level: 90 },
  { table: "sem_fit", column: "value", row: "srmr", name: ["Average misfit", "متوسط البواقي"], term: "SRMR", unlessRow: "usrmr" },
];
/** The size of the effect. A report has one of these tables, by the test that it belongs to. */
const D = ["effect_size", "anova_effect_size", "test_effect_size"].map((table): Wanted => ({ table, column: "value", name: ["Size of the effect", "حجم الأثر"], terms: SIZES, range: ["ci_low", "ci_high"] }));

/** The numbers that a reader looks for first, for each kind of result. A number whose cell is missing is left out. */
export const KEYS: Partial<Record<AnalysisKind, Wanted[]>> = {
  regression: [
    { table: "model", column: "r2", name: R2, term: "R²", beside: [["R²adj", "adj_r2"]] },
    // With robust errors, the usual F says something else than the sentences.
    { table: "robust_test", column: "f", row: "regression", name: ["The model as a whole (HC3)", "النموذج كله (HC3)"], term: "F", beside: [["df", "df1"], ["", "df2"], ["p", "p"]] },
    { table: "anova", column: "f", row: "regression", name: ["The model as a whole", "النموذج كله"], term: "F", beside: [["df", "df"], ["", "df", "residual"], ["p", "p"]], unless: "robust_test" },
    { table: "model", column: "see", name: ["Typical miss of the model", "الخطأ المعياري للتقدير"], term: "SEE" },
  ],
  compare_groups: [
    { table: "t_test", column: "diff", row: "unequal", name: ["Difference of the averages", "الفرق بين المتوسطين"], range: ["ci_low", "ci_high"] },
    { table: "t_test", column: "t", row: "unequal", name: ["Welch's test", "اختبار ولش"], term: "t", beside: [["df", "df"], ["p", "p"]] },
    { table: "welch_anova", column: "f", name: ["Welch's test", "اختبار ولش"], term: "F", beside: [["df", "df1"], ["", "df2"], ["p", "p"]] },
    { table: "mann_whitney", column: "u", name: ["Mann-Whitney test", "اختبار مان ويتني"], term: "U", beside: [["p", "p"]] },
    { table: "kruskal", column: "h", name: ["Kruskal-Wallis test", "اختبار كروسكال واليس"], term: "H", beside: [["df", "df"], ["p", "p"]] },
    ...D,
  ],
  repeated: [
    { table: "paired_test", column: "diff", name: ["Average change", "متوسط التغير"], range: ["ci_low", "ci_high"] },
    { table: "paired_test", column: "t", name: ["Paired test", "اختبار العينات المترابطة"], term: "t", beside: [["df", "df"], ["p", "p"]] },
    { table: "repeated_anova", column: "f", name: ["Repeated measures test", "اختبار القياسات المتكررة"], term: "F", beside: [["df", "df1"], ["", "df2"], ["p", "p"]] },
    { table: "friedman", column: "chi2", name: ["Friedman's test", "اختبار فريدمان"], term: "χ²", beside: [["df", "df"], ["p", "p"]] },
    { table: "wilcoxon", column: "z", name: ["Wilcoxon's test", "اختبار ويلكوكسون"], term: "z", beside: [["p", "p"]] },
    ...D,
  ],
  reliability: [
    { table: "reliability", column: "alpha", name: ["Reliability", "الثبات"], term: "α", range: ["ci_low", "ci_high"] },
    { table: "reliability", column: "items", name: ["Items", "عدد الفقرات"] },
  ],
  association: [
    { table: "chi_square", column: "chi2", name: ["Chi-square test", "اختبار مربع كاي"], term: "χ²", beside: [["df", "df"], ["p", "p"]] },
    { table: "test_effect_size", column: "value", name: ["Strength of the link", "قوة الارتباط"], terms: SIZES },
  ],
  logistic: [
    { table: "omnibus", column: "chi2", name: ["The model as a whole", "النموذج كله"], term: "χ²", beside: [["df", "df"], ["p", "p"]] },
    { table: "logit_summary", column: "nagelkerke", name: ["Nagelkerke's R²", "معامل ناجلكيرك"], term: "R²" },
    { table: "auc", column: "value", name: ["Telling the two apart", "التمييز بين الحالتين"], term: "AUC", range: ["ci_low", "ci_high"] },
    { table: "classification", column: "correct_percent", row: "total", name: ["Classified rightly, %", "تصنيف صحيح %"] },
  ],
  mediation: [
    { table: "effects", column: "b", row: "total_effect", name: ["Total effect", "الأثر الكلي"], range: ["ci_low", "ci_high"] },
    { table: "effects", column: "b", row: "direct_effect", name: ["Direct effect", "الأثر المباشر"], range: ["ci_low", "ci_high"] },
    { table: "indirect", column: "b", name: ["Indirect effect", "الأثر غير المباشر"], range: ["boot_low", "boot_high"] },
    { table: "mediation_index", column: "b", name: ["Index of moderated mediation", "مؤشر الوساطة المشروطة"], range: ["boot_low", "boot_high"] },
    { table: "indirect_change", column: "b", name: ["Change of the indirect effect", "تغير الأثر غير المباشر"], range: ["boot_low", "boot_high"] },
  ],
  moderation: [
    { table: "interaction", column: "r2_change", name: ["Added by the interaction", "ما يضيفه التفاعل"], term: "ΔR²", beside: [["p", "p"]] },
    { table: "model_fit", column: "r2", name: R2, term: "R²" },
  ],
  find_factors: [
    { table: "kmo", column: "kmo", name: ["Fit for factoring", "ملاءمة البيانات للتحليل"], term: "KMO" },
    { table: "kmo", column: "chi2", name: ["Bartlett's test", "اختبار بارتليت"], term: "χ²", beside: [["df", "df"], ["p", "p"]] },
  ],
  method_bias: [
    { table: "one_factor", column: "percent", row: "one_component", name: ["Held by one factor, %", "ما يفسره عامل واحد %"] },
    { table: "one_factor", column: "percent", row: "one_axis", name: ["As a common factor, %", "كعامل مشترك %"] },
  ],
  factorial: [
    { table: "factorial_fit", column: "r2", name: R2, term: "R²", beside: [["R²adj", "adj_r2"]] },
  ],
  nested: [
    { table: "place_share", column: "icc", name: ["Share of the places", "نصيب الأماكن من التباين"], term: "ICC", range: ["ci_low", "ci_high"] },
    { table: "nested_model", column: "r2_factors", name: ["Explained by the factors", "ما تفسره العوامل"], term: "R²" },
  ],
  sem: FIT,
};

const at = (locale: Locale) => (pair: Pair) => pair[locale === "ar" ? 1 : 0];

/** One cell of the report, exactly as its table writes it. */
export function cellOf(report: Pick<AnalysisReport, "tables">, table: string, column: string, row?: string): string | null {
  const t = report.tables.find((x) => x.of?.id === table);
  if (!t?.of) return null;
  const [r, c] = [row === undefined ? 0 : t.of.rows.indexOf(row), t.of.columns.indexOf(column)];
  return (r < 0 || c < 0 ? "" : t.rows[r]?.[c + 1]) || null;
}

/** "p" and its value, which may bring its own sign: `p = .031`, `p < .001`. */
const equals = (name: string, value: string) => (/^[<>]/.test(value) ? `${name} ${value}` : `${name} = ${value}`);

function keyNumber(report: AnalysisReport, w: Wanted, L: (p: Pair) => string): KeyNumber[] {
  const cell = (column: string, row = w.row) => cellOf(report, w.table, column, row);
  const value = cell(w.column);
  if (value === null || report.tables.some((t) => w.unless && t.of?.id === w.unless) || (w.unlessRow && cell(w.column, w.unlessRow) !== null)) return [];
  const [low, high] = w.range?.map((c) => cell(c)) ?? [null, null];
  const parts: string[] = [];
  for (const [name, column, row] of w.beside ?? []) {
    const text = cell(column, row);
    if (text === null) continue;
    // A second number of the same thing, such as the two degrees of freedom.
    if (name === "" && parts.length > 0) parts[parts.length - 1] += `, ${text}`;
    else parts.push(equals(name, text));
  }
  if (low !== null && high !== null) parts.unshift(`${w.level ?? 95}% CI [${low}, ${high}]`);
  const table = report.tables.find((t) => t.of?.id === w.table);
  const term = w.term ?? w.terms?.[w.row ?? table?.of?.rows[0] ?? ""];
  return [{ name: L(w.name), value, ...(term ? { term } : {}), ...(parts.length > 0 ? { beside: parts.join(" · ") } : {}) }];
}

/** The test of each group, and of the two together. The model as a whole says little there. */
function effectsOf(result: DataAnalysisResult, report: AnalysisReport): KeyNumber[] {
  const table = report.tables.find((t) => t.of?.id === "between_effects");
  const own = result.tables.find((t) => t.id === "between_effects")?.rows.filter(({ label }) => label.names.length > 1 || [result.group, result.second].includes(label.names[0]));
  return (own ?? []).flatMap(({ label }) => {
    const [cell, name] = [(column: string, row = label.key) => cellOf(report, "between_effects", column, row), table?.rows[table.of!.rows.indexOf(label.key)]?.[0]];
    const [value, size, p] = [cell("f"), cell("partial_eta2"), cell("p")];
    if (!value || !name) return [];
    const df = [cell("df"), cell("df", "error")].filter(Boolean).join(", ");
    return [{ name, term: "F", value, beside: [df && `df = ${df}`, p && equals("p", p), size && `${SIZES.partial_eta_squared} = ${size}`].filter(Boolean).join(" · ") }];
  });
}

const MOST_KEYS = 5;

/** What a test says in one line, laid out like the other numbers: `r(118) = 0.505, p < .001` is `r(118)`, `0.505` and, small beside it, `p < .001`. */
export function statParts(stat: string): Pick<KeyNumber, "term" | "value" | "beside"> {
  // A comma inside brackets, as in F(2, 117), parts nothing.
  const [first, ...rest] = stat.replace(/\u200e/g, "").split(/, (?![^([]*[)\]])/);
  const [, term, value] = /^(.+?) = (.+)$/.exec(first) ?? ["", "", first];
  return { ...(term ? { term } : {}), value, ...(rest.length > 0 ? { beside: rest.join(" · ") } : {}) };
}

/** The few numbers over a result. A kind without a list of its own shows who was in it and what its tests say. */
export function keyNumbers(result: DataAnalysisResult, report: AnalysisReport): KeyNumber[] {
  const L = at(report.locale);
  const keys = (KEYS[result.analysis] ?? []).flatMap((w) => keyNumber(report, w, L));
  // Each result of a model has its share explained.
  if (result.structure) {
    const table = report.tables.find((t) => t.of?.id === "pls_r2" || t.of?.id === "sem_r2");
    const r2 = table?.of?.columns.indexOf("r2") ?? -1;
    const explained = (table?.rows ?? []).filter((row) => r2 >= 0 && row[r2 + 1]);
    // Where there is no room for all, what the model leads to in the end comes before what stands on the way.
    const { constructs, paths } = result.structure;
    const onTheWay = (row: string[]) => Number(paths.some(([from]) => constructs[from].name === row[0]));
    if (keys.length + explained.length > MOST_KEYS) explained.sort((a, b) => onTheWay(a) - onTheWay(b));
    for (const row of explained) keys.push({ name: L([`Explained of ${row[0]}`, `المفسَّر من ${row[0]}`]), term: "R²", value: row[r2 + 1] });
  }
  if (result.analysis === "factorial") keys.unshift(...effectsOf(result, report));
  if (keys.length === 0) {
    const findings = findingsOf(result, report.locale).filter((f) => f.main && f.stat);
    if (findings.length <= 3) for (const f of findings) keys.push({ name: f.label, ...statParts(f.stat) });
  }
  const columns = !pairCounts(result) && countRange(result) !== null;
  const beside = columns ? L(["some did not answer every column", "بعضهم لم يجب عن كل الأعمدة"]) : pairCounts(result) ? L(["some did not answer both columns", "بعضهم لم يجب عن العمودين معًا"]) : L(result.only ? [`of ${result.rowsTotal} in this group`, `من ${result.rowsTotal} في هذه المجموعة`] : [`of ${result.rowsTotal} in the file`, `من ${result.rowsTotal} في الملف`]);
  const people: KeyNumber[] = result.rowsTotal > 0 ? [{ name: L(columns ? ["People in each column", "عدد المشاركين في كل عمود"] : pairCounts(result) ? ["People in each pair", "عدد المشاركين في كل ارتباط"] : ["People in it", "عدد المشاركين"]), term: "N", value: peopleOf(result, report.locale), beside }] : [];
  return sayLevelIn([...keys.slice(0, MOST_KEYS), ...people], result);
}

/** The model of a result in lines of names: what is explained, and by what. Empty for a result that explains nothing. */
export function modelLines(result: DataAnalysisResult): ModelLine[] {
  const { analysis, structure, outcome } = result;
  if (structure) {
    return structure.constructs.flatMap((c, to) => {
      const from = structure.paths.filter(([, end]) => end === to).map(([start]) => structure.constructs[start].name);
      return from.length > 0 ? [{ outcome: c.name, from }] : [];
    });
  }
  if (analysis === "regression" && outcome && result.factors?.length) return [{ outcome, from: result.factors.map((f) => f.name) }];
  return [];
}

/** The tables of a report in the parts and cards that they belong to, in order. A result without parts has one, with a card for each table. */
export function partsOfReport(report: AnalysisReport): Part[] {
  const more = report.more;
  const tables = [...report.tables, ...(more?.tables ?? [])];
  const figures = more?.figures ?? [];
  const L = at(report.locale);
  if (!tables.some((t) => t.place)) {
    const card = (t: ReportTable, i: number) => ({ id: `t${i}`, title: plainTitle(t), ...(t.term ? { term: t.term } : {}), tables: [t], figures: [] });
    const first: Part = { id: "p0", title: L(["Tables", "الجداول"]), cards: report.tables.map(card) };
    if (!more) return [first];
    return [first, { id: "p1", title: L(["More detail", "تفاصيل أكثر"]), cards: [...more.tables.map((t, i) => card(t, report.tables.length + i)), ...(figures.length > 0 ? [{ id: "figures", title: L(["Drawings", "الرسوم"]), tables: [], figures }] : [])] }];
  }
  const parts: Part[] = [];
  const placed = [...tables.map((table) => ({ place: table.place, table, figure: null })), ...figures.map((figure) => ({ place: figure.place, table: null, figure }))]
    .map((x, i) => ({ ...x, order: x.place?.at ?? Number.MAX_SAFE_INTEGER, i }))
    .sort((a, b) => a.order - b.order || a.i - b.i);
  for (const { place, table, figure } of placed) {
    const [part, card] = [place?.part ?? L(["More", "أخرى"]), place?.card ?? (table ? plainTitle(table) : "")];
    let p = parts.find((x) => x.title === part);
    if (!p) parts.push((p = { id: `p${parts.length}`, title: part, cards: [] }));
    let c = p.cards.find((x) => x.title === card);
    if (!c) p.cards.push((c = { id: `${p.id}c${p.cards.length}`, title: card, ...(place?.term ? { term: place.term } : {}), tables: [], figures: [] }));
    if (table) c.tables.push(table);
    if (figure) c.figures.push(figure);
  }
  return parts;
}

/** The title without its number and its English term. */
export const plainTitle = (t: ReportTable) => t.title.replace(` (${t.term})`, "").split("\n").pop() ?? t.title;
