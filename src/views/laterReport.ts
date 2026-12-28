import { OTHERS, comparedWith, readableStep, stepText } from "./factorWords";
import { byNewRules } from "./engineRules";
import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for a result with many answers, a count, a waiting time, and a weighted sample. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const LATER_TITLES: Record<string, Pair> = {
  many_answers: ["A result with three answers or more", "نتيجة لها ثلاث إجابات أو أكثر"],
  counts: ["A result that counts something", "نتيجة عبارة عن عدد"],
  waiting: ["How long until it happens", "كم من الوقت حتى يحدث"],
  weighted: ["The sample with weights", "العينة بعد استخدام الأوزان"],
};

export const LATER_TABLES: Record<string, Pair> = {
  answer_counts: ["The answers", "الإجابات"],
  answer_model: ["All the factors together", "كل العوامل معًا"],
  answer_fit: ["How much the model explains", "مقدار ما يفسره النموذج"],
  answer_factors: ["Each factor as a whole", "كل عامل ككل"],
  ordered_coefficients: ["What goes with a higher answer (ordinal regression)", "ما يرتبط بإجابة أعلى (الانحدار الترتيبي)"],
  answer_limits: ["The limits between the answers", "الحدود بين الإجابات"],
  same_slopes: ["Is the relationship the same at every limit? (Brant)", "هل العلاقة واحدة عند كل حد؟ (برانت)"],
  unordered_coefficients: ["Each answer against the one compared with (multinomial regression)", "كل إجابة أمام إجابة المقارنة (الانحدار اللوجستي المتعدد)"],
  answer_chances: ["The expected chance of each answer", "الاحتمال المتوقع لكل إجابة"],
  answer_guesses: ["How often the model guesses right", "كم مرة يصيب توقع النموذج"],
  count_result: ["The count", "العدد"],
  count_model: ["All the factors together", "كل العوامل معًا"],
  count_fit: ["How well each model suits the counts", "مدى مناسبة كل نموذج للعدد"],
  count_spread: ["Do the counts spread more than Poisson allows?", "هل تشتت العدد أكبر مما يسمح به بواسون؟"],
  count_coefficients: ["What goes with a larger count", "ما يرتبط بعدد أكبر"],
  poisson_coefficients: ["The same with the Poisson model, for comparison", "نفس الشيء بنموذج بواسون، للمقارنة"],
  count_scenes: ["The expected count", "العدد المتوقع"],
  waiting_people: ["The people and their times", "الأشخاص والمدد"],
  waiting_shares: ["To how many it has not happened yet (Kaplan-Meier)", "نسبة من لم يحدث لهم بعد (كابلان-ماير)"],
  logrank: ["Do the groups differ? (log-rank)", "هل تختلف المجموعات؟ (لوج-رانك)"],
  logrank_pairs: ["Each two groups (log-rank)", "كل مجموعتين (لوج-رانك)"],
  cox_model: ["All the factors together", "كل العوامل معًا"],
  cox_coefficients: ["What makes it come sooner or later (Cox regression)", "ما يجعله يحدث أسرع أو أبطأ (انحدار كوكس)"],
  same_hazards: ["Does the relationship stay the same over time? (Grambsch-Therneau)", "هل تبقى العلاقة كما هي مع الوقت؟ (Grambsch-Therneau)"],
  weight_shares: ["The sample and the population", "العينة والمجتمع"],
  weight_summary: ["The weights", "الأوزان"],
  weighted_means: ["Averages with weights", "المتوسطات بالأوزان"],
  weighted_groups: ["Averages of the groups with weights", "متوسطات المجموعات بالأوزان"],
  weighted_tests: ["Do the groups differ, with weights?", "هل تختلف المجموعات بعد الأوزان؟"],
  weighted_gaps: ["Each two groups, with weights", "كل مجموعتين، بالأوزان"],
  weighted_shares: ["Percentages with weights", "النسب بالأوزان"],
};
/** Whole numbers; the rest are measured. */
export const LATER_COUNTS = ["highest_count", "zeros", "happened", "not_yet", "followed"];

