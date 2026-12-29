import { noAgreementInterval, noSecondInterval } from "./agreementInterval";
import { isClear } from "./chosenSettings";
import { MANOVA_TABLES, MANOVA_TITLE, MANOVA_WORDS, describeManova, manovaRow } from "./manovaReport";
import { PAIR_LINKS_TABLES, PAIR_LINKS_TITLE, PAIR_LINKS_WORDS, describePairLinks, pairLinksRow } from "./pairLinksReport";
import { OTHERS, describeFactors } from "./factorWords";
import { byNewRules } from "./engineRules";
import { leftOutSamples } from "./lostSamples";
import { AGAIN, FEW_FOR_AGAIN, aboutAgain } from "./ratersReport";
import { forScale, scaleOf } from "./scaleName";
import { WHO_MISSING_COUNTS, WHO_MISSING_TABLES, WHO_MISSING_TITLE, describeWhoMissing, whoMissingRow, whoMissingWords } from "./whoMissingReport";
import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for the analyses of `moreChoices.ts`. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const MORE_TITLES: Record<string, Pair> = {
  steadiness: ["More ways to check reliability", "طرق أكثر لفحص الثبات"],
  mixed_design: ["Groups before and after", "المجموعات قبل وبعد"],
  blocks: ["Factors that enter in steps", "عوامل تدخل على خطوات"],
  partial: ["A relationship with something held constant", "علاقة مع تثبيت شيء آخر"],
  known_number: ["Comparison with a known number", "المقارنة برقم معروف"],
  many_choices: ["Questions with several answers", "أسئلة متعددة الإجابات"],
  manova: MANOVA_TITLE,
  pair_links: PAIR_LINKS_TITLE,
  who_missing: WHO_MISSING_TITLE,
};

export const MORE_TABLES: Record<string, Pair> = {
  halves: ["Split-half reliability", "التجزئة النصفية"],
  lambdas: ["Guttman's coefficients", "معاملات جتمان"],
  omega: ["McDonald's omega", "أوميغا ماكدونالد"],
  omega_items: ["How strongly each item belongs to the axis", "قوة ارتباط كل فقرة بالمحور"],
  twice: ["The first time and the second time (test-retest)", "المرة الأولى والمرة الثانية (إعادة التطبيق)"],
  twice_stats: ["The scores of each time", "درجات كل مرة"],
  twice_icc: ["Agreement of the two times (ICC)", "اتفاق المرتين (ICC)"],
  twice_gap: ["The difference between the two times (Bland-Altman)", "الفرق بين المرتين (بلاند-ألتمان)"],
  mixed_stats: ["The average of each group at each time", "متوسط كل مجموعة في كل مرة"],
  mixed_tests: ["Tests of the groups and the times", "اختبارات المجموعات والمرات"],
  mixed_mauchly: ["Mauchly's test of sphericity", "اختبار ماوكلي للكروية"],
  mixed_differences: ["How much more one group changed than another", "الفرق بين تغير كل مجموعتين"],
  mixed_changes: ["The change inside each group", "التغير داخل كل مجموعة"],
  mixed_gaps: ["The gap between the groups at each time", "الفرق بين المجموعات في كل مرة"],
  mixed_levene: ["Levene's test at each time", "اختبار ليفين في كل مرة"],
  block_steps: ["What each step adds", "ما تضيفه كل خطوة"],
  block_models: ["The whole model at each step", "النموذج كله عند كل خطوة"],
  block_coefficients: ["The factors at each step", "العوامل عند كل خطوة"],
  block_shares: ["Each factor as a whole, at the last step", "كل عامل ككل، في الخطوة الأخيرة"],
  partial_pairs: ["Before and after holding the other columns constant (partial correlation)", "قبل وبعد تثبيت الأعمدة الأخرى (الارتباط الجزئي)"],
  known_stats: ["The averages of the sample", "متوسطات العينة"],
  known_tests: ["One-sample t-test", "اختبار ت لعينة واحدة"],
  known_share: ["The percentage beside the known one", "النسبة بجانب النسبة المعروفة"],
  choice_counts: ["How often each choice was made", "عدد مرات كل اختيار"],
  choice_sizes: ["How many choices each person made", "كم اختيارًا لكل شخص"],
  choice_groups: ["The choices in each group", "الاختيارات في كل مجموعة"],
  choice_tests: ["Does each choice differ between the groups?", "هل يختلف كل اختيار بين المجموعات؟"],
  ...MANOVA_TABLES,
  ...PAIR_LINKS_TABLES,
  ...WHO_MISSING_TABLES,
};
export const MORE_COUNTS = ["items_first", "items_second", "answered", ...WHO_MISSING_COUNTS];
export const MORE_PROBABILITIES = ["p_change", "p_plain", "p_welch", "p_welch_holm", "p_median"];

