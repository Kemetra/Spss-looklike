import { quoted } from "../i18n/mends";
import { isClear } from "./chosenSettings";
import type { AnalysisKind, AnalysisReport, DataAnalysisResult, ReportFigure, Written } from "../types/dataAnalysis";

/**
 * Drawings of tables. Every number and its text is a cell of a table of the report, so nothing is calculated or rounded again:
 * a drawing says what the table says, to the eye.
 */
type Pair = readonly [en: string, ar: string];
type Table = AnalysisReport["tables"][number];

/** A table by the names of its columns and rows. */
interface Shown {
  id: string;
  about: string;
  columns: string[];
  keys: string[];
  names: string[];
  headers: string[];
  number: (row: number, column: string) => number | null;
  text: (row: number, column: string) => string;
  /** The number of a cell with its text. */
  cell: (row: number, column: string) => Written | null;
}

function shownOf(table: Table): Shown[] {
  const { of, numbers } = table;
  if (!of || !numbers) return [];
  const at = (column: string) => of.columns.indexOf(column);
  const number = (row: number, column: string) => (at(column) < 0 ? null : (numbers[row]?.[at(column)] ?? null));
  const text = (row: number, column: string) => (at(column) < 0 ? "" : (table.rows[row]?.[at(column) + 1] ?? ""));
  return [
    {
      id: of.id,
      about: table.about ?? "",
      columns: of.columns,
      keys: of.rows,
      names: table.rows.map((r) => r[0]),
      headers: table.headers.slice(1),
      number,
      text,
      cell: (row, column) => {
        const value = number(row, column);
        return value === null || text(row, column) === "" ? null : { value, text: text(row, column) };
      },
    },
  ];
}

/** Tables of estimates: which column is the estimate, where its interval stands, and which other columns are written beside it. */
interface Estimates {
  only?: AnalysisKind[];
  value: string;
  low: string;
  high: string;
  beside?: string[];
  /** What the numbers are called over their column, where the heading of the table is too long. */
  head?: Pair;
  /** The value of no difference; null for numbers that have none. */
  none: number | null | ((t: Shown) => number | null);
  /** What the line at `none` says, where it is not "no effect". */
  guide?: Pair;
  ratio?: boolean;
  name: Pair;
  caption: Pair;
  /** The columns that decide what is clear: the first one that the table has. Without them, the interval decides. */
  decided?: string[];
  /** Fewer rows say nothing as a drawing. */
  least?: number;
  /** After the number, such as %. */
  unit?: string;
  /** Rows that belong in the drawing. */
  keep?: (key: string, t: Shown) => boolean;
  again?: boolean;
  /** The caption names the rows that have a number and no interval, which are not drawn. */
  saysGaps?: boolean;
}

const UNITS: Pair = [
  "Each number is in the units of its own factor, so the lengths of two rows cannot be compared. The standardised column can.",
  "كل رقم بوحدة عامله هو، لذلك لا يُقارن بُعد صفين عن الخط ببعضهما، والمقارنة تكون بالعمود المعياري.",
];
const HELD: Pair = ["The other factors are held constant.", "العوامل الأخرى ثابتة."];
const ODDS: Pair = [
  "To the right of the line, the odds are higher when the factor is higher; to the left, they are lower. The other factors are held constant.",
  "على يمين الخط تزيد الأرجحية كلما زاد العامل، وعلى يساره تقل. والعوامل الأخرى ثابتة.",
];
const HOLM: Pair = [
  "A filled circle is a clear difference after the Holm correction for several comparisons, and a hollow one means not enough evidence. The lines are the 95% intervals before that correction.",
  "الدائرة الممتلئة فرق واضح بعد تصحيح هولم لتعدد المقارنات، والمفرغة تعني أنه لا توجد أدلة كافية. والخطوط هي فترات الثقة قبل هذا التصحيح.",
];
const PAIRS: Pair = ["The differences between each two groups with their 95% intervals", "الفرق بين كل مجموعتين مع فترات الثقة 95%"];
const RIGHT: Pair = ["To the right of the line, the first of the two is higher.", "على يمين الخط يكون الأول من الاثنين هو الأعلى."];
const AGREE: Pair = ["The dashed line at 0 means no agreement beyond chance.", "الخط المتقطع عند 0 يعني أنه لا يوجد اتفاق أكثر من الصدفة."];
const NO_LINK: Pair = ["The dashed line at 0 means no relationship.", "الخط المتقطع عند 0 يعني أنه لا توجد علاقة."];
const SAME: Pair = ["The dashed line at 0 means no difference.", "الخط المتقطع عند 0 يعني أنه لا يوجد فرق."];
const both = (a: Pair, b: Pair): Pair => [`${a[0]} ${b[0]}`, `${a[1]} ${b[1]}`];