const NOTHING: Pair = ["The model", "النموذج"];
const WORDS: Record<string, Record<string, Pair>> = {
  many_answers: {
    model: NOTHING,
    total: ["All the factors together", "كل العوامل معًا"],
    mcfadden: ["McFadden R Square", "معامل التحديد (McFadden)"],
    right_percent: ["Right for %", "يصيب مع %"],
    common_percent: ["The most common answer for everyone %", "أكثر إجابة شيوعًا للجميع %"],
    odds: ["Odds ratio", "نسبة الأرجحية"],
    odds_low: ["Odds ratio, 95% CI, Lower", "نسبة الأرجحية، فترة الثقة 95%: من"],
    odds_high: ["Odds ratio, 95% CI, Upper", "نسبة الأرجحية، فترة الثقة 95%: إلى"],
  },
  counts: {
    model: NOTHING,
    mean: ["Average", "المتوسط"],
    variance: ["Variance", "التباين"],
    highest_count: ["Highest", "الأعلى"],
    zeros: ["Zeros", "عدد الأصفار"],
    zeros_percent: ["Zeros %", "الأصفار %"],
    negative_binomial: ["Negative binomial", "ذو الحدين السالب"],
    poisson: ["Poisson", "بواسون"],
    aic: ["AIC", "AIC"],
    bic: ["BIC", "BIC"],
    pearson_df: ["Pearson chi-square / df", "مربع كاي لبيرسون ÷ درجات الحرية"],
    alpha: ["Extra spread (alpha)", "التشتت الزائد (alpha)"],
    expected_zeros_percent: ["Zeros it expects %", "الأصفار المتوقعة %"],
    spread: ["More spread than Poisson", "تشتت أكبر من بواسون"],
    rate_ratio: ["Rate ratio", "نسبة المعدلين"],
    ratio_low: ["Rate ratio, 95% CI, Lower", "نسبة المعدلين، فترة الثقة 95%: من"],
    ratio_high: ["Rate ratio, 95% CI, Upper", "نسبة المعدلين، فترة الثقة 95%: إلى"],
    count: ["Expected count", "العدد المتوقع"],
    count_low: ["95% CI, Lower", "فترة الثقة 95%: من"],
    count_high: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
  },
  waiting: {
    model: NOTHING,
    total: ["Everyone", "الجميع"],
    happened: ["It happened", "حدث لهم"],
    not_yet: ["Not yet", "لم يحدث بعد"],
    median: ["Time until half (median)", "المدة حتى النصف (الوسيط)"],
    median_low: ["Median, 95% CI, Lower", "الوسيط، فترة الثقة 95%: من"],
    median_high: ["Median, 95% CI, Upper", "الوسيط، فترة الثقة 95%: إلى"],
    longest: ["Longest time followed", "أطول متابعة"],
    time: ["Time", "المدة"],
    followed: ["Still followed after it", "من بقوا في المتابعة بعدها"],
    still_percent: ["Not yet %", "لم يحدث بعد %"],
    low_percent: ["95% CI, Lower %", "فترة الثقة 95%: من %"],
    high_percent: ["95% CI, Upper %", "فترة الثقة 95%: إلى %"],
    logrank: ["Log-rank", "لوج-رانك"],
    concordance: ["Concordance", "نسبة الترتيب الصحيح (Concordance)"],
    hazard_ratio: ["Hazard ratio", "نسبة الخطر (HR)"],
    hazard_low: ["Hazard ratio, 95% CI, Lower", "نسبة الخطر، فترة الثقة 95%: من"],
    hazard_high: ["Hazard ratio, 95% CI, Upper", "نسبة الخطر، فترة الثقة 95%: إلى"],
    hazard_breslow: ["Hazard ratio by Breslow, as SPSS prints", "نسبة الخطر بطريقة Breslow كما في SPSS"],
  },
  weighted: {
    weights: ["The weights", "الأوزان"],
    sample_percent: ["In the sample %", "في العينة %"],
    population_percent: ["In the population %", "في المجتمع %"],
    person_weight: ["Weight of each person", "وزن كل شخص"],
    lightest: ["Lightest", "أقل وزن"],
    heaviest: ["Heaviest", "أكبر وزن"],
    design_effect: ["Design effect (Kish)", "أثر التصميم (Kish)"],
    effective_n: ["Worth this many people", "تعادل هذا العدد من الأشخاص"],
    plain_mean: ["Average without weights", "المتوسط بدون أوزان"],
    weighted_mean: ["Average with weights", "المتوسط بالأوزان"],
    weighted_percent: ["With weights %", "بالأوزان %"],
    se_percent: ["Standard error %", "الخطأ المعياري %"],
    low_percent: ["95% CI, Lower %", "فترة الثقة 95%: من %"],
    high_percent: ["95% CI, Upper %", "فترة الثقة 95%: إلى %"],
  },
};
const TOTAL_ROWS: Pair = ["All the factors together", "كل العوامل معًا"];

export const isLaterResult = (r: DataAnalysisResult) => r.analysis in LATER_TITLES;
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];

export const laterWords = (result: DataAnalysisResult, locale: Locale): Record<string, string> =>
  Object.fromEntries(Object.entries(WORDS[result.analysis] ?? {}).map(([k, pair]) => [k, pick(pair, locale)]));

const COEFFICIENTS = ["ordered_coefficients", "count_coefficients", "poisson_coefficients", "cox_coefficients"];

/** Rows whose name joins a column with one of its groups, an answer or a time. */
export function laterRow(id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  const [a = "", b = "", c = ""] = l.names;
  const constant = ar ? "الثابت" : "constant";
  if (id === "answer_chances" || id === "count_scenes") {
    if (l.key.endsWith("|p16")) return `${a}: ${ar ? "منخفض" : "low"}`;
    if (l.key.endsWith("|p84")) return `${a}: ${ar ? "مرتفع" : "high"}`;
    return `${a}: ${b}`;
  }
  if (COEFFICIENTS.includes(id) && l.names.length > 1) return `${a}: ${b}`;
  if (id === "unordered_coefficients") return `${a}: ${l.key.endsWith("|constant") ? constant : c ? `${b} (${c})` : b}`;
  if (id === "answer_limits") return ar ? `بين ${a} و${b}` : `Between ${a} and ${b}`;
  if (id === "same_hazards" && l.key === "total") return pick(TOTAL_ROWS, locale);
  if (id === "waiting_shares") {
    const time = l.key.slice(l.key.lastIndexOf("|time") + 5);
    return `${a || (ar ? "الجميع" : "Everyone")}${ar ? "، بعد " : ", after "}${time}`;
  }
  if (id === "weight_shares" || id === "weighted_groups") return `${a}: ${b}`;
  if (id === "weighted_gaps") return ar ? `${a}: ${b} ناقص ${c}` : `${a}: ${b} minus ${c}`;
  return null;
}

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

/** More sentences about single factors than this are a table. */
const MOST_FACTORS = 6;

