import { noAgreementInterval, noSecondInterval } from "./agreementInterval";
import { isClear } from "./chosenSettings";
import { OTHERS } from "./factorWords";
import { leftOutSamples } from "./lostSamples";
import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for the agreement of raters, and for one question asked of many results. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const RATER_TITLES: Record<string, Pair> = {
  raters: ["Agreement between raters", "الاتفاق بين المحكمين"],
  outcomes: ["Many results in one table", "نتائج كثيرة في جدول واحد"],
};

export const RATER_TABLES: Record<string, Pair> = {
  kappa: ["Agreement of the two raters (kappa)", "اتفاق المحكمَين (كابا)"],
  judge_table: ["The answers of the two raters side by side", "إجابات المحكمَين معًا"],
  fleiss: ["Agreement of all the raters (Fleiss' kappa)", "اتفاق كل المحكمين (كابا فليس)"],
  fleiss_answers: ["Agreement on each answer", "الاتفاق على كل إجابة"],
  kappa_pairs: ["Each two raters (kappa)", "كل محكمَين معًا (كابا)"],
  kendall_w: ["The same order? (Kendall's W)", "هل الترتيب واحد؟ (كندال W)"],
  judge_stats: ["The marks of each rater", "درجات كل محكم"],
  icc: ["Intraclass correlation (ICC)", "معامل الارتباط داخل الفئات (ICC)"],
  judge_gap: ["The difference between the two raters (Bland-Altman)", "الفرق بين المحكمَين (بلاند-ألتمان)"],
  disputed_rows: ["The rows with the least agreement", "الصفوف الأقل اتفاقًا"],
  content_items: ["The opinion of the experts on each item (content validity)", "رأي الخبراء في كل فقرة (صدق المحتوى)"],
  content_scale: ["All the items together (content validity)", "كل الفقرات معًا (صدق المحتوى)"],
  outcome_groups: ["The groups in each result", "المجموعات في كل نتيجة"],
  outcome_tests: ["The comparison in each result", "المقارنة في كل نتيجة"],
  outcome_relations: ["The relationship with each result", "العلاقة مع كل نتيجة"],
};
/** The other common rule for one item: at least .78 of the experts, when there are three or more (Polit, Beck and Owen, 2007). */
const USUAL_CVI = 0.78;
export const RATER_COUNTS = ["experts", "accepted", "needed"];

const EFFECT: Record<string, Pair> = {
  effect_low: ["Effect size, 95% CI, Lower", "حجم الأثر، فترة الثقة 95%: من"],
  effect_high: ["Effect size, 95% CI, Upper", "حجم الأثر، فترة الثقة 95%: إلى"],
};
/** The second interval of an ICC, beside the one from the F distribution. */
export const AGAIN: Record<string, Pair> = {
  boot_low: ["Bootstrap 95% CI, Lower", "فترة الثقة 95% بإعادة المعاينة: من"],
  boot_high: ["Bootstrap 95% CI, Upper", "فترة الثقة 95% بإعادة المعاينة: إلى"],
};
/** Below this many rows a percentile interval of an ICC is clearly too narrow (docs/VERIFICATION-MATRIX.md). */
export const FEW_FOR_AGAIN = 30;
/** `others`: what the interval from F allows for besides; null where the page shows none for the same mark. */
export const aboutAgain = (samples: string, seed: string, ltr: (s: string) => string, others: Pair | null): Pair => [
  `The bootstrap interval is the percentile one: ${samples} samples of whole rows, seed ${seed}. It does not assume that the values follow the normal curve. ${others ? `The first interval comes from the F distribution and does assume it. For absolute agreement it also allows for ${others[0]}, so it can be much wider.` : "The intervals in the other columns come from the F distribution and do assume it."}`,
  `فترة الثقة بإعادة المعاينة (Percentile bootstrap) من ${ltr(samples)} عينة من الصفوف الكاملة، ببداية ثابتة ${ltr(seed)}. وهي لا تفترض أن القيم تتبع التوزيع الطبيعي، ${others ? `أما الفترة الأولى فمن توزيع F وتفترض ذلك. وفي الاتفاق المطلق تراعي الأولى أيضًا ${others[1]}، لذلك قد تكون أوسع بكثير.` : "أما الفترات في الأعمدة الأخرى فمن توزيع F وتفترض ذلك."}`,
];
const WORDS: Record<string, Record<string, Pair>> = {
  raters: {
    plain: ["Cohen's kappa", "كابا كوهين"],
    linear: ["Weighted kappa, linear", "كابا الموزونة، خطية"],
    quadratic: ["Weighted kappa, quadratic", "كابا الموزونة، تربيعية"],
    all_judges: ["All the raters", "كل المحكمين"],
    average_pair: ["Average of the pairs", "متوسط الأزواج"],
    agree_percent: ["Same answer %", "نفس الإجابة %"],
    luck_percent: ["Expected by chance %", "المتوقع بالصدفة %"],
    share_percent: ["Share of the answers %", "نسبتها من الإجابات %"],
    kappa: ["Kappa", "كابا"],
    kappa_linear: ["Kappa, linear", "كابا الخطية"],
    kappa_quadratic: ["Kappa, quadratic", "كابا التربيعية"],
    kappa_modified: ["Kappa of the item (chance taken away)", "كابا الفقرة (بعد استبعاد الصدفة)"],
    w: ["Kendall's W", "كندال W"],
    exact_single: ["The same mark, one rater", "نفس الدرجة، محكم واحد"],
    exact_average: ["The same mark, average of the raters", "نفس الدرجة، متوسط المحكمين"],
    alike_single: ["The same order, one rater", "نفس الترتيب، محكم واحد"],
    alike_average: ["The same order, average of the raters", "نفس الترتيب، متوسط المحكمين"],
    icc: ["ICC", "ICC"],
    ...AGAIN,
    diff: ["First minus second", "الأول ناقص الثاني"],
    limit_low: ["95% of the differences, from", "95% من الفروق: من"],
    limit_high: ["95% of the differences, to", "95% من الفروق: إلى"],
    lowest: ["Lowest mark", "أقل درجة"],
    highest: ["Highest mark", "أعلى درجة"],
    gap: ["Gap", "الفرق"],
    experts: ["Experts", "الخبراء"],
    accepted: ["Approved by", "عدد من قبلها"],
    accepted_percent: ["Approved % (CVI)", "نسبة القبول % (CVI)"],
    cvr: ["CVR (Lawshe)", "نسبة صدق المحتوى CVR (لوشي)"],
    needed: ["Needed to beat guessing", "العدد اللازم لتجاوز التخمين"],
    items_together: ["All items", "كل الفقرات"],
    items: ["Items", "الفقرات"],
    full_percent: ["Items that everyone approved %", "فقرات قبلها الجميع %"],
  },
  outcomes: {
    ...EFFECT,
    diff: ["Mean difference", "فرق المتوسطين"],
    cohen_d: ["Cohen's d", "كوهين د"],
    eta_squared: ["Eta squared", "مربع إيتا"],
    r: ["Correlation (r)", "معامل الارتباط (r)"],
  },
};

