import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable, Structure } from "../types/dataAnalysis";
import { bootstrapOf, intervalDecides } from "./chosenSettings";
import { leftOutSamples } from "./lostSamples";
import { everyoneLimits, everyoneMethod, keepsEveryone } from "./everyoneCounts";
import { ORDERED_SRMR, isOrdered, orderedFit, orderedLimits, orderedMethod } from "./orderedAnswers";
import { SEM_PRINTOUT_ARROWS, SEM_PRINTOUT_PAIRS, SEM_PRINTOUT_TABLES, SEM_PRINTOUT_WORDS, semPrintoutHeading } from "./semPrintout";

/** Words and sentences for models fitted to covariances (CFA and CB-SEM). What they share with PLS-SEM is in `analysisReport.ts`. */
type Pair = readonly [en: string, ar: string];

export const SEM_TITLE: Pair = ["Model of axes (CB-SEM)", "نموذج المحاور (CB-SEM)"];
const CFA_TITLE: Pair = ["Confirmatory factor analysis (CFA)", "التحليل العاملي التوكيدي (CFA)"];
export const semTitle = (s: Structure): Pair => (s.paths.length > 0 ? SEM_TITLE : CFA_TITLE);

export const SEM_TABLES: Record<string, Pair> = {
  sem_test: ["Does the model fit? (chi-square)", "هل يطابق النموذج البيانات؟ (مربع كاي)"],
  sem_measurement: ["The measurement model alone (no arrows)", "نموذج القياس وحده (بدون الأسهم)"],
  sem_fit: ["Fit measures", "مؤشرات جودة المطابقة"],
  sem_quality: ["Reliability and convergent validity", "الثبات والصدق التقاربي"],
  sem_loadings: ["Items (loadings)", "الفقرات (التشبعات)"],
  sem_made: ["Axes that are made of axes (second-order factors)", "محاور تتكوّن من محاور (عوامل من الدرجة الثانية)"],
  sem_parts: ["Its axes (second-order loadings)", "محاوره (تشبعات الدرجة الثانية)"],
  sem_r2: ["What the model explains", "ما يفسره النموذج"],
  sem_paths: ["Direct relationships (regression weights)", "العلاقات المباشرة (أوزان الانحدار)"],
  sem_indirect: ["Indirect relationships by route (specific indirect effects)", "العلاقات غير المباشرة لكل مسار"],
  sem_total_indirect: ["All indirect routes together (total indirect effects)", "مجموع العلاقات غير المباشرة"],
  sem_total: ["Direct and indirect together (total effects)", "العلاقة الكلية: المباشرة وغير المباشرة معًا"],
  sem_joined: ["Relationships between the axes (covariances)", "ارتباط المحاور ببعضها (التغاير)"],
  sem_rests: ["What is left unexplained in two axes goes together (covariances of the residuals)", "ارتباط الأجزاء غير المفسَّرة في محورين (تغاير البواقي)"],
  sem_errors: ["Pairs of items whose errors are correlated", "فقرات بين أخطائها ارتباط"],
  sem_variances: ["Variances: axes, or what is unexplained in them, and errors of the items", "التباين: المحاور أو الجزء غير المفسَّر منها، وأخطاء الفقرات"],
  sem_add_errors: ["What is left over: errors of two items (modification indices)", "ما لم يشرحه النموذج: أخطاء فقرتين (مؤشرات التعديل)"],
  sem_add_loadings: ["What is left over: an item with another axis (modification indices)", "ما لم يشرحه النموذج: فقرة مع محور آخر (مؤشرات التعديل)"],
  sem_add_paths: ["What is left over: arrows that are not in the model (modification indices)", "ما لم يشرحه النموذج: أسهم غير موجودة (مؤشرات التعديل)"],
  sem_add_rests: ["What is left over: the unexplained parts of two axes (modification indices)", "ما لم يشرحه النموذج: الأجزاء غير المفسَّرة في محورين (مؤشرات التعديل)"],
  sem_normality: ["Are the answers normally distributed together? (Mardia)", "هل تتبع الإجابات معًا التوزيع الطبيعي؟ (مارديا)"],
  sem_people: ["Who counts", "من يدخل في الحساب"],
  ...SEM_PRINTOUT_TABLES,
};

export const SEM_WORDS: Record<string, Pair> = {
  chi2_df: ["Chi-square / df", "مربع كاي ÷ درجات الحرية"],
  unknowns: ["Numbers estimated", "عدد القيم المقدَّرة"],
  measurement: ["Measurement model", "نموذج القياس"],
  cfi: ["CFI", "CFI"],
  tli: ["TLI", "TLI"],
  rmsea: ["RMSEA", "RMSEA"],
  pclose: ["PCLOSE", "PCLOSE"],
  srmr: ["SRMR", "SRMR"],
  usrmr: ["SRMR (unbiased)", "SRMR غير المتحيز"],
  gfi: ["GFI", "GFI"],
  agfi: ["AGFI", "AGFI"],
  nfi: ["NFI", "NFI"],
  ifi: ["IFI", "IFI"],
  aic: ["AIC", "AIC"],
  bic: ["BIC", "BIC"],
  mi: ["Drop in chi-square (M.I.)", "النقص المتوقع في مربع كاي (M.I.)"],
  mi_low: ["M.I. as AMOS shows it", "M.I. كما يعرضه AMOS"],
  multivariate: ["All items together", "كل الفقرات معًا"],
  kurtosis: ["Multivariate kurtosis", "التفرطح متعدد المتغيرات"],
  everyone: ["Answered at least one item", "أجاب عن فقرة واحدة على الأقل"],
  nothing_missing: ["Answered every item", "أجاب عن كل الفقرات"],
  some_missing: ["Skipped some items", "ترك بعض الفقرات"],
  ...SEM_PRINTOUT_WORDS,
};