function tools(result: DataAnalysisResult, { locale, num, pText, ltr }: Tools) {
  const report: Report = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  const ar = locale === "ar";
  const plain = (key: string, v: number | null) => num(key, v).replace(/\u200e/g, "");
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  return {
    report, ar, num, pText, ltr, plain, quote,
    outcome: quote(result.outcome ?? ""),
    say: (en: string, arabic: string) => void report.paragraphs.push(ar ? arabic : en),
    foot: (en: string, arabic: string) => void report.footnotes.push(ar ? arabic : en),
    warn: (en: string, arabic: string) => void (report.paragraphs.push(ar ? arabic : en), report.cautions.push(ar ? arabic : en)),
    list: (names: string[], most = 12) => names.slice(0, most).join(ar ? "، " : ", ") + (names.length > most ? (ar ? "، وغيرها" : ", and others") : ""),
    share: (v: number | null) => ltr(`${plain("percent", v)}%`),
    range: (t: ResultTable | undefined, i: number, low: string, high: string, unit = "") => {
      const [from, to] = [at(t, i, low), at(t, i, high)];
      return from === null || to === null ? null : ltr(`[${plain(low, from)}${unit}, ${plain(high, to)}${unit}]`);
    },
    find: (id: string) => result.tables.find((t) => t.id === id),
    /** A ratio with its interval, for a step that is large enough to show it. */
    ratio: (t: ResultTable | undefined, i: number, key: string, low: string, high: string, group: boolean) => {
      const [value, from, to] = [key, low, high].map((c) => at(t, i, c));
      const found = group ? { step: 1, ratio: value, low: from, high: to } : readableStep(value, from, to);
      return { step: stepText(found.step), shown: num(key, found.ratio), interval: ltr(`[${plain(low, found.low)}, ${plain(high, found.high)}]`) };
    },
    /** The group that a group is compared with, by its name where it is known. */
    against: (key: string) => {
      const base = comparedWith(result, key);
      return base === undefined ? (ar ? "الفئة المرجعية" : "the reference group") : quote(base);
    },
    notes: (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] ?? n.detail.key),
  };
}
type Parts = ReturnType<typeof tools>;

const NOT_PROOF: Pair = ["This does not prove that there is none.", "وهذا لا يثبت عدم وجوده."];
const NOT_CAUSE: Pair = ["This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب."];

/** The rows of single coefficients that are clear, without the constant and without the joint rows of a category. */
const clearRows = (t: ResultTable | undefined) =>
  (t?.rows ?? []).flatMap((row, i) => (!row.label.key.endsWith("constant") && at(t, i, "b") !== null && (at(t, i, "p") ?? 1) < 0.05 ? [{ row, i, group: row.label.key.split("|").at(-1)!.includes("=") }] : []));

/** What is said once about a list of factors: too many for sentences, or none of them clear. */
function aboutFactors({ say }: Parts, shown: number, all: number, together: number | null) {
  if (shown > MOST_FACTORS) say("The table shows the other factors with a clear relationship.", "الجدول يعرض باقي العوامل التي ارتباطها واضح.");
  if (shown === 0 && all > 1 && together !== null && together < 0.05) say("No single factor is clearly related to it when the others are held constant.", "لا يوجد عامل بعينه ارتباطه واضح مع تثبيت باقي العوامل.");
}

const factorCount = (t: ResultTable | undefined) => new Set((t?.rows ?? []).filter((r) => !r.label.key.endsWith("constant")).map((r) => r.label.key.split("|").find((k) => !k.includes("=")))).size;

