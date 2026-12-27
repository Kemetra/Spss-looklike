import { comparedWith, readableStep, stepText } from "./factorWords";
import { byNewRules } from "./engineRules";
import { BELONGS } from "./foundAxes";
import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";

/**
 * Words and sentences for a result with two answers, two groupings together, axes behind items, and
 * the check-up of a regression.
 */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const CLASSIC_TITLES: Record<string, Pair> = {
  logistic: ["Logistic regression", "الانحدار اللوجستي"],
  factorial: ["Comparison by groups together", "مقارنة المجموعات معًا"],
  find_factors: ["The axes behind the items", "المحاور الموجودة وراء الفقرات"],
  checkup: ["Check-up of the regression", "الكشف على الانحدار"],
};

/** Tables that SPSS prints too, with its own names. */
const SPSS_TABLES: Record<string, Pair> = {
  omnibus: ["Omnibus Tests of Model Coefficients", "الاختبار الكلي لمعاملات النموذج"],
  logit_summary: ["Model Summary", "ملخص النموذج"],
  hosmer: ["Hosmer and Lemeshow Test", "اختبار هوسمر وليمشو"],
  hosmer_groups: ["Contingency Table for Hosmer and Lemeshow Test", "الملاحظ والمتوقع في كل مجموعة"],
  classification: ["Classification Table", "جدول التصنيف"],
  auc: ["Area Under the Curve", "المساحة تحت المنحنى"],
  logit_coefficients: ["Variables in the Equation", "العوامل في المعادلة"],
  kmo: ["KMO and Bartlett's Test", "اختبار KMO وبارتليت"],
  factor_items: ["Descriptive Statistics and Communalities", "وصف الفقرات وقيم الشيوع"],
  factor_variance: ["Total Variance Explained", "التباين المفسَّر"],
  factor_loadings: ["Factor Matrix", "التشبعات"],
  factor_structure: ["Structure Matrix", "مصفوفة البنية"],
  factor_correlations: ["Factor Correlation Matrix", "ارتباط المحاور ببعضها"],
  cell_stats: ["Descriptive Statistics", "الإحصاء الوصفي"],
  between_effects: ["Tests of Between-Subjects Effects", "اختبار الفروق بين المجموعات"],
  factorial_levene: ["Levene's Test of Equality of Error Variances", "اختبار ليفين لتساوي التباين"],
  adjusted_means: ["Estimated Marginal Means", "المتوسطات المعدلة"],
  adjusted_pairs: ["Pairwise Comparisons", "المقارنات الثنائية"],
};
const OWN_TABLES: Record<string, Pair> = {
  logit_counts: ["The two answers", "الإجابتان"],
  chances: ["The expected chance", "الاحتمال المتوقع"],
  factorial_fit: ["What the groups account for", "ما تفسره المجموعات"],
  simple_effects: ["One column inside each group of the other (simple effects)", "كل عمود داخل مجموعات الآخر (التأثيرات البسيطة)"],
  slopes_check: ["Is the relationship the same in every group? (homogeneity of slopes)", "هل العلاقة واحدة في كل المجموعات؟ (تجانس الميول)"],
  assumption_checks: ["Does the regression suit the data?", "هل يناسب الانحدار البيانات؟"],
  error_shape: ["The errors", "الأخطاء"],
  people_counts: ["People who stand out", "أشخاص مختلفون عن الباقي"],
  without_one: ["What changes when one person is taken away", "ما يتغير عند إبعاد شخص واحد"],
  pulling_people: ["The people with the strongest pull", "الأشخاص الأكثر تأثيرًا"],
};
export const CLASSIC_TABLES: Record<string, Pair> = { ...SPSS_TABLES, ...OWN_TABLES };
export const OWN_CLASSIC_TABLES = Object.keys(OWN_TABLES);