const HEADINGS: Record<string, Pair> = {
  value: ["Value", "القيمة"],
  parts: ["Number of its axes", "عدد محاوره"],
  b: ["Estimate", "التقدير"],
  se: ["S.E.", "الخطأ المعياري (S.E.)"],
  z: ["C.R.", "النسبة الحرجة (C.R.)"],
  p: ["P", "القيمة الاحتمالية (P)"],
  beta: ["Standardised", "القيمة المعيارية"],
  change: ["Expected value (Par Change)", "القيمة المتوقعة (Par Change)"],
  boot_low: ["95% CI of the standardised value, Lower", "فترة الثقة 95% للقيمة المعيارية: من"],
  boot_high: ["95% CI of the standardised value, Upper", "فترة الثقة 95% للقيمة المعيارية: إلى"],
  // Where nobody was drawn again: the interval comes from the formula.
  std_se: ["S.E. of the standardised value", "الخطأ المعياري للقيمة المعيارية"],
  ci_low: ["95% CI of the standardised value, Lower", "فترة الثقة 95% للقيمة المعيارية: من"],
  ci_high: ["95% CI of the standardised value, Upper", "فترة الثقة 95% للقيمة المعيارية: إلى"],
  rho_sum: ["Reliability of the sum", "ثبات مجموع الفقرات"],
};
const RMSEA_CI: Record<string, Pair> = {
  ci_low: ["90% CI, Lower", "فترة الثقة 90%: من"],
  ci_high: ["90% CI, Upper", "فترة الثقة 90%: إلى"],
};

export const semHeading = (table: string, column: string): Pair | undefined =>
  table === "sem_fit" ? (RMSEA_CI[column] ?? HEADINGS[column]) : table.startsWith("sem_") ? (semPrintoutHeading(table, column) ?? HEADINGS[column]) : undefined;

/** Rows that say "from one to the next", and rows that say "these two". */
export const SEM_ARROWS = new Set(["sem_paths", "sem_indirect", "sem_total_indirect", "sem_total", "sem_group_paths", "sem_group_arrows", "sem_add_paths", "sem_add_loadings", ...SEM_PRINTOUT_ARROWS]);
export const SEM_PAIRS = new Set(["sem_joined", "sem_rests", "sem_errors", "sem_add_errors", "sem_add_rests", ...SEM_PRINTOUT_PAIRS]);

export interface SemTools {
  locale: "ar" | "en";
  pText: (p: number) => string;
  ltr: (s: string) => string;
  format: (key: string, v: number | null) => string;
}

const readers = (result: DataAnalysisResult) => {
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const at = (t: ResultTable | undefined, row: number, col: string): number | null => {
    const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
    return c < 0 ? null : (t?.rows[row]?.cells[c] ?? null);
  };
  return { find, at };
};

/** The usual guides: Hu & Bentler (1999), and the older and looser ones. */
const GOOD = { cfi: 0.95, tli: 0.95, rmsea: 0.06, srmr: 0.08 };
const FAIR = { cfi: 0.9, tli: 0.9, rmsea: 0.08, srmr: 0.08 };
type Guide = keyof typeof GOOD;
const GUIDES = Object.keys(GOOD) as Guide[];
const higherIsBetter = (k: Guide) => k === "cfi" || k === "tli";

const IMPOSSIBLE = ["negative_variance", "constructs_not_apart", "axes_impossible_together", "errors_impossible_together"];
/** The calculation came to an end, but at numbers that cannot be, or that make two axes one. */
export const hasImpossibleSolution = ({ analysis, notes }: Pick<DataAnalysisResult, "analysis" | "notes">) =>
  (analysis === "sem" || analysis === "fairness") && notes.some((n) => IMPOSSIBLE.includes(n.code));
/** The notes of a result as they would be with what the check of another one found, and nothing else of that one. */
export const withCheckOf = (own: DataAnalysisResult["notes"], other: DataAnalysisResult["notes"]) => [...own.filter((n) => !IMPOSSIBLE.includes(n.code)), ...other.filter((n) => IMPOSSIBLE.includes(n.code))];
/** The steps of a comparison of groups that came to such numbers. A result from before the app looked at every step knows it of the first alone. */
export const impossibleSteps = (result: Pick<DataAnalysisResult, "analysis" | "notes">): string[] => {
  const steps = result.notes.filter((n) => n.code === "impossible_step").map((n) => n.detail.key);
  return steps.length === 0 && result.analysis === "fairness" && hasImpossibleSolution(result) ? ["pattern"] : steps;
};
/** Whether a row stands on such numbers although the result as a whole does not: the measures alone, or a step that the averages do not need. */
export const isImpossiblePart = (result: DataAnalysisResult, table: string, row: string) =>
  (["sem_measurement", "fornell_larcker"].includes(table) && result.notes.some((n) => n.code === "measures_impossible")) || (["fair_steps", "fair_changes"].includes(table) && impossibleSteps(result).includes(row));

/** The part of a result that came to such numbers while the rest is sound: the measures alone, or the last step of a comparison. */
export const impossiblePart = (result: DataAnalysisResult): "measures" | "errors" | null =>
  hasImpossibleSolution(result) ? null : result.notes.some((n) => n.code === "measures_impossible") ? "measures" : impossibleSteps(result).length > 0 ? "errors" : null;
/** The sentences of a report that name an impossible solution: of the whole, of the measures alone, or of one step. */
export const impossibleIn = (paragraphs: string[]) =>
  paragraphs.filter((p) => /^(Do not rely on this (solution|result) yet|لا تعتمد على هذه النتيجة بعد)|cannot be right together|لا يمكن أن تكون صحيحة معًا/.test(p));

const passesGuide = (k: Guide, v: number | null, limits: typeof GOOD) => v !== null && (higherIsBetter(k) ? v >= limits[k] : v <= limits[k]);
/** Whether the report says that a model does not fit well enough. A model whose fit cannot be tested has none to blame. */
export function fitsPoorly(result: DataAnalysisResult): boolean {
  const { find, at } = readers(result);
  if (at(find("sem_test"), 0, "p") === null || at(find("sem_test"), 0, "df") === 0) return false;
  if (isOrdered(result)) return orderedFit(result)?.verdict === "not";
  const fit = find("sem_fit");
  return GUIDES.some((k) => !passesGuide(k, at(fit, fit?.rows.findIndex((r) => r.label.key === k) ?? -1, "value"), FAIR));
}