function describeAnswers(p: Parts) {
  const { say, warn, foot, quote, list, find, notes, num, pText, share, outcome, ar, report } = p;
  const answers = find("answer_counts")?.rows.map((r) => r.label) ?? [];
  const names = answers.map((l) => quote(l.names[0] ?? l.key));
  const ordered = find("ordered_coefficients");
  const model = at(find("answer_model"), 0, "p");
  if (model !== null) {
    if (model < 0.05) say(`Taken together, these factors are related to the answer in ${outcome} (${pText(model)}).`, `ترتبط هذه العوامل معًا بالإجابة في ${outcome} (${pText(model)}).`);
    else say(`There is no sufficient evidence that these factors, taken together, are related to the answer in ${outcome} (${pText(model)}). ${NOT_PROOF[0]}`, `لا توجد أدلة كافية على وجود ارتباط بين هذه العوامل معًا والإجابة في ${outcome} (${pText(model)}). ${NOT_PROOF[1]}`);
  }
  const chances = find("answer_chances");
  /** The chance of one answer at a low and a high value of a factor. */
  const inChances = (factor: string, answer: ResultLabel) => {
    const [from, to] = ["p16", "p84"].map((q) => chances?.rows.findIndex((r) => r.label.key === `${factor}|${q}`) ?? -1);
    if (from < 0 || to < 0) return;
    const [low, high] = [from, to].map((r) => [share(at(chances, r, `percent|${answer.key}`)), num("mean", at(chances, r, "at_value"))]);
    const name = quote(answer.names[0] ?? answer.key);
    say(`The expected chance of ${name} is ${low[0]} on average when it is ${low[1]}, and ${high[0]} when it is ${high[1]}.`, `الاحتمال المتوقع للإجابة ${name} هو ${low[0]} في المتوسط عندما يكون ${low[1]}، و${high[0]} عندما يكون ${high[1]}.`);
  };
  if (ordered) {
    const clear = clearRows(ordered);
    const alone = factorCount(ordered) > 1;
    const held = alone ? [", with the other factors held constant", "، مع تثبيت باقي العوامل"] : ["", ""];
    for (const { row, i, group } of clear.slice(0, MOST_FACTORS)) {
      const name = quote(laterRow(ordered.id, row.label, ar ? "ar" : "en") ?? row.label.names.join(" - "));
      const { step, shown: odds, interval } = p.ratio(ordered, i, "odds", "odds_low", "odds_high", group);
      const [chance, base] = [pText(at(ordered, i, "p") ?? 1), p.against(row.label.key)];
      say(
        group
          ? `${name}${held[0]}: the odds of a higher answer are ${odds} times those of ${base} (95% interval ${interval}, ${chance}).`
          : `${name}${held[0]}: each step of ${step} multiplies the odds of a higher answer by ${odds} (95% interval ${interval}, ${chance}).`,
        group
          ? `${name}${held[1]}: أرجحية إجابة أعلى تساوي ${odds} من أرجحيتها عند ${base} (فترة الثقة 95% ${interval}، ${chance}).`
          : `${name}${held[1]}: كل زيادة بمقدار ${step} تضرب أرجحية إجابة أعلى في ${odds} (فترة الثقة 95% ${interval}، ${chance}).`,
      );
      if (!group) inChances(row.label.key, answers[answers.length - 1]);
    }
    aboutFactors(p, clear.length, factorCount(ordered), model);
    const same = find("same_slopes");
    const sure = at(same, 0, "p");
    if (sure !== null && sure < 0.05) {
      const which = same!.rows.flatMap((r, i) => (i > 0 && (at(same, i, "p") ?? 1) < 0.05 ? [quote(r.label.names.join(" - "))] : []));
      warn(
        `One number for each factor hides something here: the relationship is not the same at every limit between the answers (Brant, ${pText(sure)})${which.length > 0 ? `, most clearly for ${list(which)}` : ""}. The analysis for answers without an order does not need this.`,
        `رقم واحد لكل عامل يخفي شيئًا هنا: العلاقة ليست واحدة عند كل حد بين الإجابات (برانت، ${pText(sure)})${which.length > 0 ? `، والأوضح في ذلك ${list(which)}` : ""}. تحليل الإجابات غير المرتبة لا يحتاج إلى هذا الشرط.`,
      );
    }
    if (notes("no_brant").length > 0 || (same && sure === null)) warn("Whether the relationship is the same at every limit between the answers could not be checked, because too few people are at one of the limits.", "تعذر فحص هل العلاقة واحدة عند كل حد بين الإجابات، لأن عدد الأشخاص عند أحد الحدود قليل جدًا.");
  } else {
    const t = find("unordered_coefficients");
    const factors = find("answer_factors");
    const base = notes("compared_with").map(quote)[0] ?? "";
    const whole = factors?.rows.flatMap((r, i) => ((at(factors, i, "p") ?? 1) < 0.05 ? [{ key: r.label.key, name: quote(r.label.names.join(" - ")), p: at(factors, i, "p")! }] : [])) ?? [];
    const all = clearRows(t).filter(({ row }) => whole.some((f) => row.label.key.split("|")[1] === f.key));
    if (whole.length > 0) say(`Clearly related to the answer${(factors?.rows.length ?? 0) > 1 ? " when the other factors are held constant" : ""}: ${list(whole.map((f) => `${f.name} (${pText(f.p)})`))}.`, `ارتباطه بالإجابة واضح${(factors?.rows.length ?? 0) > 1 ? " مع تثبيت باقي العوامل" : ""}: ${list(whole.map((f) => `${f.name} (${pText(f.p)})`))}.`);
    for (const { row, i, group } of all.slice(0, MOST_FACTORS)) {
      const [answer = "", ...factor] = row.label.names;
      const name = quote(factor.join(": "));
      const { step, shown: odds, interval } = p.ratio(t, i, "odds", "odds_low", "odds_high", group);
      const [chance, other] = [pText(at(t, i, "p") ?? 1), p.against(row.label.key)];
      say(
        group
          ? `${name}: the odds of ${quote(answer)} rather than ${base} are ${odds} times those of ${other} (95% interval ${interval}, ${chance}).`
          : `${name}: each step of ${step} multiplies the odds of ${quote(answer)} rather than ${base} by ${odds} (95% interval ${interval}, ${chance}).`,
        group
          ? `${name}: أرجحية ${quote(answer)} بدلًا من ${base} تساوي ${odds} من أرجحيتها عند ${other} (فترة الثقة 95% ${interval}، ${chance}).`
          : `${name}: كل زيادة بمقدار ${step} تضرب أرجحية ${quote(answer)} بدلًا من ${base} في ${odds} (فترة الثقة 95% ${interval}، ${chance}).`,
      );
      if (!group) inChances(row.label.key.split("|")[1], answers.find((l) => l.key === row.label.key.split("|")[0]) ?? answers[0]);
    }
    if (all.length > MOST_FACTORS) aboutFactors(p, all.length, 0, null);
    else if (whole.length === 0) aboutFactors(p, 0, factors?.rows.length ?? 0, model);
  }
  const guesses = find("answer_guesses");
  say(
    `Its guess is right for ${share(at(guesses, 0, "right_percent"))} of these same people. Guessing the most common answer for everyone is right for ${share(at(guesses, 0, "common_percent"))}.`,
    `يصيب توقعه مع ${share(at(guesses, 0, "right_percent"))} من هؤلاء الأشخاص أنفسهم. وتوقع الإجابة الأكثر شيوعًا للجميع يصيب مع ${share(at(guesses, 0, "common_percent"))}.`,
  );
  const few = notes("few_in_answer").map(quote)[0];
  if (few) warn(`Few people gave the answer ${few} for this many factors, so the numbers may be unstable. Two answers that are close in meaning can be joined.`, `عدد من اختاروا ${few} قليل بالنسبة إلى عدد العوامل، لذلك قد تكون الأرقام غير مستقرة. يمكن دمج إجابتين معناهما قريب.`);
  if (model !== null && model < 0.05) report.paragraphs.push(ar ? NOT_CAUSE[1] : NOT_CAUSE[0]);
  if (ordered) {
    foot(`Ordinal logistic regression with proportional odds, by maximum likelihood. The answers from the lowest: ${list(names)}. An odds ratio above 1 goes with higher answers.`, `انحدار لوجستي ترتيبي بأرجحيات متناسبة بطريقة الإمكان الأعظم. الإجابات من الأقل: ${list(names)}. نسبة الأرجحية الأكبر من 1 ترتبط بإجابات أعلى.`);
    foot("The limits stand where the chance of a lower answer is one half when every factor is zero, as in SPSS.", "الحد هو النقطة التي يتساوى عندها احتمال إجابة أقل واحتمال إجابة أعلى عندما تكون كل العوامل صفرًا، كما في SPSS.");
  } else {
    foot(`Multinomial logistic regression by maximum likelihood. Every answer is compared with ${names[0]}. Each factor as a whole: likelihood-ratio test.`, `انحدار لوجستي متعدد الحدود بطريقة الإمكان الأعظم. كل إجابة تقارن بالإجابة ${names[0]}. اختبار كل عامل ككل: نسبة الإمكان.`);
  }
  foot("Odds are a chance divided by the chance of the rest, so an odds ratio is not a ratio of chances. Expected chance: the average over these people if all of them had this value and kept their other answers. Low and high are the 16th and 84th percentiles.", "الأرجحية هي الاحتمال مقسومًا على احتمال الباقي، لذلك فنسبة الأرجحية ليست نسبة بين احتمالين. الاحتمال المتوقع: المتوسط عند هؤلاء الأشخاص لو كانت لهم جميعًا هذه القيمة مع بقاء باقي إجاباتهم. منخفض ومرتفع هما المئينان 16 و84.");
}