const isOurs = (r: DataAnalysisResult) => r.analysis in RATER_TITLES;

/** Column and row words of these two analyses; other analyses give some of the keys another sense. */
export const raterWords = (result: DataAnalysisResult, locale: Locale): Record<string, string> =>
  Object.fromEntries(Object.entries(WORDS[result.analysis] ?? {}).map(([k, pair]) => [k, pair[locale === "ar" ? 1 : 0]]));

/** The number of a row of the file. */
export const raterRow = (id: string, l: ResultLabel, locale: Locale): string | null =>
  id === "disputed_rows" ? `${locale === "ar" ? "الصف" : "Row"} ${l.key.replace("row", "")}` : null;

/** Landis and Koch (1977). */
const KAPPA: [upTo: number, name: Pair][] = [
  [0, ["no better than chance", "ليس أفضل من الصدفة"]],
  [0.2, ["slight", "ضعيف جدًا"]],
  [0.4, ["fair", "ضعيف"]],
  [0.6, ["moderate", "متوسط"]],
  [0.8, ["substantial", "قوي"]],
  [Infinity, ["almost perfect", "شبه تام"]],
];
/** Koo and Li (2016), who read both ends of the interval. */
const ICC: [upTo: number, name: Pair][] = [
  [0.5, ["poor", "ضعيف"]],
  [0.75, ["moderate", "متوسط"]],
  [0.9, ["good", "جيد"]],
  [Infinity, ["excellent", "ممتاز"]],
];
const nameOf = (scale: [number, Pair][], v: number) => scale.find(([upTo]) => v <= upTo)![1];

const PARADOX = { agree: 80, kappa: 0.4 };
/** A gap this wide between "same order" and "same mark" comes from raters who are stricter than others. */
const STRICTER = 0.1;

/**
 * Whether the report calls the agreement of raters weak, or leaves open that it is no more than chance. ICC is read by the
 * lower end of its interval, for one rater and for their average: which of the two a study uses, only the person knows.
 */
