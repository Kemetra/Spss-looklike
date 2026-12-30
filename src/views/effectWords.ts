import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";
import type { Finding } from "./findings";

/** What a clear p-value does not say: how large what it found is, and how sure the interval beside it is. */

type Pair = readonly [en: string, ar: string];

/** Guidance limits agreed by the statistics council; conventions, not laws. */
export const SMALL_D = 0.2;
export const SMALL_R = 0.1;

/** Kendall's number is smaller for the same strength: for a normal pair, r = sin(π τ / 2). */
export const isVeryWeak = (r: number, method: string | null | undefined) => Math.abs(method === "kendall" ? Math.sin((Math.PI * r) / 2) : r) < SMALL_R;

const cell = (t: ResultTable | undefined, row: number, column: string) => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** The label of a row in the middle of a sentence: "One standard deviation below the mean" loses its capital, and the name of a group stays as it is written. */
export const midSentence = (label: ResultLabel, text: string) => (label.names.length > 0 ? text : text.charAt(0).toLowerCase() + text.slice(1));

const WEAK: Pair = ["the relationship is very weak", "العلاقة ضعيفة جدًا"];
const SMALL: Pair = ["the difference is small", "الفرق صغير"];
/** The measures of size whose small values the report names, and below what they are small. */
const SIZES: Partial<Record<string, readonly [limit: number, words: Pair]>> = {
  cohen_d: [SMALL_D, SMALL],
  cohen_dz: [SMALL_D, SMALL],
  rank_biserial: [SMALL_R, SMALL],
  matched_rank_biserial: [SMALL_R, SMALL],
  cramer_v: [SMALL_R, WEAK],
};
/** What the measure of size of a result is about. The pairs of groups beside it have sizes of their own. */
const WHOLE = ["groups", "same_people", "categories"];

/** Where the coefficient of a relationship stands, and what comes before its key in a finding. */
const RELATIONS: Partial<Record<string, readonly [table: string, column: string, before: string]>> = {
  correlation: ["correlation_pairs", "r", ""],
  partial: ["partial_pairs", "r_partial", "pair:"],
  outcomes: ["outcome_relations", "r", "outcome:"],
};

/** What to say beside a decision when what was found is there but small, as with thousands of people. Null where it is not small, or its size is not known. */
export function smallness(result: DataAnalysisResult, f: Finding): Pair | null {
  if (!f.clear) return null;
  const table = (id: string) => result.tables.find((t) => t.id === id);
  const relation = RELATIONS[result.analysis];
  if (relation) {
    const [id, column, before] = relation;
    const t = table(id);
    const r = cell(t, t?.rows.findIndex((x) => before + x.label.key === f.key) ?? -1, column);
    return r !== null && isVeryWeak(r, result.method) ? WEAK : null;
  }
  const t = table("effect_size");
  const effect = cell(t, 0, "value");
  const size = SIZES[t?.rows[0]?.label.key ?? ""];
  return effect !== null && size && WHOLE.includes(f.key) && Math.abs(effect) < size[0] ? size[1] : null;
}

/** The ends of the interval of a difference or a relationship, and of a measure of size. Zero means nothing in all of them. */
const INTERVALS = [["ci_low", "ci_high"], ["effect_low", "effect_high"]];
/** These say it already, whatever the numbers are. */
const SAID_ELSEWHERE = ["adjusted_pairs", "repeated_pairs"];

/** Why an interval of a table can leave out zero although the p-value beside it is not below .05, where one does. */
export function intervalBesideP(result: DataAnalysisResult): Pair | null {
  // The adjustment is the reason only where the p-value was below .05 before it.
  const disagree = (t: ResultTable, p: string) =>
    t.rows.some((_, i) => {
      const value = cell(t, i, p);
      const leavesOutZero = INTERVALS.some((ends) => {
        const [low, high] = ends.map((c) => cell(t, i, c));
        return low !== null && high !== null && (low > 0 || high < 0);
      });
      return value !== null && value >= 0.05 && leavesOutZero && !(p === "p_holm" && (cell(t, i, "p") ?? 0) >= 0.05);
    });
  if (result.tables.some((t) => !SAID_ELSEWHERE.includes(t.id) && disagree(t, "p_holm"))) {
    return [
      "The intervals are not adjusted for the number of tests, but the p-values of Holm are. So an interval can leave out zero while its adjusted p-value is not below .05. The adjusted p-value decides.",
      "فترات الثقة غير معدلة حسب عدد الاختبارات، أما قيم هولم الاحتمالية فمعدلة. لذلك قد لا تشمل فترة الثقة الصفر مع أن القيمة الاحتمالية المعدلة ليست أقل من 0.05. والقيمة المعدلة هي التي تحسم.",
    ];
  }
  if (result.tables.some((t) => t.id === "fleiss" && disagree(t, "p"))) {
    return [
      "The interval of kappa leaves out zero although its p-value is not below .05, because the two are calculated in different ways: the p-value supposes that the raters agree only by chance, and the interval does not. The p-value decides here.",
      "فترة الثقة لكابا لا تشمل الصفر مع أن القيمة الاحتمالية ليست أقل من 0.05، لأن كلًا منهما محسوبة بطريقة مختلفة: القيمة الاحتمالية تفترض أن المحكمين يتفقون بالصدفة فقط، وفترة الثقة لا تفترض ذلك. والقيمة الاحتمالية هي التي تحسم هنا.",
    ];
  }
  return null;
}