function describeCounts(p: Parts, result: DataAnalysisResult) {
  const { say, warn, foot, quote, find, notes, num, pText, share, outcome, ar, report } = p;
  const t = find("count_coefficients");
  const model = at(find("count_model"), 0, "p");
  const wide = notes("leads_negative_binomial").length > 0;
  if (model !== null) {
    if (model < 0.05) say(`Taken together, these factors are related to the count in ${outcome} (${pText(model)}).`, `ترتبط هذه العوامل معًا بالعدد في ${outcome} (${pText(model)}).`);
    else say(`There is no sufficient evidence that these factors, taken together, are related to the count in ${outcome} (${pText(model)}). ${NOT_PROOF[0]}`, `لا توجد أدلة كافية على وجود ارتباط بين هذه العوامل معًا والعدد في ${outcome} (${pText(model)}). ${NOT_PROOF[1]}`);
  }
  const clear = clearRows(t);
  const all = factorCount(t);
  const held = all > 1 ? [", with the other factors held constant", "، مع تثبيت باقي العوامل"] : ["", ""];
  const expected = find("count_scenes");
  for (const { row, i, group } of clear.slice(0, MOST_FACTORS)) {
    const name = quote(laterRow(t!.id, row.label, ar ? "ar" : "en") ?? row.label.names.join(" - "));
    const { step, shown: ratio, interval } = p.ratio(t, i, "rate_ratio", "ratio_low", "ratio_high", group);
    const [chance, base] = [pText(at(t, i, "p") ?? 1), p.against(row.label.key)];
    say(
      group
        ? `${name}${held[0]}: the expected count is ${ratio} times that of ${base} (95% interval ${interval}, ${chance}).`
        : `${name}${held[0]}: each step of ${step} multiplies the expected count by ${ratio} (95% interval ${interval}, ${chance}).`,
      group
        ? `${name}${held[1]}: العدد المتوقع يساوي ${ratio} من العدد عند ${base} (فترة الثقة 95% ${interval}، ${chance}).`
        : `${name}${held[1]}: كل زيادة بمقدار ${step} تضرب العدد المتوقع في ${ratio} (فترة الثقة 95% ${interval}، ${chance}).`,
    );
    const [from, to] = ["p16", "p84"].map((q) => expected?.rows.findIndex((r) => r.label.key === `${row.label.key}|${q}`) ?? -1);
    if (from >= 0 && to >= 0) {
      const [low, high] = [from, to].map((r) => [num("count_low", at(expected, r, "count")), num("mean", at(expected, r, "at_value"))]);
      say(`That is ${low[0]} on average when it is ${low[1]}, and ${high[0]} when it is ${high[1]}.`, `أي ${low[0]} في المتوسط عندما يكون ${low[1]}، و${high[0]} عندما يكون ${high[1]}.`);
    }
  }
  aboutFactors(p, clear.length, all, model);
  // A little more spread can be chance; the wider model is right either way.
  if (wide && (at(find("count_spread"), 0, "p") ?? 0) >= 0.05) say("The counts may spread a little more than the Poisson model allows. The negative binomial model makes room for that, so it leads here.", "ربما يكون تشتت العدد أكبر قليلًا مما يسمح به نموذج بواسون. نموذج ذي الحدين السالب يراعي ذلك، لذلك النتيجة هنا منه.");
  else if (wide) say("The counts spread more than the Poisson model allows, so the negative binomial model leads here. The Poisson numbers stand below it for comparison; their errors are too small.", "تشتت العدد أكبر مما يسمح به نموذج بواسون، لذلك النتيجة هنا من نموذج ذي الحدين السالب. أرقام بواسون معروضة تحته للمقارنة، وأخطاؤها أصغر من الحقيقة.");
  if (notes("many_zeros").length > 0) {
    const fit = find("count_fit");
    warn(
      `There are more zeros (${share(at(find("count_result"), 0, "zeros_percent"))}) than the model expects (${share(at(fit, 0, "expected_zeros_percent"))}). Some people may have no way to have a count at all, and this model does not tell them apart.`,
      `عدد الأصفار (${share(at(find("count_result"), 0, "zeros_percent"))}) أكبر مما يتوقعه النموذج (${share(at(fit, 0, "expected_zeros_percent"))}). ربما يوجد أشخاص لا يمكن أن يكون لهم عدد أصلًا، وهذا النموذج لا يميزهم.`,
    );
  }
  const [few] = notes("few_people");
  if (few) warn(`The sample is small for this many factors. A common rule of thumb asks for about ${few} people.`, `العينة صغيرة بالنسبة إلى عدد العوامل. القاعدة الشائعة تطلب ${few} شخصًا تقريبًا.`);
  if (model !== null && model < 0.05) report.paragraphs.push(ar ? NOT_CAUSE[1] : NOT_CAUSE[0]);
  foot(
    wide ? `Negative binomial regression (NB2) with a log link, by maximum likelihood; its spread is estimated from the data.${byNewRules(result) ? " Errors come from the observed information." : ""}` : "Poisson regression with a log link, by maximum likelihood. The counts do not spread more than it allows, so the negative binomial model would be the same.",
    wide ? `انحدار ذي الحدين السالب (NB2) برابط لوغاريتمي بطريقة الإمكان الأعظم، والتشتت مقدّر من البيانات.${byNewRules(result) ? " الأخطاء المعيارية من المعلومات المشاهدة (observed information)." : ""}` : "انحدار بواسون برابط لوغاريتمي بطريقة الإمكان الأعظم. تشتت العدد ليس أكبر مما يسمح به، لذلك يعطي نموذج ذي الحدين السالب نفس النتيجة.",
  );
  foot("A rate ratio of 1.20 means a count 20% larger. Expected count: the average over these people if all of them had this value and kept their other answers. Low and high are the 16th and 84th percentiles.", "نسبة المعدلين 1.20 تعني عددًا أكبر بنسبة 20%. العدد المتوقع: المتوسط عند هؤلاء الأشخاص لو كانت لهم جميعًا هذه القيمة مع بقاء باقي إجاباتهم. منخفض ومرتفع هما المئينان 16 و84.");
}