export function agreesWeakly(result: DataAnalysisResult): boolean {
  if (result.analysis !== "raters") return false;
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const [kappa, order, icc] = [find("kappa") ?? find("fleiss"), find("kendall_w"), find("icc")];
  if ([kappa, order].some((t) => (at(t, 0, "p") ?? 0) >= 0.05)) return true;
  const [value, same] = [at(kappa, 0, "kappa"), at(kappa, 0, "agree_percent")];
  const lows = [0, 1].map((row) => at(icc, row, "ci_low")).filter((low) => low !== null);
  // The rule gives no interval where it would end below any possible agreement: then the page says that the file tells little.
  if (lows.length === 0 && noAgreementInterval(icc, false)) return true;
  // Kappa stays low where nearly everything got the same answer. That is not yet weak agreement.
  const isParadox = columnOf(kappa, "luck_percent") >= 0 && (same ?? 0) >= PARADOX.agree;
  return (value !== null && value <= PARADOX.kappa && !isParadox) || (lows.length > 0 && lows.every((low) => nameOf(ICC, low) === ICC[0][1]));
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

export function describeRaters(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools): Report {
  const report: Report = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  if (!isOurs(result)) return report;
  const ar = locale === "ar";
  const say = (en: string, arabic: string) => report.paragraphs.push(ar ? arabic : en);
  const foot = (en: string, arabic: string) => report.footnotes.push(ar ? arabic : en);
  const warn = (en: string, arabic: string) => (say(en, arabic), report.cautions.push(ar ? arabic : en));
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const list = (names: string[], most = 12) => names.slice(0, most).map(quote).join(ar ? "، " : ", ") + (names.length > most ? (ar ? "، وغيرها" : ", and others") : "");
  const share = (v: number | null) => ltr(`${num("percent", v).replace(/\u200e/g, "")}%`);
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const notes = (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] ?? n.detail.key);
  const range = (t: ResultTable | undefined, i: number, key: string, low = "ci_low", high = "ci_high") => {
    const ends = [at(t, i, low), at(t, i, high)];
    return ends.includes(null) ? null : ltr(`[${num(key, ends[0])}, ${num(key, ends[1])}]`.replace(/\u200e/g, ""));
  };
  /** "95% interval [a, b], p = c" */
  const support = (t: ResultTable | undefined, i: number, key: string) => {
    const [interval, p] = [range(t, i, key), at(t, i, "p")];
    return [interval && `${ar ? "فترة الثقة 95%" : "95% interval"} ${interval}`, p !== null && pText(p)].filter(Boolean).join(ar ? "، " : ", ");
  };
  const tools: Parts = { result, say, warn, foot, quote, list, share, find, notes, range, support, label, num, pText, ltr, ar, report };
  if (result.analysis === "outcomes") describeOutcomes(tools);
  else if (find("content_items")) describeExperts(tools);
  else describeJudges(tools);
  return report;
}

interface Parts extends Omit<Tools, "locale"> {
  result: DataAnalysisResult;
  report: Report;
  ar: boolean;
  say: (en: string, ar: string) => void;
  /** A sentence that warns about something. */
  warn: (en: string, ar: string) => void;
  foot: (en: string, ar: string) => void;
  quote: (s: string) => string;
  list: (names: string[], most?: number) => string;
  share: (v: number | null) => string;
  find: (id: string) => ResultTable | undefined;
  notes: (code: string) => string[];
  range: (t: ResultTable | undefined, i: number, key: string, low?: string, high?: string) => string | null;
  support: (t: ResultTable | undefined, i: number, key: string) => string;
}

