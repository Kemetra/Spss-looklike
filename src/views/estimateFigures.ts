import type { AnalysisReport, DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";

type Pair = readonly [en: string, ar: string];
type Table = AnalysisReport["tables"][number];

/** Tables of estimates that a result shows as a drawing too: which column is the estimate, where its interval stands, and which other columns are written beside it. */
interface Estimates {
  table: string;
  value: string;
  low: string;
  high: string;
  beside: string[];
  none: number;
  ratio?: boolean;
  name: Pair;
  caption: Pair;
}

const UNITS: Pair = [
  "Each number is in the units of its own factor, so the lengths of two rows cannot be compared. The standardised column can.",
  "كل رقم بوحدة عامله هو، فلا تقارن بُعد صفين عن الخط ببعضهما، وللمقارنة استخدم العمود المعياري.",
];
const HELD: Pair = [
  "The other factors are held constant.",
  "العوامل الأخرى ثابتة.",
];

const ESTIMATES: Partial<Record<DataAnalysisResult["analysis"], Estimates>> = {
  regression: {
    table: "coefficients",
    value: "b",
    low: "ci_low",
    high: "ci_high",
    beside: ["beta", "p"],
    none: 0,
    name: ["Regression coefficients with their 95% intervals", "معاملات الانحدار مع فترات الثقة 95%"],
    caption: UNITS,
  },
  nested: {
    table: "nested_coefficients",
    value: "b",
    low: "ci_low",
    high: "ci_high",
    beside: ["p"],
    none: 0,
    name: ["Coefficients of the model with their 95% intervals", "معاملات النموذج مع فترات الثقة 95%"],
    caption: HELD,
  },
  missing_answers: {
    table: "missing_coefficients",
    value: "b",
    low: "ci_low",
    high: "ci_high",
    beside: ["p"],
    none: 0,
    name: ["Regression coefficients with their 95% intervals", "معاملات الانحدار مع فترات الثقة 95%"],
    caption: HELD,
  },
};

/** A heading without the English term that stands beside it in the table: a drawing has little room. */
const shortHeading = (text: string) => /\(([^()]+)\)$/.exec(text)?.[1] ?? text;

/** The estimates of a model with their intervals. Every number and its text is a cell of the table, so nothing is calculated or rounded again. */
export function estimateFigures(result: DataAnalysisResult, tables: Table[], locale: "ar" | "en"): ReportFigure[] {
  const plan = ESTIMATES[result.analysis];
  const table = plan && tables.find((t) => t.of?.id === plan.table);
  if (!plan || !table?.of || !table.numbers) return [];
  const { of, numbers } = table;
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const at = (column: string) => of.columns.indexOf(column);
  const [value, low, high] = [plan.value, plan.low, plan.high].map(at);
  if (value < 0 || low < 0 || high < 0) return [];
  const beside = plan.beside.filter((c) => at(c) >= 0);
  /** A group says little without its column and the group it is compared with. */
  const reference = result.notes.flatMap((n) => (n.code === "reference_group" && n.detail ? [n.detail] : []));
  const nameOf = (key: string, name: string) => {
    const factor = result.factors?.find((f) => key.startsWith(`${f.key}=`));
    if (!factor) return name;
    const against = reference.find((d) => d.key?.startsWith(`${factor.key}=`))?.names[0];
    return `${factor.name}: ${against ? L([`${name} vs ${against}`, `${name} مقارنة بـ${against}`]) : name}`;
  };
  const text = (row: number, column: number) => table.rows[row][column + 1];
  const rows = table.rows.flatMap((cells, i) => {
    const [b, from, to] = [value, low, high].map((c) => numbers[i][c]);
    if (of.rows[i] === "constant" || b === null || from === null || to === null) return [];
    const estimate = `${text(i, value)} [${text(i, low)}, ${text(i, high)}]`;
    const name = nameOf(of.rows[i], cells[0]);
    return [{ name, value: b, low: from, high: to, text: `${name}: ${estimate}`, clear: from > plan.none || to < plan.none, cells: [estimate, ...beside.map((c) => text(i, at(c)))] }];
  });
  if (rows.length === 0) return [];
  const heads = [`${shortHeading(table.headers[value + 1])} [95% CI]`, ...beside.map((c) => (c === "p" ? "p" : c === "beta" ? "β" : shortHeading(table.headers[at(c) + 1])))];
  return [{ type: "forest", title: L(plan.name), caption: L(plan.caption), x: L(plan.name), none: plan.none, ...(plan.ratio ? { ratio: true } : {}), heads, rows }];
}