export const CLASSIC_WORDS: Record<string, Pair> = {
  chi2: ["Chi-square", "مربع كاي"],
  minus2ll: ["-2 Log likelihood", "‎-2 Log likelihood‎"],
  cox_snell: ["Cox & Snell R Square", "معامل التحديد (Cox & Snell)"],
  nagelkerke: ["Nagelkerke R Square", "معامل التحديد (Nagelkerke)"],
  observed: ["Observed", "الملاحظ"],
  expected_count: ["Expected", "المتوقع"],
  guess_no: ["Predicted: the other answer", "المتوقع: الإجابة الأخرى"],
  guess_yes: ["Predicted: this answer", "المتوقع: هذه الإجابة"],
  correct_percent: ["Percentage Correct", "نسبة الصواب %"],
  auc: ["Area", "المساحة"],
  wald: ["Wald", "قيمة والد (Wald)"],
  odds: ["Exp(B), odds ratio", "نسبة الأرجحية Exp(B)"],
  odds_low: ["95% CI for Exp(B), Lower", "فترة الثقة 95% لنسبة الأرجحية: من"],
  odds_high: ["95% CI for Exp(B), Upper", "فترة الثقة 95% لنسبة الأرجحية: إلى"],
  at_value: ["At the value", "عند القيمة"],
  chance_percent: ["Chance %", "الاحتمال %"],
  low_percent: ["95% CI, Lower %", "فترة الثقة 95%: من %"],
  high_percent: ["95% CI, Upper %", "فترة الثقة 95%: إلى %"],
  items_together: ["All items", "كل الفقرات"],
  kmo: ["KMO Measure of Sampling Adequacy", "مقياس كفاية العينة (KMO)"],
  msa: ["KMO of the item", "مقياس KMO للفقرة"],
  initial: ["Communality, Initial", "الشيوع المبدئي"],
  extraction: ["Communality, Extraction", "الشيوع بعد الاستخلاص"],
  eigenvalue: ["Initial Eigenvalue", "الجذر الكامن"],
  eigen_percent: ["% of Variance", "نسبة التباين %"],
  eigen_cum_percent: ["Cumulative %", "النسبة التراكمية %"],
  random_eigen: ["Eigenvalue by chance (95th percentile)", "الجذر الكامن بالصدفة (المئين 95)"],
  extracted: ["After extraction", "بعد الاستخلاص"],
  extracted_percent: ["After extraction, % of Variance", "بعد الاستخلاص: نسبة التباين %"],
  extracted_cum_percent: ["After extraction, Cumulative %", "بعد الاستخلاص: التراكمية %"],
  rotated: ["After rotation", "بعد التدوير"],
  rotated_percent: ["After rotation, % of Variance", "بعد التدوير: نسبة التباين %"],
  corrected_model: ["Corrected Model", "النموذج المصحح"],
  intercept: ["Intercept", "الثابت (Intercept)"],
  error: ["Error", "الخطأ"],
  raw_total: ["Total", "المجموع"],
  corrected_total: ["Corrected Total", "المجموع المصحح"],
  partial_eta2: ["Partial Eta Squared", "مربع إيتا الجزئي"],
  effect_low: ["Effect size, 95% CI, Lower", "حجم الأثر، فترة الثقة 95%: من"],
  effect_high: ["Effect size, 95% CI, Upper", "حجم الأثر، فترة الثقة 95%: إلى"],
  p_bonferroni: ["Sig. (Bonferroni)", "القيمة الاحتمالية (بونفيروني)"],
  even_spread: ["Are the errors spread evenly? (Breusch-Pagan, Koenker)", "هل الأخطاء موزعة بالتساوي؟ (Breusch-Pagan, Koenker)"],
  straight_line: ["Is a straight line enough? (RESET)", "هل يكفي الخط المستقيم؟ (RESET)"],
  bell_shape: ["Are the errors shaped like a bell? (Shapiro-Wilk)", "هل الأخطاء موزعة توزيعًا طبيعيًا؟ (Shapiro-Wilk)"],
  statistic: ["Statistic", "الإحصائي"],
  errors: ["Errors", "الأخطاء"],
  skewness: ["Skewness", "الالتواء"],
  durbin_watson: ["Durbin-Watson", "دربن-واتسون"],
  far_from_line: ["Far from what the regression expects", "بعيد عما يتوقعه الانحدار"],
  strong_pull: ["Strong pull (Cook's distance above 1)", "تأثير قوي (مسافة كوك أكبر من 1)"],
  some_pull: ["More pull than most (Cook's distance above 4/n)", "تأثير أكبر من المعتاد (مسافة كوك أكبر من ‎4/n‎)"],
  b_lowest: ["B, lowest", "أقل B"],
  b_highest: ["B, highest", "أعلى B"],
  p_lowest: ["Sig., lowest", "أقل قيمة احتمالية"],
  p_highest: ["Sig., highest", "أعلى قيمة احتمالية"],
  turning_people: ["People who turn the answer alone", "أشخاص يقلب كل منهم النتيجة وحده"],
  studentized: ["Studentized deleted residual", "الباقي المعياري عند الحذف"],
  leverage: ["Leverage", "قوة الموقع (Leverage)"],
  cook: ["Cook's distance", "مسافة كوك"],
};
export const CLASSIC_COUNTS = ["guess_no", "guess_yes", "observed", "turning_people"];
export const CLASSIC_PROBABILITIES = ["p_bonferroni", "p_lowest", "p_highest"];

/** As in checkup.R: the test is defined up to this many people. */
const MOST_FOR_SHAPIRO = 5000;
const KMO = { no: 0.5, good: 0.6 };
const SAME_AXIS = 0.85;
const SMALL_ETA = 0.01;

const columnOf = (t: ResultTable | undefined, key: string) => t?.columns.findIndex((c) => c.key === key) ?? -1;
const at = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[columnOf(t, col)] ?? null;
const factorName = (key: string, locale: Locale) => (locale === "ar" ? `المحور ${key.slice(6)}` : `Axis ${key.slice(6)}`);

const CHECKUP_WORDS: Record<string, Pair> = {
  kurtosis: ["Kurtosis", "التفرطح"],
  actual: ["Real value", "القيمة الحقيقية"],
  predicted: ["Expected value", "القيمة المتوقعة"],
};

/** Column and row words that depend on the result. */
export function classicWords({ analysis, tables }: DataAnalysisResult, locale: Locale): Record<string, string> {
  // Elsewhere in the app these words speak of averages, or of several columns together.
  if (analysis === "checkup") return Object.fromEntries(Object.entries(CHECKUP_WORDS).map(([k, pair]) => [k, pair[locale === "ar" ? 1 : 0]]));
  if (analysis !== "find_factors") return {};
  const keys = tables.flatMap((t) => [...t.columns.map((c) => c.key), ...t.rows.map((r) => r.label.key)]).filter((k) => /^factor\d+$/.test(k));
  return Object.fromEntries(keys.map((k) => [k, factorName(k, locale)]));
}

/** The name of a row where joining its names would not say enough; null for the usual name. */
export function classicRow(id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  if (id === "pulling_people") return `${ar ? "الصف" : "Row"} ${l.key.replace("row", "")}`;
  if (id === "hosmer_groups") return `${ar ? "مجموعة" : "Group"} ${l.key.replace("group", "")}`;
  if (id === "between_effects" && l.names.length > 1) return l.names.join(" × ");
  if (id === "simple_effects" && l.names.length > 1) return ar ? `${l.names[0]}، داخل «${l.names[1]}»` : `${l.names[0]}, inside “${l.names[1]}”`;
  if ((id === "chances" || id === "logit_coefficients") && l.names.length > 1) return l.names.join(": ");
  if (id === "chances" && l.key.endsWith("|p16")) return `${l.names[0]}: ${ar ? "منخفض" : "low"}`;
  if (id === "chances" && l.key.endsWith("|p84")) return `${l.names[0]}: ${ar ? "مرتفع" : "high"}`;
  return null;
}

/** SPSS names the table of loadings after the method. */
export function classicTable({ factoring, tables }: DataAnalysisResult, id: string): Pair | null {
  if (!factoring || !["factor_loadings", "factor_correlations"].includes(id)) return null;
  const components = factoring.extraction === "components";
  const kind = components ? "Component" : "Factor";
  if (id === "factor_correlations") return [`${kind} Correlation Matrix`, "ارتباط المحاور ببعضها"];
  if (tables.some((t) => t.id === "factor_structure")) return ["Pattern Matrix", "مصفوفة النمط"];
  const several = columnOf(tables.find((t) => t.id === id), "factor2") >= 0;
  return factoring.rotation !== "none" && several ? [`Rotated ${kind} Matrix`, "التشبعات بعد التدوير"] : [`${kind} Matrix`, "التشبعات قبل التدوير"];
}