function describeJudges({ result, say, warn, foot, quote, list, share, find, notes, range, support, num, pText, ltr }: Parts) {
  const team = notes("judge");
  const [first = "", second = ""] = team;
  const total = result.rowsUsed;

  /** The agreement in a word, and how far its interval reaches. */
  const strength = (kappa: number, low: number | null, high: number | null, by: Pair = ["", ""]) => {
    const word = nameOf(KAPPA, kappa);
    say(`By a common convention (Landis and Koch)${by[0] || ","} this agreement is ${word[0]}.`, `حسب تصنيف شائع (لانديس وكوخ)${by[1]}، هذا الاتفاق ${word[1]}.`);
    if (low === null || high === null) return;
    const [from, to] = [nameOf(KAPPA, low), nameOf(KAPPA, high)];
    if (from !== to) say(`The interval runs from ${from[0]} to ${to[0]}. More rows would narrow it.`, `وفترة الثقة تمتد من ${from[1]} إلى ${to[1]}. زيادة عدد الصفوف تجعلها أضيق.`);
  };
  const chance = (p: number | null) => {
    if (p !== null && p >= 0.05) {
      say(
        "There is no sufficient evidence that they agree more than chance would. This does not prove that they do not agree.",
        "لا توجد أدلة كافية على أن اتفاقهم أكبر من الصدفة. وهذا لا يثبت أنهم غير متفقين.",
      );
    }
  };

  const kappa = find("kappa");
  const fleiss = find("fleiss");
  const pairs = find("kappa_pairs");
  const lead = kappa ?? fleiss;
  if (lead && columnOf(lead, "luck_percent") >= 0) {
    const [same, luck, value, p] = ["agree_percent", "luck_percent", "kappa", "p"].map((c) => at(lead, 0, c));
    if (kappa) {
      say(
        `${quote(first)} and ${quote(second)} gave the same answer in ${share(same)} of the ${total} rows. Chance alone would give about ${share(luck)}.`,
        `أعطى ${quote(first)} و${quote(second)} نفس الإجابة في ${share(same)} من الصفوف (عددها ${total}). والصدفة وحدها تعطي ${share(luck)} تقريبًا.`,
      );
    } else {
      say(
        `Taking the ${team.length} raters two at a time, they gave the same answer in ${share(same)} of the cases. Chance alone would give about ${share(luck)}.`,
        `عند أخذ المحكمين (عددهم ${team.length}) اثنين اثنين، تطابقت إجاباتهم في ${share(same)} من الحالات. والصدفة وحدها تعطي ${share(luck)} تقريبًا.`,
      );
    }
    say(
      `${kappa ? "Cohen's" : "Fleiss'"} kappa measures the agreement beyond chance: ${num("kappa", value)} (${support(lead, 0, "kappa")}).`,
      `${kappa ? "كابا كوهين" : "كابا فليس"} تقيس الاتفاق الزائد عن الصدفة: ${num("kappa", value)} (${support(lead, 0, "kappa")}).`,
    );
    strength(value ?? 0, at(lead, 0, "ci_low"), at(lead, 0, "ci_high"));
    chance(p);
    if ((same ?? 0) >= PARADOX.agree && (value ?? 1) < PARADOX.kappa) {
      say(
        "Many answers match while kappa stays low. This happens when one answer is far more common than the others, so both numbers belong in the report.",
        "الإجابات المتطابقة كثيرة وكابا منخفضة. يحدث هذا عندما تكون إحدى الإجابات أكثر بكثير من غيرها، لذلك يُذكر الرقمان معًا.",
      );
    }
  } else if (kappa) {
    say(
      `${quote(first)} and ${quote(second)} gave exactly the same answer in ${share(at(kappa, 0, "agree_percent"))} of the ${total} rows.`,
      `أعطى ${quote(first)} و${quote(second)} نفس الإجابة تمامًا في ${share(at(kappa, 0, "agree_percent"))} من الصفوف (عددها ${total}).`,
    );
    say(
      `Weighted kappa also gives credit to answers that are close: ${num("kappa", at(kappa, 0, "kappa"))} with linear weights (${support(kappa, 0, "kappa")}), and ${num("kappa", at(kappa, 1, "kappa"))} with quadratic weights (${support(kappa, 1, "kappa")}).`,
      `كابا الموزونة تحسب أيضًا الإجابات المتقاربة: ${num("kappa", at(kappa, 0, "kappa"))} بالأوزان الخطية (${support(kappa, 0, "kappa")})، و${num("kappa", at(kappa, 1, "kappa"))} بالأوزان التربيعية (${support(kappa, 1, "kappa")}).`,
    );
    strength(at(kappa, 0, "kappa") ?? 0, at(kappa, 0, "ci_low"), at(kappa, 0, "ci_high"), [", with linear weights,", "، وبالأوزان الخطية"]);
    chance(at(kappa, 0, "p"));
  }

  const order = find("kendall_w");
  if (order) {
    const p = at(order, 0, "p") ?? 1;
    say(
      `Do the ${team.length} raters put the rows in the same order? Kendall's W is ${num("w", at(order, 0, "w"))} (${pText(p)}). It is 0 when there is no common order and 1 when the order is the same.`,
      `هل يرتب المحكمون (عددهم ${team.length}) الصفوف بنفس الترتيب؟ كندال W يساوي ${num("w", at(order, 0, "w"))} (${pText(p)}). وهو 0 إذا لم يوجد ترتيب مشترك، و1 إذا كان الترتيب واحدًا.`,
    );
    chance(p);
    const last = (pairs?.rows.length ?? 1) - 1;
    const linear = at(pairs, last, "kappa_linear");
    if (linear !== null) {
      say(
        `Between two raters, weighted kappa is ${num("kappa", linear)} on average with linear weights, and ${num("kappa", at(pairs, last, "kappa_quadratic"))} with quadratic weights.`,
        `وبين كل محكمَين، متوسط كابا الموزونة ${num("kappa", linear)} بالأوزان الخطية، و${num("kappa", at(pairs, last, "kappa_quadratic"))} بالأوزان التربيعية.`,
      );
    }
  }
  if (pairs) {
    const column = columnOf(pairs, "kappa") >= 0 ? "kappa" : "kappa_linear";
    const real = pairs.rows.slice(0, -1).map((r, i) => ({ names: r.label.names, value: at(pairs, i, column) ?? Infinity }));
    const lowest = real.reduce((a, b) => (b.value < a.value ? b : a));
    if (Number.isFinite(lowest.value)) {
      say(`The two who agree least are ${lowest.names.map(quote).join(" and ")} (kappa ${num("kappa", lowest.value)}).`, `الأقل اتفاقًا هما ${lowest.names.map(quote).join(" و")} (كابا ${num("kappa", lowest.value)}).`);
    }
  }

  const icc = find("icc");
  if (icc) {
    const single = at(icc, 0, "icc") ?? 0;
    const average = at(icc, 1, "icc");
    const alike = at(icc, 2, "icc") ?? 0;
    say(
      `How far do the raters give the same mark? For one rater alone, the intraclass correlation is ${num("icc", single)} (${support(icc, 0, "icc")}).`,
      `إلى أي حد يعطي المحكمون نفس الدرجة؟ معامل الارتباط داخل الفئات لمحكم واحد هو ${num("icc", single)} (${support(icc, 0, "icc")}).`,
    );
    const [low, high] = [at(icc, 0, "ci_low"), at(icc, 0, "ci_high")];
    if (low !== null && high !== null) {
      const [from, to] = [nameOf(ICC, low), nameOf(ICC, high)];
      say(
        `By a common convention (Koo and Li), which reads the interval and not the number alone, this is ${from === to ? from[0] : `${from[0]} to ${to[0]}`}.`,
        `حسب تصنيف شائع (كو ولي) يعتمد على فترة الثقة وليس على الرقم وحده، هذا ${from === to ? from[1] : `من ${from[1]} إلى ${to[1]}`}.`,
      );
    }
    if (average !== null) say(
      `For the average of the ${team.length} raters, it is ${num("icc", average)}${range(icc, 1, "icc") ? ` (95% interval ${range(icc, 1, "icc")})` : ""}. This number fits a study that uses that average, and the first one fits a study that uses the mark of one rater.`,
      `ولمتوسط المحكمين (عددهم ${team.length}) هو ${num("icc", average)}${range(icc, 1, "icc") ? ` (فترة الثقة 95% ${range(icc, 1, "icc")})` : ""}. هذا الرقم يناسب دراسة تستخدم المتوسط، والأول يناسب دراسة تستخدم درجة محكم واحد.`,
    );
    const again = range(icc, 0, "icc", "boot_low", "boot_high");
    if (again && low === null && noAgreementInterval(icc, false)) {
      say(
        `Drawing the rows again at random (bootstrap) gives a 95% interval of ${again} for one rater. It is about these raters only, and not about others like them.`,
        `إعادة المعاينة من الصفوف (Bootstrap) تعطي فترة ثقة 95%: ${again} لمحكم واحد. وهي تخص هؤلاء المحكمين فقط، وليس محكمين آخرين مثلهم.`,
      );
      if (total < FEW_FOR_AGAIN) warn(`With fewer than ${FEW_FOR_AGAIN} rows, the bootstrap interval is often too narrow.`, `عندما يقل عدد الصفوف عن ${FEW_FOR_AGAIN}، تكون فترة إعادة المعاينة في الغالب أضيق من اللازم.`);
    } else if (again) {
      const both = range(icc, 1, "icc", "boot_low", "boot_high");
      say(
        `Drawing the rows again at random (bootstrap) gives a second 95% interval: ${again} for one rater${both ? `, and ${both} for the average` : ""}. It is about these raters only, while the first interval also allows for other raters like them. Report one of the two intervals and name its method.`,
        `إعادة المعاينة من الصفوف (Bootstrap) تعطي فترة ثقة 95% ثانية: ${again} لمحكم واحد${both ? `، و${both} للمتوسط` : ""}. وهي تخص هؤلاء المحكمين فقط، أما الأولى فتراعي أيضًا محكمين آخرين مثلهم. اذكر في الرسالة واحدة من الفترتين مع اسم طريقتها.`,
      );
      if (total < FEW_FOR_AGAIN) {
        warn(
          `With fewer than ${FEW_FOR_AGAIN} rows, the bootstrap interval is often too narrow, so the first interval is the safer one.`,
          `عندما يقل عدد الصفوف عن ${FEW_FOR_AGAIN}، تكون فترة إعادة المعاينة في الغالب أضيق من اللازم، لذلك الفترة الأولى أكثر أمانًا.`,
        );
      }
    }
    if (alike - single >= STRICTER) {
      const stats = find("judge_stats");
      const means = stats?.rows.map((r, i) => ({ name: r.label.names[0], mean: at(stats, i, "mean") ?? 0 })).sort((a, b) => a.mean - b.mean) ?? [];
      const [strict, kind] = [means[0], means[means.length - 1]];
      say(
        `The raters agree better on the order of the rows (${num("icc", alike)}) than on the marks themselves, because some are stricter: the average of ${quote(strict.name)} is ${num("mean", strict.mean)}, and that of ${quote(kind.name)} is ${num("mean", kind.mean)}.`,
        `يتفق المحكمون على ترتيب الصفوف (${num("icc", alike)}) أكثر من اتفاقهم على الدرجات نفسها، لأن بعضهم أكثر تشددًا: متوسط ${quote(strict.name)} هو ${num("mean", strict.mean)}، ومتوسط ${quote(kind.name)} هو ${num("mean", kind.mean)}.`,
      );
    }
    const gap = find("judge_gap");
    if (gap) {
      const d = at(gap, 0, "diff") ?? 0;
      const [low, high] = [at(gap, 0, "ci_low") ?? 0, at(gap, 0, "ci_high") ?? 0];
      const limits = range(gap, 0, "diff", "limit_low", "limit_high") ?? "";
      if (isClear(result, low, high, at(gap, 0, "p"))) {
        const [more, less] = d > 0 ? [first, second] : [second, first];
        say(
          `${quote(more)} gives ${num("diff", Math.abs(d))} more than ${quote(less)} on average (95% interval of the difference ${range(gap, 0, "diff")}).`,
          `يعطي ${quote(more)} درجة أعلى من ${quote(less)} بمقدار ${num("diff", Math.abs(d))} في المتوسط (فترة الثقة 95% للفرق ${range(gap, 0, "diff")}).`,
        );
      } else {
        say(
          `There is no sufficient evidence that one of the two gives higher marks (average difference ${num("diff", d)}, 95% interval ${range(gap, 0, "diff")}).`,
          `لا توجد أدلة كافية على أن أحدهما يعطي درجات أعلى (متوسط الفرق ${num("diff", d)}، فترة الثقة 95% ${range(gap, 0, "diff")}).`,
        );
      }
      say(
        `In one row, the difference between the two is expected to be within ${limits} in 95 of 100 rows.`,
        `وفي الصف الواحد، من المتوقع أن يقع الفرق بينهما داخل ${limits} في 95 من كل 100 صف.`,
      );
    }
  }

  const agreed = Number(notes("rows_all_agree")[0] ?? 0);
  if (find("disputed_rows")) {
    say(
      `All the raters gave the same answer in ${agreed} of ${total} rows. The last table lists the rows where they are farthest apart, which are the ones to discuss together.`,
      `عدد الصفوف التي أعطى فيها كل المحكمين نفس الإجابة: ${agreed} من ${total}. والجدول الأخير يعرض الصفوف الأكثر اختلافًا، وهي التي تستحق المناقشة معًا.`,
    );
  } else {
    say("All the raters gave the same answer in every row.", "أعطى كل المحكمين نفس الإجابة في كل الصفوف.");
  }
  say("Agreement does not show that the raters are right. It shows that they rate in the same way.", "الاتفاق لا يعني أن المحكمين على صواب، بل يعني أنهم يحكمون بنفس الطريقة.");
  foot(`The raters: ${list(team, 30)}. Only rows that all of them rated are used.`, `المحكمون: ${list(team, 30)}. الحساب للصفوف التي حكم عليها الجميع فقط.`);
  if (kappa || pairs) {
    foot(
      `The standard error of kappa is the one for its interval, and Z uses the one that holds when there is no agreement beyond chance (Fleiss, Cohen and Everitt, 1969).`,
      "الخطأ المعياري لكابا هو الخاص بفترة الثقة، وقيمة Z تستخدم الخطأ المحسوب بافتراض عدم وجود اتفاق زائد عن الصدفة (Fleiss, Cohen and Everitt, 1969).",
    );
  }
  if (fleiss) foot("The interval of Fleiss' kappa uses the spread between the rows (Gwet, 2008), so it differs from SPSS's.", "فترة الثقة لكابا فليس محسوبة من التباين بين الصفوف (Gwet, 2008)، لذلك تختلف عن فترة SPSS.");
  if (icc) {
    const none = noAgreementInterval(icc, false);
    if (none) foot(...none);
    const noSecond = noSecondInterval(icc, false);
    if (noSecond) foot(...noSecond);
    foot(
      `Two-way model with the same team for every row. “The same mark” is absolute agreement, ${ltr("ICC(A,1)")} and ${ltr("ICC(A,k)")}; “the same order” is consistency, ${ltr("ICC(C,1)")} and ${ltr("ICC(C,k)")} (McGraw and Wong, 1996).`,
      `نموذج ثنائي الاتجاه، ونفس المحكمين لكل الصفوف. «نفس الدرجة» هو الاتفاق المطلق ${ltr("ICC(A,1)")} و${ltr("ICC(A,k)")}، و«نفس الترتيب» هو الاتساق ${ltr("ICC(C,1)")} و${ltr("ICC(C,k)")} (McGraw and Wong, 1996).`,
    );
    const [[samples], [seed]] = [notes("boot_samples"), notes("boot_seed")];
    if (samples && seed) {
      foot(...aboutAgain(samples, seed, ltr, none ? null : ["raters other than these", "محكمين غير هؤلاء"]));
      const lost = leftOutSamples(result, ltr);
      if (lost) foot(...lost);
    }
  }
}