const ESTIMATES: Record<string, Estimates> = {
  coefficients: { only: ["regression"], value: "b", low: "ci_low", high: "ci_high", beside: ["beta", "p"], none: 0, name: ["Regression coefficients with their 95% intervals", "معاملات الانحدار مع فترات الثقة 95%"], caption: UNITS },
  nested_coefficients: { value: "b", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, name: ["Coefficients of the model with their 95% intervals", "معاملات النموذج مع فترات الثقة 95%"], caption: HELD },
  nested_by_place: { value: "b", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, name: ["Coefficients of the model with their 95% intervals by place (CR2)", "معاملات النموذج مع فترات الثقة 95% حسب المكان (CR2)"], caption: HELD },
  missing_coefficients: { value: "b", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, name: ["Regression coefficients with their 95% intervals", "معاملات الانحدار مع فترات الثقة 95%"], caption: HELD },
  block_coefficients: {
    value: "b", low: "ci_low", high: "ci_high", beside: ["beta", "p"], none: 0,
    name: ["Coefficients of the last step with their 95% intervals", "معاملات الخطوة الأخيرة مع فترات الثقة 95%"],
    caption: UNITS,
    keep: (key, t) => key.split("|")[0] === t.keys[t.keys.length - 1].split("|")[0],
  },
  logit_coefficients: { value: "odds", low: "odds_low", high: "odds_high", beside: ["p"], head: ["Odds ratio", "OR"], none: 1, ratio: true, name: ["Odds ratios with their 95% intervals", "نسب الأرجحية (OR) مع فترات الثقة 95%"], caption: ODDS },
  ordered_coefficients: {
    value: "odds", low: "odds_low", high: "odds_high", beside: ["p"], head: ["Odds ratio", "OR"], none: 1, ratio: true,
    name: ["Odds ratios of a higher answer, with their 95% intervals", "نسب الأرجحية (OR) لإجابة أعلى مع فترات الثقة 95%"],
    caption: ODDS,
  },
  unordered_coefficients: {
    value: "odds", low: "odds_low", high: "odds_high", beside: ["p"], head: ["Odds ratio", "OR"], none: 1, ratio: true,
    name: ["Odds ratios of each answer, with their 95% intervals", "نسب الأرجحية (OR) لكل إجابة مع فترات الثقة 95%"],
    caption: ODDS,
  },
  count_coefficients: {
    value: "rate_ratio", low: "ratio_low", high: "ratio_high", beside: ["p"], head: ["Rate ratio", "RR"], none: 1, ratio: true,
    name: ["Rate ratios with their 95% intervals", "نسب المعدلات مع فترات الثقة 95%"],
    caption: ["To the right of the line, the expected count is higher when the factor is higher; to the left, it is lower. The other factors are held constant.", "على يمين الخط يزيد العدد المتوقع كلما زاد العامل، وعلى يساره يقل. والعوامل الأخرى ثابتة."],
  },
  cox_coefficients: {
    value: "hazard_ratio", low: "hazard_low", high: "hazard_high", beside: ["p"], head: ["Hazard ratio", "HR"], none: 1, ratio: true,
    name: ["Hazard ratios with their 95% intervals", "نسب الخطورة (HR) مع فترات الثقة 95%"],
    caption: ["To the right of the line, it happens sooner when the factor is higher; to the left, later. The other factors are held constant.", "على يمين الخط يحدث ذلك أسرع كلما زاد العامل، وعلى يساره أبطأ. والعوامل الأخرى ثابتة."],
  },
  chances: {
    value: "chance_percent", low: "low_percent", high: "high_percent", none: null, unit: "%",
    name: ["The expected chance at a low and a high value of each factor", "الاحتمال المتوقع عند قيمة منخفضة وقيمة مرتفعة لكل عامل"],
    caption: ["The circle is the expected chance in percent, and the line around it is its 95% interval. The more the two rows of a factor differ, the more the chance goes with it.", "الدائرة هي الاحتمال المتوقع بالنسبة المئوية، والخط حولها هو فترة الثقة 95%. وكلما زاد الفرق بين صفي العامل، زاد ارتباط الاحتمال به."],
    again: true,
  },
  count_scenes: {
    value: "count", low: "count_low", high: "count_high", none: null,
    name: ["The expected count at different values of each factor", "العدد المتوقع عند قيم مختلفة لكل عامل"],
    caption: ["The circle is the expected count, and the line around it is its 95% interval.", "الدائرة هي العدد المتوقع، والخط حولها هو فترة الثقة 95%."],
    again: true,
  },
  partial_pairs: {
    value: "r_partial", low: "ci_low", high: "ci_high", beside: ["r_plain", "p_holm"], head: ["r, held", "r بعد التثبيت"], none: 0, decided: ["p_holm", "p"], least: 1,
    name: ["Correlations with the other columns held constant", "الارتباطات بعد تثبيت الأعمدة الأخرى"],
    caption: ["The circle is the correlation after the other columns are held constant, and the line around it is its 95% interval. The number beside it is the correlation before that.", "الدائرة هي الارتباط بعد تثبيت الأعمدة الأخرى، والخط حولها هو فترة الثقة 95%. والرقم المجاور هو الارتباط قبل التثبيت."],
    guide: NO_LINK,
  },
  known_tests: {
    value: "cohen_d", low: "effect_low", high: "effect_high", beside: ["diff", "p_holm"], head: ["Cohen's d", "Cohen's d"], none: 0, decided: ["p_holm", "p"], least: 1,
    name: ["How far the averages lie from the known number", "بُعد المتوسطات عن الرقم المعروف"],
    caption: ["The circle is the distance in standard deviations (Cohen's d), and the line around it is its 95% interval.", "الدائرة هي البعد بوحدة الانحراف المعياري (Cohen's d)، والخط حولها هو فترة الثقة 95%."],
    guide: ["The dashed line at 0 is the known number.", "الخط المتقطع عند 0 هو الرقم المعروف."],
  },
  known_share: {
    value: "share_percent", low: "low_percent", high: "high_percent", beside: ["known_percent", "p"], unit: "%", least: 1, decided: ["p"],
    none: (t) => (t.keys.every((_, i) => t.number(i, "known_percent") === t.number(0, "known_percent")) ? t.number(0, "known_percent") : null),
    name: ["The percentage in the sample beside the known one", "النسبة في العينة بجانب النسبة المعروفة"],
    caption: ["The circle is the percentage in the sample, and the line around it is its 95% interval.", "الدائرة هي النسبة في العينة، والخط حولها هو فترة الثقة 95%."],
    guide: ["The dashed line is the known percentage.", "الخط المتقطع هو النسبة المعروفة."],
  },
  icc: {
    value: "icc", low: "ci_low", high: "ci_high", saysGaps: true, beside: ["p"], none: 0, decided: ["p"],
    name: ["Agreement of the raters (ICC) with its 95% intervals", "اتفاق المحكمين (ICC) مع فترات الثقة 95%"],
    caption: ["The closer to 1, the stronger the agreement. Each row answers another question, so only the row of the study counts.", "كلما اقترب الرقم من 1 كان الاتفاق أقوى. كل صف يجيب عن سؤال مختلف، فالمهم هو الصف الذي يناسب الدراسة."],
    guide: AGREE,
  },
  twice_icc: {
    value: "icc", low: "ci_low", high: "ci_high", saysGaps: true, beside: ["p"], none: 0, decided: ["p"],
    name: ["Agreement of the two times (ICC) with its 95% intervals", "اتفاق المرتين (ICC) مع فترات الثقة 95%"],
    caption: ["The closer to 1, the steadier the scores. Each row answers another question, so only the row of the study counts.", "كلما اقترب الرقم من 1 كانت الدرجات أثبت. كل صف يجيب عن سؤال مختلف، فالمهم هو الصف الذي يناسب الدراسة."],
    guide: AGREE,
  },
  kappa: {
    value: "kappa", low: "ci_low", high: "ci_high", beside: ["agree_percent", "p"], none: 0, decided: ["p"], least: 1,
    name: ["Agreement of the two raters (kappa) with its 95% interval", "اتفاق المحكمَين (كابا) مع فترة الثقة 95%"],
    caption: ["The closer to 1, the stronger the agreement.", "كلما اقترب الرقم من 1 كان الاتفاق أقوى."],
    guide: AGREE,
  },
  games_howell: { value: "diff", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"], name: PAIRS, caption: RIGHT, guide: SAME, again: true },
  tukey: { value: "diff", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"], name: PAIRS, caption: RIGHT, guide: SAME, again: true },
  adjusted_pairs: { value: "diff", low: "ci_low", high: "ci_high", beside: ["p_holm"], none: 0, decided: ["p_holm", "p"], name: PAIRS, caption: both(RIGHT, HOLM), guide: SAME, again: true },
  repeated_pairs: {
    value: "diff", low: "ci_low", high: "ci_high", beside: ["p_holm"], none: 0, decided: ["p_holm", "p"],
    name: ["The differences between each two measurements with their 95% intervals", "الفرق بين كل قياسين مع فترات الثقة 95%"],
    caption: both(RIGHT, HOLM),
    guide: SAME,
  },
  paired_test: {
    value: "diff", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"], least: 1,
    name: ["The average difference between the two measurements", "متوسط الفرق بين القياسين"],
    caption: ["The circle is the average difference, and the line around it is its 95% interval. To the right of the line, the first measurement is higher.", "الدائرة هي متوسط الفرق، والخط حولها هو فترة الثقة 95%. وعلى يمين الخط يكون القياس الأول هو الأعلى."],
    guide: SAME,
  },
  weighted_gaps: { value: "diff", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"], name: PAIRS, caption: RIGHT, guide: SAME },
  fair_means: {
    value: "diff", low: "ci_low", high: "ci_high", beside: ["p_holm"], none: 0, decided: ["p_holm", "p"],
    name: ["The averages of the axes against the first group", "متوسطات المحاور مقارنة بالمجموعة الأولى"],
    caption: both(["To the right of the line, this group is higher than the first one.", "على يمين الخط تكون هذه المجموعة أعلى من الأولى."], HOLM),
    guide: SAME,
  },
  turning_slopes: {
    value: "b", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"],
    name: ["The slope before and after the point, with 95% intervals", "ميل العلاقة قبل النقطة وبعدها مع فترات الثقة 95%"],
    caption: ["The farther from the line, the steeper the relationship.", "كلما ابتعد الرقم عن الخط كانت العلاقة أشد ميلًا."],
    again: true,
  },
  conditional: {
    value: "b", low: "ci_low", high: "ci_high", beside: ["p"], none: 0, decided: ["p"],
    name: ["The relationship at different values, with 95% intervals", "العلاقة عند قيم مختلفة مع فترات الثقة 95%"],
    caption: ["Each row is the slope of one of the lines.", "كل صف هو ميل خط من الخطوط."],
    again: true,
  },
  conditional_indirect: {
    value: "b", low: "boot_low", high: "boot_high", none: 0,
    name: ["The indirect relationship at different values, with 95% intervals", "العلاقة غير المباشرة عند قيم مختلفة مع فترات الثقة 95%"],
    caption: ["Whether these differ is what the test of the change says, not whether each leaves out zero.", "اختبار التغير هو الذي يبين هل تختلف هذه القيم، وليس خلو كل فترة من الصفر."],
    again: true,
  },
  without_one: {
    value: "b", low: "b_lowest", high: "b_highest", beside: ["p"], head: ["B [lowest, highest]", "B [الأقل، الأعلى]"], none: 0, decided: ["p"], least: 1,
    name: ["How much one person can move each coefficient", "كم يغيّر شخص واحد كل معامل"],
    caption: ["The circle is the coefficient. The line is no confidence interval: it runs from the lowest to the highest coefficient that appears when one person at a time is taken away.", "الدائرة هي المعامل. والخط ليس فترة ثقة، بل يمتد من أقل إلى أعلى معامل يظهر عند إبعاد شخص واحد في كل مرة."],
  },
  choice_counts: {
    value: "people_percent", low: "low_percent", high: "high_percent", none: null, unit: "%",
    name: ["How many people made each choice", "نسبة من اختار كل اختيار"],
    caption: ["The circle is the percentage of the people, and the line around it is its 95% interval. The percentages can add up to more than 100 where a person may make several choices.", "الدائرة هي نسبة الأشخاص، والخط حولها هو فترة الثقة 95%. وقد يزيد مجموع النسب عن 100 إذا كان للشخص أن يختار أكثر من اختيار."],
  },
  gone_gaps: {
    value: "cohen_d", low: "effect_low", high: "effect_high", beside: ["p_holm"], none: 0, decided: ["p_holm", "p"],
    name: ["How far the missing or late people stand from the others (Cohen's d)", "بُعد الغائبين أو المتأخرين عن غيرهم (كوهين د)"],
    caption: both(["The circle is the difference in standard deviations, and the line around it is its 95% interval. To the right of the dashed line, the missing or late people are higher.", "الدائرة هي الفرق بالانحراف المعياري، والخط حولها هو فترة الثقة 95%. وعلى يمين الخط المتقطع يكون الغائبون أو المتأخرون أعلى."], HOLM),
    guide: SAME,
  },
  asked_groups: {
    value: "sample_percent", low: "low_percent", high: "high_percent", beside: ["known_percent"], none: null, unit: "%",
    name: ["The groups in the sample beside the numbers that are known", "المجموعات في العينة بجانب الأرقام المعروفة"],
    caption: ["The circle is the percentage in the sample, and the line around it is its 95% interval. The number beside it is the one that is known.", "الدائرة هي النسبة في العينة، والخط حولها هو فترة الثقة 95%. والرقم المجاور هو النسبة المعروفة."],
  },
  weighted_shares: {
    value: "weighted_percent", low: "low_percent", high: "high_percent", beside: ["sample_percent"], none: null, unit: "%",
    name: ["The percentages with weights", "النسب بعد الأوزان"],
    caption: ["The circle is the percentage with weights, and the line around it is its 95% interval. The number beside it is the percentage in the sample as it is.", "الدائرة هي النسبة بعد الأوزان، والخط حولها هو فترة الثقة 95%. والرقم المجاور هو النسبة في العينة كما هي."],
  },
  weighted_groups: {
    value: "weighted_mean", low: "ci_low", high: "ci_high", beside: ["plain_mean"], none: null,
    name: ["The averages of the groups with weights", "متوسطات المجموعات بعد الأوزان"],
    caption: ["The circle is the average with weights, and the line around it is its 95% interval. The number beside it is the average without weights.", "الدائرة هي المتوسط بعد الأوزان، والخط حولها هو فترة الثقة 95%. والرقم المجاور هو المتوسط بدون أوزان."],
  },
};
/** Of these, only the first that the result has: the others compare the same groups in another way. */
const ONE_OF = ["games_howell", "tukey"];
/** Averages without intervals: the drawing shows how far people lie from them. */
const SPREADS: Record<string, Pair> = {
  group_stats: ["The average of each group and how far people lie from it", "متوسط كل مجموعة ومدى تباعد الأشخاص عنه"],
  repeated_stats: ["The average of each measurement and how far people lie from it", "متوسط كل قياس ومدى تباعد الأشخاص عنه"],
  judge_stats: ["The average mark of each rater and how far the marks lie from it", "متوسط درجات كل محكم ومدى تباعد الدرجات عنه"],
};

/** More rows than this make a drawing too long to read. */
const MOST = 30;
/** More differences than this are read better in the table. */
const MOST_PAIRS = 15;
/** More tables of one kind than this would bury the result. */
const MOST_ALIKE = 6;

/** A heading without the English term that stands beside it in the table: a drawing has little room. */
const shortHeading = (text: string) => /\(([^()]+)\)$/.exec(text)?.[1] ?? text;
/** "Male %" and "3 (count)" are "Male" and "3" where the drawing says what the numbers are. */
const bare = (header: string) => header.replace(/\s*(%|\((count|العدد)\))$/, "");

/** The name of a table for the drawing that was made from it. */
export const tableName = (id: string, about = "") => `${id}|${about}`;

/** The drawings of the tables of a result. `drawn`: what its report has drawn already. */
export function tableFigures(result: DataAnalysisResult, tables: Table[], locale: "ar" | "en", drawn: ReportFigure[]): ReportFigure[] {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  // The marks keep "95% CI" in its own order beside an Arabic word.
  const interval = L(["[95% CI]", "\u200e[95% CI]\u200e"]);
  const shown = tables.flatMap(shownOf);
  const of = (id: string) => shown.filter((t) => t.id === id);
  const made: ReportFigure[] = [];
  /** Each drawing keeps the table that it was made from, so that a chapter can put the two together. */
  const from = (t: Shown, figures: ReportFigure[]) => figures.map((f) => ({ ...f, drawnFrom: tableName(t.id, t.about) }));
  const add = (t: Shown, ...figures: ReportFigure[]) => made.push(...from(t, figures));
  const titled = (name: Pair, t: Shown) => (t.about ? `${L(name)}: ${t.about}` : L(name));
  const range = (rows: number) => Array.from({ length: rows }, (_, i) => i);

  // ---- Estimates with their intervals
  /** A group says little without its column and the group it is compared with. */
  const reference = result.notes.flatMap((n) => (n.code === "reference_group" && n.detail ? [n.detail] : []));
  const nameOf = (key: string, name: string) => {
    const factor = result.analysis === "regression" || result.analysis === "nested" || result.analysis === "missing_answers" ? result.factors?.find((f) => key.startsWith(`${f.key}=`)) : undefined;
    if (!factor) return name;
    const against = reference.find((d) => d.key?.startsWith(`${factor.key}=`))?.names[0];
    return `${factor.name}: ${against ? L([`${name} vs ${against}`, `${name} مقارنة بـ${against}`]) : name}`;
  };
  const estimates = (plan: Estimates, t: Shown): ReportFigure[] => {
    if (![plan.value, plan.low, plan.high].every((c) => t.columns.includes(c))) return [];
    const none = typeof plan.none === "function" ? plan.none(t) : plan.none;
    const unit = plan.unit ?? "";
    const beside = (plan.beside ?? []).flatMap((c) => (t.columns.includes(c) ? [c] : c === "p_holm" && t.columns.includes("p") ? ["p"] : []));
    const decided = plan.decided?.find((c) => t.columns.includes(c));
    const rows = range(t.keys.length).flatMap((i) => {
      const [value, low, high] = [plan.value, plan.low, plan.high].map((c) => t.number(i, c));
      if (/(^|\|)constant$/.test(t.keys[i]) || t.keys[i] === "total" || value === null || low === null || high === null || (plan.keep && !plan.keep(t.keys[i], t))) return [];
      // A ratio has no place for zero or for a number without an end.
      if (plan.ratio && !(value > 0 && low > 0 && Number.isFinite(high))) return [];
      const estimate = `${t.text(i, plan.value)}${unit} [${t.text(i, plan.low)}, ${t.text(i, plan.high)}]`;
      // The title says which step it is.
      const name = plan.keep ? t.names[i].replace(/^[^:]+: /, "") : nameOf(t.keys[i], t.names[i]);
      const p = decided ? t.number(i, decided) : null;
      const clear = none === null ? true : p !== null ? p < 0.05 : isClear(result, low - none, high - none, t.columns.includes("p") ? t.number(i, "p") : null);
      return [{ name, value, low, high, text: `${name}: ${estimate}`, clear, cells: [estimate, ...beside.map((c) => `${t.text(i, c)}${c.endsWith("_percent") ? "%" : ""}`)] }];
    });
    const gaps = plan.saysGaps ? range(t.keys.length).flatMap((i) => (t.number(i, plan.value) !== null && [plan.low, plan.high].some((c) => t.number(i, c) === null) ? [t.names[i]] : [])) : [];
    if (rows.length < (plan.least ?? 2) || rows.length > MOST) return [];
    const heading = (c: string) => (c === "p" ? "p" : c === "p_holm" ? L(["p (Holm)", "p (هولم)"]) : c === "beta" ? "β" : shortHeading(t.headers[t.columns.indexOf(c)]));
    const lines = plan.value === "b" && plan.low === "b_lowest" ? "" : ` ${interval}`;
    return [
      {
        type: "forest",
        title: titled(plan.name, t),
        caption: [L(plan.caption), gaps.length > 0 ? L([`Not drawn, because the table gives no interval: ${gaps.map((n) => quoted(n, "en")).join(", ")}.`, `بلا فترة ثقة في الجدول، لذلك لا يظهر في الرسم: ${gaps.map((n) => quoted(n, "ar")).join("، ")}.`]) : ""].filter(Boolean).join(" "),
        x: plan.head ? L(plan.head) : heading(plan.value),
        none,
        ...(plan.guide && none !== null ? { guide: L(plan.guide) } : {}),
        ...(plan.ratio ? { ratio: true } : {}),
        ...(plan.again ? { again: true } : {}),
        heads: [`${plan.head ? L(plan.head) : heading(plan.value)}${lines}`, ...beside.map(heading)],
        rows,
      },
    ];
  };
  const kept = ONE_OF.find((id) => of(id).length > 0);
  for (const [id, plan] of Object.entries(ESTIMATES)) {
    const list = of(id);
    // Without evidence of a turn, two slopes would look like one.
    if (id === "turning_slopes" && drawn.length === 0) continue;
    if ((plan.only && !plan.only.includes(result.analysis)) || list.length > MOST_ALIKE || (ONE_OF.includes(id) && id !== kept)) continue;
    for (const t of list) add(t, ...estimates(plan, t).filter((f) => f.type !== "forest" || !ONE_OF.includes(id) || f.rows.length <= MOST_PAIRS));
  }

  // ---- The whole, the direct and the indirect relationship on one scale
  const [effects, indirect] = [of("effects")[0], of("indirect")[0]];
  if (effects && indirect) {
    const row = (t: Shown, i: number, low: string, high: string, name: string) => {
      const [value, from, to] = [t.number(i, "b"), t.number(i, low), t.number(i, high)];
      if (value === null || from === null || to === null) return [];
      const estimate = `${t.text(i, "b")} [${t.text(i, low)}, ${t.text(i, high)}]`;
      return [{ name, value, low: from, high: to, text: `${name}: ${estimate}`, clear: isClear(result, from, to, t.number(i, "p")), cells: [estimate] }];
    };
    const rows = [...range(effects.keys.length).flatMap((i) => row(effects, i, "ci_low", "ci_high", effects.names[i])), ...range(indirect.keys.length).flatMap((i) => row(indirect, i, "boot_low", "boot_high", indirect.names[i]))];
    if (rows.length > 1 && rows.length <= MOST) {
      const name: Pair = ["The total, direct and indirect relationships with their 95% intervals", "العلاقة الكلية والمباشرة وغير المباشرة مع فترات الثقة 95%"];
      add(indirect, { type: "forest", title: L(name), caption: L(["All of them are B values in the units of the result, so they can be compared.", "كلها معاملات B بوحدة النتيجة، لذلك يمكن مقارنتها ببعضها."]), x: "B", none: 0, heads: [`B ${interval}`], rows });
    }
  }

  // ---- Averages and how far people lie from them
  if (![...drawn, ...made].some((f) => f.type === "forest" && f.none === null)) {
    for (const [id, name] of Object.entries(SPREADS)) {
      for (const t of of(id).slice(0, 1)) {
        const rows = range(t.keys.length).flatMap((i) => {
          const [mean, sd] = [t.number(i, "mean"), t.number(i, "sd")];
          if (mean === null || sd === null || t.keys[i] === "total") return [];
          return [{ name: t.names[i], value: mean, low: mean - sd, high: mean + sd, text: `${t.names[i]}: ${t.text(i, "mean")} (SD ${t.text(i, "sd")})`, clear: true, cells: [t.text(i, "mean"), t.text(i, "sd"), t.text(i, "n")] }];
        });
        if (rows.length > 1 && rows.length <= MOST)
          made.unshift(...from(t, [{
            type: "forest",
            title: L(name),
            caption: L(["The circle is the average. The line is no confidence interval: it reaches one standard deviation to each side.", "الدائرة هي المتوسط. والخط ليس فترة ثقة، بل يمتد انحرافًا معياريًا واحدًا على كل جانب."]),
            x: L(["Mean", "المتوسط"]),
            none: null,
            heads: [L(["Mean", "المتوسط"]), "SD", "N"],
            rows,
          }]));
      }
    }
  }

  // ---- Squares of numbers
  /** Rows such as "A - B" as the lower half of a square. */
  const half = (t: Shown, column: string): { columns: string[]; rows: Extract<ReportFigure, { type: "matrix" }>["rows"] } | null => {
    const raw = result.tables.find((x) => x.id === t.id);
    const pairs = t.keys.flatMap((key, i) => {
      const names = raw?.rows.find((r) => r.label.key === key)?.label.names;
      return names?.length === 2 ? [{ a: names[0], b: names[1], cell: t.cell(i, column) }] : [];
    });
    const all = [...new Set(pairs.flatMap((p) => [p.a, p.b]))];
    // Two columns with one name cannot be told apart.
    if (all.length < 3 || pairs.length !== (all.length * (all.length - 1)) / 2) return null;
    const cell = (a: string, b: string) => pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.cell ?? null;
    return { columns: all.slice(0, -1), rows: all.slice(1).map((name, i) => ({ name, cells: all.slice(0, -1).map((other, k) => (k <= i ? cell(name, other) : null)) })) };
  };
  const [pairs] = of("correlation_pairs");
  if (pairs) {
    const square = half(pairs, "r");
    if (square && square.columns.length <= 20) {
      // It draws the square table of the same numbers, where there is one.
      add(of("correlation_matrix")[0] ?? pairs, {
        type: "matrix",
        title: L(["The correlation of each two columns", "ارتباط كل عمودين"]),
        caption: L(["Darker means a stronger relationship, in either direction. The shade says how strong it is, not how clear the evidence is.", "كلما كان اللون أغمق كانت العلاقة أقوى، في أي من الاتجاهين. اللون يعبر عن قوة العلاقة، ولا يعبر عن وضوح الدليل عليها."]),
        ends: [-1, 1],
        ...square,
      });
    }
    const plan: Estimates = {
      value: "r", low: "ci_low", high: "ci_high", beside: [pairs.columns.includes("p_holm") ? "p_holm" : "p"], head: ["r", "r"], none: 0, decided: ["p_holm", "p"], least: 1,
      name: ["Correlations with their 95% intervals", "معاملات الارتباط مع فترات الثقة 95%"],
      caption: pairs.columns.includes("p_holm")
        ? ["The circle is the correlation. A filled one is clear after the Holm correction for several tests, and a hollow one means not enough evidence. The lines are the 95% intervals before that correction.", "الدائرة هي معامل الارتباط. الممتلئة نتيجة واضحة بعد تصحيح هولم لتعدد الاختبارات، والمفرغة تعني أنه لا توجد أدلة كافية. والخطوط هي فترات الثقة 95% قبل هذا التصحيح."]
        : ["The circle is the correlation, and the line around it is its 95% interval.", "الدائرة هي معامل الارتباط، والخط حولها هو فترة الثقة 95%."],
      guide: NO_LINK,
      again: Boolean(square),
    };
    add(pairs, ...estimates(plan, pairs).filter((f) => f.type !== "forest" || f.rows.length <= MOST_PAIRS));
  }
  for (const t of of("factor_loadings").slice(0, 1)) {
    const axes = t.columns.filter((c) => /^factor\d+$/.test(c));
    if (axes.length > 0 && t.keys.length <= 60) {
      add(t, {
        type: "matrix",
        title: L(["Which items go with which axis", "أي الفقرات تنتمي إلى أي محور"]),
        caption: L(["Each cell is the loading of an item on an axis. An item belongs where its row is darkest. An empty cell is a loading that the chosen settings hide.", "كل خانة هي تشبع الفقرة على المحور. تنتمي الفقرة إلى المحور الأغمق في صفها. والخانة الفارغة تشبع أخفته الإعدادات المختارة."]),
        columns: axes.map((c) => t.headers[t.columns.indexOf(c)]),
        rows: t.names.map((name, i) => ({ name, cells: axes.map((c) => t.cell(i, c)) })),
        ends: [-1, 1],
      });
    }
  }
  for (const t of of("kappa_pairs").slice(0, 1)) {
    const square = half(t, "kappa");
    if (square) {
      add(t, { type: "matrix", title: L(["The agreement of each two raters (kappa)", "اتفاق كل محكمَين (كابا)"]), caption: L(["The darker a cell above zero, the stronger the agreement of the two. Around zero, they agree as often as by chance.", "كلما كانت الخانة فوق الصفر أغمق كان اتفاق الاثنين أقوى. وحول الصفر يكون اتفاقهما بقدر الصدفة."]), ends: [-1, 1], ...square });
    }
  }
  for (const t of of("judge_table").slice(0, 1)) {
    const counts = t.columns.filter((c) => c.startsWith("count|"));
    const most = Math.max(...t.keys.flatMap((_, i) => counts.map((c) => t.number(i, c) ?? 0)));
    if (counts.length > 1 && counts.length <= 10 && most > 0) {
      add(t, {
        type: "matrix",
        title: L(["The answers of the two raters side by side", "إجابات المحكمَين معًا"]),
        caption: L(["Rows are the first rater and columns the second. The two agree on the cells of the diagonal.", "الصفوف للمحكم الأول والأعمدة للثاني. ويتفق الاثنان في خانات القطر."]),
        columns: counts.map((c) => bare(t.headers[t.columns.indexOf(c)])),
        rows: t.names.map((name, i) => ({ name, cells: counts.map((c) => t.cell(i, c)) })),
        ends: [0, most],
        again: true,
      });
    }
  }

  // ---- Parts of 100%
  const parts = (t: Shown, title: string, caption: Pair, ordered: boolean, again = false) => {
    const columns = t.columns.filter((c) => c.startsWith("percent|"));
    // Answers of a scale go from the lowest to the highest, whatever the order of the table.
    const code = (c: string) => Number(/=(-?[\d.]+)$/.exec(c)?.[1]);
    if (ordered && result.analysis === "item_table" && columns.every((c) => Number.isFinite(code(c)))) columns.sort((a, b) => code(a) - code(b));
    const rows = t.names.map((name, i) => ({ name, parts: columns.map((c) => t.cell(i, c)) })).filter((r) => r.parts.some(Boolean));
    const keys = columns.map((c) => bare(t.headers[t.columns.indexOf(c)]));
    if (columns.length < 2 || rows.length === 0 || rows.length > MOST) return;
    const more = again ? { again: true } : {};
    if (!ordered && columns.length > 4) {
      add(t, { type: "matrix", title, caption: L(caption), columns: keys, rows: rows.map((r) => ({ name: r.name, cells: r.parts })), ends: [0, 100], ...more });
    } else add(t, { type: "stacked", title, caption: L(caption), keys, ordered, rows, ...more });
  };
  for (const t of of("crosstab").slice(0, 1)) parts(t, L(["The answers inside each group", "الإجابات داخل كل مجموعة"]), ["Each row adds up to 100%. Rows with the same pattern mean that the two columns are not related; the test in the table decides.", "مجموع كل صف 100%. تشابه الصفوف يعني أن العمودين غير مرتبطين، والحكم للاختبار الموجود في الجدول."], false);
  if (of("item_counts").length <= MOST_ALIKE) for (const t of of("item_counts")) parts(t, titled(["How people answered each item", "كيف أجاب الأشخاص عن كل فقرة"], t), ["Each bar is everyone who answered the item, from the lowest answer to the highest. The numbers are percentages.", "كل عمود هو كل من أجاب عن الفقرة، من أقل إجابة إلى أعلاها. والأرقام نسب مئوية."], true);
  for (const t of of("answer_chances").slice(0, 1)) {
    parts(t, L(["The expected chance of each answer", "الاحتمال المتوقع لكل إجابة"]), ["Each bar is what the model expects at one value of a factor, in percent. The more the bars of a factor differ, the more the answer goes with it.", "كل عمود هو ما يتوقعه النموذج عند قيمة واحدة للعامل، بالنسبة المئوية. وكلما اختلفت أعمدة العامل زاد ارتباط الإجابة به."], of("ordered_coefficients").length > 0, true);
  }

  // ---- More people, or fewer, than expected
  for (const t of of("residuals").slice(0, 1)) {
    const most = Math.max(3, ...t.keys.flatMap((_, i) => t.columns.map((c) => Math.ceil(Math.abs(t.number(i, c) ?? 0)))));
    if (t.columns.length * t.keys.length > 4 && t.columns.length <= 12 && t.keys.length <= MOST) {
      add(t, {
        type: "matrix",
        title: L(["Where people are more, or fewer, than expected", "أين يزيد عدد الأشخاص عن المتوقع أو يقل"]),
        caption: L(["Each cell is an adjusted residual. Beyond about 2 on either side, the cell has more people, or fewer, than two unrelated columns would give.", "كل خانة هي البواقي المعدلة. وما زاد عن 2 تقريبًا في أي من الاتجاهين يعني أن في الخانة أشخاصًا أكثر أو أقل مما يظهر لو كان العمودان غير مرتبطين."]),
        columns: t.headers,
        rows: t.names.map((name, i) => ({ name, cells: t.columns.map((c) => t.cell(i, c)) })),
        ends: [-most, most],
        again: true,
      });
    }
  }

  // ---- One number for each name
  const bars = (id: string, column: string, name: Pair, side: Pair, caption: Pair, unit = "", most = 12) => {
    for (const t of of(id).slice(0, 1)) {
      const rows = range(t.keys.length).flatMap((i) => {
        const cell = t.cell(i, column);
        return cell && t.keys[i] !== "total" ? [{ name: t.names[i], value: cell.value, text: `${cell.text}${unit}`, low: false }] : [];
      });
      // Answers that are numbers stand in their own order.
      if (rows.every((r) => /^-?\d+(\.\d+)?$/.test(r.name))) rows.sort((a, b) => Number(a.name) - Number(b.name));
      if (rows.length > 1 && rows.length <= most) add(t, { type: "levels", title: L(name), caption: L(caption), x: L(side), guides: [], rows });
    }
  };
  bars("item_total", "item_total_r", ["How strongly each item goes with the rest", "ارتباط كل فقرة بباقي الفقرات"], ["Correlation", "الارتباط"], ["Each bar is the correlation of an item with the sum of the others. An item near zero, or below it, measures something else, or its answers run the other way.", "كل عمود هو ارتباط الفقرة بمجموع باقي الفقرات. والفقرة القريبة من الصفر أو الأقل منه تقيس شيئًا آخر، أو أن إجاباتها معكوسة."]);
  bars("omega_items", "loading", ["How strongly each item belongs to the axis", "قوة ارتباط كل فقرة بالمحور"], ["Standardised loading", "التشبع المعياري"], ["Each bar is a standardised loading. The closer to 1, the more the item shares with the axis.", "كل عمود هو تشبع معياري. وكلما اقترب من 1 زاد ما تشترك فيه الفقرة مع المحور."]);
  bars("group_ranks", "mean_rank", ["The average rank of each group", "متوسط الرتب في كل مجموعة"], ["Mean rank", "متوسط الرتب"], ["All answers are put in one order from the lowest to the highest, and each bar is the average place of a group in it.", "تُرتب كل الإجابات من الأقل إلى الأعلى، وكل عمود هو متوسط ترتيب المجموعة فيها."]);
  bars("block_steps", "r2", ["The variance explained after each step", "التباين المفسَّر بعد كل خطوة"], ["R²", "معامل التحديد (R²)"], ["Each bar is the R² of the model with the factors of that step and those before it.", "كل عمود هو معامل التحديد (R²) للنموذج بعوامل هذه الخطوة وما قبلها."]);
  bars("content_items", "accepted_percent", ["How many experts approved each item", "نسبة الخبراء الذين قبلوا كل فقرة"], ["Percent of the experts", "نسبة الخبراء %"], ["Each bar is the percentage of the experts who approved the item (CVI).", "كل عمود هو نسبة الخبراء الذين قبلوا الفقرة (CVI)."], "%");
  bars("fleiss_answers", "kappa", ["The agreement on each answer (kappa)", "الاتفاق على كل إجابة (كابا)"], ["Kappa", "كابا"], ["The closer to 1, the stronger the agreement. Around zero, the raters agree as often as by chance.", "كلما اقترب الرقم من 1 كان الاتفاق أقوى. وحول الصفر يكون الاتفاق بقدر الصدفة."]);
  bars("sign_counts", "percent", ["How many people show each sign", "نسبة من تظهر عندهم كل علامة"], ["Percent of the people", "نسبة الأشخاص %"], ["Each bar is a percentage of all the people. A sign is a reason to look at the answers, and no proof.", "كل عمود هو نسبة من كل الأشخاص. والعلامة سبب لمراجعة الإجابات، وليست دليلًا."], "%");
  if (of("frequencies").length <= 4) {
    for (const t of of("frequencies")) {
      const column = t.columns.includes("valid_percent") ? "valid_percent" : "percent";
      const list = range(t.keys.length).flatMap((i) => {
        const cell = t.cell(i, column);
        return cell && !["total", "valid_total", "missing"].includes(t.keys[i]) ? [{ name: t.names[i], percent: cell.value, text: `${cell.text}%`, other: false }] : [];
      });
      if (list.length > 1 && list.length <= 12) add(t, { type: "shares", title: titled(["The answers", "الإجابات"], t), caption: L(["The answers. Each bar is a percentage of those who answered.", "الإجابات. كل عمود هو نسبة من الذين أجابوا."]), bars: list });
    }
  }

  // ---- Where the middle half of the people lies
  /** Ages beside answers from 1 to 5 would press the answers into a line, so each kind of scale has a drawing of its own. */
  const alike = <T extends { low: number | null; high: number | null; q1: number; q3: number }>(rows: T[]): T[][] => {
    const kinds: { from: number; to: number; rows: T[] }[] = [];
    for (const r of rows) {
      const [from, to] = [r.low ?? r.q1, r.high ?? r.q3];
      const kind = kinds.find((k) => to - from >= (Math.max(k.to, to) - Math.min(k.from, from)) / 3 && k.to - k.from >= (Math.max(k.to, to) - Math.min(k.from, from)) / 3);
      if (kind) Object.assign(kind, { from: Math.min(kind.from, from), to: Math.max(kind.to, to), rows: [...kind.rows, r] });
      else kinds.push({ from, to, rows: [r] });
    }
    return kinds.map((k) => k.rows);
  };
  for (const [id, name] of [["descriptives", ["How the answers are spread", "كيف تتوزع الإجابات"]], ["repeated_medians", ["How the answers to each measurement are spread", "كيف تتوزع إجابات كل قياس"]]] as [string, Pair][]) {
    for (const t of of(id).slice(0, 1)) {
      const rows = range(t.keys.length).flatMap((i) => {
        const [q1, median, q3] = ["q1", "median", "q3"].map((c) => t.number(i, c));
        if (q1 === null || median === null || q3 === null) return [];
        return [{ name: t.names[i], low: t.number(i, "min"), q1, median, q3, high: t.number(i, "max"), mean: t.number(i, "mean"), text: `${t.text(i, "median")} [${t.text(i, "q1")}, ${t.text(i, "q3")}]` }];
      });
      const kinds = alike(rows);
      if (rows.length === 0 || rows.length > MOST || kinds.length > 3) continue;
      const mean = rows.some((r) => r.mean !== null);
      const reach = rows.some((r) => r.low !== null);
      const words: Pair = [
        `The box holds the middle half of the people, and the thick line in it is the median.${reach ? " The thin lines reach the lowest and the highest answer." : ""}${mean ? " The small diamond is the average." : ""}`,
        `الصندوق يضم النصف الأوسط من الأشخاص، والخط السميك داخله هو الوسيط.${reach ? " والخطان الرفيعان يصلان إلى أقل إجابة وأعلاها." : ""}${mean ? " والمعيّن الصغير هو المتوسط." : ""}`,
      ];
      for (const kind of kinds) {
        const title = kinds.length === 1 ? L(name) : kind.length === 1 ? `${L(name)}: ${kind[0].name}` : `${L(name)}: ${kind.map((r) => r.name).join(L([", ", "، "]))}`;
        add(t, { type: "boxes", title, caption: L(words), x: "", rows: kind, head: L(["Median [quartiles]", "الوسيط [الربيعان]"]) });
      }
    }
  }

  // ---- The same number in several groups
  type Dots = Extract<ReportFigure, { type: "dots" }>;
  const dots = (list: Shown[], columns: string[], keys: string[], name: Pair, x: Pair, caption: Pair, more: Partial<Dots> = {}, unit = "") => {
    const rows = list.flatMap((t) =>
      t.names.flatMap((n, i) => {
        const values = columns.map((c) => ((cell) => cell && { ...cell, text: `${cell.text}${unit}` })(t.cell(i, c)));
        return t.keys[i] !== "total" && values.some(Boolean) ? [{ name: n, values }] : [];
      }),
    );
    if (rows.length > 0 && rows.length <= 45 && columns.length > 1 && columns.length <= 4) add(list[0], { type: "dots", title: L(name), caption: L(caption), x: L(x), keys, rows, ...more });
  };
  const percent: Partial<Dots> = { ends: [0, 100] };
  dots(of("test_items"), ["weak_percent", "strong_percent"], [L(["Lowest scorers", "أصحاب أقل الدرجات"]), L(["Highest scorers", "أصحاب أعلى الدرجات"])], ["How well each item tells strong from weak", "مدى تمييز كل سؤال بين القوي والضعيف"], ["Right answers %", "الإجابات الصحيحة %"], ["The longer the line between the two marks, the better the item tells the two groups apart. Marks far to the right are easy items.", "كلما طال الخط بين العلامتين كان السؤال أقدر على التمييز بين المجموعتين. والعلامات القريبة من اليمين لأسئلة سهلة."], percent);
  dots(of("weight_shares"), ["sample_percent", "population_percent"], [L(["In the sample", "في العينة"]), L(["In the population", "في المجتمع"])], ["The sample beside the population", "العينة بجانب المجتمع"], ["Percent", "النسبة %"], ["The longer the line, the more the weights have to repair.", "كلما طال الخط زاد ما تصلحه الأوزان."], percent);
  for (const t of of("choice_groups").slice(0, 1)) {
    const columns = t.columns.filter((c) => c.startsWith("percent|"));
    dots([t], columns, columns.map((c) => bare(t.headers[t.columns.indexOf(c)])), ["The choices in each group", "الاختيارات في كل مجموعة"], ["Percent of the group", "النسبة من المجموعة %"], ["The longer the line, the more the groups differ on that choice. The tests in the table decide.", "كلما طال الخط زاد اختلاف المجموعات في هذا الاختيار. والحكم للاختبارات الموجودة في الجدول."], percent);
  }
  const loadings = of("fair_loadings");
  if (loadings.length > 0 && loadings.every((t) => t.columns.join() === loadings[0].columns.join())) {
    dots(loadings, loadings[0].columns, loadings[0].headers, ["The loadings of the items in each group", "تشبعات الفقرات في كل مجموعة"], ["Standardised loading", "التشبع المعياري"], ["The longer the line, the more the item belongs to its axis differently in the groups.", "كلما طال الخط زاد اختلاف ارتباط الفقرة بمحورها بين المجموعات."]);
  }
  dots(of("shape"), ["skewness", "kurtosis"], [L(["Skewness", "الالتواء"]), L(["Kurtosis", "التفرطح"])], ["The shape of the answers", "شكل توزيع الإجابات"], ["Zero is the shape of a bell", "الصفر هو شكل الجرس"], ["The closer both marks are to the dashed line, the closer the answers are to the normal curve.", "كلما اقتربت العلامتان من الخط المتقطع كانت الإجابات أقرب إلى التوزيع الطبيعي."], { guide: 0 });
  dots(of("recipes"), ["consistency", "coverage"], [L(["Consistency", "الاتساق"]), L(["Coverage", "التغطية"])], ["How sure and how common each recipe is", "مدى ثبات كل خلطة ومدى انتشارها"], ["From 0 to 1", "من 0 إلى 1"], ["Consistency: how often the recipe comes with the result. Coverage: how much of the result it accounts for.", "الاتساق: كم مرة تأتي الخلطة مع النتيجة. والتغطية: كم من النتيجة يظهر معها."], { ends: [0, 1] });
  return made;
}