const PEOPLE_PERCENT: Pair = ["Of the people %", "من الأشخاص %"];
const EFFECT: Record<string, Pair> = {
  effect_low: ["Effect size, 95% CI, Lower", "حجم الأثر، فترة الثقة 95%: من"],
  effect_high: ["Effect size, 95% CI, Upper", "حجم الأثر، فترة الثقة 95%: إلى"],
};
const TIMES: [suffix: string, name: Pair][] = [
  ["welch", ["Welch", "ولش"]],
  ["greenhouse_geisser", ["Greenhouse-Geisser", "جرينهاوس-جيسر"]],
  ["huynh_feldt", ["Huynh-Feldt", "هوين-فيلت"]],
  ["sphericity", ["no correction", "بدون تصحيح"]],
];
const TESTS: Record<string, Pair> = {
  times_groups: ["Does the change differ between the groups? (time × group)", "هل يختلف التغير بين المجموعات؟ (المرة × المجموعة)"],
  times: ["The times", "المرات"],
  groups: ["The groups", "المجموعات"],
};
const WORDS: Record<string, Record<string, Pair>> = {
  steadiness: {
    first_second: ["First half and second half", "النصف الأول والنصف الثاني"],
    odd_even: ["Odd items and even items", "الفقرات الفردية والزوجية"],
    items_first: ["Items in one half", "فقرات أحد النصفين"],
    items_second: ["Items in the other", "فقرات النصف الآخر"],
    alpha_first: ["Alpha of one half", "ألفا أحد النصفين"],
    alpha_second: ["Alpha of the other", "ألفا النصف الآخر"],
    r: ["Correlation (r)", "معامل الارتباط (r)"],
    spearman_brown: ["Spearman-Brown", "سبيرمان-براون"],
    spearman_brown_unequal: ["Spearman-Brown, unequal lengths", "سبيرمان-براون، أطوال غير متساوية"],
    guttman: ["Guttman split-half", "جتمان للتجزئة النصفية"],
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`lambda${i}`, [`Lambda ${i}`, `لامدا ${i}`] as Pair])),
    value: ["Value", "القيمة"],
    scale: ["All the items", "كل الفقرات"],
    omega: ["Omega", "أوميغا"],
    alpha: ["Cronbach's alpha", "ألفا كرونباخ"],
    items: ["Items", "الفقرات"],
    loading: ["Loading", "التشبع"],
    sem: ["Standard error of measurement", "الخطأ المعياري للقياس"],
    smallest_change: ["Smallest real change", "أصغر تغير حقيقي"],
    icc: ["ICC", "ICC"],
    ...AGAIN,
    exact_single: ["The same score, one time", "نفس الدرجة، مرة واحدة"],
    exact_average: ["The same score, average of the two", "نفس الدرجة، متوسط المرتين"],
    alike_single: ["The same order, one time", "نفس الترتيب، مرة واحدة"],
    alike_average: ["The same order, average of the two", "نفس الترتيب، متوسط المرتين"],
    diff: ["First minus second", "الأولى ناقص الثانية"],
    limit_low: ["95% of the differences, from", "95% من الفروق: من"],
    limit_high: ["95% of the differences, to", "95% من الفروق: إلى"],
  },
  mixed_design: {
    ...EFFECT,
    partial_eta2: ["Partial eta squared", "مربع إيتا الجزئي"],
    epsilon: ["Epsilon", "إبسيلون"],
    mauchly: ["Mauchly", "ماوكلي"],
    mauchly_w: ["W", "W"],
    chi2: ["Chi-square", "مربع كاي"],
    diff: ["Difference", "الفرق"],
    d: ["Cohen's d", "كوهين د"],
  },
  blocks: {
    model_r: ["R", "R"],
    r2: ["R squared", "R²"],
    adj_r2: ["Adjusted R squared", "R² المعدل"],
    r2_added: ["Added by this step", "ما أضافته الخطوة"],
    f_change: ["F of the change", "F للتغير"],
    p_change: ["P of the change", "القيمة الاحتمالية للتغير"],
  },
  partial: {
    r_plain: ["r, nothing held", "r بدون تثبيت"],
    p_plain: ["P, nothing held", "القيمة الاحتمالية بدون تثبيت"],
    r_partial: ["r, held constant", "r بعد التثبيت"],
  },
  known_number: {
    ...EFFECT,
    known: ["Known number", "الرقم المعروف"],
    diff: ["Sample minus known", "العينة ناقص المعروف"],
    cohen_d: ["Cohen's d", "كوهين د"],
    n: ["Number", "العدد"],
    answered: ["Answered", "عدد من أجابوا"],
    share_percent: ["In the sample %", "في العينة %"],
    low_percent: ["95% CI, Lower", "فترة الثقة 95%: من"],
    high_percent: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
    known_percent: ["Known %", "المعروفة %"],
  },
  many_choices: {
    total: ["All the choices", "كل الاختيارات"],
    n: ["Number", "العدد"],
    answers_percent: ["Of the choices %", "من الاختيارات %"],
    people_percent: PEOPLE_PERCENT,
    low_percent: ["Of the people, 95% CI, Lower", "من الأشخاص، فترة الثقة 95%: من"],
    high_percent: ["Of the people, 95% CI, Upper", "من الأشخاص، فترة الثقة 95%: إلى"],
    chi2: ["Chi-square", "مربع كاي"],
    p_exact: ["Exact P (Fisher)", "القيمة الدقيقة (فيشر)"],
  },
  manova: MANOVA_WORDS,
  pair_links: PAIR_LINKS_WORDS,
};

export const isMoreResult = (r: DataAnalysisResult) => r.analysis in MORE_TITLES;
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];

export const moreWords = (result: DataAnalysisResult, locale: Locale): Record<string, string> =>
  result.analysis === "who_missing" ? whoMissingWords(result, locale) : Object.fromEntries(Object.entries(WORDS[result.analysis] ?? {}).map(([k, pair]) => [k, pick(pair, locale)]));

/** Rows whose name joins a step, a group or a time with something else. */
export function moreRow(id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  const [a = "", b = "", c = "", d = ""] = l.names;
  if (id === "block_steps" || id === "block_models") return `${ar ? "الخطوة" : "Step"} ${l.key.replace("step", "")}`;
  if (id === "block_coefficients") return `${ar ? "الخطوة" : "Step"} ${l.key.split("|")[0].replace("step", "")}: ${l.names.join(" - ") || (ar ? "الثابت" : "constant")}`;
  if (id === "mixed_stats") return l.names.length > 1 ? `${a}: ${b}` : `${ar ? "الجميع" : "Everyone"}: ${a}`;
  if (id === "mixed_changes") return ar ? `${a}: ${c} ناقص ${b}` : `${a}: ${c} minus ${b}`;
  if (id === "mixed_differences") return ar ? `من ${a} إلى ${b}: ${c} ناقص ${d}` : `${a} to ${b}: ${c} minus ${d}`;
  if (id === "mixed_gaps") return ar ? `${a}: ${b} ناقص ${c}` : `${a}: ${b} minus ${c}`;
  if (id === "mixed_tests") {
    const how = TIMES.find(([suffix]) => l.key.endsWith(`_${suffix}`));
    const name = TESTS[how ? l.key.slice(0, -how[0].length - 1) : l.key];
    return name ? pick(name, locale) + (how ? `${ar ? "، " : ", "}${pick(how[1], locale)}` : "") : null;
  }
  if (id.startsWith("manova_")) return manovaRow(id, l, locale);
  if (id.startsWith("pair_")) return pairLinksRow(id, l, locale);
  if (id.startsWith("gone_") || id.startsWith("asked_")) return whoMissingRow(id, l, locale);
  if (id === "choice_sizes") {
    const n = Number(l.key.replace("chose", ""));
    return ar ? (n === 1 ? "اختيار واحد" : n === 2 ? "اختياران" : `${n} ${n <= 10 ? "اختيارات" : "اختيارًا"}`) : n === 1 ? "1 choice" : `${n} choices`;
  }
  return null;
}

/** The row of the test that leads, which allows for unequal spreads: Welch's with two times, Greenhouse-Geisser's with more. */
export const mixedRow = (t: ResultTable | undefined, test: string) =>
  [`${test}_welch`, `${test}_greenhouse_geisser`, test].map((key) => t?.rows.findIndex((r) => r.label.key === key) ?? -1).find((i) => i >= 0) ?? -1;