/** What makes the rest doubtful, then whether the model fits. */
export function semOpening(result: DataAnalysisResult, { locale, format, pText, ltr }: SemTools): string[] {
  const { find, at } = readers(result);
  const out: string[] = [];
  const say = (en: string, ar: string) => out.push(locale === "ar" ? ar : en);
  const quote = (n: string) => (locale === "ar" ? `«${n}»` : `“${n}”`);
  const note = (code: string) => result.notes.find((n) => n.code === code)?.detail;

  const negative = note("negative_variance");
  if (negative) {
    const name = quote(negative.names.join(" "));
    say(
      `Do not rely on this solution yet: the variance of ${name} came out below zero, which cannot be (a Heywood case). It often comes from a small sample, an axis with only two items, or a wrong model.`,
      `لا تعتمد على هذه النتيجة بعد: تباين ${name} خرج أقل من الصفر، وهذا غير ممكن (حالة هيوود). السبب في العادة عينة صغيرة، أو محور له فقرتان فقط، أو نموذج غير مناسب.`,
    );
  }
  const same = note("constructs_not_apart");
  if (same) {
    const [a, b] = same.names.map(quote);
    say(
      `Do not rely on this solution yet: ${a} and ${b} came out as fully correlated, so they may be one axis.`,
      `لا تعتمد على هذه النتيجة بعد: ${a} و${b} خرجا مرتبطين ارتباطًا كاملًا، فقد يكونان محورًا واحدًا.`,
    );
  }
  if (note("axes_impossible_together")) {
    say(
      "Do not rely on this solution yet: the relationships between the axes came out so that they cannot all be true at once. It often comes from a small sample, or from axes that say nearly the same.",
      "لا تعتمد على هذه النتيجة بعد: ارتباطات المحاور خرجت بحيث لا يمكن أن تكون كلها صحيحة معًا. السبب في العادة عينة صغيرة، أو محاور تقول الشيء نفسه تقريبًا.",
    );
  }
  const tied = note("errors_impossible_together");
  if (tied) {
    const [a, b] = tied.names.map(quote);
    say(
      `Do not rely on this solution yet: what the items have in common besides their axes came out so that it cannot all be true at once, most of all for ${a} and ${b}. It often comes from a small sample, or from joining the errors of items without a reason.`,
      `لا تعتمد على هذه النتيجة بعد: ارتباطات أخطاء الفقرات خرجت بحيث لا يمكن أن تكون كلها صحيحة معًا، وأوضحها ${a} و${b}. السبب في العادة عينة صغيرة، أو ربط أخطاء الفقرات بدون سبب.`,
    );
  }
  if (note("measures_impossible")) {
    say(
      "The measurement model alone, the same axes without the arrows, came to numbers that cannot be right together. So its fit and the table of correlations between the axes (Fornell-Larcker) say nothing here. The arrows do not come from it.",
      "نموذج القياس وحده، أي نفس المحاور بدون الأسهم، انتهى إلى أرقام لا يمكن أن تكون صحيحة معًا. لذلك لا تدل مطابقته ولا جدول ارتباطات المحاور (فورنل-لاركر) على شيء هنا. أما الأسهم فليست محسوبة منه.",
    );
  }

  if (hasImpossibleSolution(result)) {
    say(
      "Do not rely on this as a finding, however good the numbers below look: the measures of fit and the relationships come from this same solution. What you can do: look for typing mistakes in these items, give an axis more items, collect more answers, join axes that say the same, or change the model where your theory gives a reason. The app changes nothing by itself. The choice is yours, and the thesis should say what was changed and why.",
      "لا تعتمد على هذه النتيجة كدليل، مهما بدت الأرقام التالية جيدة: مؤشرات المطابقة والعلاقات محسوبة من هذا الحل نفسه. ما يمكنك فعله: ابحث عن أخطاء كتابة في هذه الفقرات، أو أضف فقرات إلى المحور، أو اجمع إجابات أكثر، أو ادمج المحاور التي تقول الشيء نفسه، أو عدّل النموذج إذا كان في نظريتك سبب لذلك. البرنامج لا يغيّر شيئًا من نفسه. القرار لك، واذكر في الرسالة ما تغيّر ولماذا.",
    );
  }

  const test = find("sem_test");
  const [chi, df, p] = ["chi2", "df", "p"].map((c) => at(test, 0, c));
  if (df === 0 && hasImpossibleSolution(result)) {
    say("This model has as many unknowns as the data can answer, so it always fits, and its fit says nothing.", "عدد القيم المطلوبة في هذا النموذج يساوي ما تستطيع البيانات أن تجيب عنه، فهو يطابقها دائمًا، ومطابقته لا تدل على شيء.");
    return out;
  }
  if (df === 0) {
    say(
      "This model has as many unknowns as the data can answer, so it always fits. Its loadings and relationships can be read, but its fit cannot be tested.",
      "عدد القيم المطلوبة في هذا النموذج يساوي ما تستطيع البيانات أن تجيب عنه، فهو يطابقها دائمًا. يمكن قراءة التشبعات والعلاقات، لكن لا يمكن اختبار جودة المطابقة.",
    );
    return out;
  }
  if (chi === null || df === null || p === null) return out;
  const fit = find("sem_fit");
  const value = (k: Guide) => at(fit, fit?.rows.findIndex((r) => r.label.key === k) ?? -1, "value");
  const passes = (limits: typeof GOOD, k: Guide) => passesGuide(k, value(k), limits);
  const list = (keys: Guide[]) => keys.map((k) => ltr(`${k.toUpperCase()}\u00a0=\u00a0${format(k, value(k))}`)).join(locale === "ar" ? "، " : ", ");
  const outside = GUIDES.filter((k) => !passes(FAIR, k));
  const isFitting = isOrdered(result) ? orderedFit(result)?.verdict === "fits" : outside.length === 0;
  if (isOrdered(result)) {
    const limit = ltr(ORDERED_SRMR.toFixed(2));
    const found = orderedFit(result);
    if (found) {
      // “0.080, above 0.08” would look wrong.
      const shown = (v: number | null) => ltr(v !== null && v > ORDERED_SRMR && Number(v.toFixed(3)) <= ORDERED_SRMR ? v.toFixed(4) : format("srmr", v));
      const [size, high, plain] = [found.size, found.high, found.plain].map(shown);
      const unsure =
        found.high === null
          ? [" It has no dependable interval here, because the model has few degrees of freedom. So a poorer fit is not ruled out.", " ولا توجد له هنا فترة ثقة يُعتمد عليها، لأن درجات الحرية في هذا النموذج قليلة. لذلك لا يمكن استبعاد مطابقة أضعف."]
          : found.high > ORDERED_SRMR
            ? [` Its 90% interval goes up to ${high}, so a poorer fit is not ruled out.`, ` وتصل فترة ثقته 90% إلى ${high}، فلا يمكن استبعاد مطابقة أضعف.`]
            : ["", ""];
      const isLifted = found.plain !== null && found.plain > ORDERED_SRMR;
      const text = {
        fits: [
          `The model fits the data by the usual guide for SRMR, at most ${limit}: the unbiased SRMR is ${size}.${unsure[0]}`,
          `النموذج يطابق البيانات حسب الحد المعتاد لمؤشر ${ltr("SRMR")}، وهو ${limit} على الأكثر: قيمة ${ltr("SRMR")} غير المتحيز ${size}.${unsure[1]}`,
        ],
        open: [
          `Whether the model fits stays open. The unbiased SRMR is ${size}, above the usual guide of at most ${limit}, but the exact test finds no clear difference between the model and the data. A larger sample would say more.`,
          `لا يمكن الحكم على مطابقة النموذج من هذه البيانات. قيمة ${ltr("SRMR")} غير المتحيز ${size}، وهي أعلى من الحد المعتاد ${limit}، لكن الاختبار الدقيق لم يجد فرقًا واضحًا بين النموذج والبيانات. وعينة أكبر توضح أكثر.`,
        ],
        not: [
          `The model does not fit well enough. The unbiased SRMR is ${size}, above the usual guide of at most ${limit}. Read the relationships with care until the model fits.`,
          `النموذج لا يطابق البيانات بقدر كافٍ. قيمة ${ltr("SRMR")} غير المتحيز ${size}، وهي أعلى من الحد المعتاد ${limit}. اقرأ العلاقات بحذر حتى تتحسن المطابقة.`,
        ],
      }[found.verdict];
      say(text[0], text[1]);
      if (isLifted && found.verdict !== "not") {
        say(
          `SRMR as it is usually counted is ${plain}. With few answers or few people, chance alone lifts it, and the unbiased one leaves that part out.`,
          `قيمة ${ltr("SRMR")} بالحساب المعتاد ${plain}. ومع قلة الإجابات أو قلة الأشخاص ترفعها الصدفة وحدها، والمؤشر غير المتحيز يستبعد هذا الجزء.`,
        );
      }
    }
    say(
      `${list(["cfi", "tli", "rmsea"])}: these stand here without a verdict, because their usual limits do not carry over to answers taken as an order.`,
      `${list(["cfi", "tli", "rmsea"])}: تُعرض هذه المؤشرات هنا بدون حكم، لأن حدودها المعتادة لا تنتقل إلى الإجابات المأخوذة كترتيب.`,
    );
  } else if (GUIDES.every((k) => passes(GOOD, k))) {
    say(`The model fits the data well by the usual guides: ${list(GUIDES)}.`, `النموذج يطابق البيانات جيدًا حسب الحدود الإرشادية المعتادة: ${list(GUIDES)}.`);
  } else if (outside.length === 0) {
    say(
      `The fit is acceptable by the looser guides, but not good by the stricter ones: ${list(GUIDES)}.`,
      `المطابقة مقبولة حسب الحدود المتساهلة، لكنها لا تصل إلى الحدود الأدق: ${list(GUIDES)}.`,
    );
  } else {
    say(
      `The model does not fit well enough. Outside the usual guides: ${list(outside)}. Read the relationships with care until the model fits.`,
      `النموذج لا يطابق البيانات بقدر كافٍ. خارج الحدود الإرشادية المعتادة: ${list(outside)}. اقرأ العلاقات بحذر حتى تتحسن المطابقة.`,
    );
  }
  const text = ltr(`χ²(${df})\u00a0=\u00a0${format("chi2", chi)}`);
  // With few people chi-square comes out too high as well, and the scaled one does not take all of that away: it called a
  // right model wrong in 8 of 100 files with 150 people, in 14 with 60 or with answers that lean. The guides above blame one
  // in 56 of 100 files with 60 people, and in none with 150 (docs/plans/2026-12-27-difficult-data.md).
  const bothWays: Pair = [
    " In a large sample this test finds even small differences, so read it with the measures above. In a small one it finds a difference too often although the model is right, and with very few people so do those measures.",
    " ومع العينات الكبيرة يجد هذا الاختبار حتى الفروق الصغيرة، فاقرأه مع المؤشرات السابقة. ومع العينات الصغيرة يجد فرقًا أكثر من اللازم مع أن النموذج صحيح، ومع عدد قليل جدًا من الأشخاص كثيرًا ما ترفضه تلك المؤشرات أيضًا.",
  ];
  // Answers that are not normal push chi-square up. The scaled one takes that out (Yuan and Bentler).
  const all = result.printout?.find((t) => t.id === "sem_fit_all");
  const scaled = (key: string) => at(all, all?.rows.findIndex((r) => r.label.key === key) ?? -1, "model_scaled");
  const [chiScaled, pScaled] = [scaled("chi2"), scaled("p")];
  if (note("not_normal") && chiScaled !== null && pScaled !== null) {
    const both = ltr(`χ²(${df})\u00a0=\u00a0${format("chi2", chiScaled)}`);
    say(
      `The exact test ${pScaled < 0.05 ? "finds a" : "found no clear"} difference between the model and the data (${both}, ${pText(pScaled)}). This is the scaled test, because the answers are far from a normal distribution; the usual one gives ${text}, ${pText(p)}.${pScaled < 0.05 ? bothWays[0] : ""}`,
      `الاختبار الدقيق ${pScaled < 0.05 ? "وجد فرقًا" : "لم يجد فرقًا واضحًا"} بين النموذج والبيانات (${both}، ${pText(pScaled)}). هذا هو الاختبار المصحح (scaled)، لأن الإجابات بعيدة عن التوزيع الطبيعي، والاختبار المعتاد يعطي ${text}، ${pText(p)}.${pScaled < 0.05 ? bothWays[1] : ""}`,
    );
  } else if (p < 0.05 && isOrdered(result)) {
    // The limit of SRMR lets a model with one wrong item pass, and only this test can find it.
    const isSmall = orderedFit(result)?.verdict === "fits";
    say(
      `The exact test finds a difference between the model and the data (${text}, ${pText(p)}). So something in the model does not match them${isSmall ? ", even though SRMR calls the difference small" : ""}. In a very large sample this test finds trifles as well.`,
      `الاختبار الدقيق وجد فرقًا بين النموذج والبيانات (${text}، ${pText(p)}). فهناك جزء من النموذج لا يطابقها${isSmall ? "، مع أن الفرق صغير حسب " + ltr("SRMR") : ""}. ومع العينات الكبيرة جدًا يجد هذا الاختبار حتى الفروق البسيطة.`,
    );
  } else if (p < 0.05) {
    say(
      `The exact test finds a difference between the model and the data (${text}, ${pText(p)}).${bothWays[0]}`,
      `الاختبار الدقيق وجد فرقًا بين النموذج والبيانات (${text}، ${pText(p)}).${bothWays[1]}`,
    );
  } else {
    say(
      `The exact test found no clear difference between the model and the data (${text}, ${pText(p)}).${isFitting ? "" : " Other models may fit as well."}`,
      `الاختبار الدقيق لم يجد فرقًا واضحًا بين النموذج والبيانات (${text}، ${pText(p)}).${isFitting ? "" : " وقد توجد نماذج أخرى تطابقها أيضًا."}`,
    );
  }
  if (isFitting) {
    // Counted: these guides let 86 to 97 of 100 wrong models pass.
    const [wrong, wrongAr] = find("sem_paths")
      ? ["when an arrow is missing, or when an item belongs to another axis as well", "مع أن سهمًا ناقص، أو أن فقرة تنتمي إلى محور آخر أيضًا"]
      : ["when an item belongs to another axis as well, or when two items share more than their axis", "مع أن فقرة تنتمي إلى محور آخر أيضًا، أو أن فقرتين تشتركان في شيء غير محورهما"];
    say(
      `A good fit does not show that the model is right. ${isOrdered(result) ? "SRMR often stays" : "These measures often stay"} good ${wrong}, and other models may fit just as well.`,
      `المطابقة الجيدة لا تثبت أن النموذج صحيح. فكثيرًا ما ${isOrdered(result) ? `يبقى ${ltr("SRMR")} جيدًا` : "تبقى مؤشرات المطابقة جيدة"} ${wrongAr}، وقد توجد نماذج أخرى تطابق البيانات بالقدر نفسه.`,
    );
  }
  return out;
}