function describeWaiting(p: Parts, result: DataAnalysisResult) {
  const { say, warn, foot, quote, list, find, notes, num, pText, range, outcome, ar, report, plain } = p;
  const people = find("waiting_people");
  const event = quote(notes("event")[0] ?? "");
  const all = people?.rows.findIndex((r) => r.label.key === "total") ?? -1;
  const [n, happened] = ["n", "happened"].map((c) => plain(c, at(people, all, c)));
  if (notes("happened_to_all").length > 0) say(`It happened (${event}) to all ${n} people.`, `حدث الأمر (${event}) لكل الأشخاص، وعددهم ${n}.`);
  else say(`It happened (${event}) to ${happened} of ${n} people. The others count up to the time they were last followed.`, `حدث الأمر (${event}) لـ ${happened} من ${n} شخصًا. والباقون محسوبون حتى آخر وقت لمتابعتهم.`);
  const rows = people?.rows.map((r, i) => ({ name: r.label.names[0] ?? "", i })) ?? [];
  const groups = rows.length > 1 ? rows.filter((r) => r.i !== all) : rows;
  for (const { name, i } of groups.slice(0, MOST_FACTORS)) {
    const half = at(people, i, "median");
    const who = name ? [`In ${quote(name)}, `, `في ${quote(name)}، `] : ["", ""];
    if (half === null) say(`${who[0]}${name ? "it" : "It"} happened to fewer than half in the time they were followed, so there is no median.`, `${who[1]}حدث لأقل من النصف خلال فترة المتابعة، لذلك لا يوجد وسيط.`);
    else {
      const [low, high] = [at(people, i, "median_low"), at(people, i, "median_high")];
      const interval = low === null || high === null ? "" : range(people, i, "median_low", "median_high");
      say(`${who[0]}${name ? "it" : "It"} had happened to half by ${num("median", half)}${interval ? ` (95% interval ${interval})` : ""}.`, `${who[1]}حدث لنصف الأشخاص حتى المدة ${num("median", half)}${interval ? ` (فترة الثقة 95% ${interval})` : ""}.`);
    }
  }
  if (groups.length > MOST_FACTORS) say(...OTHERS);
  const by = quote(result.group ?? "");
  const test = at(find("logrank"), 0, "p");
  if (test !== null) {
    if (test < 0.05) say(`The time differs between the groups of ${by} (log-rank, ${pText(test)}).`, `تختلف المدة بين مجموعات ${by} (لوج-رانك، ${pText(test)}).`);
    else say(`There is no sufficient evidence that the time differs between the groups of ${by} (log-rank, ${pText(test)}). This does not prove that they are the same.`, `لا توجد أدلة كافية على اختلاف المدة بين مجموعات ${by} (لوج-رانك، ${pText(test)}). وهذا لا يثبت أنها متساوية.`);
  }
  const pairs = find("logrank_pairs");
  if (pairs && test !== null && test < 0.05) {
    const clear = pairs.rows.flatMap((r, i) => ((at(pairs, i, "p_holm") ?? 1) < 0.05 ? [`${r.label.names.map(quote).join(ar ? " و" : " and ")} (${pText(at(pairs, i, "p_holm")!)})`] : []));
    if (clear.length > 0) say(`The difference is clear between: ${list(clear)}.`, `الفرق واضح بين: ${list(clear)}.`);
  }
  const t = find("cox_coefficients");
  const clear = clearRows(t);
  const count = factorCount(t);
  const held = count > 1 ? [", with the other factors held constant", "، مع تثبيت باقي العوامل"] : ["", ""];
  for (const { row, i, group } of clear.slice(0, MOST_FACTORS)) {
    const name = quote(laterRow(t!.id, row.label, ar ? "ar" : "en") ?? row.label.names.join(" - "));
    const sooner = (at(t, i, "hazard_ratio") ?? 1) > 1;
    const { step, shown, interval } = p.ratio(t, i, "hazard_ratio", "hazard_low", "hazard_high", group);
    const [chance, base] = [pText(at(t, i, "p") ?? 1), p.against(row.label.key)];
    say(
      group
        ? `${name}${held[0]}: it comes ${sooner ? "sooner" : "later"} than for ${base}. At any moment, the rate at which it happens is ${shown} times as large (95% interval ${interval}, ${chance}).`
        : `${name}${held[0]}: it comes ${sooner ? "sooner" : "later"} when this is higher. Each step of ${step} multiplies the rate at which it happens by ${shown} (95% interval ${interval}, ${chance}).`,
      group
        ? `${name}${held[1]}: يحدث ${sooner ? "أسرع" : "أبطأ"} مما عند ${base}. في أي لحظة، معدل حدوثه يساوي ${shown} من معدلها (فترة الثقة 95% ${interval}، ${chance}).`
        : `${name}${held[1]}: كلما زاد حدث الأمر ${sooner ? "أسرع" : "أبطأ"}. كل زيادة بمقدار ${step} تضرب معدل حدوثه في ${shown} (فترة الثقة 95% ${interval}، ${chance}).`,
    );
  }
  aboutFactors(p, clear.length, count, at(find("cox_model"), 0, "p"));
  if (clear.length === 0 && t && count === 1 && !result.group) {
    const only = t.rows[0];
    const chance = at(t, 0, "p") ?? 1;
    say(`There is no sufficient evidence of a relationship between ${outcome} and ${quote(only.label.names[0] ?? "")} (${pText(chance)}). ${NOT_PROOF[0]}`, `لا توجد أدلة كافية على وجود ارتباط بين ${outcome} و${quote(only.label.names[0] ?? "")} (${pText(chance)}). ${NOT_PROOF[1]}`);
  }
  const same = find("same_hazards");
  const changing = same?.rows.flatMap((r, i) => ((at(same, i, "p") ?? 1) < 0.05 ? [{ name: r.label.key === "total" ? "" : quote(r.label.names.join(" - ")), p: at(same, i, "p")! }] : [])) ?? [];
  if (changing.length > 0) {
    const which = changing.map((c) => c.name).filter(Boolean);
    const least = Math.min(...changing.map((c) => c.p));
    warn(
      `The relationship changes as time passes (Grambsch-Therneau, ${pText(least)})${which.length > 0 ? `, for ${list(which)}` : ""}. The ratio is then only an average over the whole time, so the curves tell more.`,
      `العلاقة تتغير مع مرور الوقت (Grambsch-Therneau، ${pText(least)})${which.length > 0 ? `، في ${list(which)}` : ""}. فالنسبة هنا مجرد متوسط عبر المدة كلها، والمنحنيات توضح أكثر.`,
    );
  }
  if (notes("no_cox").length > 0) say("Cox regression could not be calculated, because it happened to nobody, or to everybody first, in some group or beyond some value. The percentages and the comparison of the groups above still hold.", "تعذر حساب انحدار كوكس، لأن الأمر لم يحدث لأحد في إحدى المجموعات، أو حدث لكل أفرادها أولًا. أما النسب والمقارنة بين المجموعات أعلاه فتبقى صحيحة.");
  const [few] = notes("few_events");
  if (few) warn(`It happened to few people for this many factors. A common rule of thumb asks for about ${few}, so the numbers of the Cox regression may be unstable.`, `عدد من حدث لهم الأمر قليل بالنسبة إلى عدد العوامل. القاعدة الشائعة تطلب ${few} تقريبًا، لذلك قد تكون أرقام انحدار كوكس غير مستقرة.`);
  if (clear.length > 0) report.paragraphs.push(ar ? NOT_CAUSE[1] : NOT_CAUSE[0]);
  foot("The percentages follow Kaplan and Meier, with log-log intervals. They hold when people left the follow-up for reasons that have nothing to do with what is waited for.", "النسب بطريقة كابلان وماير، وفترات الثقة بتحويل log-log. وهي صحيحة إذا كان خروج الأشخاص من المتابعة لا علاقة له بالأمر المنتظر.");
  if (t) foot(`Cox regression${notes("tied_times").length > 0 ? " with Efron's way for equal times. SPSS uses Breslow's, shown in its own column" : ""}. A hazard ratio above 1 means that it comes sooner.`, `انحدار كوكس${notes("tied_times").length > 0 ? " بطريقة Efron للمدد المتساوية. أما SPSS فيستخدم طريقة Breslow، وهي في عمود خاص بها" : ""}. نسبة الخطر الأكبر من 1 تعني أنه يحدث أسرع.`);
  const curves = result.tables.filter((x) => x.id === "waiting_curve");
  // More lines than this cannot be told apart.
  if (curves.length > 0 && curves.length <= 4) {
    report.figures.push({
      type: "waiting",
      caption: ar ? "نسبة من لم يحدث لهم بعد مع مرور الوقت" : "The percentage to whom it has not happened yet, as time passes",
      x: result.outcome ?? "",
      y: ar ? "لم يحدث بعد %" : "Not yet %",
      lines: curves.map((c) => ({ name: c.subject?.names[0] ?? (ar ? "الجميع" : "Everyone"), points: c.rows.map((_, i): [number, number] => [at(c, i, "time") ?? 0, at(c, i, "still_percent") ?? 0]) })),
    });
  }
}