/** Common conventions, not laws. */
const ENOUGH = 0.7;
const HIGH = 0.95;
const ICC: [upTo: number, name: Pair][] = [
  [0.5, ["poor", "ضعيف"]],
  [0.75, ["moderate", "متوسط"]],
  [0.9, ["good", "جيد"]],
  [Infinity, ["excellent", "ممتاز"]],
];
/** Relationships closer than this are called "nearly the same". */
const SAME_R = 0.05;

const columnOf = (t: ResultTable | undefined, key: string) => t?.columns.findIndex((c) => c.key === key) ?? -1;
const at = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[columnOf(t, col)] ?? null;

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

export function describeMore(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools): Report {
  const report: Report = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  if (!isMoreResult(result)) return report;
  const ar = locale === "ar";
  const plain = (key: string, v: number | null) => num(key, v).replace(/\u200e/g, "");
  const parts: Parts = {
    result, label, num, pText, ltr, ar, report, plain,
    say: (en, arabic) => void report.paragraphs.push(ar ? arabic : en),
    foot: (en, arabic) => void report.footnotes.push(ar ? arabic : en),
    warn: (en, arabic) => void (report.paragraphs.push(ar ? arabic : en), report.cautions.push(ar ? arabic : en)),
    quote: (s) => (ar ? `«${s}»` : `“${s}”`),
    list: (names, most = 12) => names.slice(0, most).join(ar ? "، " : ", ") + (names.length > most ? (ar ? "، وغيرها" : ", and others") : ""),
    share: (v) => ltr(`${plain("percent", v)}%`),
    range: (t, i, low = "ci_low", high = "ci_high", key = low) => {
      const [from, to] = [at(t, i, low), at(t, i, high)];
      return from === null || to === null ? null : ltr(`[${plain(key, from)}, ${plain(key, to)}]`);
    },
    find: (id) => result.tables.find((t) => t.id === id),
    notes: (code) => result.notes.filter((n) => n.code === code).map((n) => n.detail.names.join(" - ") || n.detail.key),
  };
  if (result.analysis === "steadiness") (parts.find("twice") ? describeTwice : describeOnce)(parts);
  else if (result.analysis === "mixed_design") describeMixed(parts);
  else if (result.analysis === "manova") describeManova(result, parts);
  else if (result.analysis === "pair_links") describePairLinks(result, parts);
  else if (result.analysis === "who_missing") describeWhoMissing(result, parts);
  else if (result.analysis === "blocks") describeBlocks(parts);
  else if (result.analysis === "partial") describePartial(parts);
  else if (result.analysis === "known_number") (parts.find("known_share") ? describeShare : describeKnown)(parts);
  else describeChoices(parts);
  return report;
}

interface Parts {
  result: DataAnalysisResult;
  label: Tools["label"];
  num: Tools["num"];
  plain: Tools["num"];
  pText: Tools["pText"];
  ltr: Tools["ltr"];
  ar: boolean;
  report: Report;
  say: (en: string, arabic: string) => void;
  /** A sentence that warns about something. */
  warn: (en: string, arabic: string) => void;
  foot: (en: string, arabic: string) => void;
  quote: (s: string) => string;
  list: (names: string[], most?: number) => string;
  share: (v: number | null) => string;
  range: (t: ResultTable | undefined, i: number, low?: string, high?: string, key?: string) => string | null;
  find: (id: string) => ResultTable | undefined;
  notes: (code: string) => string[];
}

function describeOnce({ result, say, warn, foot, quote, list, find, notes, num, range }: Parts) {
  const [forIt, ofIt] = forScale(scaleOf(result));
  const [omega, halves, lambdas] = [find("omega"), find("halves"), find("lambdas")];
  const alpha = at(omega, 0, "alpha") ?? at(lambdas, 2, "value");
  const value = at(omega, 0, "omega");
  const lead = value ?? alpha;
  if (value !== null) {
    const interval = range(omega, 0);
    say(
      `McDonald's omega${forIt} is ${num("omega", value)}${interval ? `, with a 95% interval of ${interval}` : ""}. Cronbach's alpha is ${num("alpha", alpha)}.`,
      `معامل أوميغا لماكدونالد${ofIt} هو ${num("omega", value)}${interval ? `، وفترة الثقة 95% له ${interval}` : ""}. ومعامل ألفا كرونباخ هو ${num("alpha", alpha)}.`,
    );
    const [dropped] = notes("boot_dropped");
    if (dropped) foot(`${dropped} of the samples behind the interval could not be calculated and were left out.`, `تعذر حساب ${dropped} من العينات التي حُسبت منها فترة الثقة فتم استبعادها.`);
  } else if (alpha !== null) {
    say(`Cronbach's alpha${forIt} is ${num("alpha", alpha)}.`, `معامل ألفا كرونباخ${ofIt} هو ${num("alpha", alpha)}.`);
    if (notes("omega_three_items").length > 0) say("Omega needs three items or more.", "معامل أوميغا يحتاج إلى ثلاث فقرات أو أكثر.");
    if (notes("omega_unavailable").length > 0) say("Omega could not be calculated: some items repeat others exactly, or there are too few people for so many items.", "تعذر حساب معامل أوميغا: بعض الفقرات تكرر غيرها تمامًا، أو عدد الأشخاص قليل مقارنة بعدد الفقرات.");
  }
  if (lead !== null) {
    if (lead < ENOUGH) say("This is below .70, the value that is usually asked for.", "وهذا أقل من 0.70، وهي القيمة المطلوبة عادة.");
    else if (lead > HIGH) say("This is above .95, which can mean that some items ask nearly the same question.", "وهذا أعلى من 0.95، وقد يعني أن بعض الفقرات تكرر نفس السؤال تقريبًا.");
    else say("This reaches .70, the value that is usually asked for.", "وهذا يصل إلى 0.70، وهي القيمة المطلوبة عادة.");
  }
  halves?.rows.forEach((r, i) => {
    const sb = at(halves, i, at(halves, i, "items_first") === at(halves, i, "items_second") ? "spearman_brown" : "spearman_brown_unequal");
    if (sb === null) return;
    const odd = r.label.key === "odd_even";
    say(
      `${odd ? "With the odd items against the even items" : "With the first half of the items against the second"}, the Spearman-Brown coefficient is ${num("r", sb)} and Guttman's is ${num("r", at(halves, i, "guttman"))}.`,
      `${odd ? "عند مقارنة الفقرات الفردية بالزوجية" : "عند مقارنة النصف الأول من الفقرات بالنصف الثاني"}، معامل سبيرمان-براون هو ${num("r", sb)}، ومعامل جتمان هو ${num("r", at(halves, i, "guttman"))}.`,
    );
  });
  const stuck = notes("omega_stuck");
  if (stuck.length > 0) warn(`Omega is uncertain here, because the calculation reached its limit at: ${list(stuck.map(quote))}.`, `معامل أوميغا هنا غير مؤكد، لأن الحساب وصل إلى حده عند: ${list(stuck.map(quote))}.`);
  foot("Halves depend on how the items are split, so omega or alpha usually leads.", "نتيجة التجزئة النصفية تتغير حسب طريقة التقسيم، لذلك تُقدَّم أوميغا أو ألفا عادة.");
  if (omega) foot("Omega comes from a model with one axis (maximum likelihood); its interval comes from 1,000 samples drawn from the same people.", "معامل أوميغا من نموذج بمحور واحد (الأرجحية العظمى)، وفترة الثقة من 1000 عينة مسحوبة من نفس الأشخاص.");
  foot("Lambda 3 is Cronbach's alpha. Lambda 4 is for the first half of the items against the second.", "لامدا 3 هي ألفا كرونباخ. ولامدا 4 للنصف الأول من الفقرات مقابل الثاني.");
}