const pairOf = (key: string) => key.split("|").sort().join("|");

/** What the curve of such a pair means, under a drawing. */
export const REST_CURVE: Pair = ["A curve with two heads joins what is left unexplained in two axes, and its number is their correlation.", "والمنحنى ذو الرأسين يصل بين الجزأين غير المفسَّرين في محورين، ورقمه هو الارتباط بينهما."];

/** Pairs whose unexplained parts go together: their correlation, and whether there is evidence of it. */
export function restsOf(result: DataAnalysisResult, format: SemTools["format"]) {
  const { find, at } = readers(result);
  const table = find("sem_rests");
  return (table?.rows ?? []).map((row, i) => {
    const [p, low, high] = ["p", "boot_low", "boot_high"].map((c) => at(table, i, c));
    const bySamples = low !== null && high !== null && intervalDecides(result);
    return { key: row.label.key, names: row.label.names, text: format("r", at(table, i, "r")), p, low, high, bySamples, clear: bySamples ? low! > 0 || high! < 0 : p !== null && p < 0.05 };
  });
}

/** What the model lets go together beside its arrows. It is a part of the model, and no finding about a hypothesis. */
export function restSentences(result: DataAnalysisResult, { locale, format, ltr, pText }: SemTools): string[] {
  const ar = locale === "ar";
  if (hasImpossibleSolution(result)) return [];
  return restsOf(result, format).map(({ names, text, p, low, high, bySamples, clear }) => {
    const [a, b] = names.map((n) => (ar ? `«${n}»` : `“${n}”`));
    const [from, to] = [format("r", low), format("r", high)].map(ltr);
    const sure = bySamples ? (ar ? `، وفترة الثقة 95% من ${from} إلى ${to}` : `, 95% interval ${from} to ${to}`) : p === null ? "" : `${ar ? "، " : ", "}${pText(p)}`;
    const found = clear ? ["So the two go together beyond what the arrows say: they share something outside the model, or one of them leads to the other. The number does not say which.", "فبين المحورين ارتباط لا تفسّره الأسهم: إما أن بينهما شيئًا مشتركًا خارج النموذج، أو أن أحدهما يؤدي إلى الآخر. ولا يبيّن الرقم أي الاحتمالين هو الصحيح."] : ["There is not enough evidence that the two go together beyond what the arrows say.", "ولا توجد أدلة كافية على أن بينهما ارتباطًا لا تفسّره الأسهم."];
    // In a sample that leaves almost nothing unexplained in one of the two, this number has no end.
    const beyond = bySamples && Math.max(-low!, high!) > 1 ? [" The interval goes beyond what a correlation can be (−1 to 1): in some of the samples almost nothing was left unexplained in one of the two. So this link is uncertain.", " وتتجاوز فترة الثقة ما يمكن أن يصل إليه أي ارتباط (من \u200e−1\u200e إلى 1): ففي بعض العينات لم يبق في أحد المحورين جزء غير مفسَّر تقريبًا. لذلك فهذا الارتباط غير مؤكد."] : ["", ""];
    return ar
      ? `يسمح النموذج بارتباط ما لم تفسّره الأسهم في ${a} و${b}: ${ltr(text)}${sure}. ${found[1]}${beyond[1]}`
      : `The model lets what the arrows leave unexplained in ${a} and ${b} go together: r = ${ltr(text)}${sure}. ${found[0]}${beyond[0]}`;
  });
}