function describeExperts({ say, foot, list, share, find, notes, label, num, ltr }: Parts) {
  const items = find("content_items")!;
  const scale = find("content_scale");
  const rows = items.rows.map((r, i) => ({ name: label(r.label), experts: at(items, i, "experts") ?? 0, accepted: at(items, i, "accepted") ?? 0, needed: at(items, i, "needed") }));
  const experts = Math.max(...rows.map((r) => r.experts));
  say(
    `On average, ${share(at(scale, 0, "accepted_percent"))} of the ${experts} experts approve an item. Everyone approves ${share(at(scale, 0, "full_percent"))} of the ${rows.length} items.`,
    `في المتوسط، يقبل الفقرة ${share(at(scale, 0, "accepted_percent"))} من الخبراء (عددهم ${experts}). ويقبل الجميع ${share(at(scale, 0, "full_percent"))} من الفقرات (عددها ${rows.length}).`,
  );
  if (rows.some((r) => r.needed === null)) {
    say(
      "With fewer than 5 experts, even full approval could come from guessing, so these numbers describe the opinions and test nothing.",
      "مع أقل من 5 خبراء، حتى القبول الكامل قد يحدث بالتخمين، لذلك هذه الأرقام تصف الآراء ولا تختبر شيئًا.",
    );
  }
  const weak = rows.filter((r) => r.needed !== null && r.accepted < r.needed);
  if (weak.length > 0) {
    say(
      `Fewer experts than needed to beat guessing approved these items: ${list(weak.map((r) => r.name))}. The experts' comments tell whether to reword them or leave them out.`,
      `هذه الفقرات قبلها عدد من الخبراء أقل من اللازم لتجاوز التخمين: ${list(weak.map((r) => r.name))}. ملاحظات الخبراء توضح هل تُعاد صياغتها أم تُستبعد.`,
    );
    const usual = weak.filter((r) => r.accepted / r.experts >= USUAL_CVI);
    if (usual.length > 0) {
      say(
        `By the other common rule, a CVI of at least .78 (Polit, Beck and Owen, 2007), these still count as acceptable: ${list(usual.map((r) => r.name))}. Say in the thesis which rule you used.`,
        `وحسب القاعدة الشائعة الأخرى، وهي أن يكون CVI ${ltr("0.78")} على الأقل (Polit وBeck وOwen، 2007)، تظل هذه مقبولة: ${list(usual.map((r) => r.name))}. اذكر في الرسالة القاعدة التي استخدمتها.`,
      );
    }
  } else if (rows.every((r) => r.needed !== null)) {
    say("Every item was approved by more experts than guessing would give.", "كل فقرة قبلها عدد من الخبراء أكبر مما يعطيه التخمين.");
  }
  const needed = rows.find((r) => r.experts === experts)?.needed;
  if (needed) say(`With ${experts} experts, an item needs at least ${needed} of them.`, `مع هذا العدد من الخبراء (${experts})، تحتاج الفقرة إلى قبول ${needed} منهم على الأقل.`);
  if (notes("experts_differ").length > 0) say("Some experts left items without an opinion, so the number of experts differs between items.", "بعض الخبراء تركوا فقرات من غير رأي، لذلك يختلف عدد الخبراء من فقرة إلى أخرى.");
  foot(
    `CVI is the share of experts who approve an item, and CVR runs from ${num("cvr", -1)} (nobody) to ${num("cvr", 1)} (everybody). The average of the items is S-CVI/Ave, and the share approved by everyone is S-CVI/UA.`,
    `CVI هو نسبة الخبراء الذين يقبلون الفقرة، وCVR من ${num("cvr", -1)} (لا أحد) إلى ${num("cvr", 1)} (الجميع). ومتوسط الفقرات هو ${ltr("S-CVI/Ave")}، ونسبة ما قبله الجميع هي ${ltr("S-CVI/UA")}.`,
  );
  foot(
    "The number needed comes from the exact binomial test at 5% (Ayre and Scally, 2014), and not from the table of Lawshe (1975), which has errors.",
    "العدد اللازم محسوب بالاختبار ذي الحدين الدقيق عند 5% (Ayre and Scally, 2014)، وليس من جدول لوشي (1975) الذي فيه أخطاء.",
  );
}