function describeTwice({ result, say, warn, foot, quote, find, notes, num, pText, range, ltr, plain, ar }: Parts) {
  const [t, icc, gap] = [find("twice"), find("twice_icc"), find("twice_gap")];
  const [first = "", second = ""] = t?.rows[0]?.label.names ?? [];
  const r = at(t, 0, "r") ?? 0;
  const numbers = `${ltr(`r = ${plain("r", r)}`)}${ar ? "، " : ", "}${pText(at(t, 0, "p") ?? 1)}`;
  say(
    `People ${r >= ENOUGH ? "largely kept" : "did not fully keep"} their order between ${quote(first)} and ${quote(second)} (${numbers}).`,
    r >= ENOUGH ? `احتفظ الأشخاص بترتيبهم إلى حد كبير بين ${quote(first)} و${quote(second)} (${numbers}).` : `لم يحتفظ الأشخاص بترتيبهم بشكل كامل بين ${quote(first)} و${quote(second)} (${numbers}).`,
  );
  const exact = at(icc, 0, "icc");
  if (exact !== null) {
    const name = ICC.find(([upTo]) => exact <= upTo)![1];
    const interval = range(icc, 0);
    say(
      `For keeping the same score, not only the same order, the ICC is ${num("icc", exact)}${interval ? ` (95% interval ${interval})` : ""}, which is ${name[0]} by common guidance.`,
      `وللبقاء على نفس الدرجة، وليس نفس الترتيب فقط، معامل ICC هو ${num("icc", exact)}${interval ? ` (فترة الثقة 95%: ${interval})` : ""}، وهو ${name[1]} حسب الإرشادات الشائعة.`,
    );
  }
  const again = range(icc, 0, "boot_low", "boot_high", "icc");
  const none = noAgreementInterval(icc, true);
  if (again && none) {
    say(
      `Drawing the people again at random (bootstrap) gives a 95% interval of ${again} for it. It is about these two times only, and not about other times.`,
      `إعادة المعاينة من الأشخاص (Bootstrap) تعطي له فترة ثقة 95%: ${again}. وهي تخص هاتين المرتين فقط، وليس مرات أخرى.`,
    );
    if (result.rowsUsed < FEW_FOR_AGAIN) warn(`With fewer than ${FEW_FOR_AGAIN} people, the bootstrap interval is often too narrow.`, `عندما يقل عدد الأشخاص عن ${FEW_FOR_AGAIN}، تكون فترة إعادة المعاينة في الغالب أضيق من اللازم.`);
  } else if (again) {
    say(
      `Drawing the people again at random (bootstrap) gives a second 95% interval for it: ${again}. It is about these two times only, while the first interval also allows for other times. Report one of the two intervals and name its method.`,
      `إعادة المعاينة من الأشخاص (Bootstrap) تعطي له فترة ثقة 95% ثانية: ${again}. وهي تخص هاتين المرتين فقط، أما الأولى فتراعي أيضًا مرات أخرى. اذكر في الرسالة واحدة من الفترتين مع اسم طريقتها.`,
    );
    if (result.rowsUsed < FEW_FOR_AGAIN) {
      warn(
        `With fewer than ${FEW_FOR_AGAIN} people, the bootstrap interval is often too narrow, so the first interval is the safer one.`,
        `عندما يقل عدد الأشخاص عن ${FEW_FOR_AGAIN}، تكون فترة إعادة المعاينة في الغالب أضيق من اللازم، لذلك الفترة الأولى أكثر أمانًا.`,
      );
    }
  }
  const [diff, low, high] = ["diff", "ci_low", "ci_high"].map((c) => at(gap, 0, c) ?? 0);
  if (gap && isClear(result, low, high, at(gap, 0, "p"))) {
    say(
      `Everyone together moved: the average of ${quote(second)} is ${diff < 0 ? "higher" : "lower"} by ${num("diff", Math.abs(diff))}. A correlation alone does not show this.`,
      `تحرك الجميع معًا: متوسط ${quote(second)} ${diff < 0 ? "أعلى" : "أقل"} بمقدار ${num("diff", Math.abs(diff))}. ومعامل الارتباط وحده لا يُظهر ذلك.`,
    );
  }
  say(
    `A change of less than ${num("diff", at(t, 0, "smallest_change"))} in one person's score can come from the measurement itself.`,
    `أي تغير أقل من ${num("diff", at(t, 0, "smallest_change"))} في درجة شخص واحد قد يكون سببه القياس نفسه.`,
  );
  if (notes("few_twice").length > 0) warn("Fewer than 30 people answered both times, so these numbers are uncertain.", "عدد من أجابوا في المرتين أقل من 30، لذلك هذه الأرقام غير مؤكدة.");
  foot("The standard error of measurement and the smallest real change (1.96 × √2 × the error) count a steady shift between the times as error too.", "الخطأ المعياري للقياس وأصغر تغير حقيقي (1.96 × √2 × الخطأ) يحسبان التحرك العام بين المرتين ضمن الخطأ.");
  if (none) foot(...none);
  const noSecond = noSecondInterval(icc, true);
  if (noSecond) foot(...noSecond);
  foot("ICC: two-way model. “The same score” is absolute agreement, and “the same order” is consistency.", "معامل ICC من نموذج ثنائي الاتجاه. «نفس الدرجة» تعني الاتفاق التام، و«نفس الترتيب» تعني الاتساق.");
  const [[samples], [seed]] = [notes("boot_samples"), notes("boot_seed")];
  if ((again || noSecond) && samples && seed) {
    foot(...aboutAgain(samples, seed, ltr, none ? null : ["times other than these two", "مرات أخرى غير هاتين المرتين"]));
    const lost = leftOutSamples(result, ltr);
    if (lost) foot(...lost);
  }
}