/** Two changes whose modification indices differ by less than this share are two forms of one model, up to rounding. */
const SAME_DROP = 0.001;

/** What a person may want to change, with the reason left to them. */
export function semAdvice(result: DataAnalysisResult, { locale }: SemTools): string[] {
  const out: string[] = [];
  const say = (en: string, ar: string) => out.push(locale === "ar" ? ar : en);
  if (result.tables.some((t) => t.id.startsWith("sem_add_"))) {
    say(
      "The last tables show what the model leaves over. Change the model only where your theory or the wording of the items gives a reason, and say in the thesis that you changed it after seeing the data.",
      "الجداول الأخيرة تعرض ما لم يشرحه النموذج. لا تعدّل النموذج إلا إذا كان في النظرية أو في صياغة الفقرات سبب، واذكر في الرسالة أنك عدّلته بعد رؤية البيانات.",
    );
    const { find, at } = readers(result);
    const offers = (id: string) => (find(id)?.rows ?? []).map((r, i) => ({ names: r.label.names, pair: pairOf(r.label.key), drop: at(find(id), i, "mi") ?? 0 }));
    const arrows = offers("sem_add_paths");
    // Only where both arrows are worth the same as the link: when one axis has a cause more, the data can tell one of them apart.
    for (const link of offers("sem_add_rests")) {
      const ways = arrows.filter((a) => a.pair === link.pair);
      if (ways.length < 2 || ways.some((a) => Math.abs(a.drop - link.drop) > SAME_DROP * link.drop)) continue;
      const [a, b] = link.names.map((n) => (locale === "ar" ? `«${n}»` : `“${n}”`));
      say(
        `${a} and ${b} stand side by side here: an arrow from either to the other and a link between their unexplained parts lower chi-square by as much. So the data cannot say which of the three is right. The link claims less: only that the two share something outside the model.`,
        `${a} و${b} محوران متجاوران هنا: السهم من أي منهما إلى الآخر وربط جزأيهما غير المفسَّرين تخفض مربع كاي بالقدر نفسه. لذلك لا تستطيع البيانات أن تحدد الأصح من الثلاثة. والربط يدّعي أقل: أن بينهما شيئًا مشتركًا خارج النموذج فقط.`,
      );
    }
  }
  return out;
}

