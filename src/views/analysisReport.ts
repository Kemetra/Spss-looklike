import type { AnalysisReport, DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { inSpssOrder, type ShownTable } from "./spssOrder";

type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

/** Guidance limits agreed by the statistics council; conventions, not laws. */
const SMALL_D = 0.2;
const SMALL_R = 0.1;
const LOW_ALPHA = 0.7;
const HIGH_ALPHA = 0.95;
const MANY_EXCLUDED = 0.05;

const TITLES: Record<string, Pair> = {
  descriptives: ["Means and percentages", "المتوسطات والنسب"],
  compare_groups: ["Comparison between groups", "المقارنة بين المجموعات"],
  correlation: ["Relationship between columns", "العلاقة بين الأعمدة"],
  regression: ["Linear regression", "الانحدار الخطي"],
  reliability: ["Questionnaire reliability", "ثبات الاستبيان"],
  item_table: ["Items of the axes", "فقرات المحاور"],
};

/** SPSS's own table names, so that a result can be compared with a book or another thesis. */
const TABLES: Record<string, Pair> = {
  descriptives: ["Descriptive Statistics", "الإحصاء الوصفي"],
  statistics: ["Statistics", "ملخص الإجابات"],
  frequencies: ["Frequencies", "التكرارات"],
  group_stats: ["Group Statistics", "إحصاءات المجموعات"],
  group_descriptives: ["Descriptives", "وصف المجموعات"],
  t_test: ["Independent Samples Test", "اختبار ت لعينتين مستقلتين"],
  effect_size: ["Independent Samples Effect Sizes", "حجم الأثر"],
  anova_effect_size: ["ANOVA Effect Sizes", "حجم الأثر"],
  levene: ["Tests of Homogeneity of Variances", "اختبار تجانس التباين"],
  anova: ["ANOVA", "تحليل التباين"],
  welch_anova: ["Robust Tests of Equality of Means", "اختبار ولش لتساوي المتوسطات"],
  tukey: ["Multiple Comparisons: Tukey HSD", "المقارنات البعدية، توكي"],
  games_howell: ["Multiple Comparisons: Games-Howell", "المقارنات البعدية، جيمس-هاول"],
  correlation_descriptives: ["Descriptive Statistics", "الإحصاء الوصفي"],
  correlation_matrix: ["Correlations", "مصفوفة الارتباط"],
  correlation_pairs: ["Correlation details", "تفاصيل الارتباط"],
  entered: ["Variables Entered/Removed", "العوامل الداخلة في النموذج"],
  model: ["Model Summary", "ملخص النموذج"],
  coefficients: ["Coefficients", "معاملات الانحدار"],
  cases: ["Case Processing Summary", "ملخص الحالات"],
  reliability: ["Reliability Statistics", "معامل الثبات"],
  item_stats: ["Item Statistics", "إحصاءات الفقرات"],
  item_total: ["Item-Total Statistics", "علاقة كل فقرة بالمجموع"],
  items: ["Items", "الفقرات"],
  item_counts: ["Answers to each item", "إجابات كل فقرة"],
  item_scores: ["Mean and rank of each item", "متوسط كل فقرة وترتيبها"],
  axis_scores: ["Axes as a whole", "المحاور ككل"],
};

/** Names of the bands of width (k-1)/k. A descriptive convention, used only for 3 and 5 options. */
const LEVELS: Record<number, Pair[]> = {
  3: [["low", "منخفض"], ["medium", "متوسط"], ["high", "مرتفع"]],
  5: [["very low", "منخفض جدًا"], ["low", "منخفض"], ["medium", "متوسط"], ["high", "مرتفع"], ["very high", "مرتفع جدًا"]],
};
/** Our own table: SPSS has no such name to show beside the Arabic one. */
const OUR_TABLES = new Set(["correlation_pairs"]);

const WORDS: Record<string, Pair> = {
  n: ["N", "العدد (N)"],
  frequency: ["Frequency", "التكرار"],
  valid: ["Valid", "الصالح"],
  missing: ["Missing", "القيم المفقودة"],
  excluded: ["Excluded", "المستبعد"],
  mean: ["Mean", "المتوسط الحسابي"],
  sd: ["Std. Deviation", "الانحراف المعياري"],
  se: ["Std. Error", "الخطأ المعياري"],
  se_mean: ["Std. Error Mean", "الخطأ المعياري للمتوسط"],
  se_diff: ["Std. Error Difference", "الخطأ المعياري للفرق"],
  min: ["Minimum", "أقل قيمة"],
  max: ["Maximum", "أعلى قيمة"],
  q1: ["First quartile", "الربيع الأول"],
  q3: ["Third quartile", "الربيع الثالث"],
  median: ["Median", "الوسيط"],
  percent: ["Percent", "النسبة %"],
  valid_percent: ["Valid Percent", "النسبة من المجيبين %"],
  cum_percent: ["Cumulative Percent", "النسبة التراكمية %"],
  valid_total: ["Total valid", "مجموع المجيبين"],
  total: ["Total", "المجموع"],
  t: ["t", "قيمة ت (t)"],
  f: ["F", "قيمة ف (F)"],
  levene_f: ["F (Levene)", "قيمة ف (ليفين)"],
  levene_p: ["Sig. (Levene)", "القيمة الاحتمالية (ليفين)"],
  levene_statistic: ["Levene Statistic", "إحصائي ليفين"],
  welch_statistic: ["Statistic", "الإحصائي"],
  df: ["df", "درجات الحرية (df)"],
  df1: ["df1", "درجات الحرية 1 (df1)"],
  df2: ["df2", "درجات الحرية 2 (df2)"],
  p: ["Sig.", "القيمة الاحتمالية (Sig.)"],
  p_two: ["Sig. (2-tailed)", "القيمة الاحتمالية (Sig. 2-tailed)"],
  p_holm: ["Sig. (Holm)", "القيمة الاحتمالية (هولم)"],
  diff: ["Mean Difference", "الفرق بين المتوسطين"],
  ci_low: ["95% CI, Lower", "فترة الثقة 95%: من"],
  ci_high: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
  equal: ["Equal variances assumed", "بافتراض تساوي التباين"],
  unequal: ["Equal variances not assumed (Welch)", "دون افتراض تساوي التباين (ولش)"],
  welch: ["Welch", "ولش"],
  between: ["Between Groups", "بين المجموعات"],
  within: ["Within Groups", "داخل المجموعات"],
  ss: ["Sum of Squares", "مجموع المربعات"],
  ms: ["Mean Square", "متوسط المربعات"],
  cohen_d: ["Cohen's d", "كوهين د (Cohen's d)"],
  eta_squared: ["Eta-squared", "مربع إيتا (Eta-squared)"],
  value: ["Point Estimate", "القيمة"],
  levene: ["Based on Mean", "حول المتوسط"],
  r: ["r", "معامل الارتباط (r)"],
  pearson: ["Pearson Correlation", "ارتباط بيرسون"],
  spearman: ["Spearman's rho", "ارتباط سبيرمان"],
  model: ["Model", "النموذج"],
  model_r: ["R", "معامل الارتباط (R)"],
  r2: ["R Square", "معامل التحديد (R Square)"],
  adj_r2: ["Adjusted R Square", "معامل التحديد المعدل"],
  see: ["Std. Error of the Estimate", "الخطأ المعياري للتقدير"],
  entered: ["Variables Entered", "العوامل الداخلة"],
  removed: ["Variables Removed", "العوامل المستبعدة"],
  method: ["Method", "الطريقة"],
  enter: ["Enter", "إدخال الكل (Enter)"],
  regression: ["Regression", "الانحدار"],
  residual: ["Residual", "البواقي"],
  constant: ["(Constant)", "الثابت (Constant)"],
  b: ["B", "معامل الانحدار (B)"],
  beta: ["Beta", "بيتا المعيارية (Beta)"],
  tolerance: ["Tolerance", "التحمل (Tolerance)"],
  vif: ["VIF", "معامل تضخم التباين (VIF)"],
  scale: ["Axis", "المحور"],
  alpha: ["Cronbach's Alpha", "ألفا كرونباخ"],
  alpha_std: ["Cronbach's Alpha Based on Standardized Items", "ألفا المعيارية"],
  items: ["N of Items", "عدد الفقرات"],
  scale_mean: ["Scale Mean if Item Deleted", "متوسط المجموع عند حذف الفقرة"],
  scale_var: ["Scale Variance if Item Deleted", "تباين المجموع عند حذف الفقرة"],
  item_total_r: ["Corrected Item-Total Correlation", "الارتباط المصحح بين الفقرة والمجموع"],
  alpha_if_deleted: ["Cronbach's Alpha if Item Deleted", "ألفا عند حذف الفقرة"],
  weight: ["Relative weight %", "الوزن النسبي %"],
  rank: ["Rank", "الترتيب"],
  level: ["Level", "المستوى"],
  count: ["count", "العدد"],
};

const COUNTS = new Set(["n", "missing", "items", "df", "df1", "df2", "rank", "count"]);
const PROBABILITIES = new Set(["p", "p_holm"]);

/** Plain text fragment that keeps "-0.5" and "< .001" readable inside Arabic. */
const ltr = (s: string, locale: Locale) => (locale === "ar" ? `\u200e${s}\u200e` : s);

export function formatP(p: number): string {
  if (p < 0.001) return "< .001";
  // Never round a value above .05 down to .050 or up to 1.000.
  const text = p > 0.999 ? "> .999" : p.toFixed(3);
  const shown = text === "0.050" && p !== 0.05 ? p.toFixed(4) : text;
  return shown.replace(/^0/, "");
}

/** Rounds halves away from zero: 3.4125 is stored as 3.41249999..., and `toFixed` alone would print 3.412. */
function fixed(value: number, digits: number): string {
  const text = String(Number(Math.abs(value).toPrecision(12)));
  if (text.includes("e")) return value.toFixed(digits);
  const rounded = Number(`${Math.round(Number(`${text}e${digits}`))}e-${digits}`).toFixed(digits);
  return value < 0 ? `-${rounded}` : rounded;
}

export function formatNumber(key: string, value: number | null): string {
  if (value === null) return "";
  // "count|V4=5": how many gave this answer.
  key = key.split("|")[0];
  if (PROBABILITIES.has(key)) return formatP(value);
  if (COUNTS.has(key) && Number.isInteger(value)) return String(value);
  if (key.endsWith("percent") || key === "weight") return fixed(value, 1);
  const size = Math.abs(value);
  if (size > 0 && size < 0.001) return Number(value.toPrecision(2)).toLocaleString("en-US", { maximumSignificantDigits: 2, useGrouping: false });
  const text = fixed(value, size >= 100 ? 2 : 3);
  return Number(text) === 0 ? text.replace("-", "") : text;
}

export function buildReport(result: DataAnalysisResult, locale: Locale): AnalysisReport {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const label = (l: ResultLabel) =>
    l.names.length > 0 ? l.names.join(" - ") : WORDS[l.key] ? L(WORDS[l.key]) : l.key;
  /** The answer range of a score, by the name of its column. */
  const scoreOf = (name: string) => result.preparation.scores.find((s) => s.name === name);
  const levelText = (name: string, level: number | null) => {
    const score = scoreOf(name);
    const pair = score && level !== null ? LEVELS[score.max - score.min + 1]?.[level - 1] : undefined;
    return pair ? L(pair) : "";
  };
  const heading = (l: ResultLabel) => {
    const [kind, rest] = l.key.split("|");
    if (!rest) return label(l);
    return kind === "percent" ? `${label(l)} %` : `${label(l)} (${L(WORDS.count)})`;
  };
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const at = (t: ResultTable | undefined, row: number, col: string): number | null => {
    const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
    return c < 0 ? null : (t?.rows[row]?.cells[c] ?? null);
  };
  const num = (key: string, v: number | null) => ltr(formatNumber(key, v), locale);
  const pText = (p: number) => {
    const s = formatP(p);
    return ltr(/^[<>]/.test(s) ? `p ${s}` : `p = ${s}`, locale);
  };
  const say = (enText: string, arText: string) => paragraphs.push(locale === "ar" ? arText : enText);
  const paragraphs: string[] = [];
  const outcome = result.outcome ?? "";

  const notEnough = (enWhat: string, arWhat: string) =>
    [
      `There is no sufficient evidence of ${enWhat}. This does not prove that there is none.`,
      `لا توجد أدلة كافية على وجود ${arWhat}. وهذا لا يثبت عدم وجوده.`,
    ] as const;

  if (result.analysis === "descriptives") {
    const t = find("descriptives");
    t?.rows.slice(0, 5).forEach((row, i) => {
      const [m, s] = [num("mean", at(t, i, "mean")), num("sd", at(t, i, "sd"))];
      say(
        `The average of “${label(row.label)}” is ${m} (SD ${s || "not available"}).`,
        `متوسط «${label(row.label)}» هو ${m} بانحراف معياري ${s || "غير متاح"}.`,
      );
    });
  }

  if (result.analysis === "item_table") {
    const axes = find("axis_scores");
    axes?.rows.forEach((row, i) => {
      const name = label(row.label);
      const top = scoreOf(name)?.max ?? 0;
      const [m, weight, level] = [num("mean", at(axes, i, "mean")), at(axes, i, "weight"), levelText(name, at(axes, i, "level"))];
      const share = weight === null ? "" : ltr(`${formatNumber("weight", weight)}%`, locale);
      say(
        `The mean of “${name}” is ${m} out of ${top}${share && `, a relative weight of ${share}`}${level && `, which is ${level}`}.`,
        `متوسط محور «${name}» هو ${m} من ${top}${share && `، ووزنه النسبي ${share}`}${level && `، ومستواه ${level}`}.`,
      );
      const items = result.tables.find((t) => t.id === "item_scores" && t.subject?.key === row.label.key);
      const means = items?.rows.map((r, j) => ({ name: label(r.label), mean: at(items, j, "mean") ?? 0 })) ?? [];
      if (means.length > 1) {
        const sorted = [...means].sort((a, b) => b.mean - a.mean);
        const [high, low] = [sorted[0], sorted[sorted.length - 1]];
        say(
          `Its highest item is “${high.name}” (${num("mean", high.mean)}), and its lowest is “${low.name}” (${num("mean", low.mean)}).`,
          `أعلى فقراته «${high.name}» (${num("mean", high.mean)})، وأقلها «${low.name}» (${num("mean", low.mean)}).`,
        );
      }
    });
  }

  if (result.analysis === "compare_groups") {
    const groups = find("group_stats");
    const tTest = find("t_test");
    const p = tTest ? at(tTest, 0, "p") : at(find("welch_anova"), 0, "p");
    if (tTest && groups && p !== null) {
      const [a, b] = groups.rows.map((r) => label(r.label));
      const diff = at(tTest, 0, "diff") ?? 0;
      const d = at(find("effect_size"), 0, "value");
      if (p < 0.05) {
        say(
          `The average of “${outcome}” is ${diff > 0 ? "higher" : "lower"} in “${a}” than in “${b}”, and the difference is statistically significant (${pText(p)}).`,
          `متوسط «${outcome}» في مجموعة «${a}» ${diff > 0 ? "أعلى" : "أقل"} منه في مجموعة «${b}»، والفرق دال إحصائيًا (${pText(p)}).`,
        );
        if (d !== null && Math.abs(d) < SMALL_D) {
          say("The difference is small. Judge whether it matters in practice.", "لكن الفرق صغير، فاحكم على أهميته العملية.");
        }
      } else {
        const [e, r] = notEnough("a difference between the two groups", "فرق بين المجموعتين");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    } else if (p !== null) {
      if (p < 0.05) {
        say(
          `The average of “${outcome}” is not the same in all groups (${pText(p)}).`,
          `متوسط «${outcome}» ليس متساويًا في كل المجموعات (${pText(p)}).`,
        );
        const post = find("games_howell");
        const pairs = post?.rows.filter((_, i) => (at(post, i, "p") ?? 1) < 0.05).map((r) => label(r.label)) ?? [];
        if (pairs.length > 0) {
          say(`The pairs that differ: ${pairs.join("; ")}.`, `الأزواج التي بينها فرق: ${pairs.join("، ")}.`);
        } else {
          say("No single pair of groups differs clearly on its own.", "لكن لا يوجد زوج بعينه بينه فرق واضح.");
        }
      } else {
        const [e, r] = notEnough("a difference between the groups", "فرق بين المجموعات");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    }
  }

  if (result.analysis === "correlation") {
    const t = find("correlation_pairs");
    const col = t?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
    const strong = t?.rows.map((row, i) => ({ row, r: at(t, i, "r") ?? 0, p: at(t, i, col) ?? 1 })) ?? [];
    const found = strong.filter((x) => x.p < 0.05);
    found.slice(0, 8).forEach(({ row, r, p }) => {
      const [a, b] = row.label.names;
      const small = Math.abs(r) < SMALL_R;
      say(
        `“${a}” and “${b}” ${r > 0 ? "tend to go up together" : "move in opposite directions"} (r = ${num("r", r)}, ${pText(p)}).${small ? " The relationship is very weak." : ""}`,
        `«${a}» و«${b}» ${r > 0 ? "يزيدان معًا في الغالب" : "يتحركان في اتجاهين متعاكسين في الغالب"} (${ltr(`r = ${formatNumber("r", r)}`, locale)}، ${pText(p)}).${small ? " لكن العلاقة ضعيفة جدًا." : ""}`,
      );
    });
    if (found.length > 8) say("The rest are in the table.", "والباقي في الجدول.");
    if (found.length === 0) say(...notEnough("a relationship", "علاقة"));
    else say("A relationship does not mean that one causes the other.", "وجود علاقة لا يعني أن أحدهما سبب للآخر.");
    if (col === "p_holm") {
      say(
        `${strong.length} relationships were tested together, so these p-values are adjusted (Holm).`,
        `تم اختبار ${strong.length} علاقات معًا، ولذلك تم تعديل القيم الاحتمالية بطريقة هولم.`,
      );
    }
  }

  if (result.analysis === "regression") {
    const r2 = at(find("model"), 0, "r2");
    const p = at(find("anova"), 0, "p");
    if (r2 !== null && p !== null) {
      const share = ltr(`${(100 * r2).toFixed(1)}%`, locale);
      if (p < 0.05) {
        say(
          `Together, these factors account for ${share} of the differences in “${outcome}” (${pText(p)}).`,
          `ترتبط هذه العوامل معًا بنسبة ${share} من التباين في «${outcome}» (${pText(p)}).`,
        );
        const t = find("coefficients");
        const names = t?.rows
          .filter((r, i) => r.label.key !== "constant" && (at(t, i, "p") ?? 1) < 0.05)
          .map((r) => label(r.label));
        if (names && names.length > 0) {
          say(
            `Factors related to it when the others are held constant: ${names.join("; ")}.`,
            `العوامل المرتبطة بها مع تثبيت باقي العوامل: ${names.join("، ")}.`,
          );
        }
        say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
      } else {
        const [e, r] = notEnough("a relationship between these factors and the result", "علاقة بين هذه العوامل والنتيجة");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    }
  }

  if (result.analysis === "reliability") {
    const alpha = at(find("reliability"), 0, "alpha");
    if (alpha !== null) {
      const a = num("alpha", alpha);
      if (alpha > HIGH_ALPHA) {
        say(`Alpha is ${a}, which is very high. Some items may repeat each other.`, `قيمة ألفا ${a}، وهي مرتفعة جدًا. قد تكون بعض الفقرات مكررة المعنى.`);
      } else if (alpha >= LOW_ALPHA) {
        say(`Alpha is ${a}, above the usual guideline of 0.70.`, `قيمة ألفا ${a}، وهي أعلى من الحد الإرشادي المعتاد ${ltr("0.70", locale)}.`);
      } else {
        say(
          `Alpha is ${a}, below the usual guideline of 0.70. Axes with few items usually score lower.`,
          `قيمة ألفا ${a}، وهي أقل من الحد الإرشادي المعتاد ${ltr("0.70", locale)}. المحاور قليلة الفقرات تكون قيمتها أقل في العادة.`,
        );
      }
      if (result.rowsUsed < 30) say("With fewer than 30 people, this value is not stable.", "عدد الأشخاص أقل من 30، لذلك هذه القيمة غير مستقرة.");
    }
  }

  const noteNames = (code: string) =>
    result.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] ?? n.detail.key);
  const NOTES: Record<string, (names: string) => Pair> = {
    tiny_groups: () => ["A group has fewer than 5 people. Use this result as a description only.", "توجد مجموعة فيها أقل من 5 أشخاص. استخدم النتيجة للوصف فقط."],
    small_groups: () => ["A group has fewer than 10 people. The confidence interval matters more than the p-value.", "توجد مجموعة فيها أقل من 10 أشخاص. فترة الثقة هنا أهم من القيمة الاحتمالية."],
    group_without_spread: (x) => [`Everyone in “${x}” has the same value, so Welch's test is not available.`, `كل القيم في مجموعة «${x}» متساوية، لذلك لا يتوفر اختبار ولش.`],
    reversed_item: (x) => [`These items go against the rest: ${x}. They may be worded in reverse, so check their text.`, `هذه الفقرات تسير عكس باقي الفقرات: ${x}. قد تكون صياغتها عكسية، فراجع نصها.`],
    weak_item: (x) => [`These items are only weakly linked to the rest: ${x}. Review their meaning.`, `هذه الفقرات ارتباطها بالباقي ضعيف: ${x}. راجع معناها.`],
    reference_group: (x) => [`Text groups are compared with: ${x}.`, `تتم مقارنة الفئات بالفئة المرجعية: ${x}.`],
    raised_vif: (x) => [`“${x}” overlaps with the other factors.`, `عامل «${x}» يتداخل مع العوامل الأخرى.`],
    high_vif: (x) => [`“${x}” overlaps strongly with the other factors, so their separate values are not dependable.`, `عامل «${x}» يتداخل بشدة مع العوامل الأخرى، لذلك لا يُعتمد على قيمة كل عامل وحده.`],
    few_rows_per_predictor: (x) => [`The sample is small for this many factors. About ${x} people are advised.`, `العينة صغيرة بالنسبة إلى عدد العوامل. العدد المقترح ${x} شخصًا تقريبًا.`],
  };
  for (const [code, text] of Object.entries(NOTES)) {
    const names = noteNames(code);
    if (names.length > 0) paragraphs.push(L(text(names.join(locale === "ar" ? "، " : ", "))));
  }

  /** Columns with nothing in them, such as a relative weight for answers that start at 0, are left out. */
  const filled = (t: ShownTable): ShownTable => {
    const keep = t.columns.map((c, i) => !["weight", "rank", "level"].includes(c.format) || t.rows.some((r) => r.cells[i] !== null));
    return { ...t, columns: t.columns.filter((_, i) => keep[i]), rows: t.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => keep[i]) })) };
  };
  const tableName = (id: string) => {
    if (!TABLES[id]) return id;
    const [en, ar] = TABLES[id];
    return locale === "en" ? en : OUR_TABLES.has(id) ? ar : `${ar} (${en})`;
  };
  const tables = inSpssOrder(result).map(filled).map((t) => {
    const isLevel = (i: number) => t.columns[i].format === "level";
    const subject = t.subject ? `: ${label(t.subject)}` : "";
    return {
      title: `${tableName(t.id)}${subject}`,
      headers: ["", ...t.columns.map((c) => heading(c.label))],
      rows: t.rows.map((row) => [
        [row.about && label(row.about), label(row.label)].filter(Boolean).join(": "),
        ...row.cells.map((v, i) => {
          if (Array.isArray(v)) return v.map(label).join(locale === "ar" ? "، " : ", ");
          return isLevel(i) ? levelText(label(t.subject ?? row.label), v) : formatNumber(row.format ?? t.columns[i].format, v);
        }),
      ]),
      // The 1 of a column with itself is written as a word, but it is a number too.
      numbers: t.rows.map((row) => row.cells.map((v, i) => (Array.isArray(v) ? (v.map(label).join() === "1" ? 1 : null) : isLevel(i) ? null : v))),
    };
  });

  const excluded = result.rowsTotal - result.rowsUsed;
  const footnotes = [
    locale === "ar"
      ? `عدد الصفوف في الملف: ${result.rowsTotal}. المستخدم: ${result.rowsUsed}. المستبعد لنقص الإجابات: ${excluded}.`
      : `Rows in the file: ${result.rowsTotal}. Used: ${result.rowsUsed}. Left out for missing answers: ${excluded}.`,
  ];
  if (excluded > MANY_EXCLUDED * result.rowsTotal) {
    footnotes.push(
      L(["More than 5% of the rows were left out. Check that these people are not different from the rest.", "تم استبعاد أكثر من 5% من الصفوف. تأكد أن أصحابها لا يختلفون عن الباقين."]),
    );
  }
  if (find("t_test")?.rows.some((r) => r.label.key === "welch")) {
    const row = L(WORDS.unequal);
    footnotes.push(
      L([
        `The sentence uses the row “${row}”. Levene's test is shown for information and does not choose the row.`,
        `الجملة المكتوبة تعتمد على صف «${row}». اختبار ليفين معروض للعلم، ولا يحدد الصف المستخدم.`,
      ]),
    );
  }
  if (find("effect_size")?.rows.some((r) => r.label.key === "cohen_d")) {
    footnotes.push(L(["Cohen's d: first group minus second, divided by the pooled standard deviation.", "كوهين د: المجموعة الأولى ناقص الثانية، مقسومًا على الانحراف المعياري المشترك."]));
  }
  if (result.analysis === "correlation") {
    const name = result.method === "pearson" ? L(["Pearson correlation.", "معامل ارتباط بيرسون."]) : L(["Spearman correlation.", "معامل ارتباط سبيرمان."]);
    const rows = result.completeRows
      ? L(["Only people who answered every chosen column are included.", "الحساب لمن أجاب عن كل الأعمدة المختارة فقط."])
      : L(["Each pair uses everyone who answered both.", "كل زوج محسوب لكل من أجاب عن العمودين."]);
    footnotes.push(`${name} ${rows}`);
  }
  if (result.analysis === "descriptives" && find("descriptives")) {
    footnotes.push(L(["Quartiles use definition 6, the one SPSS documents.", "الربيعات محسوبة بالتعريف السادس، وهو المذكور في وثائق SPSS."]));
  }
  if (result.missingCodes.length > 0) {
    const codes = result.missingCodes.map((m) => `${m.column} (${ltr(String(m.value), locale)})`).join(locale === "ar" ? "، " : ", ");
    footnotes.push(locale === "ar" ? `قيم اعتُبرت بلا إجابة: ${codes}.` : `Values treated as no answer: ${codes}.`);
  }
  const comma = locale === "ar" ? "، " : ", ";
  const { codings, reversed, scores } = result.preparation;
  for (const answers of codings) {
    const text = answers.map((a) => `${a.text} = ${a.value === null ? L(["no answer", "بلا إجابة"]) : ltr(String(a.value), locale)}`).join(comma);
    footnotes.push(locale === "ar" ? `أرقام الإجابات: ${text}.` : `Numbers of the answers: ${text}.`);
  }
  if (reversed.length > 0) {
    const names = reversed.map((r) => r.name).join(comma);
    footnotes.push(
      locale === "ar"
        ? `فقرات عُكست درجاتها (أقل رقم + أعلى رقم - الإجابة): ${names}.`
        : `Items whose answers were reversed (lowest + highest - answer): ${names}.`,
    );
    if (result.analysis === "item_table") {
      footnotes.push(
        L([
          "For reversed items, the counts show what people answered; the mean, weight and level are calculated after reversing.",
          "في الفقرات المعكوسة، التكرارات كما أجاب الناس، أما المتوسط والوزن النسبي والمستوى فمحسوبة بعد العكس.",
        ]),
      );
    }
  }
  for (const s of scores) {
    const share = ltr(`${Math.round(100 * s.minAnswered)}%`, locale);
    footnotes.push(
      locale === "ar"
        ? `درجة «${s.name}»: متوسط ${s.items} فقرات لمن أجاب عن ${share} منها على الأقل. درجات محسوبة من بعض الفقرات: ${s.partial}. بلا درجة: ${s.unscored}.`
        : `Score “${s.name}”: the mean of ${s.items} items for people who answered at least ${share} of them. Scores from part of the items: ${s.partial}. Without a score: ${s.unscored}.`,
    );
  }
  if (result.analysis === "item_table") {
    if (scores.some((s) => s.min === 1)) {
      footnotes.push(
        L([
          "Relative weight: the mean as a percentage of the highest answer. Its lowest possible value is not 0%, because the lowest answer is 1.",
          "الوزن النسبي: المتوسط كنسبة من أعلى إجابة. أقل قيمة ممكنة له ليست صفرًا، لأن أقل إجابة هي 1.",
        ]),
      );
    }
    for (const range of new Set(scores.map((s) => `${s.min},${s.max}`))) {
      const [min, max] = range.split(",").map(Number);
      const k = max - min + 1;
      if (!LEVELS[k]) continue;
      const bands = LEVELS[k].map((pair, i) => `${L(pair)} ${ltr(`≤ ${(min + ((i + 1) * (k - 1)) / k).toFixed(2)}`, locale)}`).join(comma);
      footnotes.push(
        locale === "ar"
          ? `حدود المستويات (عُرف وصفي شائع، وليست اختبارًا): ${bands}.`
          : `Limits of the levels (a common descriptive convention, not a test): ${bands}.`,
      );
    }
  }
  const sheet = result.sheet ? ` (${result.sheet})` : "";
  const day = result.ranAt.slice(0, 10);
  const hash = result.fileSha256.slice(0, 12);
  footnotes.push(
    locale === "ar"
      ? `الملف: ${result.fileName}${sheet}، بصمته ${ltr(hash, locale)}. الحساب ببرنامج R إصدار ${ltr(result.rVersion, locale)} وThesis Studio إصدار ${ltr(result.appVersion, locale)} بتاريخ ${ltr(day, locale)}.`
      : `File: ${result.fileName}${sheet}, fingerprint ${hash}. Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion} on ${day}.`,
  );

  const about = [result.outcome, result.group].filter(Boolean).join(locale === "ar" ? " حسب " : " by ");
  return { locale, title: about ? `${L(TITLES[result.analysis])}: ${about}` : L(TITLES[result.analysis]), paragraphs, tables, footnotes };
}