function describeMixed({ result, report, say, foot, quote, list, find, num, plain, pText, ltr, range, ar }: Parts) {
  const [t, stats, changes, gaps, differences] = ["mixed_tests", "mixed_stats", "mixed_changes", "mixed_gaps", "mixed_differences"].map(find);
  const by = result.group ?? "";
  const both = stats?.rows.map((r, i) => ({ names: r.label.names, i })).filter((r) => r.names.length > 1) ?? [];
  const groups = [...new Set(both.map((r) => r.names[0]))];
  const times = [...new Set(both.map((r) => r.names[1]))];
  const numbers = (row: number) => {
    const eta = at(t, row, "partial_eta2");
    return [ltr(`F(${plain("df", at(t, row, "df1"))}, ${plain("df", at(t, row, "df2"))}) = ${plain("f", at(t, row, "f"))}`), pText(at(t, row, "p") ?? 1), ...(eta === null ? [] : [ltr(`ηp² = ${plain("partial_eta2", eta)}`)])].join(ar ? "، " : ", ");
  };
  const main = mixedRow(t, "times_groups");
  const clear = (at(t, main, "p") ?? 1) < 0.05;
  say(
    clear ? `The change over the times differs between the groups of ${quote(by)} (${numbers(main)}).` : `There is no sufficient evidence that the change over the times differs between the groups of ${quote(by)} (${numbers(main)}). This does not prove that they changed alike.`,
    clear ? `التغير عبر المرات يختلف بين مجموعات ${quote(by)} (${numbers(main)}).` : `لا توجد أدلة كافية على أن التغير عبر المرات يختلف بين مجموعات ${quote(by)} (${numbers(main)}). وهذا لا يثبت أنها تغيرت بنفس القدر.`,
  );
  const moved = changes?.rows.map((r, i) => ({ names: r.label.names, diff: at(changes, i, "diff") ?? 0, p: at(changes, i, "p_holm") ?? 1 })) ?? [];
  if (moved.length <= 6) {
    for (const { names: [group, from, to], diff, p } of moved) {
      const size = num("diff", Math.abs(diff));
      if (p < 0.05) say(`${quote(group)}: the average ${diff > 0 ? "rose" : "fell"} by ${size} from ${quote(from)} to ${quote(to)} (${pText(p)}).`, `${quote(group)}: ${diff > 0 ? "ارتفع" : "انخفض"} المتوسط بمقدار ${size} من ${quote(from)} إلى ${quote(to)} (${pText(p)}).`);
      else say(`${quote(group)}: there is no sufficient evidence of a change from ${quote(from)} to ${quote(to)} (${pText(p)}).`, `${quote(group)}: لا توجد أدلة كافية على تغير من ${quote(from)} إلى ${quote(to)} (${pText(p)}).`);
    }
  }
  // The change of one group minus that of another. Two p-values of two groups do not answer this.
  const gained = differences?.rows.map((r, i) => ({ names: r.label.names, i, diff: at(differences, i, "diff") ?? 0, p: at(differences, i, "p_holm") ?? 1 })) ?? [];
  if (gained.length === 1) {
    const [{ names: [, , one, other], i, diff }] = gained;
    const size = [range(differences, i, "ci_low", "ci_high", "diff"), ltr(`d = ${plain("d", at(differences, i, "d"))}`)];
    say(
      `The change of ${quote(one)} minus the change of ${quote(other)} is ${num("diff", diff)}, with a 95% interval of ${size[0]} (${size[1]}).`,
      `تغير ${quote(one)} ناقص تغير ${quote(other)} يساوي ${num("diff", diff)}، وفترة الثقة 95%: ${size[0]} (${size[1]}).`,
    );
  } else if (gained.length > 1) {
    const [found, rest] = [gained.filter((g) => g.p < 0.05), gained.filter((g) => g.p >= 0.05)];
    for (const { names: [from, to, one, other], diff, p } of found.slice(0, 6)) {
      const [more, less] = diff > 0 ? [one, other] : [other, one];
      say(
        `From ${quote(from)} to ${quote(to)}, the change of ${quote(more)} is above that of ${quote(less)} by ${num("diff", Math.abs(diff))} (${pText(p)}).`,
        `من ${quote(from)} إلى ${quote(to)}، تغير ${quote(more)} أعلى من تغير ${quote(less)} بمقدار ${num("diff", Math.abs(diff))} (${pText(p)}).`,
      );
    }
    if (found.length === 0) say("No single pair of groups clearly changed differently on its own.", "لكن لا يوجد زوج بعينه من المجموعات بينه فرق واضح في التغير.");
    else if (rest.length > 0) say(`There is no sufficient evidence for the other pairs of groups (${rest.length}).`, `لا توجد أدلة كافية على فرق في التغير بين باقي أزواج المجموعات (عددها ${rest.length}).`);
  }
  const [time, group] = ["times", "groups"].map((k) => mixedRow(t, k));
  say(
    `Taking all the groups together, the times ${(at(t, time, "p") ?? 1) < 0.05 ? "differ" : "do not clearly differ"} (${numbers(time)}).${clear ? " Because the change differs between the groups, each group is read on its own." : ""}`,
    `وعند جمع كل المجموعات، ${(at(t, time, "p") ?? 1) < 0.05 ? "تختلف المرات" : "لا تختلف المرات بوضوح"} (${numbers(time)}).${clear ? " وبما أن التغير يختلف بين المجموعات، تُقرأ كل مجموعة وحدها." : ""}`,
  );
  if (group >= 0) {
    say(
      `Taking all the times together, the groups ${(at(t, group, "p") ?? 1) < 0.05 ? "differ" : "do not clearly differ"} (${numbers(group)}).`,
      `وعند جمع كل المرات، ${(at(t, group, "p") ?? 1) < 0.05 ? "تختلف المجموعات" : "لا تختلف المجموعات بوضوح"} (${numbers(group)}).`,
    );
  }
  const start = gaps?.rows.flatMap((r, i) => (r.label.names[0] === times[0] && (at(gaps, i, "p") ?? 1) < 0.05 ? [r.label.names.slice(1).map(quote).join(ar ? " و" : " and ")] : [])) ?? [];
  if (start.length > 0) {
    say(
      `The groups differed already at ${quote(times[0])}: ${list(start)}. If people were not assigned to the groups by chance, lead with the difference between the changes: holding the first time constant (analysis of covariance) can then show an effect that comes only from this gap.`,
      `كانت المجموعات مختلفة من البداية عند ${quote(times[0])}: ${list(start)}. إذا لم يكن توزيع الأشخاص عشوائيًا، فاعتمد على الفرق بين التغيرات: لأن تثبيت المرة الأولى (تحليل التغاير) قد يُظهر عندها أثرًا سببه هذا الفرق وحده.`,
    );
  }
  const levene = find("mixed_levene");
  const uneven = levene?.rows.flatMap((r, i) => ((at(levene, i, "p") ?? 1) < 0.05 ? [quote(r.label.names[0] ?? r.label.key)] : [])) ?? [];
  if (uneven.length > 0) say(`The scores of the groups are not equally spread at: ${list(uneven)}. This matters more when the groups differ in size.`, `درجات المجموعات ليست منتشرة بنفس القدر عند: ${list(uneven)}. وهذا يؤثر أكثر عندما تختلف أحجام المجموعات.`);
  say("Such a difference can be put down to what was done with a group only when people were assigned to the groups by chance.", "لا يمكن إرجاع هذا الفرق إلى ما حدث مع المجموعة إلا إذا تم توزيع الأشخاص على المجموعات عشوائيًا.");

  if (groups.length <= 8 && both.length === groups.length * times.length) {
    report.figures.push({
      type: "means",
      caption: ar ? "متوسط كل مجموعة في كل مرة، والخطوط الرأسية فترات الثقة 95%." : "The average of each group at each time. The upright lines are 95% intervals.",
      x: ar ? "المرة" : "Time",
      y: ar ? "المتوسط" : "Average",
      groups: times,
      lines: groups.map((g) => ({
        name: g,
        points: times.map((when) => {
          const { i } = both.find((r) => r.names[0] === g && r.names[1] === when)!;
          return { value: at(stats, i, "mean") ?? 0, low: at(stats, i, "ci_low") ?? 0, high: at(stats, i, "ci_high") ?? 0 };
        }),
      })),
    });
  }
  if (times.length === 2) {
    foot(
      "The main result comes from Welch's test of the change, which does not need the change to be equally spread in the groups. The row without a name is the test that SPSS prints, which needs it.",
      "النتيجة الأساسية من اختبار ولش للتغير، لأنه لا يشترط أن يكون انتشار التغير متساويًا في المجموعات. أما الصف بلا اسم فهو الاختبار الذي يطبعه SPSS، وهو يشترط ذلك.",
    );
    foot(
      "When people were assigned to the groups by chance, analysis of covariance with the first time held constant finds a real effect more easily.",
      "إذا كان توزيع الأشخاص على المجموعات عشوائيًا، فإن تحليل التغاير مع تثبيت المرة الأولى أقدر على كشف الأثر الحقيقي.",
    );
  } else foot("The results in words come from the Greenhouse-Geisser row, which allows for unequal spreads of the differences. Huynh-Feldt is in Lecoutre's corrected form.", "النتائج المكتوبة مأخوذة من صف جرينهاوس-جيسر، لأنه يراعي عدم تساوي انتشار الفروق. ومعامل هوين-فيلت بصيغة لوكوتر المصححة.");
  foot(
    "Changes are paired t-tests; gaps, and differences between changes, are Welch's t-tests. The Holm correction counts all the rows of the same table, and the intervals are not corrected. Cohen's d is in units of the spread of the change.",
    "التغير باختبار ت للعينات المرتبطة، والفروق بين المجموعات وبين التغيرات باختبار ت بطريقة ولش. وتصحيح هولم يحسب كل صفوف نفس الجدول، أما فترات الثقة فبدون تصحيح. ووحدة كوهين د هي انتشار التغير.",
  );
  foot("Type III sums of squares. Only people with every time are counted.", "مجموع المربعات من النوع الثالث. ويُحسب فقط من لديهم كل المرات.");
}

