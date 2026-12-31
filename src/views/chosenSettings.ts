import type { DataAnalysisResult } from "../types/dataAnalysis";

/** The settings behind a model that a person can change: how sure its intervals are, their kind, the sides of a test and the weighting. */
type Pair = readonly [en: string, ar: string];
type Settled = Pick<DataAnalysisResult, "details">;

/** The p of a relationship in PLS-SEM that goes through other axes, or of a whole one. It stands in the table of the samples. */
export function chanceIn({ tables }: Pick<DataAnalysisResult, "tables">, id: "pls_indirect_boot" | "pls_total_boot", key: string): number | null {
  const t = tables.find((x) => x.id === id);
  const row = t?.rows.find((r) => r.label.key === key);
  return row?.cells[t!.columns.findIndex((c) => c.key === "p")] ?? null;
}

export const DEFAULT_SEED = 20251225;
/** R takes no larger start for its random numbers. */
const LAST_SEED = 2 ** 31 - 1;

/** null: nothing was typed. "wrong": it cannot be a start. */
export function readSeed(text: string): number | null | "wrong" {
  const digits = text.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (digits === "") return null;
  const seed = /^\d{1,10}$/.test(digits) ? Number(digits) : 0;
  return seed >= 1 && seed <= LAST_SEED ? seed : "wrong";
}

/** A test to one side goes with an interval that leaves its level out at each end: 90% beside a test at 5%. */
export const intervalPercent = ({ details }: Settled): number => (details?.oneSided ? 2 * (details.level ?? 95) - 100 : (details?.level ?? 95));

/** Whether an interval that leaves out zero says the same as p < .05. With another level the p-value decides, and so it does for
    answers taken as an order and for a model that keeps everybody: no samples were drawn, and p and the interval belong to two forms of one number. */
export const intervalDecides = ({ details }: Settled) => details?.level === undefined && !details?.ordered && !details?.everyone;

/** Whether a result is clear: by its interval, or by p < .05 when the interval has another level. */
export const isClear = (result: Settled, low: number, high: number, p: number | null) => (intervalDecides(result) || p === null ? low > 0 || high < 0 : p < 0.05);

/** What stands in quotes is a name or a reason that the person wrote, so it stays as it is. */
const QUOTED = /(“[^”]*”|«[^»]*»)/;
const ENGLISH = /95%(?= (?:confidence |bias-corrected )?(?:intervals?|CI)\b)/g;
const ARABIC = /((?:فترة|فترات) (?:الثقة|ثقتها|ثقة)(?: المصححة)? \u200e?)95%/g;

/** The sentences of the app name intervals of 95% and tests to both sides. This puts what the result has in their place. */
export function sayLevel(text: string, result: Settled): string {
  const percent = `${intervalPercent(result)}%`;
  if (percent === "95%") return text;
  // The heading of SPSS names the sides.
  const said = (s: string) => {
    const level = s.replace(ENGLISH, percent).replace(ARABIC, `$1${percent}`);
    return result.details?.oneSided ? level.replace(/\b2-tailed\b/g, "1-tailed") : level;
  };
  return text.split(QUOTED).map((s, i) => (i % 2 === 1 ? s : said(s))).join("");
}

/** The same for every text of a report, wherever it stands. */
export function sayLevelIn<T>(value: T, result: Settled): T {
  if (intervalPercent(result) === 95) return value;
  const said = (v: unknown): unknown =>
    typeof v === "string" ? sayLevel(v, result)
    : Array.isArray(v) ? v.map(said)
    : typeof v === "object" && v !== null && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, said(x)]))
    : v;
  return said(value) as T;
}

/** How the bootstrap made its intervals. */
export const bootstrapOf = ({ details }: Settled): Pair => (details?.corrected ? ["bias-corrected bootstrap", "Bias-corrected bootstrap"] : ["percentile bootstrap", "Percentile bootstrap"]);
export const schemeOf = ({ details }: Settled): Pair => (details?.factorScheme ? ["factor weighting", "مخطط العوامل (Factor weighting)"] : ["path weighting", "مخطط أوزان المسار (Path weighting)"]);
/** Whether the drawing began where the app begins by itself or where the person said. */
export const seedWord = ({ details }: Settled): Pair => (details?.seed === undefined ? ["Fixed", "ثابتة"] : ["Fixed, chosen", "ثابتة، باختيارك"]);

export const ONE_SIDED: Pair = [
  "The main tests look at one side only, so each p is half of the usual one. This is right only when the direction was stated in the hypothesis before the data were seen, and the result came out in that direction. If it came out the other way, it does not support the hypothesis, however small p is.",
  "الاختبارات الأساسية من طرف واحد، لذلك فكل قيمة احتمالية نصف القيمة المعتادة. وهذا صحيح فقط إذا كان اتجاه العلاقة مذكورًا في الفرضية قبل رؤية البيانات، وجاءت النتيجة في الاتجاه نفسه. فإذا جاءت في الاتجاه المعاكس فهي لا تدعم الفرضية مهما صغرت القيمة.",
];