/** What limits the numbers. It stands beside the tables also where the sentences are left out. */
export function semLimits(result: DataAnalysisResult, { locale, ltr }: SemTools): string[] {
  if (isOrdered(result)) return orderedLimits(result).map((p) => p[locale === "ar" ? 1 : 0]);
  const note = (code: string) => result.notes.find((n) => n.code === code)?.detail;
  const out: string[] = [];
  const say = (en: string, ar: string) => out.push(locale === "ar" ? ar : en);
  if (note("not_normal")) {
    const [lead, leadAr] = keepsEveryone(result)
      ? ["This way draws no samples, so the P column and the intervals are both uncertain.", "ولا تعيد هذه الطريقة السحب من العينة، لذلك فالقيمة الاحتمالية وفترات الثقة غير مؤكدة."]
      : note("no_intervals")
      ? ["There are no intervals from repeated samples to go by instead, so the P column is uncertain.", "ولا توجد فترات ثقة من إعادة المعاينة تحل محله، لذلك فعمود القيمة الاحتمالية غير مؤكد."]
      : !intervalDecides(result)
      ? ["The intervals from repeated samples do not suffer from that. Their level is not the usual 95%, so the P column still leads here, and it is uncertain.", "وفترات الثقة من إعادة المعاينة لا تتأثر بذلك. لكن مستواها ليس المستوى المعتاد، لذلك يبقى عمود القيمة الاحتمالية هو الأساس هنا، وهو غير مؤكد."]
      : ["The 95% intervals from repeated samples do not suffer from that, so they lead here and not the P column.", "وفترات الثقة 95% من إعادة المعاينة لا تتأثر بذلك، لذلك فهي الأساس هنا وليس عمود القيمة الاحتمالية."];
    say(
      `The answers are far from a normal distribution, so chi-square may come out too high and the errors too small. ${lead}`,
      `الإجابات بعيدة عن التوزيع الطبيعي، فقد يزيد مربع كاي عن حقيقته وتقل الأخطاء المعيارية. ${leadAr}`,
    );
  }
  if (note("parts_not_tested")) {
    say(
      "The data cannot tell whether an axis that is made of axes is really there: a model in which those axes are only correlated with one another fits exactly as well. The fit says nothing about it, so the reason for it has to come from the theory.",
      "البيانات لا تستطيع أن تبيّن هل المحور الذي يتكوّن من محاور موجود فعلًا: النموذج الذي ترتبط فيه تلك المحاور ببعضها فقط يطابق البيانات بنفس القدر تمامًا. المطابقة لا تقول شيئًا عنه، فلا بد أن يأتي مبرره من الإطار النظري.",
    );
  }
  if (note("no_intervals")) {
    const [solved, tried] = ["samples_solved", "samples_tried"].map((code) => note(code)?.key);
    say(
      `The 95% intervals are missing, because the model could not be calculated for most of the repeated samples${tried ? `: only ${solved} of ${tried} had a solution` : ""}. This model is not stable on these data.`,
      `فترات الثقة 95% غير متاحة، لأن النموذج لم يمكن حسابه في أغلب العينات المعادة${tried ? `: وُجد حل في ${ltr(solved ?? "")} فقط من ${ltr(tried)}` : ""}. هذا النموذج غير مستقر مع هذه البيانات.`,
    );
  }
  if (keepsEveryone(result)) everyoneLimits(result, ltr).forEach((p) => say(...p));
  const people = note("few_people_for_model")?.key;
  if (people) say(`The sample is small for this model. About ${people} people are advised.`, `العينة صغيرة بالنسبة إلى هذا النموذج. العدد المقترح ${people} شخصًا تقريبًا.`);
  return out;
}