function describeBlocks({ result, say, foot, quote, list, find, plain, num, pText, ltr, share, ar }: Parts) {
  const [steps, all, b] = ["block_steps", "block_models", "block_coefficients"].map(find);
  const outcome = result.outcome ?? "";
  const rowsOf = (s: number) => b?.rows.map((r, i) => ({ key: r.label.key, names: r.label.names, i })).filter((r) => r.key.startsWith(`step${s}|`) && r.names.length > 0) ?? [];
  const columnsOf = (s: number) => [...new Set(rowsOf(s).map((r) => r.names[0]))];
  const last = steps?.rows.length ?? 0;
  for (let s = 1; s <= last; s++) {
    const i = s - 1;
    const added = columnsOf(s).filter((c) => s === 1 || !columnsOf(s - 1).includes(c));
    const p = at(steps, i, "p_change") ?? 1;
    const numbers = [ltr(`F(${plain("df1", at(steps, i, "df1"))}, ${plain("df2", at(steps, i, "df2"))}) = ${plain("f", at(steps, i, "f_change"))}`), pText(p)].join(ar ? "، " : ", ");
    const gain = share(100 * (at(steps, i, "r2_added") ?? 0));
    const names = list(added.map(quote));
    if (s === 1 && p >= 0.05) say(`Step 1 has ${names}. There is no sufficient evidence that this explains anything in ${quote(outcome)}: it covers ${gain} of the differences (${numbers}).`, `الخطوة 1 فيها ${names}. ولا توجد أدلة كافية على أنها تفسر شيئًا من ${quote(outcome)}: نصيبها ${gain} من الاختلاف (${numbers}).`);
    else if (s === 1) say(`Step 1, with ${names}, explains ${gain} of the differences in ${quote(outcome)} (${numbers}).`, `الخطوة 1، وفيها ${names}، تفسر ${gain} من الاختلاف في ${quote(outcome)} (${numbers}).`);
    else if (p < 0.05) say(`Step ${s} adds ${names}, and this explains ${gain} more (${numbers}).`, `الخطوة ${s} تضيف ${names}، وهذا يفسر ${gain} إضافية (${numbers}).`);
    else say(`Step ${s} adds ${names}. There is no sufficient evidence that this explains more: it adds ${gain} (${numbers}).`, `الخطوة ${s} تضيف ${names}. ولا توجد أدلة كافية على أنها تفسر أكثر: أضافت ${gain} (${numbers}).`);
  }
  say(`All the factors together explain ${share(100 * (at(steps, last - 1, "r2") ?? 0))} (${pText(at(all, last - 1, "p") ?? 1)}).`, `كل العوامل معًا تفسر ${share(100 * (at(steps, last - 1, "r2") ?? 0))} (${pText(at(all, last - 1, "p") ?? 1)}).`);
  if (b) {
    say("In the last step:", "في الخطوة الأخيرة:");
    describeFactors(result, b, rowsOf(last).map(({ i }) => ({ label: b.rows[i].label, i })), find("block_shares"), { say, quote, num, pText, ltr, ar });
  }
  say("The order of the steps was chosen for this study. What a step adds depends on what entered before it.", "ترتيب الخطوات اختيار في هذه الدراسة، وما تضيفه أي خطوة يعتمد على ما دخل قبلها.");
  if (result.robust) foot("The tests, standard errors and intervals are robust (HC3), and allow the spread to differ between people. R² is the usual one.", "الاختبارات والأخطاء المعيارية وفترات الثقة متينة (HC3)، ولا تفترض تساوي التشتت بين الأشخاص. أما R² فهو المعتاد.");
  foot("Every step uses the same people: those with an answer in all the columns.", "كل الخطوات محسوبة لنفس الأشخاص، وهم من أجابوا في كل الأعمدة.");
}