function describeWeighted(p: Parts, result: DataAnalysisResult) {
  const { say, warn, foot, quote, list, find, notes, num, pText, range, share, plain } = p;
  const [shares, summary, means] = ["weight_shares", "weight_summary", "weighted_means"].map(find);
  const raked = [...new Set(shares?.rows.map((r) => quote(r.label.names[0] ?? "")))];
  if (raked.length > 0) say(`Each person got a weight, so that the sample has the shares of the population in ${list(raked)}.`, `أخذ كل شخص وزنًا حتى تصبح نسب العينة مثل نسب المجتمع في ${list(raked)}.`);
  const effective = at(summary, 0, "effective_n");
  if (effective !== null) say(`The weights have a price: these ${plain("n", at(summary, 0, "n"))} people now say as much as about ${Math.round(effective)} people without weights would.`, `للأوزان ثمن: هؤلاء الأشخاص وعددهم ${plain("n", at(summary, 0, "n"))} يعطون الآن معلومات تعادل ${Math.round(effective)} شخصًا تقريبًا بدون أوزان.`);
  means?.rows.slice(0, MOST_FACTORS).forEach((r, i) =>
    say(
      `The average of ${quote(r.label.names[0] ?? "")} is ${num("mean", at(means, i, "weighted_mean"))} with weights (95% interval ${range(means, i, "ci_low", "ci_high")}), and ${num("mean", at(means, i, "plain_mean"))} without them.`,
      `متوسط ${quote(r.label.names[0] ?? "")} هو ${num("mean", at(means, i, "weighted_mean"))} بالأوزان (فترة الثقة 95% ${range(means, i, "ci_low", "ci_high")})، و${num("mean", at(means, i, "plain_mean"))} بدونها.`,
    ),
  );
  if ((means?.rows.length ?? 0) > MOST_FACTORS) say(...OTHERS);
  const [tests, gaps] = ["weighted_tests", "weighted_gaps"].map(find);
  const by = quote(result.group ?? "");
  tests?.rows.forEach((r, i) => {
    const [name, chance] = [quote(r.label.names[0] ?? ""), at(tests, i, "p") ?? 1];
    if (chance >= 0.05) return say(`With weights, there is no sufficient evidence that the average of ${name} differs between the groups of ${by} (${pText(chance)}). ${NOT_PROOF[0]}`, `بعد الأوزان لا توجد أدلة كافية على وجود فرق في متوسط ${name} بين مجموعات ${by} (${pText(chance)}). ${NOT_PROOF[1]}`);
    const col = columnOf(gaps, "p_holm") >= 0 ? "p_holm" : "p";
    const clear = gaps?.rows.flatMap((g, j) => {
      if (g.label.key.split("|")[0] !== r.label.key || (at(gaps, j, col) ?? 1) >= 0.05) return [];
      const [, a = "", b = ""] = g.label.names;
      const higher = (at(gaps, j, "diff") ?? 0) > 0;
      return [p.ar ? `${quote(higher ? a : b)} أعلى من ${quote(higher ? b : a)}` : `${quote(higher ? a : b)} is higher than ${quote(higher ? b : a)}`];
    }) ?? [];
    say(`With weights, the average of ${name} differs between the groups of ${by} (${pText(chance)})${clear.length > 0 ? `: ${list(clear, 6)}` : ""}.`, `بعد الأوزان يختلف متوسط ${name} بين مجموعات ${by} (${pText(chance)})${clear.length > 0 ? `: ${list(clear, 6)}` : ""}.`);
  });
  const asked = result.tables.filter((x) => x.id === "weighted_shares");
  for (const t of asked.slice(0, MOST_FACTORS)) {
    const top = t.rows.map((r, i) => ({ name: quote(r.label.names[0] ?? r.label.key), i, now: at(t, i, "weighted_percent") ?? 0 })).sort((a, b) => b.now - a.now)[0];
    const about = quote(t.subject?.names[0] ?? "");
    say(
      `The most common answer in ${about} is ${top.name}: ${share(top.now)} with weights (95% interval ${range(t, top.i, "low_percent", "high_percent", "%")}), and ${share(at(t, top.i, "sample_percent"))} in the sample.`,
      `الإجابة الأكثر شيوعًا في ${about} هي ${top.name}: ${share(top.now)} بالأوزان (فترة الثقة 95% ${range(t, top.i, "low_percent", "high_percent", "%")})، و${share(at(t, top.i, "sample_percent"))} في العينة.`,
    );
  }
  if (asked.length > MOST_FACTORS) say("The tables show the others.", "والباقي في الجداول.");
  const alone = notes("group_not_used");
  if (alone.length > 0) say(`The groups are compared on averages only, so this column of categories is shown for everyone together: ${list(alone.map(quote))}.`, `المقارنة بين المجموعات للمتوسطات فقط، لذلك تظهر هذه الفئات للجميع معًا: ${list(alone.map(quote))}.`);
  const [heavy] = notes("heavy_weights");
  if (heavy) warn(`The heaviest weight is ${heavy} times the average one, so a few people carry much of the result. Joining small groups makes the weights more even.`, `أكبر وزن يساوي ${heavy} من متوسط الأوزان، أي أن أشخاصًا قليلين يؤثرون كثيرًا في النتيجة. دمج المجموعات الصغيرة يجعل الأوزان أقرب إلى بعضها.`);
  const [zero] = notes("zero_weights");
  if (zero) say(`People with a weight of zero, who do not count here: ${zero}.`, `من وزنهم صفر ولا يدخلون في الحساب: ${zero}.`);
  const [lost] = notes("excluded_rows");
  if (lost) say(`Left out, because a column behind the weights or the groups is empty: ${lost}.`, `تم استبعاد من لديهم خانة فارغة في أعمدة الأوزان أو المجموعات، وعددهم ${lost}.`);
  say("Weights correct only what is known about the population. People who took part can still differ from the others in ways that nobody measured.", "الأوزان تصحح فقط ما نعرفه عن المجتمع. وقد يختلف من شاركوا عن غيرهم في أشياء لم يقسها أحد.");
  foot(
    `${raked.length > 0 ? "Weights by raking (iterative proportional fitting). " : ""}Errors by Taylor linearisation, which allows for the weights and takes them as known. SPSS's “Weight Cases” treats weights as repeated people, so its errors differ.`,
    `${raked.length > 0 ? "الأوزان بطريقة Raking. " : ""}الأخطاء المعيارية بطريقة Taylor، وهي تراعي الأوزان وتعتبرها معروفة. أما أمر Weight Cases في SPSS فيعامل الوزن كأنه تكرار للشخص، لذلك تختلف أخطاؤه.`,
  );
}

export function describeLater(result: DataAnalysisResult, given: Tools): Report {
  const parts = tools(result, given);
  if (result.analysis === "many_answers") describeAnswers(parts);
  else if (result.analysis === "counts") describeCounts(parts, result);
  else if (result.analysis === "waiting") describeWaiting(parts, result);
  else if (result.analysis === "weighted") describeWeighted(parts, result);
  return parts.report;
}