export function semFootnotes(result: DataAnalysisResult, { locale, ltr }: SemTools): string[] {
  const note = (code: string) => result.notes.find((n) => n.code === code)?.detail.key;
  const [samples, seed] = ["boot_samples", "boot_seed"].map(note);
  const ratio: Pair = ["C.R. is the estimate divided by its standard error, and P uses the normal curve.", "النسبة الحرجة هي التقدير مقسومًا على خطئه المعياري، والقيمة الاحتمالية من التوزيع الطبيعي."];
  if (isOrdered(result)) {
    const [method, ...rest] = orderedMethod(result, ltr);
    return [method, ratio, ...rest].map((p) => p[locale === "ar" ? 1 : 0]);
  }
  const everyone = keepsEveryone(result) ? everyoneMethod(result, ltr) : null;
  const pairs: (Pair | false | undefined)[] = [
    everyone?.[0] ?? [
      "Method: maximum likelihood on the covariances of the items. As in AMOS, chi-square uses the number of people minus one, and the first item of each axis has an estimate of 1.",
      `الطريقة: الأرجحية العظمى (Maximum likelihood) على تغاير الفقرات. وكما في ${ltr("AMOS")}، يستخدم مربع كاي عدد الأشخاص ناقص واحد، وتقدير أول فقرة في كل محور يساوي 1.`,
    ],
    ratio,
    ...(everyone?.slice(1) ?? []),
    result.tables.some((t) => t.id === "sem_parts") && [
      "An axis that is made of axes has no items of its own. The arrow to the first of its axes has an estimate of 1, and its composite reliability and AVE come from the standardised loadings of its axes. The measurement model, HTMT and Fornell-Larcker are about the axes that have items, each correlated with every other.",
      `المحور الذي يتكوّن من محاور ليست له فقرات خاصة به. تقدير السهم إلى أول محاوره يساوي 1، والثبات المركب ومتوسط التباين المستخلص له محسوبان من التشبعات المعيارية لمحاوره. ونموذج القياس و${ltr("HTMT")} وفورنل-لاركر تخص المحاور التي لها فقرات، وكل منها مرتبط بالآخر.`,
    ],
    Boolean(samples) && [
      `95% intervals of the standardised values: ${bootstrapOf(result)[0]}, ${samples} samples, seed ${seed}. The same file gives the same numbers every time.`,
      `فترات الثقة 95% للقيم المعيارية بإعادة المعاينة (${bootstrapOf(result)[1]})، بعدد ${ltr(samples ?? "")} عينة وبداية ثابتة ${ltr(seed ?? "")}، فنفس الملف يعطي نفس الأرقام كل مرة.`,
    ],
    leftOutSamples(result, ltr, [": an item had one answer only in them, or the search found no solution", "، لأن فقرة أخذت فيها إجابة واحدة فقط، أو لأن البحث لم يجد حلًا"]) ?? undefined,
    Boolean(samples) && restsOf(result, () => "").some((r) => r.low === null) && [
      "The link between two unexplained parts has no interval here: in too many of the samples nothing was left unexplained in one of the two, and then there is no correlation.",
      "ارتباط الجزأين غير المفسَّرين ليست له فترة ثقة هنا: ففي عدد كبير من العينات لم يبق في أحد المحورين جزء غير مفسَّر، وعندها لا يوجد ارتباط يُحسب.",
    ],
    result.tables.some((t) => t.id === "sem_fit") && [
      "Guides for a good fit (Hu and Bentler, 1999): CFI and TLI at least 0.95, RMSEA at most 0.06, SRMR at most 0.08. The looser ones: 0.90, 0.90, 0.08 and 0.08. They are guides, not laws.",
      `حدود المطابقة الجيدة (Hu & Bentler, 1999): ${ltr("CFI")} و${ltr("TLI")} لا يقلان عن ${ltr("0.95")}، و${ltr("RMSEA")} لا يزيد عن ${ltr("0.06")}، و${ltr("SRMR")} لا يزيد عن ${ltr("0.08")}. والحدود المتساهلة بنفس الترتيب: ${ltr("0.90")} و${ltr("0.90")} و${ltr("0.08")} و${ltr("0.08")}. وهي إرشادات وليست قوانين.`,
    ],
    result.tables.some((t) => t.id === "sem_fit" && t.rows.some((r) => r.label.key === "aic")) && [
      "AIC and BIC say nothing about one model alone. They help to choose between models of the same items and the same people, worked out by the same program: there, the lower number is better. A model with fewer items, or with other people, is not better because its AIC is lower.",
      `لا يدل ${ltr("AIC")} و${ltr("BIC")} على شيء عند النظر إلى نموذج واحد. فائدتهما في الاختيار بين نماذج لها نفس الفقرات ونفس الأشخاص، ومحسوبة بنفس البرنامج، والأقل هو الأفضل. والنموذج الذي فقراته أقل، أو أشخاصه مختلفون، ليس أفضل لمجرد أن قيمته أقل.`,
    ],
    result.tables.some((t) => t.id.startsWith("sem_add_")) && [
      "M.I. is how much chi-square would fall if this one thing were added. AMOS shows a lower, more careful number, given in its own column.",
      `M.I. هو مقدار نقص مربع كاي لو أضيف هذا الشيء وحده. ويعرض ${ltr("AMOS")} رقمًا أقل وأكثر تحفظًا، وهو في عمود مستقل.`,
    ],
  ];
  return pairs.filter((p): p is Pair => Boolean(p)).map((p) => p[locale === "ar" ? 1 : 0]);
}