function describePartial({ result, say, foot, quote, list, find, notes, plain, pText, ltr, ar }: Parts) {
  const t = find("partial_pairs")!;
  const held = notes("kept_alike");
  const what = held.length > 0 ? list(held.map(quote)) : ar ? "الأعمدة المختارة" : "the chosen columns";
  const symbol = result.method === "spearman" ? "ρ" : "r";
  const several = columnOf(t, "p_holm") >= 0;
  const rows = t.rows.map((r, i) => ({ names: r.label.names, r: at(t, i, "r_partial") ?? 0, plain: at(t, i, "r_plain") ?? 0, p: at(t, i, several ? "p_holm" : "p") ?? 1 }));
  const clear = rows.filter((r) => r.p < 0.05).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const rest = rows.filter((r) => r.p >= 0.05);
  const pair = (names: string[]) => names.map(quote).join(ar ? " و" : " and ");
  const numbers = (r: (typeof rows)[number]) => `${ltr(`${symbol} = ${plain("r", r.r)}`)}${ar ? "، " : ", "}${pText(r.p)}`;
  const MOST = 8;
  if (clear.length > 0) {
    say(`With ${what} held constant:`, `مع تثبيت ${what}:`);
    for (const r of clear.slice(0, MOST)) {
      const change = r.r * r.plain < 0 ? 2 : Math.abs(r.r - r.plain) < SAME_R ? 0 : Math.abs(r.r) < Math.abs(r.plain) ? -1 : 1;
      const was = ltr(`${plain("r", r.plain)}`);
      const how = {
        0: [`nearly the same as without holding anything (${was})`, `وهي تقريبًا مثلها بدون تثبيت (${was})`],
        [-1]: [`weaker than without holding anything (${was})`, `وهي أضعف منها بدون تثبيت (${was})`],
        1: [`stronger than without holding anything (${was})`, `وهي أقوى منها بدون تثبيت (${was})`],
        2: [`in the opposite direction from the one without holding anything (${was})`, `وهي في عكس اتجاهها بدون تثبيت (${was})`],
      }[change]!;
      say(`${pair(r.names)} ${r.r > 0 ? "go up together" : "move in opposite directions"} (${numbers(r)}). This is ${how[0]}.`, `${pair(r.names)}: العلاقة ${r.r > 0 ? "طردية" : "عكسية"} (${numbers(r)})، ${how[1]}.`);
    }
    if (clear.length > MOST) say(...OTHERS);
  }
  if (rest.length > 0) {
    const names = list(rest.map((r) => `${pair(r.names)} (${numbers(r)})`), MOST);
    say(`${clear.length > 0 ? "There" : `With ${what} held constant, there`} is no sufficient evidence of a relationship between: ${names}. This does not prove that there is none.`, `${clear.length > 0 ? "" : `مع تثبيت ${what}، `}لا توجد أدلة كافية على علاقة بين: ${names}. وهذا لا يثبت عدم وجودها.`);
  }
  say("Only what was measured can be held constant, and this is a relationship, not a cause.", "لا يمكن تثبيت إلا ما تم قياسه، وهذه علاقة وليست دليلًا على السبب.");
  if (notes("reference_group").length > 0) foot("A column of groups is held constant by comparing people inside the same group.", "تثبيت عمود المجموعات يعني المقارنة بين أشخاص من نفس المجموعة.");
  if (several) foot("The Holm correction counts all the pairs of this table.", "تصحيح هولم يحسب كل الأزواج في هذا الجدول.");
  if (result.method === "spearman") foot("Partial Spearman correlation: the columns are ranked first. The interval uses the standard error of Bonett and Wright.", "ارتباط سبيرمان الجزئي: تُرتَّب قيم الأعمدة أولًا. وفترة الثقة بالخطأ المعياري لبونيت ورايت.");
}

function describeKnown({ say, warn, foot, quote, list, find, notes, num, plain, pText, ltr, ar }: Parts) {
  const [t, stats] = [find("known_tests")!, find("known_stats")];
  const several = columnOf(t, "p_holm") >= 0;
  const known = ltr(String(at(t, 0, "known")));
  t.rows.slice(0, 20).forEach((r, i) => {
    const [diff, p] = [at(t, i, "diff") ?? 0, at(t, i, several ? "p_holm" : "p") ?? 1];
    const mean = num("mean", at(stats, i, "mean"));
    const numbers = [ltr(`t(${plain("df", at(t, i, "df"))}) = ${plain("t", at(t, i, "t"))}`), pText(p), ltr(`d = ${plain("cohen_d", at(t, i, "cohen_d"))}`)].join(ar ? "، " : ", ");
    const name = quote(r.label.names[0] ?? r.label.key);
    if (p < 0.05) say(`The average of ${name} is ${mean}, ${diff > 0 ? "above" : "below"} the known ${known} (${numbers}).`, `متوسط ${name} هو ${mean}، وهو ${diff > 0 ? "أعلى" : "أقل"} من الرقم المعروف ${known} (${numbers}).`);
    else say(`The average of ${name} is ${mean}. There is no sufficient evidence that it differs from the known ${known} (${numbers}). This does not prove that they are equal.`, `متوسط ${name} هو ${mean}. ولا توجد أدلة كافية على أنه يختلف عن الرقم المعروف ${known} (${numbers}). وهذا لا يثبت أنهما متساويان.`);
  });
  if (t.rows.length > 20) say(...OTHERS);
  const small = notes("small_known");
  if (small.length > 0) warn(`Fewer than 30 people answered: ${list(small.map(quote))}. The test then needs values without extreme ones.`, `عدد من أجابوا أقل من 30 في: ${list(small.map(quote))}. والاختبار هنا يحتاج إلى قيم ليس فيها قيم متطرفة.`);
  foot("One-sample t-test. The known number is treated as exact. If it came from another sample, it has an uncertainty of its own that is not counted here.", "اختبار ت لعينة واحدة. الرقم المعروف يُعامل كأنه مؤكد، فإذا جاء من عينة أخرى فله خطأ خاص به غير محسوب هنا.");
  if (several) foot("The Holm correction counts the rows of this table.", "تصحيح هولم يحسب صفوف هذا الجدول.");
}

