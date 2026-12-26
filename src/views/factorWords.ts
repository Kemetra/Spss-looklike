import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words about the factors of a model that several analyses share. */

const cell = (t: ResultTable | undefined, row: number, column: string) => {
  const c = t?.columns.findIndex((x) => x.key === column) ?? -1;
  return c < 0 || row < 0 ? null : (t?.rows[row]?.cells[c] ?? null);
};

/** The column that a row belongs to: "V3" for "V3=2", "V3|V3=2" and "step2|V3|V3=2". */
export const columnOf = (key: string) => (key.split("|").at(-1) ?? key).split("=")[0];

/** The group that the other groups of this column are compared with. */
export function comparedWith(result: DataAnalysisResult, key: string): string | undefined {
  const note = result.notes.find((n) => n.code === "reference_group" && columnOf(n.detail.key) === columnOf(key));
  return note?.detail.names.at(-1);
}

/**
 * A ratio for one step of a factor says nothing when a step is tiny, as one pound of income is. The
 * ratio is then given for the first of 10, 100, 1,000... steps that shows it.
 */
export function readableStep(ratio: number | null, low: number | null, high: number | null) {
  const same = { step: 1, ratio, low, high };
  if (ratio === null || low === null || high === null || !(low > 0) || !(ratio > 0) || Math.abs(ratio - 1) >= 0.005) return same;
  for (let step = 10; step <= 1e9; step *= 10) {
    if (Math.abs(ratio ** step - 1) >= 0.05) return { step, ratio: ratio ** step, low: low ** step, high: high ** step };
  }
  return same;
}

/** 1000 as "1,000". */
export const stepText = (step: number) => step.toLocaleString("en-US");

interface Words {
  say: (en: string, ar: string) => void;
  quote: (s: string) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
  ar: boolean;
}
interface Row {
  label: ResultLabel;
  i: number;
}

const MOST = 8;
/** After a list that stops: a reader has to know that there is more. */
export const OTHERS = ["The table shows the others.", "والباقي في الجدول."] as const;

/** One sentence for each factor of a linear model, a category as a whole before its groups. */
export function describeFactors(result: DataAnalysisResult, t: ResultTable, rows: Row[], shares: ResultTable | undefined, { say, quote, num, pText, ltr, ar }: Words) {
  const outcome = quote(result.outcome ?? "");
  const comma = ar ? "، " : ", ";
  const plain = (key: string, v: number | null) => num(key, v).replace(/\u200e/g, "");
  const columnName = (l: ResultLabel, share: number) => shares?.rows[share]?.label.names[0] ?? result.factors?.find((f) => f.key === columnOf(l.key))?.name ?? l.names[0] ?? l.key;
  const factors = [...new Set(rows.map((r) => columnOf(r.label.key)))].map((key) => {
    const own = rows.filter((r) => columnOf(r.label.key) === key);
    const share = shares?.rows.findIndex((r) => columnOf(r.label.key) === key) ?? -1;
    // A category that stands alone in the model is tested by the test of the model.
    const p = own.length > 1 && share >= 0 ? cell(shares, share, "p") : own.length > 1 ? 0 : cell(t, own[0].i, "p");
    return { key, own, share, clear: (p ?? 1) < 0.05 };
  });
  const clear = factors.filter((f) => f.clear);
  if (clear.length > 0 && factors.length > 1) say("With the other factors held constant:", "مع تثبيت باقي العوامل:");
  for (const { key, own, share } of clear.slice(0, MOST)) {
    const base = comparedWith(result, key);
    const numbers = (i: number) => `${ltr(`B = ${plain("b", cell(t, i, "b"))}`)}${comma}${pText(cell(t, i, "p") ?? 1)}`;
    const higher = (i: number) => (cell(t, i, "b") ?? 0) > 0;
    if (!own[0].label.key.includes("=")) {
      const { i, label } = own[0];
      const name = quote(label.names[0] ?? key);
      say(`The higher ${name}, the ${higher(i) ? "higher" : "lower"} ${outcome} (${numbers(i)}).`, `كلما زاد ${name} ${higher(i) ? "زاد" : "قل"} ${outcome} (${numbers(i)}).`);
      continue;
    }
    // Some tables name a group without its column.
    const column = quote(columnName(own[0].label, share));
    const against = base === undefined ? (ar ? "الفئة المرجعية" : "the reference group") : quote(base);
    const group = (r: Row) => quote(r.label.names.slice(1).join(" - ") || r.label.names.join(" - "));
    if (own.length > 1 && share >= 0) {
      const test = `${ltr(`F(${plain("df", cell(shares, share, "df1"))}, ${plain("df", cell(shares, share, "df2"))}) = ${plain("f", cell(shares, share, "f"))}`)}${comma}${pText(cell(shares, share, "p") ?? 1)}`;
      say(`${outcome} differs between the groups of ${column} (${test}).`, `يختلف ${outcome} بين فئات ${column} (${test}).`);
    }
    const apart = own.filter((r) => (cell(t, r.i, "p") ?? 1) < 0.05);
    for (const r of apart.slice(0, MOST)) say(`${outcome} is ${higher(r.i) ? "higher" : "lower"} for ${group(r)} than for ${against} (${numbers(r.i)}).`, `${outcome} عند ${group(r)} ${higher(r.i) ? "أعلى" : "أقل"} منه عند ${against} (${numbers(r.i)}).`);
    if (apart.length === 0 && own.length > 1) say(`The table compares each group with ${against} only, and none differs clearly from it. The difference may lie between other groups.`, `الجدول يقارن كل فئة بـ${against} فقط، ولا تختلف عنها أي فئة بوضوح. قد يكون الفرق بين فئات أخرى.`);
  }
  if (clear.length > MOST) say(...OTHERS);
  const unclear = factors.filter((f) => !f.clear).map((f) => quote(columnName(f.own[0].label, f.share)));
  if (clear.length > 0 && unclear.length > 0) say(`There is no sufficient evidence of a relationship for: ${unclear.join(", ")}.`, `لا توجد أدلة كافية على وجود علاقة لـ: ${unclear.join("، ")}.`);
  if (clear.length === 0 && factors.length > 1) say("No single factor stands out once the others are held constant.", "لا يبرز عامل وحده بعد تثبيت باقي العوامل.");
}