/** The axes of the second order: what R found about each axis that they are made of. The standardised loading of an axis, and whether it is above or below zero. */
export function partsOf(result: DataAnalysisResult, format: SemTools["format"]) {
  const { at } = readers(result);
  return (result.structure?.constructs ?? []).flatMap((c, made) => {
    const table = result.tables.find((t) => t.id === "sem_parts" && t.subject?.key === `L${made + 1}`);
    return (c.parts ?? []).flatMap((inner) => {
      const row = table?.rows.findIndex((r) => r.label.key === `L${inner + 1}`) ?? -1;
      if (row < 0) return [];
      const [value, p, low, high] = ["beta", "p", "boot_low", "boot_high"].map((column) => at(table, row, column));
      // The first arrow is fixed at 1, so it has no p, and only an interval can say something about it.
      const clear = low !== null && high !== null ? low > 0 || high < 0 : p === null || p < 0.05;
      return [{ made, inner, text: format("loading", value), clear }];
    });
  });
}

/** What each axis of axes and its parts have to do with one another, against the same guides as for items. */
export function madeSentences(result: DataAnalysisResult, { locale, format, ltr }: SemTools): string[] {
  const { find, at } = readers(result);
  const constructs = result.structure?.constructs ?? [];
  const ar = locale === "ar";
  const quote = (i: number) => (ar ? `«${constructs[i].name}»` : `“${constructs[i].name}”`);
  const comma = ar ? "، " : ", ";
  const say = (en: string, arabic: string) => (ar ? arabic : en);
  const quality = find("sem_made");
  const parts = partsOf(result, format);
  return constructs.flatMap((_, made) => {
    const own = parts.filter((p) => p.made === made);
    if (own.length === 0) return [];
    const name = quote(made);
    const list = own.map((p) => `${quote(p.inner)} ${ltr(p.text)}`).join(comma);
    const out = [say(`${name} is what its axes have in common. The loading of each axis on it: ${list}.`, `${name} هو ما تشترك فيه محاوره، وتشبع كل محور عليه: ${list}.`)];
    const row = quality?.rows.findIndex((r) => r.label.key === `L${made + 1}`) ?? -1;
    if (quality && row >= 0) {
      const [rho, ave] = ["rho_c", "ave"].map((column) => at(quality, row, column));
      const [first, second] = [ltr(format("rho_c", rho)), ltr(format("ave", ave))];
      out.push(
        (rho ?? 0) >= 0.7 && (ave ?? 0) >= 0.5
          ? say(
              `${name} shows clearly in its axes: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50.`,
              `يظهر ${name} بوضوح في محاوره: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}.`,
            )
          : say(
              `The axes of ${name} have little in common: composite reliability ${first} and AVE ${second}, against the usual guides of 0.70 and 0.50. Think again about whether they belong in one axis.`,
              `محاور ${name} لا تشترك في الكثير: الثبات المركب ${first}، ومتوسط التباين المستخلص (AVE) ${second}، والحدود المعتادة ${ltr("0.70")} و${ltr("0.50")}. راجع هل من المناسب جمعها في محور واحد.`,
            ),
      );
    }
    const unsure = own.filter((p) => !p.clear).map((p) => quote(p.inner)).join(comma);
    if (unsure) out.push(say(`There is not enough evidence that these axes belong to ${name}: ${unsure}.`, `لا توجد أدلة كافية على أن هذه المحاور تنتمي إلى ${name}: ${unsure}.`));
    return out;
  });
}

/** More axes than this would hide each other's curves. */
const MOST_CURVES = 6;

/** What a line of a drawing says when the solution cannot be. */
const NO_LINE = ["They come from a solution that cannot be, so neither a solid nor a dashed line says anything.", "وهي من حل غير ممكن، فلا يدل الخط المتصل ولا المتقطع على شيء."];

/** The axes with their items and loadings, as AMOS draws them. */
export function measurementFigure(result: DataAnalysisResult, structure: Structure, { locale, format }: SemTools): ReportFigure {
  const { find, at } = readers(result);
  const clear = (t: ResultTable | undefined, i: number) => {
    const [p, low, high] = ["p", "boot_low", "boot_high"].map((c) => at(t, i, c));
    return low !== null && high !== null && intervalDecides(result) ? low > 0 || high < 0 : p !== null && p < 0.05;
  };
  const same = (a: ResultLabel, b: string[]) => a.names.length === b.length && a.names.every((n, i) => n === b[i]);
  const joined = find("sem_joined");
  const place = (name: string) => structure.constructs.findIndex((c) => c.name === name);
  const curves = structure.constructs.length <= MOST_CURVES;
  const parts = partsOf(result, format);
  const failed = hasImpossibleSolution(result);
  return {
    type: "measurement",
    caption: (
      [
        `Numbers beside the items are standardised loadings.${parts.length > 0 ? " Boxes with round ends are axes." : ""}${curves && joined ? ` Numbers on the curves are correlations between the axes. ${failed ? NO_LINE[0] : "Dashed: not enough evidence of a relationship."}` : ""}`,
        `الأرقام بجوار الفقرات هي التشبعات المعيارية.${parts.length > 0 ? " والمربعات ذات الأطراف المستديرة هي محاور." : ""}${curves && joined ? ` والأرقام على المنحنيات هي ارتباطات المحاور ببعضها. ${failed ? NO_LINE[1] : "الخط المتقطع: لا توجد أدلة كافية على الارتباط."}` : ""}`,
      ] as const
    )[locale === "ar" ? 1 : 0],
    constructs: structure.constructs.map((c, made) => {
      if (c.parts) return { name: c.name, axes: true, items: parts.filter((p) => p.made === made).map((p) => ({ name: structure.constructs[p.inner].name, text: p.text })) };
      const t = result.tables.find((x) => x.id === "sem_loadings" && x.subject !== null && same(x.subject, [c.name]));
      return {
        name: c.name,
        items: c.items.map((name) => {
          const i = t?.rows.findIndex((r) => same(r.label, [name])) ?? -1;
          return { name, text: i < 0 ? "" : format("loading", at(t, i, "beta")) };
        }),
      };
    }),
    joined: curves ? (joined?.rows.map((r, i) => ({ from: place(r.label.names[0]), to: place(r.label.names[1]), text: format("r", at(joined, i, "r")), clear: clear(joined, i) })) ?? []) : [],
  };
}