function describeShare({ result, say, foot, quote, find, num, share, pText, ltr, ar }: Parts) {
  const t = find("known_share")!;
  const answer = quote(t.rows[0].label.names.join(" - "));
  const [value, known, p] = ["share_percent", "known_percent", "p"].map((c) => at(t, 0, c) ?? 0);
  const interval = ltr(`[${share(at(t, 0, "low_percent"))}, ${share(at(t, 0, "high_percent"))}]`.replace(/\u200e/g, ""));
  say(
    `${num("n", at(t, 0, "n"))} of ${num("n", at(t, 0, "answered"))} people answered ${answer} to ${quote(result.outcome ?? "")}: ${share(value)}, with a 95% interval of ${interval}.`,
    `أجاب ${num("n", at(t, 0, "n"))} من ${num("n", at(t, 0, "answered"))} بـ${answer} عن ${quote(result.outcome ?? "")}: ${share(value)}، وفترة الثقة 95% لها ${interval}.`,
  );
  if (p < 0.05) say(`This is ${value > known ? "above" : "below"} the known ${share(known)} (${pText(p)}).`, `وهذا ${value > known ? "أعلى" : "أقل"} من النسبة المعروفة ${share(known)} (${pText(p)}).`);
  else say(`There is no sufficient evidence that it differs from the known ${share(known)} (${pText(p)}). This does not prove that they are equal.`, `ولا توجد أدلة كافية على أنها تختلف عن النسبة المعروفة ${share(known)} (${pText(p)}). وهذا لا يثبت أنهما متساويتان.`);
  foot(`Exact binomial test; the interval is Wilson's.${ar ? "" : " The known percentage is treated as exact."}`, "اختبار ذات الحدين الدقيق، وفترة الثقة بطريقة ويلسون. والنسبة المعروفة تُعامل كأنها مؤكدة.");
}

function describeChoices({ result, say, foot, quote, list, find, notes, num, share, pText, ltr }: Parts) {
  const [counts, groups, tests] = ["choice_counts", "choice_groups", "choice_tests"].map(find);
  const total = counts!.rows.length - 1;
  const [people, made] = [result.rowsUsed, at(counts, total, "n") ?? 0];
  say(
    `${num("n", people)} people made ${num("n", made)} choices, ${num("percent", made / people)} for each person on average.`,
    `عدد الأشخاص ${num("n", people)}، وعدد اختياراتهم ${num("n", made)}، بمتوسط ${num("percent", made / people)} لكل شخص.`,
  );
  const top = counts!.rows.slice(0, Math.min(3, total)).map((r, i) => `${quote(r.label.names[0] ?? r.label.key)} (${share(at(counts, i, "people_percent"))})`);
  say(`Chosen most, as a percentage of the people: ${list(top)}.`, `الأكثر اختيارًا، كنسبة من الأشخاص: ${list(top)}.`);
  const nothing = result.notes.find((n) => n.code === "chose_nothing")?.detail.key;
  if (nothing) say(`Left out because nothing was chosen: ${nothing}. If they saw the question and none of the choices fitted them, the percentages of the people would be lower.`, `تم استبعاد من لم يختاروا شيئًا، وعددهم ${nothing}. إذا كانوا قد رأوا السؤال ولم يناسبهم أي اختيار، فستكون نسب الأشخاص أقل.`);
  const lost = result.notes.find((n) => n.code === "no_group")?.detail.key;
  if (lost) say(`Left out because their group is not known: ${lost}.`, `تم استبعاد من لا نعرف مجموعته، وعددهم ${lost}.`);
  if (tests && groups) {
    const names = groups.columns.filter((c) => c.key.startsWith("percent|"));
    const rows = tests.rows.map((r, i) => ({ key: r.label.key, name: quote(r.label.names[0] ?? r.label.key), p: at(tests, i, "p_holm") ?? 1 }));
    const clear = rows.filter((r) => r.p < 0.05);
    for (const r of clear) {
      const g = groups.rows.findIndex((x) => x.label.key === r.key);
      const shares = list(names.map((c) => `${quote(c.names.join(" - "))} ${share(at(groups, g, c.key))}`));
      say(`${r.name} differs between the groups: ${shares} (${pText(r.p)}).`, `${r.name} يختلف بين المجموعات: ${shares} (${pText(r.p)}).`);
    }
    const rest = rows.filter((r) => r.p >= 0.05).map((r) => `${r.name} (${pText(r.p)})`);
    if (rest.length > 0) say(`There is no sufficient evidence of a difference between the groups in: ${list(rest)}.`, `لا توجد أدلة كافية على فرق بين المجموعات في: ${list(rest)}.`);
    const small = notes("small_choice");
    if (small.length > 0) foot(`Fisher's exact test is used where few people are expected in a cell: ${list(small.map(quote))}.`, `استُخدم اختبار فيشر الدقيق حيث العدد المتوقع في إحدى الخلايا قليل: ${list(small.map(quote))}.`);
    const two = names.length === 2 && byNewRules(result);
    foot(
      `Each choice is tested on its own (chi-square${two ? " with N - 1" : ""}), with the Holm correction for the number of choices.`,
      `كل اختيار له اختبار خاص به (مربع كاي${two ? ` بصيغة ${ltr("N - 1")}` : ""})، مع تصحيح هولم لعدد الاختيارات.`,
    );
    if (notes("simulation_seed").length > 0) foot("Some exact values come from 100,000 random tables, because this many people and groups cannot be counted one by one.", "بعض القيم الدقيقة محسوبة من 100,000 جدول عشوائي، لأن هذا العدد من الأشخاص والمجموعات لا يمكن حصره.");
  }
  foot("Percentages of the people add up to more than 100%, because a person can choose several answers. Percentages of the choices add up to 100%.", "مجموع نسب الأشخاص أكبر من 100% لأن الشخص يمكن أن يختار أكثر من إجابة. أما نسب الاختيارات فمجموعها 100%.");
}