interface Tools {
  locale: Locale;
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}
interface Report {
  paragraphs: string[];
  footnotes: string[];
  figures: ReportFigure[];
  /** Those of `paragraphs` that warn about something. */
  cautions: string[];
}

export function describeClassic(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools): Report {
  const ar = locale === "ar";
  const report: Report = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  const say = (enText: string, arText: string) => report.paragraphs.push(ar ? arText : enText);
  const foot = (enText: string, arText: string) => report.footnotes.push(ar ? arText : enText);
  const warn = (enText: string, arText: string) => (say(enText, arText), report.cautions.push(ar ? arText : enText));
  const L = (pair: Pair) => pair[ar ? 1 : 0];
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const list = (names: string[], most = 12) => names.slice(0, most).map(quote).join(ar ? "، " : ", ") + (names.length > most ? (ar ? "، وغيرها" : ", and others") : "");
  const share = (v: number | null) => ltr(`${num("percent", v).replace(/\u200e/g, "")}%`);
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const notes = (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] ?? n.detail.key);
  const outcome = result.outcome ?? "";
  const notProof = ["This does not prove that there is none.", "وهذا لا يثبت عدم وجوده."] as const;

  if (result.analysis === "logistic") {
    const [event = "", other = ""] = [notes("event")[0], notes("no_event")[0]];
    const p = at(find("omnibus"), 0, "p");
    if (p !== null && p < 0.05) {
      say(
        `Taken together, these factors are related to whether the answer in “${outcome}” is “${event}” (${pText(p)}).`,
        `ترتبط هذه العوامل معًا بكون الإجابة في «${outcome}» هي «${event}» (${pText(p)}).`,
      );
    } else if (p !== null) {
      say(
        `There is no sufficient evidence that these factors, taken together, are related to the answer “${event}” (${pText(p)}). ${notProof[0]}`,
        `لا توجد أدلة كافية على وجود ارتباط بين هذه العوامل معًا والإجابة «${event}» (${pText(p)}). ${notProof[1]}`,
      );
    }
    const t = find("logit_coefficients");
    const chances = find("chances");
    const alone = (t?.rows.filter((r) => r.label.key !== "constant").length ?? 0) > 1;
    t?.rows.forEach((row, i) => {
      const [b, odds, low, high, rowP] = ["b", "odds", "odds_low", "odds_high", "p"].map((c) => at(t, i, c));
      if (row.label.key === "constant" || b === null || rowP === null || rowP >= 0.05 || report.paragraphs.length > 7) return;
      const name = classicRow(t.id, row.label, locale) ?? label(row.label);
      const group = row.label.key.includes("=");
      const found = group ? { step: 1, ratio: odds, low, high } : readableStep(odds, low, high);
      const [shown, range] = [num("odds", found.ratio), ltr(`[${num("odds", found.low)}, ${num("odds", found.high)}]`)];
      const base = comparedWith(result, row.label.key);
      const against = base === undefined ? (ar ? "الفئة المرجعية" : "the reference group") : quote(base);
      const held = alone ? [", with the other factors held constant", "، مع تثبيت باقي العوامل"] : ["", ""];
      say(
        group
          ? `“${name}”${held[0]}: the odds of “${event}” are ${shown} times those of ${against} (95% interval ${range}, ${pText(rowP)}).`
          : `“${name}”${held[0]}: each step of ${stepText(found.step)} multiplies the odds of “${event}” by ${shown} (95% interval ${range}, ${pText(rowP)}).`,
        group
          ? `«${name}»${held[1]}: أرجحية «${event}» تساوي ${shown} من أرجحيتها عند ${against} (فترة الثقة 95% ${range}، ${pText(rowP)}).`
          : `«${name}»${held[1]}: كل زيادة بمقدار ${stepText(found.step)} تضرب أرجحية «${event}» في ${shown} (فترة الثقة 95% ${range}، ${pText(rowP)}).`,
      );
      const key = row.label.key;
      const [from, to] = ["p16", "p84"].map((q) => chances?.rows.findIndex((r) => r.label.key === `${key}|${q}`) ?? -1);
      if (from >= 0 && to >= 0) {
        const cell = (r: number, c: string) => at(chances, r, c);
        say(
          `In chances: ${share(cell(from, "chance_percent"))} on average when it is ${num("mean", cell(from, "at_value"))}, and ${share(cell(to, "chance_percent"))} when it is ${num("mean", cell(to, "at_value"))}.`,
          `وبلغة الاحتمال: ${share(cell(from, "chance_percent"))} في المتوسط عندما يكون ${num("mean", cell(from, "at_value"))}، و${share(cell(to, "chance_percent"))} عندما يكون ${num("mean", cell(to, "at_value"))}.`,
        );
      }
    });
    if (t && p !== null && p < 0.05 && !t.rows.some((r, i) => r.label.key !== "constant" && (at(t, i, "p") ?? 1) < 0.05)) {
      say("No single factor is clearly related to it when the others are held constant.", "لا يوجد عامل بعينه ارتباطه واضح مع تثبيت باقي العوامل.");
    }
    const auc = at(find("auc"), 0, "value");
    if (auc !== null) {
      say(
        `Take one person with “${event}” and one with “${other}”: the model gives the first a higher chance in ${share(100 * auc)} of such pairs. Guessing blindly gives 50%.`,
        `خذ شخصًا إجابته «${event}» وآخر إجابته «${other}»: يعطي النموذج الأول احتمالًا أعلى في ${share(100 * auc)} من هذه الأزواج. والتخمين العشوائي يعطي ${ltr("50%")}.`,
      );
    }
    const counts = find("logit_counts");
    const right = at(find("classification"), 2, "correct_percent");
    if (counts && right !== null) {
      const most = Math.max(at(counts, 0, "percent") ?? 0, at(counts, 1, "percent") ?? 0);
      say(
        `Its guess is right for ${share(right)} of these same people. Guessing the more common answer for everyone is right for ${share(most)}.`,
        `يصيب توقعه مع ${share(right)} من هؤلاء الأشخاص أنفسهم. وتوقع الإجابة الأكثر شيوعًا للجميع يصيب مع ${share(most)}.`,
      );
    }
    const hl = at(find("hosmer"), 0, "p");
    if (hl !== null && hl < 0.05) {
      say(
        `The chances that the model expects do not match the answers well (Hosmer-Lemeshow, ${pText(hl)}). A factor may be missing, or a relationship may not be a straight line.`,
        `الاحتمالات التي يتوقعها النموذج لا تطابق الإجابات جيدًا (هوسمر وليمشو، ${pText(hl)}). قد يكون هناك عامل ناقص أو علاقة غير مستقيمة.`,
      );
    }
    const [few] = notes("few_events");
    if (few) {
      say(
        `One of the two answers is rare for this many factors. A common rule of thumb asks for about ${few} people with the rarer answer, so the numbers may be unstable.`,
        `إحدى الإجابتين قليلة بالنسبة إلى عدد العوامل. القاعدة الشائعة تطلب ${ltr(few)} شخصًا تقريبًا أعطوا الإجابة الأقل، لذلك قد تكون الأرقام غير مستقرة.`,
      );
    }
    if (p !== null && p < 0.05) say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
    foot(
      `Binary logistic regression by maximum likelihood, all factors entered together. The numbers describe the answer “${event}”, against “${other}”. Odds are the chance of it divided by the chance of the other, so an odds ratio is not a ratio of chances.`,
      `انحدار لوجستي ثنائي بطريقة الإمكان الأعظم، مع إدخال كل العوامل معًا. الأرقام تصف الإجابة «${event}» مقابل «${other}». الأرجحية هي احتمال الإجابة مقسومًا على احتمال الأخرى، لذلك فنسبة الأرجحية ليست نسبة بين احتمالين.`,
    );
    foot(
      "Expected chance: the average over these people if all of them had this value and kept their other answers. Low and high are the 16th and 84th percentiles.",
      "الاحتمال المتوقع: المتوسط عند هؤلاء الأشخاص لو كانت لهم جميعًا هذه القيمة مع بقاء باقي إجاباتهم. منخفض ومرتفع هما المئينان 16 و84.",
    );
    foot("Area under the curve: DeLong's standard error.", "المساحة تحت المنحنى: الخطأ المعياري بطريقة DeLong.");
  }

  if (result.analysis === "factorial") {
    const [first, second] = [result.group ?? "", result.second ?? ""];
    const effects = find("between_effects");
    const middle = effects?.rows.findIndex((r) => r.label.key === "error") ?? 0;
    const named = effects?.rows.slice(2, middle).map((r, i) => ({ key: r.label.key, name: label(r.label), row: i + 2 })) ?? [];
    const both = named.find((x) => x.key.includes("|"));
    const mains = named.filter((x) => x !== both).slice(-(second ? 2 : 1));
    const held = named.filter((x) => x !== both && !mains.includes(x));
    const heldText = held.length > 0 ? [`, with ${list(held.map((h) => h.name))} held constant`, `، مع تثبيت ${list(held.map((h) => h.name))}`] : ["", ""];
    const simple = find("simple_effects");
    const crossed = both ? (at(effects, both.row, "p") ?? 1) : 1;
    if (both && crossed < 0.05) {
      say(
        `The difference between the groups of “${first}” is not the same in every group of “${second}” (${pText(crossed)})${heldText[0]}. So read each group on its own, not the averages of one column alone.`,
        `الفرق بين مجموعات «${first}» ليس واحدًا في كل مجموعات «${second}» (${pText(crossed)})${heldText[1]}. لذلك اقرأ كل مجموعة وحدها، ولا تكتفِ بمتوسطات عمود واحد.`,
      );
      const adjusted = columnOf(simple, "p_holm") >= 0;
      const clear = simple?.rows.flatMap((r, i) => ((at(simple, i, adjusted ? "p_holm" : "p") ?? 1) < 0.05 ? [classicRow(simple.id, r.label, locale)!] : [])) ?? [];
      const after = adjusted ? [", after allowing for the number of tests", " بعد مراعاة عدد الاختبارات"] : ["", ""];
      if (clear.length > 0) say(`A difference is found in${after[0]}: ${clear.join("; ")}.`, `يظهر الفرق${after[1]} في: ${clear.join("؛ ")}.`);
      else if (simple) say(`No single group shows a clear difference on its own${after[0]}.`, `لكن لا تظهر مجموعة بعينها فيها فرق واضح${after[1]}.`);
    } else if (both) {
      say(
        `There is no sufficient evidence that the difference between the groups of “${first}” changes with “${second}” (${pText(crossed)}). ${notProof[0]}`,
        `لا توجد أدلة كافية على وجود تغير في الفرق بين مجموعات «${first}» حسب «${second}» (${pText(crossed)}). ${notProof[1]}`,
      );
    }
    const pairs = find("adjusted_pairs");
    const cells = find("adjusted_means");
    mains.forEach(({ name, key, row }) => {
      const [p, eta] = [at(effects, row, "p"), at(effects, row, "partial_eta2")];
      if (p === null) return;
      const other = mains.length > 1 ? (key === mains[0].key ? second : first) : "";
      const over = other ? [`, over the groups of “${other}”`, `، عبر مجموعات «${other}»`] : ["", ""];
      if (p >= 0.05) {
        say(
          `There is no sufficient evidence of a difference between the groups of “${name}”${over[0]}${heldText[0]} (${pText(p)}). ${notProof[0]}`,
          `لا توجد أدلة كافية على وجود فرق بين مجموعات «${name}»${over[1]}${heldText[1]} (${pText(p)}). ${notProof[1]}`,
        );
        return;
      }
      const size = eta === null ? ["", ""] : [`, partial eta squared ${num("partial_eta2", eta)}`, `، ومربع إيتا الجزئي ${num("partial_eta2", eta)}`];
      say(
        `The average of “${outcome}” differs between the groups of “${name}”${over[0]}${heldText[0]} (${pText(p)}${size[0]}).${eta !== null && eta < SMALL_ETA ? " The difference is very small." : ""}`,
        `يختلف متوسط «${outcome}» بين مجموعات «${name}»${over[1]}${heldText[1]} (${pText(p)}${size[1]}).${eta !== null && eta < SMALL_ETA ? " لكن الفرق صغير جدًا." : ""}`,
      );
      const col = columnOf(pairs, "p_holm") >= 0 ? "p_holm" : "p";
      const mean = (group: string) => num("mean", at(cells, cells?.rows.findIndex((r) => r.label.key === group) ?? -1, "mean"));
      const found = pairs?.rows.flatMap((r, i) => {
        const [a, b] = r.label.key.split("|");
        if (!a.startsWith(`${key}=`) || (at(pairs, i, col) ?? 1) >= 0.05) return [];
        const higher = (at(pairs, i, "diff") ?? 0) > 0;
        const [high, low] = higher ? [0, 1] : [1, 0];
        const [groups, keys] = [r.label.names, [a, b]];
        return [ar ? `«${groups[high]}» (${mean(keys[high])}) أعلى من «${groups[low]}» (${mean(keys[low])})` : `“${groups[high]}” (${mean(keys[high])}) is higher than “${groups[low]}” (${mean(keys[low])})`];
      }) ?? [];
      if (found.length > 0) say(`${found.slice(0, 6).join("; ")}.`, `${found.slice(0, 6).join("؛ ")}.`);
      else say("No single pair of groups differs clearly on its own.", "لكن لا يوجد زوج بعينه بينه فرق واضح.");
    });
    const slopes = find("slopes_check");
    slopes?.rows.forEach((r, i) => {
      const p = at(slopes, i, "p");
      if (p === null || p >= 0.05) return;
      warn(
        `Careful: the relationship between “${label(r.label)}” and “${outcome}” is not the same in all groups (${pText(p)}). The adjusted averages then hold only for people near the average of “${label(r.label)}”.`,
        `انتبه: العلاقة بين «${label(r.label)}» و«${outcome}» ليست واحدة في كل المجموعات (${pText(p)}). لذلك تنطبق المتوسطات المعدلة فقط على من هم قريبون من متوسط «${label(r.label)}».`,
      );
    });
    if (held.length > 0) {
      say(
        "Holding a column constant makes the groups alike in that column only. If people were not divided by chance, the groups may still differ in things that were not measured.",
        "تثبيت عمود يساوي بين المجموعات في هذا العمود فقط. وإذا لم يُقسَّم الناس عشوائيًا، فقد تختلف المجموعات في أشياء لم تُقَس.",
      );
    }
    const effectsType = result.robust;
    foot(
      `Each effect is tested with the others in the model (Type III), also when the groups differ in size.${effectsType ? " The tests, errors and intervals allow uneven spread (HC3), so sums of squares do not apply." : ""}`,
      `كل تأثير مختبر مع وجود باقي التأثيرات (Type III)، حتى لو اختلفت أعداد المجموعات.${effectsType ? " الاختبارات والأخطاء وفترات الثقة لا تفترض تساوي التشتت (HC3)، لذلك لا ينطبق مجموع المربعات." : ""}`,
    );
    foot(
      `Adjusted averages: ${held.length > 0 ? "at the average of the columns held constant, " : ""}each group with the same weight.${columnOf(pairs, "p_holm") >= 0 ? " The pairs named above use the p-values adjusted by Holm, within each column. The intervals are not adjusted, so an interval can leave out zero while its adjusted p-value is above .05." : ""}`,
      `المتوسطات المعدلة: ${held.length > 0 ? "عند متوسط الأعمدة المثبتة، و" : ""}لكل مجموعة الوزن نفسه.${columnOf(pairs, "p_holm") >= 0 ? " الأزواج المذكورة أعلاه حسب القيم المعدلة بطريقة هولم داخل كل عمود. أما فترات الثقة فبدون تعديل، لذلك قد لا تشمل الفترة الصفر مع أن القيمة المعدلة أكبر من .05." : ""}`,
    );
    const heldAt = result.notes.filter((n) => n.code === "held_at").map((n) => `${quote(n.detail.names[0] ?? "")} = ${num("mean", Number(n.detail.key.split("=")[1]))}`);
    if (heldAt.length > 0) foot(`The adjusted averages stand at: ${list(heldAt)}.`, `المتوسطات المعدلة محسوبة عند: ${list(heldAt)}.`);
    if (find("factorial_levene")) {
      foot(
        "Levene's test is shown for information and changes nothing in the calculation. If the spread differs much between groups, choose the robust option.",
        "اختبار ليفين معروض للعلم ولا يغير شيئًا في الحساب. إذا كان التشتت مختلفًا كثيرًا بين المجموعات، فاختر الأخطاء المتينة.",
      );
    }
    if (cells) {
      const one = cells.rows.flatMap((r, i) => {
        const keys = r.label.key.split("|");
        const [value, low, high] = ["mean", "ci_low", "ci_high"].map((c) => at(cells, i, c) ?? 0);
        return [{ keys, names: r.label.names, point: { value, low, high } }];
      });
      const crossedCells = one.filter((c) => c.keys.length === 2);
      const names = (side: number) => [...new Map(crossedCells.map((c) => [c.keys[side], c.names[side]])).entries()];
      const caption = L(["The averages of the groups with their 95% intervals.", "متوسطات المجموعات مع فترات الثقة 95%."]);
      if (crossedCells.length === 0) {
        report.figures.push({ type: "means", caption, x: first, y: outcome, groups: one.map((c) => c.names[0]), lines: [{ name: "", points: one.map((c) => c.point) }] });
      } else {
        // More lines than this cannot be told apart.
        const side = names(1).length <= 4 ? 0 : names(0).length <= 4 ? 1 : null;
        if (side !== null) {
          const [bottom, top] = [names(side), names(1 - side)];
          report.figures.push({
            type: "means",
            caption: `${caption} ${L(["Lines that are not parallel mean that the difference changes.", "إذا كانت الخطوط غير متوازية فالفرق يتغير."])}`,
            x: side === 0 ? first : second,
            y: outcome,
            groups: bottom.map(([, n]) => n),
            lines: top.map(([k, name]) => ({
              name: `${side === 0 ? second : first}: ${name}`,
              points: bottom.map(([g]) => crossedCells.find((c) => c.keys[side] === g && c.keys[1 - side] === k)!.point),
            })),
          });
        }
      }
    }
  }

  if (result.analysis === "find_factors") {
    const kmo = at(find("kmo"), 0, "kmo") ?? 0;
    const loadings = find("factor_loadings");
    if (!loadings) {
      say(
        `These items share too little to look for axes: KMO is ${num("kmo", kmo)}, below 0.50. The app stopped here, because axes from such items would mean nothing.`,
        `ما تشترك فيه هذه الفقرات أقل من أن نبحث فيه عن محاور: قيمة KMO هي ${num("kmo", kmo)}، وهي أقل من ${ltr("0.50")}. توقف البرنامج هنا، لأن المحاور من فقرات كهذه لا معنى لها.`,
      );
      say("The table shows the KMO of each item. Start with the lowest ones: check their wording and their coding.", "الجدول يوضح قيمة KMO لكل فقرة. ابدأ بالأقل: راجع صياغتها وترقيم إجاباتها.");
    } else {
      const factors = loadings.columns.map((c) => c.key).filter((k) => k !== "extraction");
      const m = factors.length;
      if (kmo >= KMO.good) say(`The items share enough to look for axes (KMO = ${num("kmo", kmo)}).`, `الفقرات بينها ما يكفي من الارتباط للبحث عن محاور (${ltr(`KMO = ${num("kmo", kmo)}`)}).`);
      else warn(`The items share little (KMO = ${num("kmo", kmo)}, and 0.60 is usually asked for), so read the axes with care.`, `الارتباط بين الفقرات قليل (${ltr(`KMO = ${num("kmo", kmo)}`)}، والمطلوب عادة ${ltr("0.60")})، فاقرأ المحاور بحذر.`);
      const [parallel, kaiser] = [notes("parallel_count")[0], notes("kaiser_count")[0]].map(Number);
      // Axes that are related hide one another in the first count; the second one finds them, but counts small nuisances too.
      const shared = notes("related_count").length > 0 ? Number(notes("related_count")[0]) : null;
      const between = L([`between ${Math.max(1, parallel)} and ${shared}`, `بين ${Math.max(1, parallel)} و${shared}`]);
      if (notes("count_from_parallel").length > 0) {
        if (shared !== null && parallel > 0) {
          say(
            `The number of axes is ${between}, and the app used ${m}. ${m === 1 ? "One axis is" : `${m} axes are`} stronger than what chance gives in random answers of the same size (parallel analysis), but axes that are related to each other can hide in that count. The same count on what the items share gives ${shared}.`,
            `عدد المحاور ${between}، والبرنامج استخدم ${m}. ${m === 1 ? "محور واحد أقوى" : "عدد المحاور الأقوى"} مما تعطيه الصدفة في إجابات عشوائية بنفس الحجم (التحليل الموازي)${m === 1 ? "" : ` هو ${m}`}، لكن المحاور المرتبطة ببعضها قد تختفي في هذا العدّ. ونفس العدّ على ما تشترك فيه الفقرات يعطي ${shared}.`,
          );
          say(
            "Try each number, starting with the one that your questionnaire was built on, and keep the one whose axes have a meaning.",
            "جرّب كل عدد، وابدأ بالعدد الذي بُني عليه الاستبيان، واحتفظ بالعدد الذي يكون لمحاوره معنى.",
          );
        } else if (parallel === 0) {
          warn("No axis is stronger than what chance alone would give. One axis is shown so that you can look at it, not because the data ask for it.", "لا يوجد محور أقوى مما تعطيه الصدفة وحدها. المعروض محور واحد لتطلع عليه فقط، وليس لأن البيانات تدل عليه.");
          if (shared !== null) say(`Axes that are related to each other can hide in that count: the same count on what the items share gives ${shared}.`, `لكن المحاور المرتبطة ببعضها قد تختفي في هذا العدّ: نفس العدّ على ما تشترك فيه الفقرات يعطي ${shared}.`);
        } else {
          say(
            `Suggested number of axes: ${m}. ${m === 1 ? "This is the only one" : "These are the ones"} stronger than what chance gives in random answers of the same size (parallel analysis).`,
            `عدد المحاور المقترح: ${m}. وهي المحاور الأقوى مما تعطيه الصدفة في إجابات عشوائية بنفس الحجم (التحليل الموازي).`,
          );
        }
      } else if (notes("count_from_eigenvalue").length > 0) {
        say(
          `Number of axes: ${m}, one for each eigenvalue above 1, as you chose. This is the usual rule in SPSS. It often gives too many or too few axes. Parallel analysis suggests ${shared === null ? `${parallel}${parallel === m ? " too" : ""}` : between}.`,
          `عدد المحاور: ${m}، محور لكل جذر كامن أكبر من 1 كما اخترت. هذه هي القاعدة المعتادة في SPSS، وكثيرًا ما تعطي عددًا أكثر أو أقل من اللازم. والتحليل الموازي يقترح ${shared === null ? `${parallel}${parallel === m ? " أيضًا" : ""}` : `عددًا ${between}`}.`,
        );
      } else {
        say(`You asked for ${m} ${m === 1 ? "axis" : "axes"}. Parallel analysis suggests ${shared === null ? parallel : between}.`, `العدد الذي طلبته: ${m}. والتحليل الموازي يقترح: ${shared === null ? parallel : between}.`);
      }
      if (kaiser !== m && shared !== null && kaiser >= parallel && kaiser <= shared) {
        say(
          `SPSS's usual rule (eigenvalue above 1) gives ${kaiser}, which is in this range.`,
          `والقاعدة المعتادة في SPSS (جذر كامن أكبر من 1) تعطي ${kaiser}، وهو داخل هذا المدى.`,
        );
      } else if (kaiser !== m) {
        say(
          `SPSS's usual rule (eigenvalue above 1) would give ${kaiser}. That rule is known to miscount, so do not choose by it alone.`,
          `القاعدة المعتادة في SPSS (جذر كامن أكبر من 1) تعطي ${kaiser}. ومعروف أن هذه القاعدة تخطئ في العدد، فلا تعتمد عليها وحدها.`,
        );
      }
      const variance = find("factor_variance");
      const total = at(variance, m - 1, "extracted_cum_percent");
      say(`${m === 1 ? "It accounts" : "Together they account"} for ${share(total)} of the differences in the answers.`, `${m === 1 ? "يفسر" : "تفسر معًا"} ${share(total)} من التباين في الإجابات.`);
      const rows = loadings.rows.map((r, i) => {
        const values = factors.map((f) => at(loadings, i, f) ?? 0);
        const sizes = values.map(Math.abs);
        const home = sizes.indexOf(Math.max(...sizes));
        return { name: label(r.label), home, value: values[home], many: sizes.filter((v) => v >= BELONGS).length };
      });
      factors.forEach((f, j) => {
        const own = rows.filter((r) => r.home === j && Math.abs(r.value) >= BELONGS);
        const text = own.map((r) => `${quote(r.name)}${r.value < 0 ? (ar ? " (عكس الباقي)" : " (reversed)") : ""}`).join(ar ? "، " : ", ");
        if (own.length > 0) say(`${factorName(f, locale)}: ${text}.`, `${factorName(f, locale)}: ${text}.`);
        if (own.length < 3) say(`${factorName(f, locale)} has fewer than 3 clear items, which is too few for an axis to stand on.`, `${factorName(f, locale)} له أقل من 3 فقرات واضحة، وهذا قليل ليُبنى عليه محور.`);
      });
      const [weak, double] = [rows.filter((r) => r.many === 0), rows.filter((r) => r.many > 1)].map((x) => x.map((r) => r.name));
      if (weak.length > 0) say(`Not clearly in any axis: ${list(weak)}.`, `لا تنتمي بوضوح إلى أي محور: ${list(weak)}.`);
      if (double.length > 0) say(`In more than one axis: ${list(double)}.`, `تنتمي إلى أكثر من محور: ${list(double)}.`);
      const related = find("factor_correlations");
      const close = related?.rows.flatMap((_, i) => factors.slice(i + 1).flatMap((f, j) => (Math.abs(at(related, i, f) ?? 0) > SAME_AXIS ? [`${factorName(factors[i], locale)} / ${factorName(factors[i + 1 + j], locale)}`] : []))) ?? [];
      if (close.length > 0) say(`These axes are almost the same thing, so try a smaller number: ${close.join("; ")}.`, `هذه المحاور تكاد تكون شيئًا واحدًا، فجرّب عددًا أقل: ${close.join("؛ ")}.`);
      say(
        "The app groups the items; naming an axis is yours, from what its items say. The same people cannot also confirm these axes: that needs new answers.",
        "البرنامج يجمع الفقرات، أما اسم المحور فمنك أنت حسب معنى فقراته. ولا يمكن تأكيد هذه المحاور من الأشخاص أنفسهم، بل من إجابات جديدة.",
      );
      const how = result.factoring;
      const oblique = find("factor_structure") !== undefined;
      const rotation = !oblique ? "Varimax" : how?.rotation === "oblimin" ? "Direct Oblimin (delta 0)" : "Promax (kappa 4)";
      const several = m > 1 && how?.rotation !== "none";
      foot(
        `Method: ${how?.extraction === "components" ? "principal components" : "principal axis factoring"} on the correlations${several ? `, with ${rotation} rotation and Kaiser normalisation` : ", without rotation"}. An item is counted in an axis from a loading of 0.40.`,
        `الطريقة: ${how?.extraction === "components" ? "المكونات الأساسية" : "المحاور الأساسية (Principal axis factoring)"} على مصفوفة الارتباط${several ? `، مع تدوير ${ltr(rotation)} وتسوية Kaiser` : "، بدون تدوير"}. تُحسب الفقرة ضمن المحور من تشبع ${ltr("0.40")}.`,
      );
      const twice = byNewRules(result);
      foot(
        `Parallel analysis: 500 random sets of the same size, 95th percentile, with a fixed start, so the same file gives the same numbers.${twice ? " It is done on the correlations, and again with what each item shares with the others in the diagonal." : ""}`,
        `التحليل الموازي: 500 مجموعة عشوائية بنفس الحجم، المئين 95، وبداية ثابتة، فنفس الملف يعطي نفس الأرقام.${twice ? " وهو يتم على مصفوفة الارتباط، ثم مرة أخرى مع وضع ما تشترك فيه كل فقرة مع الباقي في القطر." : ""}`,
      );
      const [left] = notes("large_residuals");
      if (left) foot(`Correlations between items that these axes miss by more than 0.05: ${left}%.`, `ارتباطات بين الفقرات تخطئها هذه المحاور بأكثر من ${ltr("0.05")}: ${ltr(`${left}%`)}.`);
      if (oblique) foot("Related axes share part of what they explain, so their shares after rotation cannot be added up.", "المحاور المرتبطة تشترك في جزء مما تفسره، لذلك لا تُجمع أنصبتها بعد التدوير.");
      if (variance) {
        report.figures.push({
          type: "scree",
          caption: L(["Axes above the dashed line are stronger than chance.", "المحاور التي فوق الخط المتقطع أقوى من الصدفة."]),
          x: L(["Possible axes, from the strongest", "المحاور الممكنة، من الأقوى"]),
          y: L(["Strength (eigenvalue)", "القوة (الجذر الكامن)"]),
          keys: [L(["The data", "البيانات"]), L(["Chance", "الصدفة"])],
          points: variance.rows.map((_, i) => ({ found: at(variance, i, "eigenvalue") ?? 0, random: at(variance, i, "random_eigen") ?? 0 })),
        });
      }
    }
    const [enough] = notes("few_for_factors");
    if (enough) warn(`These are few people for this many items. About ${enough} or more are advised.`, `عدد الأشخاص قليل بالنسبة إلى عدد الفقرات. المقترح ${ltr(enough)} أو أكثر.`);
  }

  if (result.analysis === "checkup") {
    const checks = find("assumption_checks");
    const p = (row: string) => at(checks, checks?.rows.findIndex((r) => r.label.key === row) ?? -1, "p");
    const one = find("without_one");
    const turning = one?.rows.flatMap((r, i) => ((at(one, i, "turning_people") ?? 0) > 0 ? [{ name: label(r.label), n: at(one, i, "turning_people")! }] : [])) ?? [];
    if (turning.length === 0) {
      say("No single person turns an answer: take anyone away, and each factor keeps the same conclusion.", "لا يوجد شخص واحد يقلب النتيجة: لو أبعدت أي شخص، يبقى الحكم على كل عامل كما هو.");
    } else {
      turning.slice(0, 5).forEach(({ name, n }) =>
        say(
          n === 1
            ? `The conclusion about “${name}” hangs on one person: taking them away would turn it. Say so in the thesis.`
            : `The conclusion about “${name}” hangs on single people: taking away any one of ${n} would turn it. Say so in the thesis.`,
          n === 1
            ? `الحكم على «${name}» معلق بشخص واحد: إبعاده وحده يكفي ليقلبه. اذكر ذلك في الرسالة.`
            : `الحكم على «${name}» معلق بأشخاص بعينهم: إبعاد أي واحد من ${n} يكفي ليقلبه. اذكر ذلك في الرسالة.`,
        ),
      );
    }
    const [spread, line, bell] = [p("even_spread"), p("straight_line"), p("bell_shape")];
    if (spread !== null && spread < 0.05) {
      say(
        `The errors are not spread evenly (${pText(spread)}). ${result.robust ? "The robust errors you chose already allow for that." : "Run the regression again with robust standard errors (HC3) and compare."}`,
        `الأخطاء ليست موزعة بالتساوي (${pText(spread)}). ${result.robust ? "والأخطاء المتينة التي اخترتها تراعي ذلك بالفعل." : "أعد الانحدار بالأخطاء المعيارية المتينة (HC3) وقارن."}`,
      );
    }
    if (line !== null && line < 0.05) {
      say(
        `A straight line may not be enough (${pText(line)}). A relationship may bend, or depend on another factor. “Turning point” and “moderation” can look for that.`,
        `قد لا يكفي الخط المستقيم (${pText(line)}). ربما تنحني علاقة، أو تتوقف على عامل آخر. تحليلا «نقطة التحول» و«المتغير المعدِّل» يساعدانك في البحث عن ذلك.`,
      );
    }
    if (bell !== null && bell < 0.05) {
      say(
        `The errors do not follow a bell shape (${pText(bell)}). This matters little with many people, and more with few.`,
        `الأخطاء لا تتبع التوزيع الطبيعي (${pText(bell)}). وهذا قليل الأهمية مع عدد كبير من الأشخاص، وأهم مع العدد القليل.`,
      );
    }
    // A check that was not made is not a check that found nothing.
    const missing = [spread, line, bell].filter((v) => v === null).length;
    if (missing < 3 && [spread, line, bell].every((v) => v === null || v >= 0.05)) {
      const made = missing > 0;
      say(
        `The checks ${made ? "that were made " : ""}found no clear sign that the regression does not suit the data. This is not a proof that it does.`,
        `لم تجد الفحوص${made ? " التي أُجريت" : ""} علامة واضحة على أن الانحدار لا يناسب البيانات. وهذا ليس إثباتًا أنه يناسبها.`,
      );
    }
    if (spread === null) warn("Whether the errors are spread evenly could not be checked: the check gave no number for these data.", "تعذر فحص تساوي تشتت الأخطاء: الفحص لم يعطِ رقمًا مع هذه البيانات.");
    if (line === null) {
      say(
        "Whether a straight line is enough was not checked: these factors only divide the people into groups, so there is no line that could bend.",
        "لم يُفحص هل يكفي الخط المستقيم: هذه العوامل تقسم الأشخاص إلى مجموعات فقط، فلا يوجد خط يمكن أن ينحني.",
      );
    }
    if (bell === null) {
      const many = result.rowsUsed > MOST_FOR_SHAPIRO;
      say(
        `Whether the errors follow a bell shape was not checked${many ? `: the Shapiro-Wilk test is made for up to ${num("n", MOST_FOR_SHAPIRO)} people, and here there are ${num("n", result.rowsUsed)}. With this many people the shape matters little. The skewness and kurtosis of the errors are in the table` : ""}.`,
        `لم يُفحص هل تتبع الأخطاء التوزيع الطبيعي${many ? `: اختبار شابيرو-ويلك مصمم لعدد لا يتجاوز ${ltr(num("n", MOST_FOR_SHAPIRO))} شخص، وهنا ${ltr(num("n", result.rowsUsed))}. ومع هذا العدد الكبير يكون شكل التوزيع قليل الأهمية. والتواء الأخطاء وتفرطحها في الجدول` : ""}.`,
      );
    }
    const listed = find("pulling_people");
    if (listed) {
      say(
        "The last table lists the rows of your file that pull the most. Look for typing mistakes there. Do not leave someone out only because the result would look better.",
        "الجدول الأخير يعرض صفوف ملفك الأكثر تأثيرًا. ابحث فيها عن أخطاء كتابة. ولا تستبعد أحدًا لمجرد أن النتيجة ستبدو أفضل.",
      );
    }
    const [alone] = notes("alone_people");
    if (alone) say(`${alone} people are the only ones with some group or value, so the regression cannot do without them.`, `أشخاص عددهم ${alone} ينفرد كل منهم بفئة أو قيمة، فلا يمكن حساب الانحدار من دونه.`);
    const [people] = notes("people_per_factor");
    if (people) foot(`People for each factor: ${people}.`, `عدد الأشخاص لكل عامل: ${ltr(people)}.`);
    foot(
      "Even spread: Breusch-Pagan in Koenker's form. Straight line: Ramsey's RESET with the second and third powers. Far from the line: studentized deleted residual with Bonferroni's correction. No test here changes the regression.",
      "تساوي التشتت: اختبار Breusch-Pagan بصيغة Koenker. الخط المستقيم: اختبار RESET بالقوتين الثانية والثالثة. البعد عن الخط: الباقي المعياري عند الحذف مع تصحيح بونفيروني. لا يغير أي اختبار هنا الانحدار نفسه.",
    );
    foot("Durbin-Watson says something only when the rows follow an order, such as time.", "قيمة دربن-واتسون لها معنى فقط عندما يكون للصفوف ترتيب، مثل الزمن.");
    const [tried] = notes("tried_people");
    if (tried) foot(`With robust errors, the ${tried} people with the most pull were taken away one by one; the others were not tried for the p-values.`, `مع الأخطاء المتينة، جُرّب إبعاد ${ltr(tried)} شخص هم الأكثر تأثيرًا واحدًا بعد الآخر، ولم يُجرَّب الباقون في القيم الاحتمالية.`);
  }
  return report;
}