function describeOutcomes({ result, say, warn, foot, quote, list, find, notes, label, num, pText, ltr, ar, report }: Parts) {
  const by = result.group ?? "";
  const relation = find("outcome_relations");
  const tests = find("outcome_tests");
  const t = (relation ?? tests)!;
  const two = columnOf(t, "diff") >= 0;
  const size = relation ? "r" : two ? "cohen_d" : "eta_squared";
  const [low, high] = relation ? ["ci_low", "ci_high"] : ["effect_low", "effect_high"];
  const groups = (find("outcome_groups")?.columns ?? []).filter((c) => c.key.startsWith("mean|")).map((c) => label(c));
  const rows = t.rows.map((r, i) => ({ name: label(r.label), i, p: at(t, i, "p") ?? 1, holm: at(t, i, "p_holm") ?? 1, size: at(t, i, size) ?? 0, diff: at(t, i, "diff") ?? 0 }));
  const clear = rows.filter((r) => r.holm < 0.05);
  const lost = rows.filter((r) => r.p < 0.05 && r.holm >= 0.05);
  const symbol = relation ? "r" : two ? "d" : "η²";
  const value = (d: number) => ltr(`${symbol} = ${num(size, d).replace(/\u200e/g, "")}`);

  if (clear.length === 0) {
    say(
      relation
        ? `After allowing for the ${rows.length} tests, there is no sufficient evidence that ${quote(by)} is related to any of these results. This does not prove that there is no relationship.`
        : `After allowing for the ${rows.length} tests, there is no sufficient evidence that the groups of ${quote(by)} differ in any of these results. This does not prove that there is no difference.`,
      relation
        ? `بعد مراعاة عدد الاختبارات (${rows.length})، لا توجد أدلة كافية على وجود ارتباط بين ${quote(by)} وأي من هذه النتائج. وهذا لا يثبت عدم وجوده.`
        : `بعد مراعاة عدد الاختبارات (${rows.length})، لا توجد أدلة كافية على وجود فرق بين مجموعات ${quote(by)} في أي من هذه النتائج. وهذا لا يثبت عدم وجوده.`,
    );
  } else {
    say(
      relation
        ? `${quote(by)} is related to ${clear.length} of the ${rows.length} results, after allowing for the number of tests.`
        : `The groups of ${quote(by)} differ in ${clear.length} of the ${rows.length} results, after allowing for the number of tests.`,
      relation
        ? `بعد مراعاة عدد الاختبارات، عدد النتائج التي ترتبط بـ${quote(by)}: ${clear.length} من ${rows.length}.`
        : `بعد مراعاة عدد الاختبارات، عدد النتائج التي تختلف فيها مجموعات ${quote(by)}: ${clear.length} من ${rows.length}.`,
    );
    const MOST = 8;
    for (const r of [...clear].sort((a, b) => Math.abs(b.size) - Math.abs(a.size)).slice(0, MOST)) {
      // The sentence names the higher group, so its d has no sign. The table and the drawing keep the sign, first group minus second.
      const numbers = `${value(two ? Math.abs(r.size) : r.size)}${ar ? "، " : ", "}${pText(r.holm)}`;
      if (relation) say(`${quote(r.name)}: ${r.size > 0 ? "they go up together" : "one goes up as the other goes down"} (${numbers}).`, `${quote(r.name)}: ${r.size > 0 ? "يزيدان معًا" : "يزيد أحدهما عندما ينقص الآخر"} (${numbers}).`);
      else if (two) {
        const more = groups[r.diff > 0 ? 0 : 1] ?? "";
        say(`${quote(r.name)}: the average of ${quote(more)} is higher by ${num("diff", Math.abs(r.diff))} (${numbers}).`, `${quote(r.name)}: متوسط ${quote(more)} أعلى بمقدار ${num("diff", Math.abs(r.diff))} (${numbers}).`);
      } else say(`${quote(r.name)}: the averages of the groups are not all the same (${numbers}).`, `${quote(r.name)}: متوسطات المجموعات ليست كلها متساوية (${numbers}).`);
    }
    if (clear.length > MOST) say(...OTHERS);
    if (!relation && !two) say("Which groups differ is a question for a comparison of that result alone.", "أما أي المجموعات تختلف فيحتاج إلى مقارنة خاصة بهذه النتيجة وحدها.");
  }
  if (lost.length > 0) {
    say(
      `These are below .05 on their own and not after the correction: ${list(lost.map((r) => r.name))}. Among ${rows.length} tests, chance alone gives about ${num("expected", 0.05 * rows.length)} below .05, so they are not counted as findings.`,
      `هذه النتائج أقل من ${ltr(".05")} وحدها وليس بعد التصحيح: ${list(lost.map((r) => r.name))}. مع هذا العدد من الاختبارات (${rows.length})، تعطي الصدفة وحدها ${num("expected", 0.05 * rows.length)} تقريبًا تحت ${ltr(".05")}، لذلك لا تُعد نتائج مؤكدة.`,
    );
  }
  const [skipped, tiny, small] = ["skipped_outcome", "tiny_outcome", "small_outcome"].map(notes);
  if (skipped.length > 0) say(`These results could not be calculated, because a group is nearly empty or everyone in a group has the same value: ${list(skipped)}. A comparison of such a result alone can still show its pairs of groups.`, `هذه النتائج لم يمكن حسابها، لأن إحدى المجموعات شبه فارغة أو لأن كل القيم في إحدى المجموعات متساوية: ${list(skipped)}. ومقارنة المجموعات لهذه النتيجة وحدها قد توضح أزواج المجموعات.`);
  if (tiny.length > 0) warn(`A group has fewer than 5 people in: ${list(tiny)}. These rows describe only.`, `توجد مجموعة فيها أقل من 5 أشخاص في: ${list(tiny)}. هذه الصفوف للوصف فقط.`);
  if (small.length > 0) warn(`A group has fewer than 10 people in: ${list(small)}. The intervals matter more than the p-values there.`, `توجد مجموعة فيها أقل من 10 أشخاص في: ${list(small)}. فترات الثقة هنا أهم من القيم الاحتمالية.`);
  if (clear.length > 0) say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");

  report.figures.push({
    type: "forest",
    caption: ar
      ? "كل نقطة حجم الأثر أو العلاقة في نتيجة، والخط حولها فترة الثقة 95% من دون تصحيح. النقاط الممتلئة واضحة بعد التصحيح."
      : "Each dot is the size of the effect or relationship in one result, and the line around it is its 95% interval, without correction. Filled dots are clear after the correction.",
    x: relation ? (ar ? "معامل الارتباط (r)" : "Correlation (r)") : two ? (ar ? "كوهين د" : "Cohen's d") : ar ? "مربع إيتا" : "Eta squared",
    none: 0,
    rows: rows.map((r) => {
      const [from, to] = [at(t, r.i, low), at(t, r.i, high)];
      return { name: r.name, value: r.size, low: from, high: to, clear: r.holm < 0.05, text: `${r.name}: ${value(r.size)}${from !== null && to !== null ? ` [${num(size, from)}, ${num(size, to)}]` : ""}` };
    }),
  });
  foot(
    relation
      ? "Pearson correlation of each result with the same column. Each result uses everyone who has both values."
      : two
        ? `Welch's t-test for each result. The difference and Cohen's d are ${quote(groups[0] ?? "")} minus ${quote(groups[1] ?? "")}.`
        : "Welch's analysis of variance for each result. Eta squared comes from the usual analysis of variance.",
    relation
      ? "معامل ارتباط بيرسون بين كل نتيجة ونفس العمود. كل نتيجة محسوبة لكل من له القيمتان."
      : two
        ? `اختبار ت بطريقة ولش لكل نتيجة. الفرق وكوهين د هما ${quote(groups[0] ?? "")} ناقص ${quote(groups[1] ?? "")}.`
        : "تحليل التباين بطريقة ولش لكل نتيجة. ومربع إيتا من تحليل التباين المعتاد.",
  );
  foot("The Holm correction allows for the number of results in this table only. Other tests of the study are not counted.", "تصحيح هولم يراعي عدد النتائج في هذا الجدول فقط، ولا يحسب باقي اختبارات الدراسة.");
}
