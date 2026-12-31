import { numbersFollow } from "../i18n/direction";
import { madeOfAxes, outerModel } from "./axesOfAxes";
import { columnCounts, pairCounts, peopleOf } from "./findings";
import { whoIsOut } from "../i18n/questionnaire";
import { leastShare, neededAnswers } from "./questionnaire";
import { formatChance, formatRatio, theoryNames, theoryReport } from "./theoryReport";
import { OTHERS, columnOf, describeFactors } from "./factorWords";
import { SMALL_D, intervalBesideP, isVeryWeak, midSentence } from "./effectWords";
import { describePairs, pairsOf } from "./pairs";
import { forScale, scaleOf } from "./scaleName";
import type { AnalysisReport, CorrelationMethod, DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { joinedReport } from "./joinedReport";
import { asItIs, detailsOf, inSpssOrder, type ShownTable } from "./spssOrder";
import { OWN_TEST_TABLES, TEST_NOTES, TEST_TABLES, TEST_TITLES, TEST_WORDS, describeTests, notProof, pairedTitle } from "./testsReport";
import { SEM_ARROWS, hasImpossibleSolution, SEM_PAIRS, SEM_TABLES, SEM_TITLE, SEM_WORDS, madeSentences, measurementFigure, restSentences, REST_CURVE, restsOf, semAdvice, semFootnotes, semHeading, semLimits, semOpening, semTitle } from "./semReport";

import { axesNamed, columnsNamed } from "./resultNames";
import { SIX_TABLES, SIX_TITLES, SIX_WORDS, describeLimits, describeSix, shapeSix } from "./sixReport";
import { RATER_COUNTS, RATER_TABLES, RATER_TITLES, describeRaters, raterRow, raterWords } from "./ratersReport";
import { LATER_COUNTS, LATER_TABLES, LATER_TITLES, describeLater, isLaterResult, laterRow, laterWords } from "./laterReport";
import { manovaGroups } from "./manovaReport";
import { resultOfPair } from "./pairLinksReport";
import { MORE_COUNTS, MORE_PROBABILITIES, MORE_TABLES, MORE_TITLES, describeMore, isMoreResult, moreRow, moreWords } from "./moreReport";
import { WHO_MISSING_ONE_DECIMAL } from "./whoMissingReport";
import { CLASSIC_COUNTS, CLASSIC_PROBABILITIES, CLASSIC_TABLES, CLASSIC_TITLES, CLASSIC_WORDS, OWN_CLASSIC_TABLES, classicRow, classicTable, classicWords, describeClassic } from "./classicReport";
import { ONE_SIDED, bootstrapOf, chanceIn, intervalDecides, intervalPercent, isClear, sayLevelIn, schemeOf, seedWord } from "./chosenSettings";
import { DETAILS_PROBABILITIES, DETAILS_TABLES, DETAILS_WORDS, OWN_DETAILS_TABLES, describeDetails, detailsHeading, isHiddenLoading, levelsOf, routesOf } from "./detailsReport";
import { byScaleRules } from "./engineRules";
import { mapFigure, mapParagraphs } from "./causeMapReport";
import { withoutEmptyIntervals } from "./emptyInterval";
import { SHAKE_TABLES, SHAKE_TITLE, SHAKE_WORDS, describeShake, shakeAbout, shapeShake } from "./shakeReport";
import { JOINT_ARROWS, JOINT_PAIRS, JOINT_TITLE, STRONGER_COUNTS, STRONGER_ONE_DECIMAL, STRONGER_TABLES, STRONGER_TITLES, describeStronger, isJoint, isStrongerResult, partMark, strongerRow, strongerWords } from "./strongerReport";
import { STUDIES_TITLE, SURVEY_COUNTS, SURVEY_ONE_DECIMAL, SURVEY_TABLES, SURVEY_TITLES, describeSurvey, isStudies, isSurveyResult, surveyRow, surveyWords } from "./surveyReport";
import { PLS_MORE_NOTES, PLS_MORE_TABLES, PLS_MORE_WORDS, describePlsMore } from "./plsMoreReport";
import { PLS_DETAIL_COUNTS, PLS_DETAIL_ONE_DECIMAL, PLS_DETAIL_TABLES, PLS_DETAIL_WORDS, describePlsDetail, plsDetailFormat, plsDetailHeading } from "./plsDetailReport";
import { ROUTE_ROWS, ROUTE_TABLES, describeRoutes, isModeratedMediation } from "./moderatedMediation";
import { MODERATED_NOTES, MODERATED_TABLES, MODERATED_WORDS, describeModerated, productName } from "./plsModeratedReport";
import { PREDICT_NOTES, describePredict } from "./plsPredictReport";
import { PRINTOUT_TABLES, describePrintout, isPrintedPair } from "./plsPrintout";
import { SEM_PRINTOUT_TABLES, describeSemPrintout } from "./semPrintout";
import { KEPT, byFormula, keepsEveryone, peopleKept, whoCounts } from "./everyoneCounts";
import { answersAsNumbers, isOrdered, orderedFit, tooFewAnswers } from "./orderedAnswers";
import { apartLimit, apartName } from "./apartReport";
import { rowNotes } from "./studyDesign";
import { MODEL_DOUBTS, doubtAbout, doubtNotes, modelChecks } from "./modelChecks";
import { analysisName } from "../i18n/dataAnalysis";
import { UNSURE, aboutLostSamples, isUnsure, leftOutSamples } from "./lostSamples";
import { sayMended } from "../i18n/mends";
import { getLook } from "../look";
import { tableFigures } from "./tableFigures";
import { explainedIn, guideKey, marksOf, ownMarks, placeOf, sameSide } from "./reportParts";

import { BIAS_PAIRS, BIAS_TABLES, BIAS_TITLE, BIAS_WORDS, biasHeading, describeBias } from "./biasReport";
import { FAIR_TABLES, FAIR_TITLE, FAIR_WORDS, describeFair, fairLabel } from "./fairReport";
import { SEM_GROUP_TABLES, comparesGroups, describeSemGroups, semGroupLabel, semGroupTitle } from "./semGroupsReport";
import { FURTHER_COUNTS, FURTHER_NOTES, FURTHER_ONE_DECIMAL, FURTHER_PROBABILITIES, FURTHER_TABLES, FURTHER_TITLES, FURTHER_WORDS, PERSON_TABLES, isOfPeople, describeFurther, furtherAbout, furtherFormat, furtherLabel } from "./furtherReport";

type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

/** Guidance limits agreed by the statistics council; conventions, not laws. */
const LOW_ALPHA = 0.7;
const HIGH_ALPHA = 0.95;
const MANY_EXCLUDED = 0.05;
/** A share of the average miss too small to call the model closer. */
const HARDLY_CLOSER = 0.01;
/** Hair et al. (2022), Henseler et al. (2015). */
const LOW_AVE = 0.5;
const HIGH_HTMT = 0.9;

const TITLES: Record<string, Pair> = {
  ...TEST_TITLES,
  ...FURTHER_TITLES,
  ...SIX_TITLES,
  ...CLASSIC_TITLES,
  ...RATER_TITLES,
  ...MORE_TITLES,
  ...LATER_TITLES,
  ...SURVEY_TITLES,
  ...STRONGER_TITLES,
  cause_map: ["Cause map", "خريطة الأسباب"],
  descriptives: ["Means and percentages", "المتوسطات والنسب"],
  compare_groups: ["Comparison between groups", "المقارنة بين المجموعات"],
  correlation: ["Relationship between columns", "العلاقة بين الأعمدة"],
  regression: ["Linear regression", "الانحدار الخطي"],
  reliability: ["Questionnaire reliability", "ثبات الاستبيان"],
  item_table: ["Items of the axes", "فقرات المحاور"],
  mediation: ["Mediation", "الوساطة"],
  moderation: ["Moderation", "المتغير المعدِّل"],
  sem: SEM_TITLE,
  fairness: FAIR_TITLE,
  method_bias: BIAS_TITLE,
  pls: ["Model of axes (PLS-SEM)", "نموذج المحاور (PLS-SEM)"],
  theories: ["Two theories", "مواجهة نظريتين"],
  ask: ["Question about the result", "سؤال عن النتيجة"],
  prediction: ["Prediction for new people", "التوقع لأشخاص جدد"],
  shake: SHAKE_TITLE,
};

/** SPSS's own table names, so that a result can be compared with a book or another thesis. */
const TABLES: Record<string, Pair> = {
  ...TEST_TABLES,
  ...SIX_TABLES,
  ...CLASSIC_TABLES,
  ...RATER_TABLES,
  ...MORE_TABLES,
  ...LATER_TABLES,
  ...SURVEY_TABLES,
  ...STRONGER_TABLES,
  ...DETAILS_TABLES,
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
  factor_shares: ["Each factor as a whole", "كل عامل ككل"],
  robust_test: ["Test of the whole model, robust (HC3)", "اختبار النموذج كله بأخطاء متينة (HC3)"],
  cases: ["Case Processing Summary", "ملخص الحالات"],
  reliability: ["Reliability Statistics", "معامل الثبات"],
  item_stats: ["Item Statistics", "إحصاءات الفقرات"],
  item_total: ["Item-Total Statistics", "علاقة كل فقرة بالمجموع"],
  items: ["Items", "الفقرات"],
  item_counts: ["Answers to each item", "إجابات كل فقرة"],
  item_scores: ["Mean and rank of each item", "متوسط كل فقرة وترتيبها"],
  axis_scores: ["Axes as a whole", "المحاور ككل"],
  model_fit: ["The equations of the model", "معادلات النموذج"],
  effects: ["Total and direct relationship (total and direct effects)", "العلاقة الكلية والمباشرة (الأثر الكلي والمباشر)"],
  indirect: ["Indirect relationships (indirect effects)", "العلاقات غير المباشرة (الأثر غير المباشر)"],
  interaction: ["Does the relationship change? (interaction)", "هل تتغير العلاقة؟ (التفاعل)"],
  conditional: ["The relationship at different values (conditional effects)", "العلاقة عند قيم مختلفة (الأثر المشروط)"],
  lines: ["The points of the drawing", "نقاط الرسم"],
  prediction: ["How close the guesses are (cross-validation)", "مدى قرب التوقع من الحقيقة (التحقق المتقاطع)"],
  prediction_range: ["The range for one new person", "المدى المتوقع لشخص جديد واحد"],
  prediction_groups: ["Guess and real value, from the lowest guesses to the highest", "التوقع والحقيقة، من أقل توقع إلى أعلاه"],
  ...SEM_TABLES,
  ...FAIR_TABLES,
  ...SEM_GROUP_TABLES,
  ...BIAS_TABLES,
  pls_quality: ["Reliability and convergent validity", "الثبات والصدق التقاربي"],
  pls_loadings: ["Items (outer loadings)", "الفقرات (التشبعات)"],
  pls_weights: ["Items that make up the axis (outer weights)", "الفقرات المكوِّنة للمحور (الأوزان)"],
  fornell_larcker: ["Discriminant validity: Fornell-Larcker", "الصدق التمايزي: معيار فورنل-لاركر"],
  fornell_larcker_parts: ["Discriminant validity of the inner axes: Fornell-Larcker", "الصدق التمايزي للمحاور الداخلية: معيار فورنل-لاركر"],
  htmt: ["Discriminant validity: HTMT", "الصدق التمايزي: مؤشر HTMT"],
  htmt2: ["Discriminant validity: HTMT2", "الصدق التمايزي: مؤشر HTMT2"],
  cross_loadings: ["Cross-loadings", "التشبعات المتقاطعة"],
  pls_r2: ["What the model explains", "ما يفسره النموذج"],
  pls_paths: ["Direct relationships (path coefficients)", "العلاقات المباشرة (معاملات المسار)"],
  pls_indirect: ["Indirect relationships by route (specific indirect effects)", "العلاقات غير المباشرة لكل مسار"],
  pls_total_indirect: ["All indirect routes together (total indirect effects)", "مجموع العلاقات غير المباشرة"],
  pls_total: ["Direct and indirect together (total effects)", "العلاقة الكلية: المباشرة وغير المباشرة معًا"],
  ...PLS_MORE_TABLES,
  ...PLS_DETAIL_TABLES,
  ...MODERATED_TABLES,
  ...ROUTE_TABLES,
  ...SHAKE_TABLES,
  ...FURTHER_TABLES,
  theory_support: ["How well each explanation fits", "مدى ملاءمة كل تفسير للبيانات"],
  theory_ratio: ["One theory against the other (Bayes factor)", "كل نظرية مقابل الأخرى (معامل بايز)"],
  theory_factors: ["Strength of the factors", "قوة العوامل"],
  theory_prior: ["Does the answer hold with other starting points?", "هل تثبت الإجابة مع نقاط بداية أخرى؟"],
  answer: ["The difference", "الفرق"],
  expected: ["The expected average", "المتوسط المتوقع"],
  regions: ["Where the relationship is clear (Johnson-Neyman)", "أين تكون العلاقة واضحة (جونسون-نيمان)"],
  map_effect: ["The answer, with and without holding columns constant", "الإجابة مع تثبيت الأعمدة ودونه"],
  overturn: ["How strong a missing cause must be", "كم يجب أن يكون السبب الناقص قويًا"],
  hidden_cause: ["What is left if a cause as strong as a column you held is missing", "ما يتبقى لو نقص سبب بقوة عمود ثبّتّه"],
  hidden_limit: ["How many times as strong as each column it must be", "كم مرة يجب أن يكون أقوى من كل عمود"],
  map_checks: ["Does the data agree with the map?", "هل تتفق البيانات مع الخريطة؟"],
};

/** Names of the bands that cut a scale into 3 to 7 equal parts: (highest - lowest) / parts wide. A descriptive convention. */
const LEVELS: Record<number, Pair[]> = {
  3: [["low", "منخفض"], ["medium", "متوسط"], ["high", "مرتفع"]],
  4: [["very low", "منخفض جدًا"], ["low", "منخفض"], ["high", "مرتفع"], ["very high", "مرتفع جدًا"]],
  5: [["very low", "منخفض جدًا"], ["low", "منخفض"], ["medium", "متوسط"], ["high", "مرتفع"], ["very high", "مرتفع جدًا"]],
  6: [["very low", "منخفض جدًا"], ["low", "منخفض"], ["somewhat low", "منخفض إلى حد ما"], ["somewhat high", "مرتفع إلى حد ما"], ["high", "مرتفع"], ["very high", "مرتفع جدًا"]],
  7: [["very low", "منخفض جدًا"], ["low", "منخفض"], ["somewhat low", "منخفض إلى حد ما"], ["medium", "متوسط"], ["somewhat high", "مرتفع إلى حد ما"], ["high", "مرتفع"], ["very high", "مرتفع جدًا"]],
};
/** In place of the relationships of a model that came to an impossible solution. */
const NO_FINDING = [
  "Nothing is said here about the relationships, because the model came to an impossible solution: neither the large numbers in the tables nor the small ones are evidence.",
  "لا يُقال هنا شيء عن العلاقات، لأن النموذج انتهى إلى حل مستحيل: فلا الأرقام الكبيرة في الجداول دليل ولا الصغيرة.",
] as const;

/** Where each level of agreement ends, one line for each scale of answers. */
export function levelLimits(result: DataAnalysisResult, locale: Locale): string[] {
  const at = locale === "ar" ? 1 : 0;
  return [...new Set(result.preparation.scores.map((s) => `${s.min},${s.max}`))].flatMap((range) => {
    const [min, max] = range.split(",").map(Number);
    const k = levelsOf(result, { min, max });
    if (!LEVELS[k] || (!result.details?.levels && !byScaleRules(result) && ![3, 5].includes(k))) return [];
    return [LEVELS[k].map((pair, i) => `${pair[at]} ${ltr(`≤ ${(min + ((i + 1) * (max - min)) / k).toFixed(2)}`, locale)}`).join(locale === "ar" ? "، " : ", ")];
  });
}
/** Our own tables: SPSS has no such names to show beside the Arabic ones. */
const OUR_TABLES = new Set([...Object.keys(SEM_GROUP_TABLES), ...Object.keys(PLS_DETAIL_TABLES), ...Object.keys(MODERATED_TABLES), ...OWN_DETAILS_TABLES, ...OWN_TEST_TABLES, ...Object.keys(SIX_TABLES), ...OWN_CLASSIC_TABLES, ...Object.keys(RATER_TABLES), ...Object.keys(MORE_TABLES), ...Object.keys(LATER_TABLES), ...Object.keys(SURVEY_TABLES), ...Object.keys(STRONGER_TABLES), ...Object.keys(PLS_MORE_TABLES), ...Object.keys(SHAKE_TABLES), ...Object.keys(SEM_TABLES), ...Object.keys(FAIR_TABLES), ...Object.keys(BIAS_TABLES), ...Object.keys(FURTHER_TABLES), "correlation_pairs", "answer", "expected", "robust_test", "factor_shares", "items", "item_counts", "item_scores", "axis_scores", "model_fit", "effects", "indirect", "interaction", "conditional", "lines", "regions", "prediction", "prediction_range", "prediction_groups",
  "pls_quality", "pls_loadings", "pls_weights", "fornell_larcker", "fornell_larcker_parts", "htmt", "htmt2", "cross_loadings", "pls_r2", "pls_paths", "pls_indirect", "pls_total_indirect", "pls_total", "theory_support", "theory_ratio", "theory_factors", "theory_prior",
  "map_effect", "overturn", "hidden_cause", "hidden_limit", "map_checks"]);

const WORDS: Record<string, Pair> = {
  ...TEST_WORDS,
  ...MODERATED_WORDS,
  ...SIX_WORDS,
  ...CLASSIC_WORDS,
  ...DETAILS_WORDS,
  ...SEM_WORDS,
  ...FAIR_WORDS,
  ...BIAS_WORDS,
  ...PLS_MORE_WORDS,
  ...PLS_DETAIL_WORDS,
  ...SHAKE_WORDS,
  ...FURTHER_WORDS,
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
  kendall: ["Kendall's tau-b", "ارتباط كندال (تاو-ب)"],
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
  r2_alone: ["Only this factor (sr²)", "نصيبه وحده (sr²)"],
  r_alone: ["r, simple", "الارتباط البسيط"],
  r_partial: ["r, partial", "الجزئي (Partial)"],
  r_part: ["r, part", "شبه الجزئي (Part)"],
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
  std_effect: ["Standardised", "القيمة المعيارية"],
  total_effect: ["Total", "الكلية"],
  direct_effect: ["Direct", "المباشرة"],
  total_indirect: ["All routes together", "كل المسارات معًا"],
  boot_se: ["SE", "الخطأ المعياري"],
  boot_low: ["95% CI, Lower", "فترة الثقة 95%: من"],
  boot_high: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
  r2_change: ["Added R²", "الزيادة في معامل التحديد"],
  w_value: ["At the value", "عند القيمة"],
  p16: ["Low", "منخفض"],
  p50: ["Middle", "متوسط"],
  p84: ["High", "مرتفع"],
  x_low: ["From: factor", "من: العامل"],
  y_low: ["From: result", "من: النتيجة"],
  x_high: ["To: factor", "إلى: العامل"],
  y_high: ["To: result", "إلى: النتيجة"],
  region1: ["Range 1", "المدى 1"],
  region2: ["Range 2", "المدى 2"],
  region3: ["Range 3", "المدى 3"],
  neither: ["Neither", "ولا واحدة"],
  chance: ["Chance %", "الفرصة %"],
  fit: ["Fit", "الملاءمة"],
  complexity: ["Complexity", "الاتساع"],
  bf_u: ["Support, against no theory", "التأييد مقارنة بعدم وجود نظرية"],
  ratio: ["Ratio", "النسبة"],
  fraction1: ["Usual", "المعتادة"],
  fraction2: ["Twice", "الضعف"],
  fraction3: ["Three times", "ثلاثة أضعاف"],
  from: ["From", "من"],
  to: ["To", "إلى"],
  same_people: ["The people it learned from", "الأشخاص الذين تعلم منهم"],
  new_people: ["New people, one hidden at a time", "أشخاص جدد، بإخفاء شخص في كل مرة"],
  new_tenths: ["New people, a tenth hidden at a time", "أشخاص جدد، بإخفاء عُشر الأشخاص في كل مرة"],
  average_only: ["Guessing the average for everyone", "توقع المتوسط لكل الناس"],
  mae: ["Average miss (MAE)", "متوسط الخطأ (MAE)"],
  rmse: ["RMSE", "جذر متوسط مربع الخطأ (RMSE)"],
  one_person: ["One new person", "شخص جديد واحد"],
  half_width: ["95% range: guess ±", "المدى 95%: التوقع ±"],
  inside: ["Real value inside the range, %", "الحقيقة داخل المدى %"],
  predicted: ["Average guess", "متوسط التوقع"],
  actual: ["Average real value", "متوسط الحقيقة"],
  low80: ["Middle 80% of people: from", "أوسط 80% من الأشخاص: من"],
  high80: ["Middle 80% of people: to", "أوسط 80% من الأشخاص: إلى"],
  difference: ["Difference", "الفرق"],
  expected: ["Expected average", "المتوسط المتوقع"],
  direction: ["Relationship", "العلاقة"],
  alone: ["Holding nothing constant", "دون تثبيت شيء"],
  held: ["As the map says", "كما تقول الخريطة"],
  partial_r2: ["Share of the result it accounts for %", "نصيبه من تباين النتيجة %"],
  to_unclear: ["Enough to make it unclear %", "يكفي لجعله غير واضح %"],
  to_gone: ["Enough to remove it %", "يكفي لإلغائه %"],
  times: ["Times as strong", "القوة بالمرات"],
  r2_factor: ["Explains of the cause %", "يفسر من السبب %"],
  r2_result: ["Explains of the result %", "يفسر من النتيجة %"],
  times_unclear: ["Times needed to make it unclear", "المرات اللازمة لجعله غير واضح"],
  times_gone: ["Times needed to remove it", "المرات اللازمة لإلغائه"],
  rho_a: ["rho_A", "rho_A"],
  rho_c: ["Composite reliability (rho_C)", "الثبات المركب (rho_C)"],
  ave: ["AVE", "متوسط التباين المستخلص (AVE)"],
  loading: ["Loading", "التشبع"],
  weight_b: ["Weight", "الوزن"],
  htmt: ["HTMT", "HTMT"],
  htmt2: ["HTMT2", "HTMT2"],
  f2: ["f²", "حجم الأثر f²"],
  path_b: ["Path coefficient", "معامل المسار"],
  route_b: ["Value (standardised)", "القيمة (معيارية)"],
};

/** By the sign of the relationship; 0 stands for a relationship that is not clear. */
const DIRECTIONS: Record<string, Pair> = {
  "1": ["positive", "موجبة"],
  "-1": ["negative", "سالبة"],
  "0": ["not clear", "غير واضحة"],
};

const MOST_PEOPLE = 1_000_000;
const COUNTS = new Set(["n", ...PLS_DETAIL_COUNTS, "unknowns", "missing", "items", "parts", "df", "df1", "df2", "rank", "count", "times", "signs", "longest", "answers", "ways", "same_result", "other_result", "not_calculated", ...CLASSIC_COUNTS, ...RATER_COUNTS, ...MORE_COUNTS, ...LATER_COUNTS, ...SURVEY_COUNTS, ...STRONGER_COUNTS, ...FURTHER_COUNTS]);
const ONE_DECIMAL = new Set(["weight", ...PLS_DETAIL_ONE_DECIMAL, "performance", "inside", "partial_r2", "to_unclear", "to_gone", "r2_factor", "r2_result", "times_unclear", "times_gone", ...SURVEY_ONE_DECIMAL, ...STRONGER_ONE_DECIMAL, ...FURTHER_ONE_DECIMAL, ...WHO_MISSING_ONE_DECIMAL]);
const PROBABILITIES = new Set(["p", "cvm_p", "p_holm", "p_exact", "p_approx", "p_bonferroni", "same_p", "mean_p", "spread_p", "p_low", "p_high", "reported_p", "line_p", "total_p", ...DETAILS_PROBABILITIES, ...CLASSIC_PROBABILITIES, ...MORE_PROBABILITIES, ...FURTHER_PROBABILITIES]);

/** What a test comes to. Two groups that are equally spread give 2.3e-29 in place of 0. */
const TEST_STATISTICS = new Set(["t", "z", "f", "h", "q", "chi2", "chi2_df", "chi_square", "wald", "statistic", "f_change", "f_welch", "f_median", "m", "mi"]);
/** Below this, such a number is only what the arithmetic leaves over. */
const LEFT_OVER = 1e-12;

/** Answers themselves, not averages of them. A column of whole ones is written without ".000". */
const ANSWERS = new Set(["min", "q1", "median", "q3", "max"]);

/** Plain text fragment that keeps "-0.5" and "< .001" readable inside Arabic. */
const ltr = (s: string, locale: Locale) => (locale === "ar" ? `\u200e${s}\u200e` : s);

/** Three digits, also where the thesis writes other numbers with two. */
export function formatP(p: number): string {
  // Never round a value above .05 down to .050 or up to 1.000.
  const text = p < 0.001 ? "< 0.001" : p > 0.999 ? "> 0.999" : p.toFixed(3);
  // With stars, .010 beside two of them would look wrong.
  const hides = (text === "0.050" && p !== 0.05) || (text === "0.010" && p < 0.01 && getLook().stars);
  const shown = hides ? p.toFixed(4) : text;
  return getLook().zero ? shown : shown.replace("0.", ".");
}

/** How the reports of models and theories begin a sentence about a result that does not hold yet. */
const NOT_YET =
  /^(Do not rely on this|The model does not fit well enough|Whether the model fits stays open|This answer is not steady|A group has fewer than 10 people, so|لا تعتمد على هذه النتيجة|النموذج لا يطابق البيانات بقدر كافٍ|لا يمكن الحكم على مطابقة النموذج|هذه الإجابة غير ثابتة|توجد مجموعة فيها أقل من 10 أشخاص، ف|The measurement model alone, the same axes|نموذج القياس وحده، أي نفس المحاور)/;
const STARS: Pair = ["* p < .05, ** p < .01. The value itself is written beside the star.", "\u200e* p < .05\u200e، \u200e** p < .01\u200e. والقيمة نفسها مكتوبة بجانب النجمة."];
/** Probabilities that are not the p-value of one test, and never get a star. */
const NO_STARS = new Set(["cvm_p", "same_p", "mean_p", "spread_p", "p_low", "p_high", "p_lowest", "p_highest", "reported_p"]);
/** The stars of a p-value in a table, for a thesis that wants them. */
const starsOf = (key: string, p: number | null) => (!getLook().stars || p === null || p >= 0.05 || !PROBABILITIES.has(key) || NO_STARS.has(key) ? "" : p < 0.01 ? "**" : "*");

/** The notes with what the stars mean before the last one, where a table has stars, and without it where none has. */
export function starsExplained(notes: string[], tables: { rows: string[][] }[], locale: Locale): string[] {
  const legend = STARS[locale === "ar" ? 1 : 0];
  const others = notes.filter((n) => n !== legend);
  return tables.some((t) => t.rows.some((row) => row.slice(1).some((cell) => /[\d\u200e]\*{1,2}$/.test(cell)))) ? [...others.slice(0, -1), legend, ...others.slice(-1)] : others;
}

/** Rounds halves away from zero: 3.4125 is stored as 3.41249999..., and `toFixed` alone would print 3.412. */
export function fixed(value: number, digits: number): string {
  const text = String(Number(Math.abs(value).toPrecision(12)));
  if (text.includes("e")) return value.toFixed(digits);
  const rounded = Number(`${Math.round(Number(`${text}e${digits}`))}e-${digits}`).toFixed(digits);
  return value < 0 ? `-${rounded}` : rounded;
}

/** `guide`: the name under which the usual guides know this number, where it is written under another one. */
export function formatNumber(key: string, value: number | null, guide = key, digits: 2 | 3 = getLook().digits): string {
  if (value === null) return "";
  // "count|V4=5": how many gave this answer.
  key = key.split("|")[0];
  if (PROBABILITIES.has(key)) return formatP(value);
  if (key === "time") return String(Number(value.toPrecision(12)));
  // A path of almost nothing would need more people than there are.
  if (value > MOST_PEOPLE && PLS_DETAIL_COUNTS.includes(key)) return `> ${MOST_PEOPLE.toLocaleString("en-US")}`;
  if (COUNTS.has(key) && Number.isInteger(value)) return String(value);
  if (key.endsWith("percent") || ONE_DECIMAL.has(key)) return fixed(value, 1);
  if (key === "chance" || key === "theory1" || key === "theory2" || key === "neither") return formatChance(value);
  if (key === "first" || key === "second" || key === "bf_u") return formatRatio(value);
  const size = Math.abs(value);
  if (size < LEFT_OVER && TEST_STATISTICS.has(key)) return fixed(0, 3);
  // The bias of the samples, and what stands beside it, is read as "none at three decimals".
  if (size > 0 && size < 0.001 && key !== "bias") return Number(value.toPrecision(2)).toLocaleString("en-US", { maximumSignificantDigits: 2, useGrouping: false });
  // Two digits never hide that a value is not zero, nor on which side of its usual guide it lies.
  const two = size >= 100 || (digits === 2 && size >= 0.005 && key !== "bias" && sameSide(guide, Number(fixed(size, 3)), Number(fixed(size, 2))));
  const text = fixed(value, two ? 2 : 3);
  return Number(text) === 0 ? text.replace("-", "") : text;
}

/** People and measurements by their own names instead of "first" and "second". */
function pairWords(result: DataAnalysisResult, locale: Locale): Record<string, string> {
  const { analysis, model } = result;
  if (analysis === "find_factors" || analysis === "checkup") return classicWords(result, locale);
  if (analysis === "raters" || analysis === "outcomes") return raterWords(result, locale);
  if (isMoreResult(result)) return moreWords(result, locale);
  if (isLaterResult(result)) return laterWords(result, locale);
  if (isSurveyResult(result)) return surveyWords(result, locale);
  if (isStrongerResult(result)) return strongerWords(result, locale);
  if (analysis !== "agreement" || !model?.moderator) return {};
  const [a, b] = [model.focal, model.moderator];
  const all: Record<string, Pair> = {
    first: [a, a],
    second: [b, b],
    first_alone: [`${a}, with ${b} held constant`, `${a}، مع تثبيت ${b}`],
    second_alone: [`${b}, with ${a} held constant`, `${b}، مع تثبيت ${a}`],
    first_minus_second: [`${a} minus ${b}`, `${a} ناقص ${b}`],
    first_sq: [`${a}, squared`, `مربع ${a}`],
    product: [`${a} × ${b}`, `${a} × ${b}`],
    second_sq: [`${b}, squared`, `مربع ${b}`],
    first_higher: [`${a} is higher`, `${a} أعلى`],
    second_higher: [`${b} is higher`, `${b} أعلى`],
  };
  return Object.fromEntries(Object.entries(all).map(([key, pair]) => [key, pair[locale === "ar" ? 1 : 0]]));
}

/** The name of a row, as the report of this result shows it. */
export const rowName = (result: DataAnalysisResult, l: ResultLabel, locale: Locale, table = "") =>
  (table === "pls_moderation" && l.names.length === 3 ? productName(l.names, locale) : moreRow(table, l, locale)) ?? laterRow(table, l, locale) ?? surveyRow(result, table, l, locale) ?? strongerRow(result, table, l, locale) ?? pairWords(result, locale)[l.key] ?? (l.names.length > 0 ? l.names.join(" - ") : (WORDS[l.key]?.[locale === "ar" ? 1 : 0] ?? l.key));

/** Every sentence of an Arabic report, with each number beside the word that it belongs to. */
function inReadingOrder(report: AnalysisReport): AnalysisReport {
  if (report.locale !== "ar") return report;
  const lines = (texts: string[]) => texts.map(numbersFollow);
  const drawn = (figures: ReportFigure[]) => figures.map((f) => ("caption" in f && typeof f.caption === "string" ? { ...f, caption: numbersFollow(f.caption) } : f));
  return {
    ...report,
    paragraphs: lines(report.paragraphs),
    footnotes: lines(report.footnotes),
    // The footnotes that hold words of single cells are known by their text, and stay out of what an assistant gets.
    ...(report.ofCells && { ofCells: lines(report.ofCells) }),
    ...(report.cautions && { cautions: lines(report.cautions) }),
    ...(report.figures && { figures: drawn(report.figures) }),
    ...(report.more?.figures && { more: { ...report.more, figures: drawn(report.more.figures) } }),
  };
}

/** `all`: also everything that only the page for a browser shows, which can be a row for each person. */
export function buildReport(given: DataAnalysisResult, locale: Locale, all = false, digits: 2 | 3 | null = null): AnalysisReport {
  if (given.joined) return inReadingOrder(joinedReport(given.joined, locale, buildReport));
  const report = inReadingOrder(sayLevelIn(reportOf(withoutEmptyIntervals(given), locale, all, digits), given));
  const percent = intervalPercent(given);
  if (percent === 95) return report;
  // A drawing is explained later, in words that do not know the result.
  const levelled = (figures: ReportFigure[]) => figures.map((f) => (f.type === "forest" ? { ...f, percent } : f));
  return {
    ...report,
    ...(report.figures && { figures: levelled(report.figures) }),
    ...(report.more?.figures && { more: { ...report.more, figures: levelled(report.more.figures) } }),
  };
}

function reportOf(given: DataAnalysisResult, locale: Locale, all: boolean, digits: 2 | 3 | null): AnalysisReport {
  /** Numbers typed from a published study, not calculated from a file. */
  const typed = given.analysis === "published";
  // Groups of a published study read like groups of a file.
  const result: DataAnalysisResult = typed && given.tables.some((t) => t.id === "group_stats") ? { ...given, analysis: "compare_groups" } : given;
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const theories = result.analysis === "theories" ? theoryNames(result, locale) : null;
  const versus = (a: string, b: string) => (locale === "ar" ? `${a} مقابل ${b}` : `${a} against ${b}`);
  const theoryWords: Record<string, string> = theories
    ? { theory1: theories[0], theory2: theories[1], first: versus(...theories), second: versus(theories[1], theories[0]) }
    : pairWords(result, locale);
  const scale = scaleOf(result);
  const label = (l: ResultLabel) =>
    (l.key === "scale" ? scale?.name : undefined) ??
    theoryWords[l.key] ?? (l.names.length > 0 ? l.names.join(" - ") : WORDS[l.key] ? L(WORDS[l.key]) : l.key);
  /** The answer range of a score, by the name of its column. */
  const scoreOf = (name: string) => result.preparation.scores.find((s) => s.name === name);
  const levelText = (name: string, level: number | null) => {
    const score = scoreOf(name);
    const pair = score && level !== null ? LEVELS[levelsOf(result, score)]?.[level - 1] : undefined;
    return pair ? L(pair) : "";
  };
  const heading = (t: { id: string }, l: ResultLabel) => {
    const fair = fairLabel(t.id, l, "column") ?? semGroupLabel(t.id, l, "column");
    if (fair) return L(fair);
    const bias = biasHeading(t.id, l.key);
    if (bias) return L(bias);
    const own = furtherLabel(result, t.id, l, "column", locale);
    if (own) return own;
    const detailWord = plsDetailHeading(t.id, l.key);
    if (detailWord) return L(detailWord);
    if (t.id.startsWith("pls_") && l.key === "b") return L(t.id === "pls_paths" ? WORDS.path_b : WORDS.route_b);
    const detailsWord = detailsHeading(t.id, l.key);
    if (detailsWord) return L(detailsWord);
    if (result.method === "kendall" && t.id === "correlation_pairs" && l.key === "r") return L(["Kendall's tau-b (τb)", "معامل كندال (τb)"]);
    if (result.method === "spearman" && t.id === "correlation_pairs" && l.key === "r") return L(["Spearman's rho (ρ)", "معامل سبيرمان (ρ)"]);
    const semWord = semHeading(t.id, l.key);
    if (semWord) return L(semWord);
    const [kind, rest] = l.key.split("|");
    if (!rest) return label(l);
    if (t.id === "outcome_groups") return `${label(l)}: ${L(WORDS[kind])}`;
    return kind === "percent" ? `${label(l)} %` : `${label(l)} (${L(WORDS.count)})`;
  };
  // The marks keep the arrow and its order right when the names are in the other language.
  const arrow = locale === "ar" ? " \u200f←\u200f " : " \u200e→\u200e ";
  /** Rows of some tables join several columns: a route goes from one to the next, an interaction multiplies them. */
  const rowLabel = (t: { id: string }, l: ResultLabel) => {
    const fair = fairLabel(t.id, l, "row") ?? semGroupLabel(t.id, l, "row");
    if (fair) return L(fair);
    const own = classicRow(t.id, l, locale) ?? raterRow(t.id, l, locale) ?? moreRow(t.id, l, locale) ?? laterRow(t.id, l, locale) ?? surveyRow(result, t.id, l, locale) ?? strongerRow(result, t.id, l, locale) ?? furtherLabel(result, t.id, l, "row", locale);
    if (own) return own;
    if (l.names.length === 3 && (t.id.startsWith("pls_moderation") || t.id === "interaction")) return productName(l.names, locale);
    if (l.names.length > 1 && isPrintedPair(t.id)) return l.names.join(" ↔ ");
    if (l.names.length > 1 && (t.id === "indirect" || ROUTE_ROWS.includes(t.id) || t.id.startsWith("pls_") || SEM_ARROWS.has(t.id) || JOINT_ARROWS.includes(t.id))) return (locale === "ar" ? "\u200f" : "\u200e") + l.names.join(arrow);
    if (l.names.length > 1 && (SEM_PAIRS.has(t.id) || JOINT_PAIRS.includes(t.id) || BIAS_PAIRS.includes(t.id))) return l.names.join(" ↔ ");
    if (l.names.length > 1 && (t.id === "coefficients" || t.id === "interaction")) return l.names.join(" × ");
    if (t.id === "route_contrasts") {
      const [a, b] = (routesOf(l.key) ?? []).map(route);
      return locale === "ar" ? `(${a}) ناقص (${b})` : `(${a}) minus (${b})`;
    }
    if (t.id === "prediction_groups") return `${L(["Group", "مجموعة"])} ${l.key.replace("group", "")}`;
    if (t.id === "map_checks") {
      const [a, b, ...given] = l.names;
      const held = given.join(locale === "ar" ? "، " : ", ");
      return `${a} - ${b}${held && (locale === "ar" ? ` (بعد تثبيت ${held})` : ` (holding ${held})`)}`;
    }
    return label(l);
  };
  const find = (id: string) => result.tables.find((t) => t.id === id);
  /** An indirect route by its place in the table of the routes. */
  const route = (place: number): string => {
    const row = find("indirect")?.rows[place];
    return row ? rowLabel({ id: "indirect" }, row.label) : String(place + 1);
  };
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
  const quoted = (names: string[]) => names.map((n) => (locale === "ar" ? `«${n}»` : `“${n}”`));
  /** A doubt about two columns beside each other, neither of which is the result. */
  const ofPair = (code: string) => code === "uneven_pair" || (result.analysis === "correlation" && code.startsWith("one_person_"));
  /** Older versions warned of a very late time too, although only the order of the times counts. */
  const ofOrder = (n: DataAnalysisResult["notes"][number]) => result.analysis === "waiting" && n.code === "far_value" && n.detail.names[0] === result.outcome;
  const noteNames = (code: string) =>
    result.notes.filter((n) => n.code === code && !ofOrder(n)).map((n) => (MODEL_DOUBTS.includes(code) && !ofPair(code) && (!["curve_or_interaction", "end_of_scale"].includes(code) || n.detail.names.length > 2) ? doubtAbout(n.detail, ["mediation", "pls"].includes(result.analysis) ? arrow : null) : code === "few_places_behind" ? (furtherLabel(result, "nested_by_place", n.detail, "row", locale) ?? "") : code === "far_value" ? n.detail.names.join(": ") : code === "other_first_item" ? quoted(n.detail.names).join(locale === "ar" ? "، " : ", ") : ["part_of_whole", "same_answers", "held_shares", "twin_items", "bent_pair", "uneven_pair", "pair_left_out", "curve_or_interaction", "end_of_scale"].includes(code) || ofPair(code) ? quoted(n.detail.names).join(locale === "ar" ? " مع " : " with ") : n.detail.names[0]) || n.detail.key);
  const paragraphs: string[] = [];
  const outcome = result.outcome ?? "";

  /** The number belongs to the first half, so it stands inside it. */
  const notEnough = (enWhat: string, arWhat: string, p?: number) =>
    [
      `There is no sufficient evidence of ${enWhat}${p === undefined ? "" : ` (${pText(p)})`}. This does not prove that there is none.`,
      p === undefined ? `لا توجد أدلة كافية على وجود ${arWhat}. ${notProof(arWhat)}.` : `لا توجد أدلة كافية على وجود ${arWhat} (${pText(p)})، ${notProof(arWhat)}.`,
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
    // The commonest answer of each column of answers in words. A column with an average has its sentence already.
    const spread = result.tables.filter((x) => x.id === "frequencies" && !t?.rows.some((r) => r.label.key === x.subject?.key));
    const commonest = spread.flatMap<readonly [en: string, ar: string]>((x) => {
      const answers = x.rows.flatMap((r, i) => (r.label.names.length > 0 && at(x, i, "n") !== null ? [{ name: label(r.label), n: at(x, i, "n")!, share: at(x, i, "valid_percent") }] : []));
      const all = answers.reduce((sum, r) => sum + r.n, 0);
      const most = Math.max(0, ...answers.map((r) => r.n));
      const top = answers.filter((r) => r.n === most);
      if (answers.length < 2 || most < 2 || top.length > 2 || !x.subject) return [];
      const [column, share] = [label(x.subject), top[0].share === null ? "" : ltr(`${formatNumber("valid_percent", top[0].share)}%`, locale)];
      const [n, of] = [num("n", most), num("n", all)];
      return [
        top.length === 1
          ? [
              `The most frequent answer to “${column}” is “${top[0].name}” (${n} of ${of}${share && `, ${share}`}).`,
              `أكثر إجابة في «${column}» هي «${top[0].name}» (${n} من ${of}${share && `، أي ${share}`}).`,
            ]
          : [
              `The most frequent answers to “${column}” are “${top[0].name}” and “${top[1].name}” (${n} of ${of} each${share && `, ${share}`}).`,
              `أكثر إجابتين في «${column}» هما «${top[0].name}» و«${top[1].name}» (${n} من ${of} لكل منهما${share && `، أي ${share}`}).`,
            ],
      ];
    });
    commonest.slice(0, 5).forEach((pair) => say(...pair));
    if ((t?.rows.length ?? 0) > 5 || commonest.length > 5) say(...OTHERS);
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
        `متوسط ${scoreOf(name)?.total ? "" : "محور "}«${name}» هو ${m} من ${top}${share && `، ووزنه النسبي ${share}`}${level && `، ومستواه ${level}`}.`,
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

  const pairWriter = { say, num, pText, ltr: (s: string) => ltr(s, locale) };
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
        say(...notEnough("a difference between the two groups", "فرق بين المجموعتين", p));
      }
    } else if (p === null && find("games_howell")) {
      // Welch's test needs some spread in every group, and the pairs do not.
      const still = noteNames("group_without_spread").map((x) => L([`“${x}”`, `«${x}»`])).join(L([", ", "، "]));
      if (pairsOf(find("games_howell")).some((x) => x.clear)) {
        say(
          `The average of “${outcome}” is not the same in all groups. Everyone in ${still} has the same value, so this comes from the pairs and not from one test of all the groups.`,
          `متوسط «${outcome}» ليس متساويًا في كل المجموعات. وبما أن كل القيم في ${still} متساوية، فهذا الحكم من مقارنة الأزواج وليس من اختبار واحد لكل المجموعات.`,
        );
        describePairs(find("games_howell"), pairWriter);
      } else {
        say(
          `No pair of groups differs clearly in “${outcome}”. Everyone in ${still} has the same value, so there is no single test of all the groups. This does not prove that there is no difference.`,
          `لا يوجد زوج من المجموعات بينه فرق واضح في «${outcome}». وبما أن كل القيم في ${still} متساوية، فلا يوجد اختبار واحد لكل المجموعات. وهذا لا يثبت عدم وجود فرق.`,
        );
      }
    } else if (p !== null) {
      if (p < 0.05) {
        say(
          `The average of “${outcome}” is not the same in all groups (${pText(p)}).`,
          `متوسط «${outcome}» ليس متساويًا في كل المجموعات (${pText(p)}).`,
        );
        if (!describePairs(find("games_howell"), pairWriter)) say("No single pair of groups differs clearly on its own.", "لكن لا يوجد زوج بعينه بينه فرق واضح.");
      } else {
        say(...notEnough("a difference between the groups", "فرق بين المجموعات", p));
      }
    }
  }

  if (result.analysis === "correlation") {
    const t = find("correlation_pairs");
    const col = t?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
    const kendall = result.method === "kendall";
    const symbol = kendall ? "τb" : result.method === "spearman" ? "ρ" : "r";
    const strong = t?.rows.map((row, i) => ({ row, r: at(t, i, "r") ?? 0, p: at(t, i, col) ?? 1 })) ?? [];
    const found = strong.filter((x) => x.p < 0.05);
    found.slice(0, 8).forEach(({ row, r, p }) => {
      const [a, b] = row.label.names;
      const small = isVeryWeak(r, result.method);
      say(
        `“${a}” and “${b}” ${r > 0 ? "tend to go up together" : "tend to move in opposite directions"} (${symbol} = ${num("r", r)}, ${pText(p)}).${small ? " The relationship is very weak." : ""}`,
        `«${a}» و«${b}» ${r > 0 ? "يميلان إلى الزيادة معًا" : "يميل أحدهما إلى الزيادة كلما نقص الآخر"} (${ltr(`${symbol} = ${formatNumber("r", r)}`, locale)}، ${pText(p)}).${small ? " لكن العلاقة ضعيفة جدًا." : ""}`,
      );
    });
    if (found.length > 8) say(...OTHERS);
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
    const p = at(find(result.robust ? "robust_test" : "anova"), 0, "p");
    if (r2 !== null && p !== null) {
      const share = ltr(`${(100 * r2).toFixed(1)}%`, locale);
      const t = find("coefficients");
      const factors = [...new Map(t?.rows.flatMap(({ label: l }) => (l.key === "constant" ? [] : [[columnOf(l.key), result.factors?.find((f) => f.key === columnOf(l.key))?.name ?? l.names[0] ?? l.key] as const])) ?? []).values()];
      const alone = factors.length === 1 ? factors[0] : null;
      if (p < 0.05) {
        say(
          `${alone ? `“${alone}” accounts` : "Together, these factors account"} for ${share} of the differences in “${outcome}” (${pText(p)}).`,
          `${alone ? `يفسر «${alone}»` : "تفسر هذه العوامل معًا"} ${share} من التباين في «${outcome}» (${pText(p)}).`,
        );
        if (t) describeFactors(result, t, t.rows.flatMap((r, i) => (r.label.key === "constant" ? [] : [{ label: r.label, i }])), find("factor_shares"), { say, quote: (s) => (locale === "ar" ? `«${s}»` : `“${s}”`), num, pText, ltr: (s) => ltr(s, locale), ar: locale === "ar" });
        say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
      } else {
        say(...(alone ? notEnough(`a relationship between “${alone}” and “${outcome}”`, `علاقة بين «${alone}» و«${outcome}»`, p) : notEnough(`a relationship between these factors and “${outcome}”`, `علاقة بين هذه العوامل و«${outcome}»`, p)));
      }
    }
  }

  if (result.analysis === "reliability") {
    const alpha = at(find("reliability"), 0, "alpha");
    if (alpha !== null) {
      const a = num("alpha", alpha);
      const [forIt, ofIt] = forScale(scale);
      if (result.notes.some((n) => n.code === "reversed_item")) {
        say(
          `Alpha${forIt} is ${a}, but some items go against the rest, so this number says little until they are turned round.`,
          `معامل ألفا${ofIt} هو ${a}، لكن بعض الفقرات تسير عكس الباقي، فهذا الرقم لا يدل على شيء يُذكر حتى تُعكس درجاتها.`,
        );
      } else if (alpha < 0) {
        say(
          `Alpha${forIt} is ${a}. A value below zero means that these items do not measure one thing together.`,
          `معامل ألفا${ofIt} هو ${a}. والقيمة الأقل من صفر تعني أن هذه الفقرات لا تقيس شيئًا واحدًا معًا.`,
        );
      } else if (alpha > HIGH_ALPHA) {
        say(`Alpha${forIt} is ${a}, which is very high. Some items may repeat each other.`, `معامل ألفا${ofIt} هو ${a}، وهي قيمة مرتفعة جدًا. قد تكون بعض الفقرات مكررة المعنى.`);
      } else if (alpha >= LOW_ALPHA) {
        say(`Alpha${forIt} is ${a}, above the usual guideline of 0.70.`, `معامل ألفا${ofIt} هو ${a}، وهو أعلى من الحد الإرشادي المعتاد ${ltr("0.70", locale)}.`);
      } else {
        say(
          `Alpha${forIt} is ${a}, below the usual guideline of 0.70. Axes with few items usually score lower.`,
          `معامل ألفا${ofIt} هو ${a}، وهو أقل من الحد الإرشادي المعتاد ${ltr("0.70", locale)}. المحاور قليلة الفقرات تكون قيمتها أقل في العادة.`,
        );
      }
      if (result.rowsUsed < 30) say("With fewer than 30 people, this value is not stable.", "عدد الأشخاص أقل من 30، لذلك هذه القيمة غير مستقرة.");
    }
  }

  const figures: ReportFigure[] = [];
  const model = result.model;

  const routesReport = describeRoutes(result, { locale, label, num, pText, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...routesReport.paragraphs);
  figures.push(...routesReport.figures);
  if (result.analysis === "mediation" && model && !isModeratedMediation(result)) {
    const t = find("indirect");
    // With many routes, one sentence for all the unclear ones: the table has each of them.
    const unclear = t?.rows.filter((row, i) => row.label.names.length > 0 && (at(t, i, "boot_low") ?? 0) <= 0 && (at(t, i, "boot_high") ?? 0) >= 0).length ?? 0;
    if (unclear > 2) {
      const [e, r] = notEnough(`an indirect relationship through ${unclear} of the ${(t?.rows.length ?? 1) - 1} routes`, `علاقة غير مباشرة في ${unclear} من أصل ${(t?.rows.length ?? 1) - 1} مسارات`);
      say(`${e} Their intervals include zero.`, `${r} فترات الثقة لها تشمل الصفر.`);
    }
    t?.rows.forEach((row, i) => {
      const [b, low, high] = ["b", "boot_low", "boot_high"].map((c) => at(t, i, c));
      if (b === null || low === null || high === null) return;
      if (unclear > 2 && row.label.names.length > 0 && low <= 0 && high >= 0) return;
      const range = ltr(`[${formatNumber("b", low)}, ${formatNumber("b", high)}]`, locale);
      const clear = low > 0 || high < 0;
      const through = row.label.names.slice(1, -1).map((n) => (locale === "ar" ? `«${n}»` : `“${n}”`));
      const route = through.join(locale === "ar" ? " ثم " : " and then ");
      if (through.length === 0) {
        say(
          `All routes together: ${num("b", b)}, 95% interval ${range}, which ${clear ? "does not include zero" : "includes zero"}.`,
          `كل المسارات معًا: ${num("b", b)}، وفترة الثقة 95% ${range} ${clear ? "لا تشمل الصفر" : "تشمل الصفر"}.`,
        );
      } else if (clear) {
        say(
          `“${model.focal}” is related to “${outcome}” through ${route}. The indirect relationship is ${num("b", b)}, and its 95% interval ${range} does not include zero.`,
          `يرتبط «${model.focal}» بـ«${outcome}» من خلال ${route}. العلاقة غير المباشرة ${num("b", b)}، وفترة الثقة 95% ${range} لا تشمل الصفر.`,
        );
      } else {
        const [e, r] = notEnough(`an indirect relationship through ${route}`, `علاقة غير مباشرة من خلال ${route}`);
        say(`${e} The value is ${num("b", b)}, and its 95% interval ${range} includes zero.`, `${r} القيمة ${num("b", b)}، وفترة الثقة 95% ${range} تشمل الصفر.`);
      }
    });
    const effects = find("effects");
    const [b, p] = [at(effects, 1, "b"), at(effects, 1, "p")];
    // The sum of the routes when there are several, or the only one.
    const whole = t?.rows.findIndex((r) => r.label.names.length === 0) ?? -1;
    const [through, low, high] = ["b", "boot_low", "boot_high"].map((c) => at(t, whole >= 0 ? whole : 0, c));
    const indirect = low !== null && high !== null && (low > 0 || high < 0);
    if (b !== null && p !== null) {
      const opposite = indirect && Math.sign(through ?? 0) === -Math.sign(b);
      if (p < 0.05) {
        say(
          `Apart from ${model.mediators.length > 1 ? "these routes" : "this route"}, “${model.focal}” is ${opposite || !indirect ? "" : "also "}related to “${outcome}” directly${opposite ? ", in the opposite direction" : ""} (B = ${num("b", b)}, ${pText(p)}).`,
          `وبعيدًا عن ${model.mediators.length > 1 ? "هذه المسارات" : "هذا المسار"}، يرتبط «${model.focal}» بـ«${outcome}» مباشرة${opposite ? " في الاتجاه العكسي" : indirect ? " أيضًا" : ""} (${ltr(`B = ${formatNumber("b", b)}`, locale)}، ${pText(p)}).`,
        );
      } else {
        say(...notEnough("a direct relationship", "علاقة مباشرة", p));
      }
      const [total, pTotal] = [at(effects, 0, "b"), at(effects, 0, "p")];
      if (total !== null && pTotal !== null) {
        say(
          `The total relationship, the direct and the indirect together, is B = ${num("b", total)} (${pText(pTotal)}).${pTotal >= 0.05 && opposite ? " It is not clear, although its two parts have opposite signs and hide each other." : ""}`,
          `العلاقة الكلية، أي المباشرة وغير المباشرة معًا، هي ${ltr(`B = ${formatNumber("b", total)}`, locale)} (${pText(pTotal)}).${pTotal >= 0.05 && opposite ? " وهي غير واضحة لأن جزأيها في اتجاهين متعاكسين، فيُخفي كل منهما الآخر." : ""}`,
        );
      }
      if (indirect) {
        const direct = p < 0.05;
        say(
          direct
            ? opposite
              ? "The type of mediation is competitive (Zhao, Lynch and Chen, 2010): the direct and the indirect relationship are both clear, with opposite signs."
              : "The type of mediation is complementary (Zhao, Lynch and Chen, 2010), which is often called partial: the direct and the indirect relationship are both clear, with the same sign."
            : "The type of mediation is indirect-only (Zhao, Lynch and Chen, 2010), which is often called full: only the indirect relationship is clear. The direct one was not shown, which does not prove that it is zero.",
          direct
            ? opposite
              ? `نوع الوساطة تنافسية (${ltr("Zhao, Lynch and Chen, 2010", locale)}): العلاقة المباشرة وغير المباشرة واضحتان، لكن في اتجاهين متعاكسين.`
              : `نوع الوساطة تكاملية (${ltr("Zhao, Lynch and Chen, 2010", locale)})، وتسمى كثيرًا وساطة جزئية: العلاقة المباشرة وغير المباشرة واضحتان، وفي الاتجاه نفسه.`
            : `نوع الوساطة غير مباشرة فقط (${ltr("Zhao, Lynch and Chen, 2010", locale)})، وتسمى كثيرًا وساطة كلية: العلاقة غير المباشرة وحدها واضحة. والعلاقة المباشرة لم تظهر، وهذا لا يثبت أنها صفر.`,
        );
      }
    }
    say(
      "The order of the columns is your assumption. Answers collected at one time cannot show which came first or what causes what.",
      "ترتيب الأعمدة افتراض منك. والإجابات التي جُمعت في وقت واحد لا تبين أيها حدث أولًا، ولا أيها السبب.",
    );

    // The rows of an equation: the constant, the factor, then the mediators that take part, then the rest.
    const places = [model.focal, ...model.mediators, outcome];
    // One equation for each mediator in order, then the result. Two columns may share a name, so names cannot find them.
    const equations = result.tables.filter((t) => t.id === "coefficients");
    const paths = places.flatMap((_, to) => {
      const equation = to === 0 ? undefined : equations[to - 1];
      const parts = to === places.length - 1 ? to : model.serial ? to : 1;
      return equation
        ? Array.from({ length: parts }, (_, from) => ({ from, to, text: formatNumber("b", at(equation, from + 1, "b")), clear: (at(equation, from + 1, "p") ?? 1) < 0.05 }))
        : [];
    });
    figures.push({
      type: "paths",
      caption: L(["Numbers on the arrows are B values. A dashed arrow: not enough evidence of a relationship.", "الأرقام على الأسهم هي معاملات B. السهم المتقطع: لا توجد أدلة كافية على العلاقة."]),
      model: { focal: model.focal, mediators: model.mediators, outcome, serial: model.serial },
      paths,
    });
  }

  if (result.analysis === "moderation" && model?.moderator) {
    const w = model.moderator;
    const test = find("interaction");
    const conditional = find("conditional");
    const p = at(test, 0, "p");
    const change = at(test, 0, "r2_change");
    const grouped = conditional?.rows.some((r) => r.label.names.length > 0) ?? false;
    if (p !== null && change !== null) {
      if (p < 0.05) {
        const share = ltr(`${(100 * change).toFixed(1)}%`, locale);
        say(
          `The relationship between “${model.focal}” and “${outcome}” changes with “${w}” (${pText(p)}). This change accounts for a further ${share} of the differences in “${outcome}”.`,
          `العلاقة بين «${model.focal}» و«${outcome}» تتغير حسب «${w}» (${pText(p)}). ويرتبط هذا التغير بنسبة إضافية ${share} من التباين في «${outcome}».`,
        );
      } else {
        say(...notEnough(`a change in the relationship with “${w}”`, `تغير في العلاقة حسب «${w}»`, p));
      }
    }
    conditional?.rows.slice(0, 5).forEach((row, i) => {
      const [b, rowP, value] = [at(conditional, i, "b"), at(conditional, i, "p"), at(conditional, i, "w_value")];
      if (b === null || rowP === null) return;
      const place = `${midSentence(row.label, label(row.label))}${value === null ? "" : ` (${num("b", value)})`}`;
      const direction = L(DIRECTIONS[String(rowP < 0.05 ? Math.sign(b) : 0)]);
      say(
        `When “${w}” is ${place}, the relationship is ${direction} (B = ${num("b", b)}, ${pText(rowP)}).`,
        `عندما يكون «${w}» ${place}، تكون العلاقة ${direction} (${ltr(`B = ${formatNumber("b", b)}`, locale)}، ${pText(rowP)}).`,
      );
    });
    say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
    const points = find("lines");
    // More lines than this cannot be told apart.
    if (points && points.rows.length > 1 && points.rows.length <= 4) {
      const point = (i: number, end: string): [number, number] => [at(points, i, `x_${end}`) ?? 0, at(points, i, `y_${end}`) ?? 0];
      figures.push({
        type: "lines",
        caption: L(["The expected result at each value, with the other columns at their averages.", "النتيجة المتوقعة عند كل قيمة، مع بقاء الأعمدة الأخرى عند متوسطاتها."]),
        x: model.focal,
        y: outcome,
        ordered: !grouped,
        lines: points.rows.map((r, i) => ({ name: `${w}: ${label(r.label)}`, from: point(i, "low"), to: point(i, "high") })),
      });
    }
  }

  const structure = result.structure;
  const changing = describeModerated(result, { locale, label, num, pText });
  const semTools = { locale, pText, ltr: (s: string) => ltr(s, locale), format: formatNumber };
  if ((result.analysis === "pls" || result.analysis === "sem") && structure) {
    const sem = result.analysis === "sem";
    const part = (name: string) => find(`${result.analysis}_${name}`);
    /** The standardised value of a relationship. */
    const size = sem ? "beta" : "b";
    if (sem) paragraphs.push(...semOpening(result, semTools));
    const quote = (n: string) => (locale === "ar" ? `«${n}»` : `“${n}”`);
    const list = (names: string[]) => names.map(quote).join(locale === "ar" ? "، " : ", ");
    // First whether the axes were measured well: without that, the relationships mean little.
    const quality = part("quality");
    if (quality) {
      const low = (col: string, limit: number) => quality.rows.filter((_, i) => (at(quality, i, col) ?? 1) < limit).map((r) => label(r.label));
      const [weak, spread] = [low("rho_c", LOW_ALPHA), low("ave", LOW_AVE)];
      if (weak.length + spread.length === 0) {
        say(
          "The items of each axis agree with one another: composite reliability is at least 0.70 and AVE at least 0.50, the usual guidelines.",
          `فقرات كل محور متفقة مع بعضها: الثبات المركب لا يقل عن ${ltr("0.70", locale)}، ومتوسط التباين المستخلص (AVE) لا يقل عن ${ltr("0.50", locale)}، وهي الحدود الإرشادية المعتادة.`,
        );
      }
      const over = quality.rows.filter((_, i) => ["rho_a", "rho_c"].some((col) => (at(quality, i, col) ?? 0) > 1 + 1e-9)).map((r) => label(r.label));
      if (over.length > 0) {
        say(
          `A reliability above 1 is impossible, and it came out so for: ${list(over)}. This happens with few items or few people. The number says nothing about how good the axis is, so do not report it as high reliability.`,
          `الثبات لا يمكن أن يزيد عن 1، وقد جاء كذلك في: ${list(over)}. يحدث هذا مع قلة الفقرات أو قلة الأشخاص. وهذا الرقم لا يدل على جودة المحور، فلا تعرضه على أنه ثبات مرتفع.`,
        );
      }
      if (weak.length > 0) say(`Composite reliability is below the usual 0.70 for: ${list(weak)}.`, `الثبات المركب أقل من الحد المعتاد ${ltr("0.70", locale)} في: ${list(weak)}.`);
      if (spread.length > 0) {
        say(
          `AVE is below the usual 0.50 for: ${list(spread)}. The items share less than half of what they measure with their axis, so review the lowest loadings.`,
          `متوسط التباين المستخلص (AVE) أقل من الحد المعتاد ${ltr("0.50", locale)} في: ${list(spread)}. ما تشترك فيه الفقرات مع محورها أقل من النصف، فراجع أقل التشبعات.`,
        );
      }
    }
    if (sem) paragraphs.push(...madeSentences(result, semTools));
    const htmt = find("htmt");
    // The same question without the assumption that all items of an axis load equally.
    const second = find("htmt2");
    const pairs = (t: ResultTable | undefined, is: (row: number) => boolean) => t?.rows.flatMap((r, i) => (is(i) ? [r.label.names.map(quote).join(locale === "ar" ? " و" : " and ")] : [])) ?? [];
    const over = pairs(second, (i) => (at(second, i, "htmt2") ?? 0) > HIGH_HTMT);
    const maybe = pairs(second, (i) => (at(second, i, "htmt2") ?? 0) <= HIGH_HTMT && (at(second, i, "boot_high") ?? 0) > HIGH_HTMT);
    const sayOver = (names: string[]) =>
      names.length > 0 && say(`HTMT2, which does not assume that all items of an axis load equally, is above 0.90 for: ${names.join("; ")}.`, `مؤشر HTMT2، الذي لا يفترض تساوي تشبعات فقرات المحور، أعلى من ${ltr("0.90", locale)} في: ${names.join("؛ ")}.`);
    const close = htmt?.rows.filter((_, i) => (at(htmt, i, "htmt") ?? 0) > HIGH_HTMT).map((r) => r.label.names.map(quote).join(locale === "ar" ? " و" : " and ")) ?? [];
    if (close.length > 0) {
      say(`People's answers hardly tell these axes apart (HTMT above 0.90): ${close.join("; ")}.`, `إجابات الناس لا تكاد تفرّق بين هذه المحاور (HTMT أعلى من ${ltr("0.90", locale)}): ${close.join("؛ ")}.`);
      sayOver(over.filter((name) => !close.includes(name)));
    } else if (htmt) {
      const both = (names: string[]) => names.map(quote).join(locale === "ar" ? " و" : " and ");
      // An interval that has a lower end alone goes on without an end.
      const top = (i: number) => at(htmt, i, "boot_high") ?? (at(htmt, i, "boot_low") === null ? 0 : Infinity);
      const unsure = htmt.rows.flatMap((r, i) => (top(i) > HIGH_HTMT ? [both(r.label.names)] : []));
      // Fornell and Larcker: an axis shares more with its own items than with any other axis.
      const square = result.notes.some((n) => n.code === "measures_impossible") ? undefined : find("fornell_larcker");
      const own = (square?.rows ?? []).map((r, i) => at(square, i, r.label.key) ?? Infinity);
      const mixed = (square?.rows ?? []).flatMap((r, i) =>
        square!.rows.slice(0, i).flatMap((other, j) => (Math.abs(at(square, i, other.label.key) ?? 0) >= Math.min(own[i], own[j]) ? [both([...other.label.names, ...r.label.names])] : [])),
      );
      if (unsure.length + mixed.length + over.length + maybe.length === 0) {
        const intervals = htmt.rows.some((_, i) => at(htmt, i, "boot_high") !== null);
        // A pair without an HTMT2 is not one that passed it.
        const and2 = second !== undefined && second.rows.every((_, i) => at(second, i, "htmt2") !== null);
        say(
          `The axes are different from one another: every HTMT${and2 ? " and HTMT2" : ""}${intervals ? " and its interval" : ""} is at most 0.90${square ? ", and each axis shares more with its own items than with another axis" : ""}.`,
          `المحاور متمايزة عن بعضها: كل قيم HTMT${and2 ? " وHTMT2" : ""}${intervals ? " وفترات ثقتها" : ""} لا تزيد عن ${ltr("0.90", locale)}${square ? "، وما يشترك فيه كل محور مع فقراته أكبر مما يشترك فيه مع أي محور آخر" : ""}.`,
        );
      } else {
        say(
          "It is not settled that all the axes are different from one another, although no HTMT is above 0.90.",
          `ليس محسومًا أن كل المحاور متمايزة عن بعضها، مع أن قيم HTMT كلها لا تزيد عن ${ltr("0.90", locale)}.`,
        );
        if (unsure.length > 0) say(`The interval of HTMT goes above 0.90 for: ${unsure.join("; ")}.`, `فترة الثقة لقيمة HTMT تتجاوز ${ltr("0.90", locale)} في: ${unsure.join("؛ ")}.`);
        sayOver(over);
        if (maybe.length > 0) say(`The interval of HTMT2 goes above 0.90 for: ${maybe.join("; ")}.`, `فترة الثقة لقيمة HTMT2 تتجاوز ${ltr("0.90", locale)} في: ${maybe.join("؛ ")}.`);
        if (mixed.length > 0) {
          say(
            `These axes share as much with each other as with their own items (Fornell and Larcker): ${mixed.join("; ")}.`,
            `ما بين هذه المحاور لا يقل عما بين المحور وفقراته (معيار فورنل ولاركر): ${mixed.join("؛ ")}.`,
          );
        }
      }
    }

    const r2 = part("r2");
    const shares = (r2?.rows ?? []).map((row, i) => ({ value: at(r2, i, "r2") ?? 0, name: quote(label(row.label)), share: ltr(`${(100 * (at(r2, i, "r2") ?? 0)).toFixed(1)}%`, locale) }));
    // A variance below zero leaves an axis with more than all of its differences explained. That is no finding.
    const [explained, impossible] = [shares.filter((x) => x.value <= 1), shares.filter((x) => x.value > 1)];
    // Numbers that cannot be right together answer nothing, so the tables keep them and no sentence draws on them.
    const noFinding = hasImpossibleSolution(result);
    // A large model says the same in fewer sentences, and leaves nothing out.
    if (noFinding) {
      // Said below for every arrow.
    } else if (explained.length > 5) {
      say(
        `The share of the differences that the model accounts for: ${explained.map((x) => `${x.name} ${x.share}`).join(", ")}.`,
        `نسبة التباين التي يفسّرها النموذج: ${explained.map((x) => `${x.name} ${x.share}`).join("، ")}.`,
      );
    } else explained.forEach(({ name, share }) => say(`The model accounts for ${share} of the differences in ${name}.`, `يفسّر النموذج ${share} من التباين في ${name}.`));
    impossible.forEach(({ name, share }) =>
      say(
        `The share of ${name} that the model accounts for came out at ${share}. More than all of it cannot be, so this number has no meaning, and neither do the relationships that lead to ${name}.`,
        `النسبة التي يفسرها النموذج من ${name} خرجت ${share}. ولا يمكن أن تزيد عن ${ltr("100%", locale)}، لذلك فهذا الرقم بلا معنى، وكذلك العلاقات المؤدية إلى ${name}.`,
      ),
    );

    const direct = part("paths");
    const arrows = direct?.rows.map((row, i) => ({ names: row.label.names, b: at(direct, i, size) ?? 0, p: at(direct, i, "p"), low: at(direct, i, "boot_low"), high: at(direct, i, "boot_high") })) ?? [];
    // The errors of maximum likelihood are too small when the answers are not normal. The interval from
    // repeated samples does not suffer from that, so it decides wherever there is one.
    const bySamples = (a: (typeof arrows)[number]) => sem && intervalDecides(result) && a.low !== null && a.high !== null;
    const clear = arrows.filter((a) => (bySamples(a) ? a.low! > 0 || a.high! < 0 : a.p !== null && a.p < 0.05));
    const route = (names: string[]) => (locale === "ar" ? "\u200f" : "\u200e") + names.join(arrow);
    if (noFinding && arrows.length > 0) say(...NO_FINDING);
    const many = !noFinding && clear.length > 8;
    if (many) {
      for (const [word, wordAr, all] of [
        ["positive", "موجبة", clear.filter((a) => a.b > 0)],
        ["negative", "سالبة", clear.filter((a) => a.b <= 0)],
      ] as const) {
        const each = all.map((a) => `${route(a.names)} (${num("b", a.b)})`);
        if (each.length > 0) say(`There is evidence of a ${word} relationship here: ${each.join("; ")}.`, `توجد أدلة على علاقة ${wordAr} هنا: ${each.join("؛ ")}.`);
      }
    }
    (many || noFinding ? [] : clear).forEach((x) => {
      const [[a, b], value] = [x.names, x.b];
      const sure = bySamples(x) ? L([`95% interval ${num("b", x.low)} to ${num("b", x.high)}`, `فترة الثقة 95% من ${num("b", x.low)} إلى ${num("b", x.high)}`]) : pText(x.p!);
      say(
        `${quote(a)} has a ${value > 0 ? "positive" : "negative"} relationship with ${quote(b)} (${num("b", value)}, ${sure}).`,
        `علاقة ${quote(a)} بـ${quote(b)} ${value > 0 ? "موجبة" : "سالبة"} (${num("b", value)}، ${sure}).`,
      );
    });
    const unclear = arrows.filter((a) => !clear.includes(a)).map((a) => route(a.names));
    if (unclear.length > 0 && !noFinding) {
      const [e, r] = notEnough(`a relationship here: ${unclear.join("; ")}`, `علاقة هنا: ${unclear.join("؛ ")}`);
      say(e, r);
    }
    paragraphs.push(...changing.paragraphs);
    const indirect = part("indirect");
    // PLS-SEM has a p for each route, and it decides when the interval has another level. Of maximum likelihood only the intervals hold.
    const ordered = byFormula(result);
    const chance = (i: number, key: string) => (ordered ? at(indirect, i, "p") : sem ? null : chanceIn(result, "pls_indirect_boot", key));
    const byChance = !intervalDecides(result) && indirect?.rows.some((r, i) => chance(i, r.label.key) !== null);
    const found = indirect?.rows.filter((r, i) => isClear(result, at(indirect, i, "boot_low") ?? 0, at(indirect, i, "boot_high") ?? 0, chance(i, r.label.key))) ?? [];
    if (noFinding) {
      // Said above for every arrow.
    } else if (indirect && found.length > 0) {
      const routes = found.slice(0, 6).map((r) => rowLabel(indirect, r.label));
      say(
        `${byChance ? "Indirect routes with p below .05" : "Indirect routes whose 95% interval does not include zero"}: ${routes.join("; ")}${found.length > 6 ? "; the rest are in the table" : ""}.`,
        `${byChance ? "مسارات غير مباشرة قيمتها الاحتمالية أقل من \u200e.05\u200e" : "مسارات غير مباشرة لا تشمل فترة ثقتها 95% الصفر"}: ${routes.join("؛ ")}${found.length > 6 ? "؛ والباقي في الجدول" : ""}.`,
      );
    } else if (indirect?.rows.some((_, i) => at(indirect, i, ordered ? "p" : "boot_low") !== null)) {
      say(...notEnough("an indirect relationship", "علاقة غير مباشرة"));
    }
    if (structure.paths.length > 0) {
      say(
        "The direction of the arrows is your assumption. Answers collected at one time cannot show what causes what.",
        "اتجاه الأسهم افتراض منك. والإجابات التي جُمعت في وقت واحد لا تبين أيها السبب.",
      );
    }
    if (sem) {
      paragraphs.push(...restSentences(result, semTools), ...semAdvice(result, semTools), ...semLimits(result, semTools));
      figures.push(measurementFigure(result, structure, semTools));
    }
    const outer = outerModel(structure);
    const rests = restsOf(result, semTools.format);
    const withCurves = (text: string) =>
      outer.rests.length > 0 ? `${text} ${L(REST_CURVE)}` : text;
    const share = (name: string) => r2?.rows.findIndex((r) => label(r.label) === name) ?? -1;
    if (structure.paths.length > 0) figures.push({
      type: "structure",
      caption: withCurves(L(noFinding ? [
        "Numbers on the arrows are path coefficients, and R² is the share explained. They come from a solution that cannot be, so neither a solid nor a dashed arrow says anything.",
        "الأرقام على الأسهم هي معاملات المسار، و‎R²‎ هو معامل التحديد. وهي من حل غير ممكن، فلا يدل السهم المتصل ولا المتقطع على شيء.",
      ] : [
        "Numbers on the arrows are path coefficients, and R² is the share explained. A dashed arrow: not enough evidence of a relationship.",
        "الأرقام على الأسهم هي معاملات المسار، و‎R²‎ هو معامل التحديد. السهم المتقطع: لا توجد أدلة كافية على العلاقة.",
      ])),
      constructs: outer.constructs.map((c) => ({ name: c.name, note: share(c.name) >= 0 ? `R² = ${formatNumber("r2", at(r2, share(c.name), "r2"), undefined, digits ?? undefined)}` : "" })),
      ...(outer.rests.length > 0 && {
        rests: outer.rests.map(([from, to]) => {
          const own = rests.find((r) => [from, to].every((n) => r.key.split("|").includes(outer.keys[n])));
          return { from, to, text: own?.text ?? "", clear: own?.clear ?? false };
        }),
      }),
      paths: outer.paths.map(([from, to]) => {
        const a = arrows.find((x) => x.names[0] === outer.constructs[from].name && x.names[1] === outer.constructs[to].name);
        return { from, to, text: a ? formatNumber("b", a.b, undefined, digits ?? undefined) : "", clear: a !== undefined && clear.includes(a) };
      }),
      ...(outer.moderations.length > 0 && {
        moderations: outer.moderations.map(([from, by, to]) => {
          const changes = find("pls_moderation");
          const i = changes?.rows.findIndex((r) => r.label.key === [from, by, to].map((n) => outer.keys[n]).join("|")) ?? -1;
          return { from, by, to, text: i < 0 ? "" : formatNumber("b", at(changes, i, "b"), undefined, digits ?? undefined), clear: (at(changes, i, "p") ?? 1) < 0.05 };
        }),
      }),
    });
  }

  figures.push(...changing.figures);
  const plsMore = describePlsMore(result, { locale, label, num, pText, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...plsMore.paragraphs);
  figures.push(...plsMore.figures);
  const predicted = describePredict(result, { locale, label, num, pText });
  paragraphs.push(...predicted.paragraphs);
  const fair = describeFair(result, semTools);
  const bias = describeBias(result, semTools);
  const semGroups = describeSemGroups(result, semTools);
  paragraphs.push(...fair.paragraphs, ...semGroups.paragraphs, ...bias.paragraphs);
  const further = describeFurther(result, { locale, num, pText, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...further.paragraphs);
  figures.push(...further.figures);

  const theory = theories && theoryReport(result, locale);
  if (theory) {
    paragraphs.push(...theory.paragraphs);
    figures.push(...theory.figures);
  }

  const tests = describeTests(result, { locale, label, num, pText, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...tests.paragraphs);
  const tools = { locale, label, num, pText, formatNumber };
  const limits = describeLimits(result, tools);
  paragraphs.push(...limits.paragraphs);
  // A result that cannot be relied on yet says so in its first words.
  const cautions = [...paragraphs.filter((p) => NOT_YET.test(p)), ...limits.paragraphs];
  const six = describeSix(result, tools);
  paragraphs.push(...six.paragraphs);
  figures.push(...six.figures);
  const shaken = describeShake(result, tools);
  paragraphs.push(...shaken.paragraphs);
  figures.push(...shaken.figures);
  // The averages of the groups, each with its interval. More than two groups have the intervals in their own table.
  const ranges = result.analysis === "compare_groups" && !typed ? (find("group_ranges") ?? find("group_stats")) : undefined;
  if (ranges?.columns.some((c) => c.key === "ci_low")) {
    figures.push({
      type: "forest",
      caption: L([`The average of “${outcome}” in each group. The lines are 95% intervals.`, `متوسط «${outcome}» في كل مجموعة. والخطوط هي فترات الثقة 95%.`]),
      x: outcome,
      none: null,
      rows: ranges.rows.flatMap((r, i) => {
        const value = at(ranges, i, "mean");
        if (value === null || r.label.key === "total") return [];
        const [low, high] = [at(ranges, i, "ci_low"), at(ranges, i, "ci_high")];
        const name = label(r.label);
        return [{ name, value, low, high, clear: false, text: `${name}: ${num("mean", value)}${low === null || high === null ? "" : ` ${ltr(`[${formatNumber("mean", low)}, ${formatNumber("mean", high)}]`, locale)}`}` }];
      }),
    });
  }

  const details = describeDetails(result, { locale, label, num, ltr: (s) => ltr(s, locale), route });
  paragraphs.push(...details.paragraphs);
  const classic = describeClassic(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...classic.paragraphs);
  figures.push(...classic.figures);
  const raters = describeRaters(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...raters.paragraphs);
  figures.push(...raters.figures);
  const more = describeMore(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...more.paragraphs);
  figures.push(...more.figures);
  const later = describeLater(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...later.paragraphs);
  figures.push(...later.figures);
  const survey = describeSurvey(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...survey.paragraphs);
  figures.push(...survey.figures);
  const stronger = describeStronger(result, { ...tools, ltr: (s) => ltr(s, locale) });
  paragraphs.push(...stronger.paragraphs);
  figures.push(...stronger.figures);
  const map = result.map;
  if (result.analysis === "cause_map" && map) {
    paragraphs.push(...mapParagraphs(result, map, locale, { num, pText }));
    figures.push(mapFigure(result, map, locale, formatNumber));
  }

  const question = result.analysis === "ask" ? result.question : null;
  /** The two values in the words of the question. */
  const ends = question ? [question.from, question.to].map((v) => (question.groups ? v : ltr(v, locale))) : [];
  if (question) {
    const answer = find("answer");
    const expected = find("expected");
    const [b, low, high] = ["diff", "ci_low", "ci_high"].map((c) => at(answer, 0, c) ?? 0);
    const [before, after] = [0, 1].map((i) => num("mean", at(expected, i, "expected")));
    const [from, to] = question.groups ? ends.map((v) => `“${v}”`) : ends;
    const [arFrom, arTo] = question.groups ? ends.map((v) => `«${v}»`) : ends;
    const interval = [`${num("b", low)} to ${num("b", high)}`, `من ${num("b", low)} إلى ${num("b", high)}`] as const;
    const size = num("b", Math.abs(b));
    const alike = question.others.length > 0;
    say(
      `When “${question.factor}” is ${to} instead of ${from}${alike ? ", with the other factors alike" : ""}, the expected average of “${outcome}” is ${b < 0 ? "lower" : "higher"} by ${size} (95% interval of the difference: ${interval[0]}).`,
      `عندما يكون «${question.factor}» ${arTo} بدلًا من ${arFrom}${alike ? "، مع تساوي باقي العوامل" : ""}، يكون المتوسط المتوقع لـ«${outcome}» ${b < 0 ? "أقل" : "أعلى"} بمقدار ${size} (فترة الثقة 95% للفرق: ${interval[1]}).`,
    );
    say(`The expected average is ${before} at ${from}, and ${after} at ${to}.`, `المتوسط المتوقع عند ${arFrom} هو ${before}، وعند ${arTo} هو ${after}.`);
    const sure = isClear(result, low, high, at(answer, 0, "p"));
    if (!sure) {
      if (intervalDecides(result)) say("The interval includes zero, so there may be no difference, or one in the other direction.", "فترة الثقة تشمل الصفر، فقد لا يوجد فرق، أو يكون في الاتجاه الآخر.");
      else say("p is not below .05, so there may be no difference, or one in the other direction.", "القيمة الاحتمالية ليست أقل من \u200e.05\u200e، فقد لا يوجد فرق، أو يكون في الاتجاه الآخر.");
    }
    const limit = question.matters;
    if (limit !== null) {
      const l = ltr(String(limit), locale);
      if (sure && (low >= limit || high <= -limit)) {
        say(`The difference matters: the whole interval is beyond ${l}, the smallest difference you care about.`, `الفرق مهم: فترة الثقة كلها أكبر من ${l}، وهو أصغر فرق يهمك.`);
      } else if (low > -limit && high < limit) {
        say(`The difference is too small to matter: the whole interval is within ${l}, the smallest difference you care about.`, `الفرق أصغر من أن يهمك: فترة الثقة كلها أقل من ${l}، وهو أصغر فرق يهمك.`);
      } else {
        say(
          `There is not enough information to say whether the difference reaches ${l}, the smallest difference you care about.`,
          `المعلومات لا تكفي للحكم: هل يصل الفرق إلى ${l}، وهو أصغر فرق يهمك، أم لا.`,
        );
      }
    }
    say("This compares different people. It does not show that changing the factor would change the result.", "هذه مقارنة بين أشخاص مختلفين، ولا تثبت أن تغيير العامل سيغيّر النتيجة.");
    figures.push({
      type: "change",
      caption: L(["The expected average at each value. The bars are 95% intervals.", "المتوسط المتوقع عند كل قيمة. الخطوط الرأسية هي فترات الثقة 95%."]),
      x: question.factor,
      y: outcome,
      points: [0, 1].map((i) => ({ name: ends[i], value: at(expected, i, "expected") ?? 0, low: at(expected, i, "ci_low") ?? 0, high: at(expected, i, "ci_high") ?? 0 })),
    });
  }

  if (result.analysis === "prediction") {
    const t = find("prediction");
    const value = (row: string, col: string) => at(t, t?.rows.findIndex((r) => r.label.key === row) ?? -1, col) ?? 0;
    const [miss, plain] = [value("new_people", "mae"), value("average_only", "mae")];
    const [seen, unseen] = [value("same_people", "r2"), value("new_people", "r2")];
    const percent = (v: number) => ltr(`${fixed(100 * v, 0)}%`, locale);
    const closer = 1 - miss / plain;
    say(
      `When the model guesses “${outcome}” for a person it has not seen, it misses by ${num("mae", miss)} on average. Guessing the average for everyone misses by ${num("mae", plain)}.`,
      `عندما يتوقع النموذج «${outcome}» لشخص لم يره، يخطئ في المتوسط بمقدار ${num("mae", miss)}. أما توقع المتوسط لكل الناس فيخطئ بمقدار ${num("mae", plain)}.`,
    );
    if (unseen <= 0) {
      say(
        "On the whole, the model is no better for new people than guessing the average for everyone.",
        "إجمالًا، النموذج ليس أفضل مع الأشخاص الجدد من توقع المتوسط لكل الناس.",
      );
    } else if (closer < HARDLY_CLOSER) {
      say("So the model is hardly closer than guessing the average.", "أي أن النموذج لا يكاد يكون أقرب من توقع المتوسط.");
    } else {
      say(`So the model is ${percent(closer)} closer.`, `أي أن النموذج أقرب إلى الحقيقة بنسبة ${percent(closer)}.`);
    }
    say(
      `It accounts for ${percent(seen)} of the differences among the people it learned from, and ${unseen > 0 ? `${percent(unseen)} among new people` : "none among new people"}. The second figure is the one to expect from new people.`,
      `يفسر النموذج ${percent(seen)} من التباين عند الأشخاص الذين تعلم منهم، ${unseen > 0 ? `و${percent(unseen)} عند الأشخاص الجدد` : "ولا يفسر شيئًا من التباين عند الأشخاص الجدد"}. الرقم الثاني هو المتوقع مع أشخاص جدد.`,
    );
    const [half, inside] = ["half_width", "inside"].map((c) => at(find("prediction_range"), 0, c));
    if (half !== null && inside !== null) {
      const share = ltr(`${formatNumber("inside", inside)}%`, locale);
      say(
        `For one new person, the 95% range is the guess plus or minus about ${num("mae", half)}. In this test, the real value was inside its range for ${share} of people.`,
        `لشخص جديد واحد، المدى 95% هو التوقع زائد أو ناقص ${num("mae", half)} تقريبًا. وفي هذا الاختبار، كانت الحقيقة داخل المدى عند ${share} من الأشخاص.`,
      );
    }
    say(
      "This holds for people like those in your file. It says nothing about another place or another kind of people.",
      "هذا ينطبق على أشخاص يشبهون من في ملفك، ولا يخبرنا شيئًا عن مكان آخر أو نوع آخر من الناس.",
    );
    const groups = find("prediction_groups");
    if (groups) {
      figures.push({
        type: "guesses",
        caption: L([
          "Each dot is a group of people with similar guesses. The closer it is to the dashed line, the closer the guess. The bars hold the middle 80% of the group.",
          "كل نقطة مجموعة أشخاص توقعاتهم متقاربة. كلما اقتربت من الخط المتقطع كان التوقع أقرب إلى الحقيقة. والخطوط الرأسية تضم أوسط 80% من المجموعة.",
        ]),
        x: L(WORDS.predicted),
        y: `${L(WORDS.actual)}: ${outcome}`,
        perfect: L(["Guess equals real value", "التوقع يساوي الحقيقة"]),
        groups: groups.rows.map((row, i) => {
          const [n, guess, real] = ["n", "predicted", "actual"].map((c) => at(groups, i, c) ?? 0);
          return {
            guess, real, low: at(groups, i, "low80"), high: at(groups, i, "high80"),
            text: `${rowLabel(groups, row.label)} (${L(WORDS.n)} ${n}): ${formatNumber("mean", guess)} / ${formatNumber("mean", real)}`,
          };
        }),
      });
    }
  }

  const NOTES: Record<string, (names: string) => Pair> = {
    ...TEST_NOTES,
    ...PLS_MORE_NOTES,
    ...PREDICT_NOTES,
    ...MODERATED_NOTES,
    ...FURTHER_NOTES,
    ...rowNotes(result, analysisName),
    file_weight: (x) => [
      `SPSS saved this file with a weight, the column “${x}”: a row there can stand for more than one person. This result counts every row once, so its numbers differ from those of SPSS.`,
      `هذا الملف محفوظ من SPSS بأوزان من عمود «${x}»، أي أن الصف قد يمثل أكثر من شخص. هذه النتيجة تحسب كل صف مرة واحدة، لذلك تختلف أرقامها عن أرقام SPSS.`,
    ],
    part_of_whole: (x) => [
      `The first of each two is a part of the second: ${x}. Part of this relationship is there because the same answers stand in both, and it would appear with random answers too. It describes the scale, not the people.`,
      `الأول من كل اثنين جزء من الثاني: ${x}. جزء من هذه العلاقة موجود لأن نفس الإجابات داخلة في الاثنين، وكان سيظهر حتى مع إجابات عشوائية. فهي تصف المقياس، وليس الأشخاص.`,
    ],
    same_answers: (x) => [
      `Some of the same answers stand in both of these: ${x}. Part of their relationship comes from that alone.`,
      `بعض الإجابات نفسها داخلة في الاثنين: ${x}. وجزء من العلاقة بينهما يأتي من ذلك وحده.`,
    ],
    held_shares: (x) => [
      `What was held constant shares answers with a column that was asked about: ${x}. Holding it constant takes a part of that column itself away, so the relationship can become weaker, stronger or turn round for that reason alone.`,
      `ما تم تثبيته يشترك في بعض الإجابات مع عمود تسأل عنه: ${x}. وتثبيته يزيل جزءًا من هذا العمود نفسه، فقد تضعف العلاقة أو تقوى أو ينعكس اتجاهها لهذا السبب وحده.`,
    ],
    rows_repeat: (x) => [
      `Rows that repeat an earlier row in every column that could tell people apart: ${x}. If the same people were entered more than once, this result looks surer than it is. The page “My data” shows these rows.`,
      `عدد الصفوف التي تكرر صفًا سابقًا في كل الأعمدة التي تميز شخصًا عن آخر: ${ltr(x, locale)}. إذا كان الأشخاص أنفسهم قد أُدخلوا أكثر من مرة، فهذه النتيجة تبدو مؤكدة أكثر من حقيقتها. وتعرض صفحة «بياناتي» هذه الصفوف.`,
    ],
    matched_rows: (x) => result.analysis === "fairness" || result.analysis === "pls" || comparesGroups(result) ? [
      `These rows go together by “${x}”: the same “${x}” stands in more than one group, with one row in each. This analysis takes the groups for different people. If they are pairs, such as the mother and the father of one family or one person at two times, its tests and its measures of fit are not right for them. The app has no form of this analysis for pairs.`,
      `هذه الصفوف مرتبطة ببعضها حسب «${x}»، فهو نفسه يظهر في أكثر من مجموعة، وله صف واحد في كل منها. وهذا التحليل يعتبر المجموعات أشخاصًا مختلفين. إذا كانت أزواجًا، مثل الأم والأب في الأسرة الواحدة أو الشخص نفسه في مرتين، فاختباراته ومؤشرات المطابقة فيه غير صحيحة لها. ولا توجد في التطبيق صورة من هذا التحليل للأزواج.`,
    ] : [
      `These rows go together by “${x}”: the same “${x}” stands in more than one group, with one row in each. If they are pairs, such as the mother and the father of one family or one person at two times, they are not independent, and this test does not allow for that. Put each “${x}” in one row first, in step 3 of “Prepare the questionnaire”. Then compare its columns with “Same people measured more than once”.`,
      `هذه الصفوف مرتبطة ببعضها حسب «${x}»، فهو نفسه يظهر في أكثر من مجموعة، وله صف واحد في كل منها. إذا كانت أزواجًا، مثل الأم والأب في الأسرة الواحدة أو الشخص نفسه في مرتين، فهي ليست مستقلة، وهذا الاختبار لا يراعي ذلك. اجعل كل «${x}» في صف واحد أولًا من الخطوة 3 في «جهّز الاستبيان». ثم قارن أعمدته بتحليل «نفس الأشخاص أكثر من مرة».`,
    ],
    one_and_many: (x) => result.analysis === "fairness" || result.analysis === "pls" || comparesGroups(result) ? [
      `These rows go together by “${x}”: the same “${x}” has one row in one group and several rows in another, such as the mother and the children of one family. People of one “${x}” are alike, and this analysis takes them for people who have nothing to do with each other, so its tests are surer than they should be.`,
      `هذه الصفوف مرتبطة ببعضها حسب «${x}»، فهو نفسه له صف واحد في مجموعة وعدة صفوف في مجموعة أخرى، مثل الأم وأطفالها. وأفراد «${x}» الواحد متشابهون، بينما يعتبرهم هذا التحليل أشخاصًا لا علاقة بينهم، لذلك تبدو اختباراته مؤكدة أكثر من حقيقتها.`,
    ] : [
      `These rows go together by “${x}”: the same “${x}” has one row in one group and several rows in another, such as the mother and the children of one family. People of one “${x}” are alike, and this test does not allow for that. Use “People inside places (multilevel)” instead, with “${x}” as the place and the groups as a factor.`,
      `هذه الصفوف مرتبطة ببعضها حسب «${x}»، فهو نفسه له صف واحد في مجموعة وعدة صفوف في مجموعة أخرى، مثل الأم وأطفالها. وأفراد «${x}» الواحد متشابهون، وهذا الاختبار لا يراعي ذلك. استخدم بدلًا منه «أشخاص داخل أماكن (متعدد المستويات)»، واجعل «${x}» هو المكان والمجموعات عاملًا.`,
    ],
    few_people_used: (x) => [`Only ${x} people were used. One person can change a result this small, so use it as a description only.`, `عدد الأشخاص المستخدم ${x} فقط، وشخص واحد يمكن أن يغيّر النتيجة. استخدمها للوصف فقط.`],
    many_left_out: (x) => [`${x}% of the people were left out because an answer is missing. If they differ from the rest, this result does not describe everyone.${result.analysis === "who_missing" ? "" : " For people who left a whole part empty, such as the second time, “Who is missing?” can compare them with the others."}`, `تم استبعاد ${ltr(`${x}%`, locale)} من الأشخاص لنقص إجابة عندهم. إذا كانوا مختلفين عن الباقي، فهذه النتيجة لا تصف الجميع.${result.analysis === "who_missing" ? "" : " ومن ترك جزءًا كاملًا فارغًا، مثل القياس الثاني، يمكن لتحليل «من الغائب؟» أن يقارنه بالباقين."}`],
    means_filled: (x) => [
      `Missing answers that got the mean of their column: ${x}. This keeps these people, but the answers look closer together than they are, so relationships can come out weaker and p-values too small.`,
      `عدد الإجابات الناقصة التي أخذت متوسط عمودها: ${ltr(x, locale)}. وبذلك يبقى هؤلاء الأشخاص في الحساب، لكن الإجابات تبدو أقرب إلى بعضها من حقيقتها، فقد تظهر العلاقات أضعف والقيم الاحتمالية أصغر مما يجب.`,
    ],
    many_filled: (x) => [
      `More than 5% of the answers in one column were filled with its mean: ${x}. That is too many for this way. Compare with the result without these people${result.analysis === "regression" ? ", or use the regression that fills missing answers many times" : ""}.`,
      `أُكمل أكثر من 5% من إجابات أحد الأعمدة بمتوسطه: ${x}. وهذا كثير على هذه الطريقة. قارن بالنتيجة بعد استبعاد هؤلاء الأشخاص${result.analysis === "regression" ? "، أو استخدم الانحدار الذي يكمل الإجابات الناقصة مرات كثيرة" : ""}.`,
    ],
    pair_left_out: (x) => [
      `More than a fifth of the people were left out here because an answer is missing: ${x}. If they differ from the rest, the number does not describe everyone.`,
      `تم استبعاد أكثر من خُمس الأشخاص هنا لنقص إجابة عندهم: ${x}. إذا كانوا مختلفين عن الباقي، فهذا الرقم لا يصف الجميع.`,
    ],
    most_missing: (x) => [`The column with the most missing answers: ${x}.`, `أكثر عمود فيه إجابات ناقصة: ${x}.`],
    far_value: (x) => [`This value is very far from all the others: ${x}. Check it in your file, because one such value can change the whole result.`, `هذه القيمة بعيدة جدًا عن كل القيم الأخرى: ${x}. راجعها في ملفك، لأن قيمة واحدة كهذه يمكن أن تغيّر النتيجة كلها.`],
    tiny_groups: () => ["A group has fewer than 5 people. Use this result as a description only.", "توجد مجموعة فيها أقل من 5 أشخاص. استخدم النتيجة للوصف فقط."],
    small_groups: () => ["A group has fewer than 10 people. The confidence interval matters more than the p-value.", "توجد مجموعة فيها أقل من 10 أشخاص. فترة الثقة هنا أهم من القيمة الاحتمالية."],
    reversed_item: (x) => [
      `These items go against the rest: ${x}. They may be worded in reverse, so check their text. Until such items are turned round, the reliability is lower than it should be.`,
      `هذه الفقرات تسير عكس باقي الفقرات: ${x}. قد تكون صياغتها عكسية، فراجع نصها. والثبات أقل مما يجب حتى تُعكس درجات هذه الفقرات.`,
    ],
    several_axes: (x) => [
      `These items look like at least ${x} axes and not one. A single coefficient for all of them does not show that they measure one thing, so give each axis its own.`,
      `يبدو أن هذه الفقرات أكثر من محور واحد (عدد المحاور ${x} على الأقل). ومعامل واحد لها كلها لا يدل على أنها تقيس شيئًا واحدًا، فاحسب معاملًا لكل محور.`,
    ],
    twin_items: (x) => [
      `These columns hold exactly the same answers for every person: ${x}. One of them is probably a copy of the other, and that makes the items look more alike than they are. Keep only one of them.`,
      `هذه الأعمدة فيها نفس الإجابات بالضبط لكل الأشخاص: ${x}. والغالب أن أحدها نسخة من الآخر، وهذا يجعل الفقرات تبدو متشابهة أكثر من حقيقتها. استخدم واحدًا منها فقط.`,
    ],
    weak_item: (x) => [`These items are only weakly linked to the rest: ${x}. Review their meaning.`, `هذه الفقرات ارتباطها بالباقي ضعيف: ${x}. راجع معناها.`],
    ...(question || result.analysis === "prediction" ? {} : { reference_group: (x: string): Pair => [`Text groups are compared with: ${x}.`, `تتم مقارنة الفئات بالفئة المرجعية: ${x}.`] }),
    two_answers_only: (x) => [
      `“${x}” has only two answers. A straight line then gives chances that can fall below 0% or rise above 100%. Logistic regression is made for such a result.`,
      `«${x}» له إجابتان فقط. الخط المستقيم هنا قد يعطي احتمالات أقل من 0% أو أكبر من 100%. والانحدار اللوجستي هو المخصص لهذه النتيجة.`,
    ],
    nearly_exact: (x) => [
      `The factors explain nearly all of “${x}”, down to the rounding of the numbers. That happens when “${x}” is calculated from them, as a total is from its own axes. The tests above are then no evidence.`,
      `العوامل تفسر «${x}» كله تقريبًا، ولا يبقى إلا تقريب الأرقام. يحدث هذا عندما يكون «${x}» محسوبًا منها، كمجموع محسوب من محاوره. وفي هذه الحالة لا تُعد الاختبارات السابقة دليلًا على شيء.`,
    ],
    ...doubtNotes(result),
    bent_pair: (x) => [
      `The relationship is bent and not a straight line: ${x}. One coefficient does not describe it, and can be near zero although the two are clearly related. Look at the scatter plot.`,
      `العلاقة منحنية وليست خطًا مستقيمًا: ${x}. معامل واحد لا يصفها، وقد يكون قريبًا من الصفر مع أن الارتباط واضح. راجع مخطط الانتشار.`,
    ],
    groups_apart: (x) => [
      `Two of the groups hardly share any values here: ${x}. The adjusted averages compare people at a value that hardly anyone in both groups has, so they rest on a guess and not on the answers.`,
      `توجد مجموعتان لا تكادان تشتركان في أي قيم هنا: ${x}. المتوسطات المعدلة تقارن أشخاصًا عند قيمة لا يكاد يوجد عندها أحد من المجموعتين، فهي تقوم على التقدير وليس على الإجابات.`,
    ],
    ...(result.analysis === "manova" && {
      groups_apart: (x: string): Pair => [
        `Two of the groups hardly share any values here: ${x}. Holding it constant then compares people at a value that hardly anyone in both groups has, so the result rests on a guess and not on the answers.`,
        `توجد مجموعتان لا تكادان تشتركان في أي قيم هنا: ${x}. وتثبيته يقارن أشخاصًا عند قيمة لا يكاد يوجد عندها أحد من المجموعتين، فالنتيجة تقوم على التقدير وليس على الإجابات.`,
      ],
    }),
    raised_vif: (x) => [`“${x}” overlaps with the other factors.`, `عامل «${x}» يتداخل مع العوامل الأخرى.`],
    high_vif: (x) => [`“${x}” overlaps strongly with the other factors, so their separate values are not dependable.`, `عامل «${x}» يتداخل بشدة مع العوامل الأخرى، لذلك لا يُعتمد على قيمة كل عامل وحده.`],
    few_rows_per_predictor: (x) => [`The sample is small for this many factors. About ${x} people are advised.`, `العينة صغيرة بالنسبة إلى عدد العوامل. العدد المقترح ${x} شخصًا تقريبًا.`],
  };
  if (structure) {
    NOTES.negative_loading = (x) => [
      `These items go against the rest of their axis: ${x}. If they are worded in reverse, reverse them first in “Prepare the questionnaire”.`,
      `هذه الفقرات تسير عكس باقي محورها: ${x}. إذا كانت صياغتها عكسية، فاعكس درجاتها أولًا من «جهّز الاستبيان».`,
    ];
    // Named are items, or the parts of an axis made of axes.
    const one = (code: string) => result.notes.filter((n) => n.code === code).length === 1;
    // “Questionnaire reliability” looks at items, and not at parts.
    const items = result.notes.some((n) => n.code === "loading_unclear" && !structure.constructs.some((c) => c.name === n.detail.names.join(" - ")));
    NOTES.loading_unclear = (x) => [
      `PLS-SEM gives ${one("loading_unclear") ? "this a loading against the rest of its axis" : "these a loading against the rest of their axis"}, although the answers do not go against the rest: ${x}. So ${one("loading_unclear") ? "it is probably not worded in reverse. Either it hardly belongs to its axis, or another item leads the axis" : "they are probably not worded in reverse. Either they hardly belong to their axis, or another item leads it"}, or the axis hardly goes together with the other axes, so that its weights are mostly chance. Do not reverse anything because of this loading.${items ? " “Questionnaire reliability” helps to tell these apart: what hardly belongs to the axis has a low correlation with the rest there." : ""}`,
      `تعطي طريقة PLS-SEM تشبعًا عكس باقي المحور لما يلي، مع أن الإجابات لا تسير عكس الباقي: ${x}. فالأرجح أن الصياغة ليست عكسية. والسبب أحد ثلاثة أمور: إما أن ما ذُكر لا يكاد ينتمي إلى محوره، وإما أن فقرة أخرى تقود المحور، وإما أن المحور نفسه لا يكاد يرتبط بالمحاور الأخرى، فتكون أوزانه صدفة في معظمها. فلا تعكس الدرجات بسبب هذا التشبع.${items ? " ويساعدك تحليل «ثبات الاستبيان» على التمييز بينها: فما لا يكاد ينتمي إلى المحور يكون ارتباطه بالباقي هناك ضعيفًا." : ""}`,
    ];
    NOTES.item_against = (x) => [
      one("item_against")
        ? `This does not go along with the rest of its axis: ${x}. PLS-SEM still counts it in, because it looks at how the items go with the other axes. It may be worded in reverse or measure something else, and it can make the errors of the arrows of its axis far too large, so that a clear relationship is not significant. Read again what it asks: reverse it if it is worded in reverse, leave it out if it does not belong to its axis by its meaning, and compare.`
        : `These do not go along with the rest of their axis: ${x}. PLS-SEM still counts them in, because it looks at how the items go with the other axes. They may be worded in reverse or measure something else, and they can make the errors of the arrows of their axis far too large, so that a clear relationship is not significant. Read again what they ask: reverse what is worded in reverse, leave out what does not belong to its axis by its meaning, and compare.`,
      `ما يلي لا يسير مع باقي محوره: ${x}. ومع ذلك تحسبه طريقة PLS-SEM، لأنها تنظر إلى ارتباط الفقرات بالمحاور الأخرى. وقد تكون صياغته عكسية أو يقيس شيئًا آخر، ويمكن أن يجعل أخطاء أسهم محوره أكبر من اللازم بكثير، فلا تظهر علاقة واضحة دالة. راجع نصه مرة أخرى: اعكس ما صياغته عكسية، واستبعد ما لا ينتمي بمعناه إلى محوره، ثم قارن.`,
    ];
    NOTES.other_first_item = (x) => [
      `The first item of an axis gives it its direction. Here it goes against the rest, so another item took its place (axis, first item, the item instead): ${x}.`,
      `أول فقرة في المحور تحدد اتجاهه. هنا تسير الفقرة الأولى عكس الباقي، لذلك حلت محلها فقرة أخرى (المحور، ثم الفقرة الأولى، ثم البديلة): ${x}.`,
    ];
    NOTES.negative_part = (x) => [
      `This axis goes against the other axes that stand beside it: ${x}. If it measures the opposite, reverse its items first in “Prepare the questionnaire”.`,
      `هذا المحور يسير عكس المحاور التي معه: ${x}. إذا كان يقيس العكس، فاعكس درجات فقراته أولًا من «جهّز الاستبيان».`,
    ];
    NOTES.many_routes = (x) => [`This model has more than ${x} indirect routes, so only their totals are shown.`, `في النموذج أكثر من ${x} مسارًا غير مباشر، لذلك يظهر مجموعها فقط.`];
  }
  const lostText = aboutLostSamples(result, (s) => ltr(s, locale));
  if (lostText && result.tables.some((t) => t.columns.some((c) => isUnsure(result, c.key)))) {
    paragraphs.push(L(lostText));
    cautions.push(L(lostText));
  }
  const fewAnswers = tooFewAnswers(result, (s) => ltr(s, locale));
  if (fewAnswers) {
    paragraphs.push(L(fewAnswers));
    cautions.push(L(fewAnswers));
  }
  // Who the groups are compared with is no warning.
  const NO_WARNING = ["reference_group"];
  const noteTexts = (codes: string[]) =>
    codes.flatMap((code) => {
      const names = noteNames(code);
      if (names.length === 0) return [];
      const texts = L(NOTES[code](names.join(locale === "ar" ? "، " : ", "))).split("\n");
      if (!NO_WARNING.includes(code)) cautions.push(...texts);
      return texts;
    });
  // These say how to read everything after them.
  const before = ["file_weight", "rows_not_apart", "same_for_place", "rows_repeat", "matched_rows", "one_and_many", "part_of_whole", "same_answers", "held_shares"];
  const oneGroup = apartLimit(result, (s) => ltr(s, locale));
  if (oneGroup) {
    // The finding stays the first sentence; the title has the group.
    paragraphs.splice(1, 0, L(oneGroup));
    cautions.unshift(L(oneGroup));
  }
  paragraphs.unshift(...noteTexts(before));
  paragraphs.push(...noteTexts(Object.keys(NOTES).filter((code) => !before.includes(code))));

  /** Columns with nothing in them, such as a relative weight for answers that start at 0, are left out. */
  const filled = (t: ShownTable): ShownTable => {
    const keep = t.columns.map((c, i) => (!["weight", "rank", "level", "w_value", "low80", "high80"].includes(c.format) && !typed && !(t.id in SIX_TABLES) && !(t.id in CLASSIC_TABLES) && !(t.id in RATER_TABLES) && !(t.id in MORE_TABLES) && !(t.id in LATER_TABLES) && !(t.id in SURVEY_TABLES) && !(t.id in STRONGER_TABLES)) || t.rows.some((r) => r.cells[i] !== null));
    return { ...t, columns: t.columns.filter((_, i) => keep[i]), rows: t.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => keep[i]) })) };
  };
  const tableName = (id: string) => {
    const doubted = semGroupTitle(result, id);
    if (doubted) return L(doubted);
    const name = classicTable(result, id) ?? TABLES[id];
    if (!name) return id;
    const [en, ar] = name;
    return locale === "en" ? en : OUR_TABLES.has(id) ? ar : `${ar} (${en})`;
  };
  /** The name without the English one. */
  const shortName = (id: string) => L(classicTable(result, id) ?? TABLES[id] ?? [id, id]);
  /** The English name that SPSS uses, which stands in brackets in an Arabic title. */
  const term = (id: string) => (locale === "en" || OUR_TABLES.has(id) ? undefined : (classicTable(result, id) ?? TABLES[id])?.[0]);
  const written = (list: ShownTable[]) => list.map((t) => filled(shapeShake(result, shapeSix(t, locale), locale))).map((all) => {
    const t: ShownTable = result.factoring?.hideBelow ? { ...all, rows: all.rows.map((r) => ({ ...r, cells: r.cells.map((v, i) => (isHiddenLoading(result, all.id, all.columns[i].format, v) ? null : v)) })) } : all;
    const isLevel = (i: number) => t.columns[i].format === "level";
    const isWord = (i: number) => t.id === "recipe_parts" || isLevel(i) || t.columns[i].format === "direction";
    const whole = t.columns.map((c, i) => ANSWERS.has(c.format) && t.rows.every((r) => r.cells[i] === null || Number.isInteger(r.cells[i])));
    const subject = t.subject ? `: ${t.id === "pls_slopes" ? productName(t.subject.names, locale) : label(t.subject)}` : "";
    // The 1 of a column with itself is written as a word, but it is a number too.
    const numbers = t.rows.map((row) => row.cells.map((v, i) => (Array.isArray(v) ? (v.map(label).join() === "1" ? 1 : null) : isWord(i) ? null : v)));
    const keys = t.rows.map((row) => t.columns.map((c) => (t.id === "pls_fit" || (t.id === "sem_fit" && c.format === "value") ? row.label.key : (row.format ?? c.format))));
    // The usual limits of the other measures judge nothing about answers taken as an order (orderedAnswers.ts).
    const judged = isOrdered(result) && t.id === "sem_fit" ? keys.map((row) => row.map((k) => (k === "usrmr" && orderedFit(result)?.verdict !== "open" ? k : ""))) : keys;
    return {
      title: `${tableName(t.id)}${subject}`,
      ...(term(t.id) ? { term: term(t.id) } : {}),
      headers: ["", ...t.columns.map((c) => (isUnsure(result, c.label.key) ? L(UNSURE) : "") + heading(t, c.label))],
      rows: t.rows.map((row, r) => [
        t.id === "expected" && question
          ? `${question.factor}: ${ends[row.label.key === "from" ? 0 : 1]}`
          : [row.about && label(row.about), rowLabel(t, row.label)].filter(Boolean).join(": "),
        ...row.cells.map((v, i) => {
          if (Array.isArray(v)) return v.map(label).join(locale === "ar" ? "، " : ", ");
          if (t.id === "recipe_parts") return partMark(v);
          if (t.columns[i].format === "direction") return L(DIRECTIONS[String(v ?? 0)]);
          if (whole[i] && v !== null) return String(v);
          if (isLevel(i)) return levelText(label(t.subject ?? row.label), v);
          const key = t.id === "choice_importance" && t.columns[i].format.startsWith("ci_") ? "importance" : t.id === "joint_fit" && row.label.key === "chi_square" && t.columns[i].format === "value" ? "chi_square" : row.format ?? plsDetailFormat(t.id, furtherFormat(t.id, t.columns[i].format));
          return `${formatNumber(key, v, guideKey(t.id, keys[r][i]), digits ?? undefined)}${starsOf(key, v)}`;
        }),
      ]),
      ...(PERSON_TABLES.includes(t.id) ? { onePerRow: true } : {}),
      ...(isOfPeople(t.id) ? { people: true } : {}),
      numbers,
      place: placeOf(result.analysis, t.id, shortName(t.id), locale),
      ...(t.subject ? { about: label(t.subject) } : {}),
      ...marksOf(t.id, numbers, judged, (k) => PROBABILITIES.has(k) && k !== "cvm_p", locale),
      ...ownMarks(result.notes.some((n) => n.code === "measures_impossible") && t.id === "fornell_larcker" ? "" : t.id, { columns: t.columns.map((c) => c.label), rows: t.rows.map((r) => r.label) }, numbers, structure, locale),
      of: { id: t.id, columns: t.columns.map((c) => c.id ?? c.format), rows: t.rows.map((r) => r.label.key), kinds: keys },
    };
  });
  const tables = written(inSpssOrder(result));
  figures.push(...tableFigures(result, tables, locale, figures));
  const plsDetail = describePlsDetail(result, { locale, label, format: formatNumber, ltr: (s) => ltr(s, locale), model: figures.find((f) => f.type === "structure") });
  const behind = {
    tables: [
      ...written(detailsOf(result)),
      // The whole page has this matrix with every axis in it.
      ...plsDetail.tables.filter((t) => !all || t.id !== "paths_square").map(({ id, ...t }) => ({ ...t, place: placeOf(result.analysis, id, t.title, locale), ...marksOf(id, t.numbers ?? [], (t.numbers ?? []).map((r) => r.map(() => (id === "htmt_square" ? "htmt" : id === "htmt2_square" ? "htmt2" : ""))), () => false, locale) })),
    ],
    figures: [...plsDetail.figures, ...predicted.figures].map(({ id, figure }) => ({ ...figure, place: placeOf(result.analysis, id, "", locale) })),
    notes: [...plsDetail.notes, ...predicted.notes],
  };
  if (structure) figures.forEach((f, i) => (figures[i] = { ...f, place: placeOf(result.analysis, f.type, "", locale) }));
  const explained = explainedIn(result.analysis, locale);
  const printed = all ? (result.analysis === "sem" ? describeSemPrintout : describePrintout)(result, { locale, label, format: formatNumber, whole: behind.figures.find((f) => f.type === "structure") }) : null;
  const printout = printed && {
    tables: [
      ...written((result.printout ?? []).filter((t) => t.id in PRINTOUT_TABLES || t.id in SEM_PRINTOUT_TABLES).map(asItIs)),
      ...printed.tables.map(({ id, kind, ...t }) => {
        const marked = kind ? marksOf(id, t.numbers ?? [], (t.numbers ?? []).map((r, i) => r.map((_, c) => (typeof kind === "string" ? kind : kind[i][c]))), () => false, locale) : {};
        const legend = [t.legend, marked.legend].filter(Boolean).join(" ");
        return { ...t, place: placeOf(result.analysis, id, t.title, locale), ...marked, ...(legend ? { legend } : {}) };
      }),
    ],
    figures: printed.figures.map(({ id, about, figure }) => ({ ...figure, place: { ...placeOf(result.analysis, id, "", locale), ...(about ? { tab: about } : {}) } })),
    notes: printed.notes,
  };

  const excluded = result.rowsTotal - result.rowsUsed;
  // The people of the other groups are not left out: the result says whom it is about.
  const leftOut = result.only ? [] : (result.leftOut ?? []);
  const inAll: Pair = result.only ? ["People in this group", "عدد الأشخاص في هذه المجموعة"] : ["Rows in the file", "عدد الصفوف في الملف"];
  const each = columnCounts(result);
  const perColumn: Pair = each && each[0] < each[1] ? [`${each[0]} to ${each[1]}`, `من ${each[0]} إلى ${each[1]}`] : [String(each?.[0]), String(each?.[0])];
  const footnotes = [
    isStudies(result) || isJoint(result)
      ? L(["Calculated from the published numbers of these studies, typed by the researcher.", "محسوب من الأرقام المنشورة لهذه الدراسات، وقد كتبها الباحث بنفسه."])
      : typed
      ? L([
          "Calculated from the numbers of a published study, typed by the researcher. The answers of its people were not available.",
          "محسوب من أرقام بحث منشور كتبها الباحث بنفسه. إجابات الأشخاص الأصلية غير متاحة.",
        ])
      : pairCounts(result)
      ? L([`${inAll[0]}: ${result.rowsTotal}. People behind each pair: ${peopleOf(result, "en")}, because some did not answer both columns.`, `${inAll[1]}: ${result.rowsTotal}. عدد المشاركين في كل ارتباط: ${peopleOf(result, "ar")}، لأن بعضهم لم يجب عن العمودين معًا.`])
      : each
      ? L([`${inAll[0]}: ${result.rowsTotal}. People behind each column: ${perColumn[0]}, because some did not answer all of them.`, `${inAll[1]}: ${result.rowsTotal}. عدد المشاركين في كل عمود: ${perColumn[1]}، لأن بعضهم لم يجب عن كل الأعمدة.`])
      : keepsEveryone(result)
      ? L(whoCounts(result, inAll))
      : locale === "ar"
      ? `${inAll[1]}: ${result.rowsTotal}. المستخدم: ${result.rowsUsed}. المستبعد لنقص الإجابات: ${excluded}.`
      : `${inAll[0]}: ${result.rowsTotal}. Used: ${result.rowsUsed}. Left out for missing answers: ${excluded}.`,
  ];
  if (result.details?.oneSided) footnotes.push(L(ONE_SIDED));
  // A second reader often judges only a part of the cases, on purpose.
  if (excluded > MANY_EXCLUDED * result.rowsTotal && result.analysis !== "readers") {
    // The counts of an axis are of the whole file, so they say nothing of one group or of a run without some rows.
    // The mean stands for a missing score with `fillMeans`. The axes inside a total are listed beside it, and a total can do without some of them.
    const all = result.only || result.leftOut?.length || result.details?.fillMeans ? [] : result.preparation.scores;
    const direct = all.some((s) => s.total) ? all.filter((s) => s.total) : all;
    const lost = direct.filter((s) => s.unscored > 0 && s.unscored <= excluded);
    const others = excluded - lost.reduce((n, s) => n + s.unscored, 0);
    const strict = lost.some((s) => !s.total && s.minAnswered < 1 && neededAnswers(s.minAnswered, s.items) === s.items);
    const share = Math.round((100 * excluded) / result.rowsTotal);
    const who = (own: Locale) =>
      lost.map((s) => {
        const needed = neededAnswers(s.minAnswered, s.items);
        return own === "ar"
          ? `${s.unscored} في «${s.name}» (المطلوب ${s.total ? "درجات" : "إجابات"} ${needed} من ${s.items}${s.total ? " محاور" : ""})`
          : `${s.unscored} in “${s.name}” (${s.total ? `scores in ${needed} of ${s.items} axes` : `${needed} of ${s.items} answers`} needed)`;
      });
    const many = L(keepsEveryone(result) ? [`${peopleKept(result).none} rows, more than 5%, have no answer to any item of this model. Check that these people are not different from the rest.`, `عدد الصفوف التي ليست فيها أي إجابة عن فقرات هذا النموذج ${ltr(String(peopleKept(result).none), locale)}، وهي أكثر من 5% من الصفوف. تأكد أن أصحابها لا يختلفون عن الباقين.`] : [
      `More than 5% of the rows were left out: ${excluded} of ${result.rowsTotal} (${share}%).${lost.length > 0 ? ` People without a score: ${who("en").join(", ")}.${lost.length > 1 ? " One person can be counted in more than one of them." : ""}${strict ? " Where all items are needed, one blank answer is enough to leave a person out." : ""}${others > 0 ? ` The rest, at least ${others}, lack an answer or a score in another column.` : ""}` : ""} Check that these people are not different from the rest.`,
      `تم استبعاد أكثر من 5% من الصفوف: ${excluded} من ${result.rowsTotal} (${share}%).${lost.length > 0 ? ` من لا درجة لهم: ${who("ar").join("، ")}.${lost.length > 1 ? " وقد يُحسب الشخص الواحد في أكثر من محور." : ""}${strict ? " وحيث تُطلب كل الفقرات، تكفي إجابة واحدة ناقصة لاستبعاد الشخص." : ""}${others > 0 ? ` أما الباقون، وعددهم ${others} على الأقل، فتنقصهم إجابة أو درجة في عمود آخر.` : ""}` : ""} تأكد أن أصحابها لا يختلفون عن الباقين.`,
    ]);
    footnotes.push(many);
    cautions.push(many);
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
  if (leftOut.length > 0) {
    const some = leftOut.slice(0, 20).join(locale === "ar" ? "، " : ", ") + (leftOut.length > 20 ? "..." : "");
    footnotes.push(
      locale === "ar"
        ? `هذه النتيجة وحدها محسوبة من دون ${leftOut.length} من صفوف الملف، للمقارنة: ${some}.`
        : `This result alone was calculated without ${leftOut.length} rows of the file, for comparison: ${some}.`,
    );
  }
  cautions.push(...semLimits(result, semTools));
  for (const part of [fair, semGroups, bias, further, six, classic, raters, more, later, survey, stronger]) cautions.push(...part.cautions);
  footnotes.push(...details.footnotes, ...tests.footnotes, ...limits.footnotes, ...six.footnotes, ...classic.footnotes, ...raters.footnotes, ...more.footnotes, ...later.footnotes, ...survey.footnotes, ...stronger.footnotes);
  const size = find("effect_size");
  // Sizes that cannot be below 0, beside the test that they belong to.
  const oneSided: Record<string, Pair> = {
    eta_squared: ["eta squared", "مربع إيتا"],
    partial_eta_squared: ["partial eta squared", "مربع إيتا الجزئي"],
    epsilon_squared: ["epsilon squared", "مربع إبسيلون"],
    kendall_w: ["Kendall's W", "معامل كندال (W)"],
    cramer_v: ["Cramér's V", "معامل كرامر (V)"],
  };
  const fromZero = size?.rows.findIndex((r) => r.label.key in oneSided) ?? -1;
  const ownTest = ["anova", "repeated_anova", "kruskal", "friedman"].map(find).find(Boolean);
  const ownP = find("chi_square") ? at(find("chi_square"), find("chi_square")!.rows.findIndex((r) => r.label.key === "pearson_chi2"), "p") : at(ownTest, 0, "p");
  if (fromZero >= 0 && at(size, fromZero, "ci_low") === 0 && (ownP ?? 1) < 0.05) {
    const [en, ar] = oneSided[size!.rows[fromZero].label.key];
    footnotes.push(
      L([
        `The interval of ${en} starts at 0 although the test is clear. This is not a mistake: the test looks at one side only, and the 95% interval at both.`,
        `فترة الثقة لقيمة ${ar} تبدأ من الصفر مع أن الاختبار واضح. وهذا ليس خطأ: الاختبار ينظر إلى جهة واحدة، وفترة الثقة 95% تنظر إلى الجهتين.`,
      ]),
    );
  }
  const noInterval = (t: ResultTable | undefined, value: string, high: string) =>
    t?.columns.some((c) => c.key === high) && t.rows.some((r, i) => (value !== "value" || r.label.key in oneSided) && (at(t, i, value) ?? 1) < 0.5 && at(t, i, high) === null);
  if (noInterval(size, "value", "ci_high") || noInterval(find("outcome_tests"), "eta_squared", "effect_high") || noInterval(find("between_effects"), "partial_eta2", "effect_high") || noInterval(find("mixed_tests"), "partial_eta2", "effect_high") || noInterval(find("manova_follow"), "partial_eta2", "effect_high")) {
    footnotes.push(
      L([
        "An effect size without an interval: the difference there is even smaller than chance alone usually makes it, and an interval cannot be worked out from that. This does not prove that there is no difference.",
        "حجم أثر بدون فترة ثقة: الفرق فيه أصغر حتى مما تصنعه الصدفة وحدها في العادة، ولا يمكن حساب فترة ثقة من ذلك. وهذا لا يثبت عدم وجود فرق.",
      ]),
    );
  }
  if (find("effect_size")?.rows.some((r) => r.label.key === "cohen_d")) {
    footnotes.push(L(["Cohen's d: first group minus second, divided by the pooled standard deviation.", "كوهين د: المجموعة الأولى ناقص الثانية، مقسومًا على الانحراف المعياري المشترك."]));
  }
  if (result.analysis === "correlation") {
    const names: Record<CorrelationMethod, Pair> = {
      pearson: ["Pearson correlation.", "معامل ارتباط بيرسون."],
      spearman: ["Spearman correlation.", "معامل ارتباط سبيرمان."],
      kendall: [
        "Kendall's tau-b. It is usually smaller than Pearson's or Spearman's number for the same answers, so their sizes cannot be compared. The intervals are approximate (Fieller, Hartley and Pearson, 1957).",
        "معامل ارتباط كندال (تاو-ب). قيمته في العادة أصغر من بيرسون وسبيرمان لنفس الإجابات، فلا يمكن مقارنة أحجامها. وفترات الثقة تقريبية (Fieller, Hartley & Pearson, 1957).",
      ],
    };
    const name = L(names[result.method]);
    const rows = result.completeRows
      ? L(["Only people who answered every chosen column are included.", "الحساب لمن أجاب عن كل الأعمدة المختارة فقط."])
      : L(["Each pair uses everyone who answered both.", "كل زوج محسوب لكل من أجاب عن العمودين."]);
    footnotes.push(`${name} ${rows}`);
  }
  if (result.robust && result.analysis === "regression") {
    footnotes.push(
      L([
        "The standard errors, t, p and intervals of the coefficients are robust (HC3), and allow the spread to differ between people. The analysis of variance table is the usual one.",
        "الأخطاء المعيارية وقيم ت والقيم الاحتمالية وفترات الثقة في جدول المعاملات متينة (HC3)، ولا تفترض تساوي التشتت بين الأشخاص. أما جدول تحليل التباين فهو الجدول المعتاد.",
      ]),
    );
  }
  if (find("factor_shares") || find("block_shares")) {
    footnotes.push(
      L([
        "Each factor as a whole: its test with all its groups together, and the share of the differences that no other factor explains (sr², the squared part correlation). VIF there counts a category as one factor; in the table of coefficients, the VIF of a group also depends on the group that it is compared with.",
        "كل عامل ككل: اختباره بكل فئاته معًا، ونصيبه من الاختلاف الذي لا يفسره أي عامل آخر (sr²، وهو مربع الارتباط شبه الجزئي). وقيمة VIF فيه تحسب عمود الفئات عاملًا واحدًا، أما في جدول المعاملات فقيمة VIF لكل فئة تتأثر أيضًا بالفئة المرجعية.",
      ]),
    );
  }
  if (question) {
    footnotes.push(
      L([
        "Answered by the linear regression. It assumes a straight-line relationship that is the same for everyone.",
        "الإجابة من نموذج الانحدار الخطي، وهو يفترض أن العلاقة خط مستقيم وأنها واحدة عند الجميع.",
      ]),
    );
    if (question.others.length > 0) {
      const names = question.others.join(locale === "ar" ? "، " : ", ");
      footnotes.push(L([`Other factors, kept at the averages of these people: ${names}.`, `العوامل الأخرى، وهي ثابتة عند متوسطات هؤلاء الأشخاص: ${names}.`]));
    }
    if (result.robust) footnotes.push(L(["Standard errors: HC3, which allow for unequal spread.", "الأخطاء المعيارية بطريقة HC3، وهي لا تفترض تساوي التشتت."]));
  }
  if (result.analysis === "prediction") {
    footnotes.push(
      L([`Linear regression on: ${noteNames("factor").join(", ")}.`, `انحدار خطي على: ${noteNames("factor").join("، ")}.`]),
      L([
        "One hidden at a time: leave-one-out cross-validation. R² here compares the misses with those of guessing the average of the people who were not hidden, so it can be below zero.",
        "إخفاء شخص في كل مرة: طريقة Leave-one-out. ومعامل التحديد هنا يقارن الأخطاء بأخطاء توقع متوسط الأشخاص غير المخفيين، لذلك قد يكون أقل من الصفر.",
      ]),
    );
    const [repeats] = noteNames("fold_repeats");
    if (repeats) {
      const [seed] = noteNames("fold_seed");
      footnotes.push(
        L([
          `A tenth hidden at a time: 10-fold cross-validation, the average of ${repeats} random divisions, seed ${seed}. The same file gives the same numbers every time.`,
          `إخفاء العُشر في كل مرة: طريقة ${ltr("10-fold", locale)}، بمتوسط ${ltr(repeats, locale)} تقسيمًا عشوائيًا وبداية ثابتة ${ltr(seed, locale)}، فنفس الملف يعطي نفس الأرقام كل مرة.`,
        ]),
      );
    }
    footnotes.push(
      L([
        "The test is too optimistic if the factors were picked after looking at their results, or if several rows belong to one person or one class.",
        "يكون الاختبار متفائلًا أكثر من اللازم إذا اختيرت العوامل بعد رؤية نتائجها، أو إذا كانت عدة صفوف لشخص واحد أو لفصل دراسي واحد.",
      ]),
    );
  }
  if (result.analysis === "descriptives" && find("descriptives")) {
    footnotes.push(L(["Quartiles use definition 6, the one SPSS documents.", "الربيعات محسوبة بالتعريف السادس، وهو المذكور في وثائق SPSS."]));
  }
  if (structure && result.analysis === "sem") footnotes.push(...semFootnotes(result, semTools));
  if (structure && result.analysis === "pls") {
    const [[samples], [seed]] = ["boot_samples", "boot_seed"].map(noteNames);
    footnotes.push(
      L([
        `Method: PLS-SEM with ${schemeOf(result)[0]}, on standardised items.`,
        `الطريقة: النمذجة بالمربعات الصغرى الجزئية (PLS-SEM) ب${schemeOf(result)[1]}، على فقرات معيارية.`,
      ]),
      L([
        `Standard errors and intervals: ${bootstrapOf(result)[0]}, ${samples} samples, seed ${seed}. t is the value divided by its standard error, and p uses the normal curve.`,
        `الخطأ المعياري وفترات الثقة بإعادة المعاينة (${bootstrapOf(result)[1]})، بعدد ${ltr(samples, locale)} عينة وبداية ثابتة ${ltr(seed, locale)}. قيمة ت هي القيمة مقسومة على خطئها المعياري، والقيمة الاحتمالية من التوزيع الطبيعي.`,
      ]),
    );
    const lost = leftOutSamples(result, (s) => ltr(s, locale));
    if (lost) footnotes.push(L(lost));
    if (structure.paths.length > 0 && structure.constructs.some((c) => !c.formative && (c.items.length > 1 || c.parts?.length))) {
      footnotes.push(L([
        "The errors in the answers to the items stay in the axes of PLS-SEM. So its arrows usually come out smaller than the relationships between the axes themselves, and the intervals do not allow for that.",
        "تبقى أخطاء القياس في إجابات الفقرات داخل محاور PLS-SEM. لذلك تظهر أسهمها عادة أصغر من العلاقات بين المحاور نفسها، وفترات الثقة لا تراعي ذلك.",
      ]));
    }
    // Their weights are not looked at (doubt_arrows() in pls.R). Counted by cautions.R in 1,200 files for each number of items.
    const free = structure.constructs.filter((c) => c.formative && (c.items.length > 1 || c.parts?.length)).map((c) => c.name);
    if (structure.paths.length > 0 && free.length > 0) {
      const names = free.join(locale === "ar" ? "، " : ", ");
      footnotes.push(L([
        `No check here looks at the weights of an axis that its items make up: ${names}. PLS-SEM chooses these weights most freely, so an arrow at such an axis can look significant although nothing is there. The more items the axis has, the more often. In made-up files this happened to an arrow from such an axis in about 12 of 100 with two items, 16 with three, 24 with five and 32 with seven, and not in 5.`,
        `لا يوجد هنا فحص لأوزان المحور الذي تكوّنه فقراته: ${names}. تختار طريقة PLS-SEM هذه الأوزان بحرية أكبر، فقد يظهر سهم عند هذا المحور دالًا مع أنه غير موجود. وكلما زاد عدد فقرات المحور تكرر ذلك أكثر. فقد حدث لسهم يخرج من محور كهذا في نحو 12 من كل 100 ملف تجريبي عندما كانت له فقرتان، و16 مع ثلاث فقرات، و24 مع خمس، و32 مع سبع، وليس في 5.`,
      ]));
    }
    if (find("pls_quality")) {
      footnotes.push(
        L([
          "Alpha here is the standardised one, so it may differ a little from the reliability analysis.",
          "ألفا هنا هي المعيارية، فقد تختلف قليلًا عن تحليل ثبات الاستبيان.",
        ]),
      );
    }
  }
  if (structure) {
    if (find("fornell_larcker")) {
      footnotes.push(L(["Fornell-Larcker: the diagonal is the square root of AVE, and the rest are correlations between the axes.", "فورنل-لاركر: القطر هو الجذر التربيعي لقيمة AVE، والباقي ارتباطات المحاور ببعضها."]));
      if (find("sem_measurement") && structure.paths.length > 0) {
        footnotes.push(L(["These come from the measurement model, the same axes and items without the arrows, because the arrows would only show the correlations that they allow.", "وهي من نموذج القياس، أي نفس المحاور والفقرات بدون الأسهم، لأن الأسهم لا تُظهر إلا الارتباطات التي تسمح بها."]));
      }
    }
    const second = find("htmt2");
    if (second) {
      footnotes.push(L(["HTMT2 answers the same question as HTMT with geometric means instead of averages, so it does not assume that all items of an axis load equally. The usual guides are the same.", "يجيب HTMT2 عن نفس سؤال HTMT بالمتوسط الهندسي بدل المتوسط الحسابي، فلا يفترض تساوي تشبعات فقرات المحور. والحدود المعتادة هي نفسها."]));
      if (second.rows.some((r) => r.cells[0] === null)) {
        footnotes.push(L(["HTMT2 is missing where two items of the same axis have no correlation at all.", "لا تظهر قيمة HTMT2 إذا كانت فقرتان من نفس المحور بلا أي ارتباط."]));
      }
    }
    for (const { name, formative, parts } of result.analysis === "pls" ? madeOfAxes(structure) : []) {
      const names = parts.join(locale === "ar" ? "، " : ", ");
      footnotes.push(
        L([
          `“${name}” is made of axes: ${names}. It was estimated in two steps (the disjoint two-stage approach): first the model with these axes in its place, then with their scores as its items${formative ? ", which make it up" : ""}. Every sample of the intervals repeats both steps.`,
          `«${name}» محور مكوَّن من محاور: ${names}. حُسب على مرحلتين (Disjoint two-stage): الأولى والمحاور الداخلية مكانه في النموذج، والثانية ودرجاتها هي فقراته${formative ? " التي تكوّنه" : ""}. وكل عينة من عينات فترات الثقة تعيد المرحلتين.`,
        ]),
      );
    }
    const formative = structure.constructs.filter((c) => c.formative && !c.parts?.length).map((c) => c.name);
    if (formative.length > 0) {
      const names = formative.join(locale === "ar" ? "، " : ", ");
      footnotes.push(L([`Made up of their items (formative), so reliability does not apply: ${names}.`, `محاور تكوّنها فقراتها (نموذج تكويني)، فلا ينطبق عليها الثبات: ${names}.`]));
    }
  }
  footnotes.push(...routesReport.footnotes, ...changing.footnotes, ...plsDetail.footnotes, ...plsMore.footnotes, ...further.footnotes, ...fair.footnotes, ...semGroups.footnotes, ...bias.footnotes);
  const asNumbers = answersAsNumbers(result, (s) => ltr(s, locale));
  if (asNumbers) footnotes.push(L(asNumbers));
  if (model && (result.analysis === "mediation" || result.analysis === "moderation")) {
    const [samples] = noteNames("boot_samples");
    if (samples) {
      const [seed] = noteNames("boot_seed");
      footnotes.push(
        L([
          `Standard errors and intervals of the indirect relationships: ${bootstrapOf(result)[0]}, ${samples} samples, seed ${seed}. The same file gives the same numbers every time.`,
          `الخطأ المعياري وفترات الثقة للعلاقات غير المباشرة بإعادة المعاينة (${bootstrapOf(result)[1]})، بعدد ${ltr(samples, locale)} عينة وبداية ثابتة ${ltr(seed, locale)}، فنفس الملف يعطي نفس الأرقام كل مرة.`,
        ]),
      );
      const lost = leftOutSamples(result, (s) => ltr(s, locale), [", usually because a group is very small", "، والسبب في العادة أن إحدى المجموعات صغيرة جدًا"]);
      if (lost) footnotes.push(L(lost));
      if (!isModeratedMediation(result) || find("effects")) footnotes.push(
        noteNames("partly_standardised").length > 0
          ? L(["Standardised values: in standard deviations of the result, because the factor has only two values.", "القيم المعيارية بوحدة الانحراف المعياري للنتيجة، لأن العامل له قيمتان فقط."])
          : L(["Standardised values: in standard deviations of the factor and the result.", "القيم المعيارية بوحدة الانحراف المعياري للعامل والنتيجة."]),
      );
    }
    const centred = noteNames("centred");
    if (centred.length > 0) {
      const names = centred.join(locale === "ar" ? "، " : ", ");
      footnotes.push(
        L([
          `Measured from their mean inside the model: ${names}. This changes only the coefficients that stand alone, not the interaction.`,
          `أعمدة حُسبت من متوسطها داخل النموذج: ${names}. هذا يغير المعاملات المنفردة فقط، ولا يغير التفاعل.`,
        ]),
      );
    }
    if (find("conditional")?.rows.some((r) => /^p\d+$/.test(r.label.key))) {
      footnotes.push(
        L([
          "Low, middle and high are the 16th, 50th and 84th percentiles.",
          "منخفض ومتوسط ومرتفع هي المئينات 16 و50 و84.",
        ]),
      );
    }
    if (find("regions")) {
      footnotes.push(L(["The ranges cover only the values that people in the file have.", "المدى يغطي فقط القيم الموجودة عند الناس في الملف."]));
    }
    footnotes.push(
      result.robust
        ? L(["Standard errors: HC3, which allow for unequal spread.", "الأخطاء المعيارية بطريقة HC3، وهي لا تفترض تساوي التشتت."])
        : L(["Standard errors assume equal spread of the errors.", "الأخطاء المعيارية تفترض تساوي تشتت الأخطاء."]),
    );
  }
  if (theory) footnotes.push(...theory.footnotes);
  if (map) {
    footnotes.push(
      L([
        "Ordinary regression with straight-line relationships; the standard errors assume equal spread of the errors.",
        "انحدار خطي عادي يفترض علاقات مستقيمة، والأخطاء المعيارية تفترض تساوي تشتت الأخطاء.",
      ]),
      L([
        "Missing causes: the method of Cinelli and Hazlett (2020). An empty cell means that no strength up to 100 times is enough.",
        "الأسباب الناقصة بطريقة سينيلي وهازلت (Cinelli & Hazlett, 2020). الخلية الفارغة تعني أن أي قوة حتى 100 مرة لا تكفي.",
      ]),
    );
    if (find("map_checks")) {
      footnotes.push(
        L([
          "Pairs without an arrow: partial correlation. Where a column holds categories, r shows strength only. Each pair uses everyone who answered its columns.",
          "الأعمدة التي لا سهم بينها: ارتباط جزئي. عندما يكون العمود فئات، تبين r القوة فقط دون اتجاه. وكل زوج محسوب لكل من أجاب عن أعمدته.",
        ]),
      );
    }
  }
  footnotes.push(...shaken.footnotes);
  footnotes.push(...modelChecks(result).map(L));
  if (result.missingCodes.length > 0) {
    const codes = result.missingCodes.map((m) => `${m.column} (${ltr(String(m.value), locale)})`).join(locale === "ar" ? "، " : ", ");
    footnotes.push(locale === "ar" ? `قيم اعتُبرت بلا إجابة: ${codes}.` : `Values treated as no answer: ${codes}.`);
  }
  const comma = locale === "ar" ? "، " : ", ";
  const { codings, themes = [], reversed, scores, joined, excluded: peopleOut, differences = [], mended = [] } = result.preparation;
  const ofCells = mended.map((m) => sayMended(m, locale));
  footnotes.push(...ofCells);
  if (peopleOut) {
    const parts = peopleOut.answers.map((a) => `${whoIsOut(a.column, a, locale)} (${a.count})`);
    if (peopleOut.rows.length > 0) {
      const some = peopleOut.rows.slice(0, 20).join(comma) + (peopleOut.rows.length > 20 ? "..." : "");
      parts.push(locale === "ar" ? `صفوف من الملف عددها ${peopleOut.rows.length} (${some})` : `${peopleOut.rows.length} rows of the file (${some})`);
    }
    footnotes.push(
      locale === "ar"
        ? `أشخاص تُركوا خارج كل التحليلات بقرار الباحث، وعددهم ${peopleOut.total}: ${parts.join(comma)}.`
        : `People left out of every analysis by the researcher's decision (${peopleOut.total}): ${parts.join(comma)}.`,
    );
  }
  if (joined) {
    const [a, b] = joined.roles;
    const out = joined.leftOut + joined.otherRows;
    footnotes.push(
      locale === "ar"
        ? `كل صف هنا هو وحدة واحدة من «${joined.unit}» أجاب عنها شخصان: ${a} و${b}. عدد الوحدات: ${joined.units}.${out > 0 ? ` وحدات لم تدخل لأنه لا يوجد فيها شخص واحد لكل صفة: ${joined.leftOut}. صفوف بلا وحدة أو بصفة أخرى: ${joined.otherRows}.` : ""} القيمة التي ليس بعدها اسم الصفة هي متوسط الشخصين.`
        : `Each row here is one unit of “${joined.unit}” with two people: ${a} and ${b}. Units: ${joined.units}.${out > 0 ? ` Units left out because they do not have one person in each role: ${joined.leftOut}. Rows without a unit or with another role: ${joined.otherRows}.` : ""} A value without a role after its name is the mean of the two people.`,
    );
  }
  if (joined && differences.length > 0) {
    const [a, b] = joined.roles;
    footnotes.push(locale === "ar" ? `الفرق هنا = ${a} ناقص ${b}، فإذا كان موجبًا فدرجة ${a} أعلى.` : `A difference here is ${a} minus ${b}, so a positive one means that ${a} is higher.`);
    if (differences.some((d) => d.absolute)) {
      footnotes.push(L(["The size of a difference leaves out its direction.", "حجم الفرق يُحسب من دون النظر إلى من منهما الأعلى."]));
    }
  }
  for (const answers of codings) {
    const text = answers.map((a) => `${a.text} = ${a.value === null ? L(["no answer", "بلا إجابة"]) : ltr(String(a.value), locale)}`).join(comma);
    footnotes.push(locale === "ar" ? `أرقام الإجابات: ${text}.` : `Numbers of the answers: ${text}.`);
  }
  for (const { question: asked, second, read, unread } of themes) {
    footnotes.push(
      locale === "ar"
        ? `أفكار «${asked}» علّم عليها ${second ? "القارئ الثاني" : "الباحث"} بعد قراءة الإجابات. إجابات مقروءة: ${read}. إجابات لم تُقرأ ولم تدخل: ${unread}.`
        : `The ideas in “${asked}” were ticked by ${second ? "a second reader" : "the researcher"} while reading the answers. Read: ${read}. Not read, and left out: ${unread}.`,
    );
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
    const share = ltr(leastShare(s.minAnswered, s.items), locale);
    if (s.total) {
      footnotes.push(
        locale === "ar"
          ? `«${s.name}»: متوسط درجات محاور عددها ${s.items}، ولكل محور الوزن نفسه، لمن له درجة في ${share} منها على الأقل. درجات محسوبة من بعض المحاور: ${s.partial}. بلا درجة: ${s.unscored}.`
          : `“${s.name}”: the mean of the scores of ${s.items} axes, each with the same weight, for people with a score in at least ${share} of them. From part of the axes: ${s.partial}. Without a score: ${s.unscored}.`,
      );
      continue;
    }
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
    for (const bands of levelLimits(result, locale)) {
      footnotes.push(
        locale === "ar"
          ? `حدود المستويات (عُرف وصفي شائع، وليست اختبارًا): ${bands}.`
          : `Limits of the levels (a common descriptive convention, not a test): ${bands}.`,
      );
    }
  }
  const copy = result.dataName ? L([`, called “${result.dataName}”`, `، باسم «${result.dataName}»`]) : "";
  const sheet = (result.sheet ? ` (${result.sheet})` : "") + copy;
  // The day and the hour of the person, who may be hours away from the clock that the core writes. Swedish dates are 2026-12-25.
  const ran = new Date(result.ranAt);
  const day = Number.isNaN(ran.getTime()) ? result.ranAt.slice(0, 10) : ran.toLocaleDateString("sv-SE");
  const hash = result.fileSha256.slice(0, 12);
  const source = result.fileName || L(["not named", "غير مسمى"]);
  footnotes.push(
    typed
      ? (isStudies(result) || isJoint(result)) && !result.fileName
        ? L([
            `Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion} on ${day}.`,
            `الحساب ببرنامج R إصدار ${ltr(result.rVersion, locale)} وThesis Studio إصدار ${ltr(result.appVersion, locale)} بتاريخ ${ltr(day, locale)}.`,
          ])
        : L([
          `Source: ${source}. Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion} on ${day}.`,
          `المصدر: ${source}. الحساب ببرنامج R إصدار ${ltr(result.rVersion, locale)} وThesis Studio إصدار ${ltr(result.appVersion, locale)} بتاريخ ${ltr(day, locale)}.`,
        ])
      : locale === "ar"
      ? `الملف: ${result.fileName}${sheet}، بصمته ${ltr(hash, locale)}. الحساب ببرنامج R إصدار ${ltr(result.rVersion, locale)} وThesis Studio إصدار ${ltr(result.appVersion, locale)} بتاريخ ${ltr(day, locale)}.`
      : `File: ${result.fileName}${sheet}, fingerprint ${hash}. Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion} on ${day}.`,
  );

  const about = furtherAbout(result, locale) ?? (structure
    ? axesNamed(structure.constructs.map((c) => c.name), locale)
    : map
      ? [map.nodes[map.focal].name, outcome].join(comma)
      : model
    ? [model.focal, ...model.mediators, ...(model.moderator ? [model.moderator] : []), outcome].join(comma)
    : result.analysis === "shake" && result.shake
      ? shakeAbout(result).join(comma)
    : scale?.name
      ? scale.name
    : result.analysis === "repeated"
      ? (result.tables[0]?.rows.map((r) => label(r.label)) ?? []).join(comma)
      : result.analysis === "pair_links"
        ? resultOfPair(result, locale)
        : [result.outcome, result.analysis === "manova" ? manovaGroups(result).join(" × ") : question ? question.factor : [result.group, result.second].filter(Boolean).join(" × ")].filter(Boolean).join(result.analysis === "association" ? " × " : locale === "ar" ? " حسب " : " by ") || columnsNamed(result, locale));
  const title = L(structure && result.analysis === "sem" ? semTitle(structure) : isStudies(result) ? STUDIES_TITLE : isJoint(result) ? JOINT_TITLE : (!typed && pairedTitle(result)) || TITLES[typed ? "published" : result.analysis]);
  const without = leftOut.length > 0 ? L([` (without ${leftOut.length} people)`, ` (من دون أشخاص عددهم ${leftOut.length})`]) : apartName(result);
  const facts: [string, string][] = [
    ...(result.fileName ? [[L(typed ? ["Source", "المصدر"] : ["Data file", "ملف البيانات"]), `${result.fileName}${sheet}`] as [string, string]] : []),
    ...(typed ? [] : pairCounts(result) ? [[L(["People in each pair", "عدد المشاركين في كل ارتباط"]), peopleOf(result, locale)] as [string, string]] : each ? [[L(["People in each column", "عدد المشاركين في كل عمود"]), L(perColumn)] as [string, string]] : [[L(["People used", "عدد المستخدم"]), L([`${result.rowsUsed} of ${result.rowsTotal}`, `${ltr(String(result.rowsUsed), locale)} من ${ltr(String(result.rowsTotal), locale)}`])] as [string, string]]),
    [L(["Calculated on", "تاريخ الحساب"]), Number.isNaN(ran.getTime()) ? day : ran.toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "long", timeStyle: "short" })],
    [L(["Programs", "البرامج"]), `Thesis Studio ${result.appVersion}, R ${result.rVersion}`],
  ];
  const judged = inSpssOrder(result).some((t) => t.columns.some((c) => PROBABILITIES.has(c.format)) || t.rows.some((r) => PROBABILITIES.has(r.format ?? "")));
  const intervals = [...new Set(tables.flatMap((t) => [...t.headers, ...t.rows.map((r) => r[0])].flatMap((h) => /فترة الثقة (\d+%)|(\d+%) CI/.exec(h)?.slice(1).filter(Boolean) ?? [])))];
  const aside = intervalBesideP(result);
  if (aside) footnotes.push(L(aside));
  const [[drawnTimes], [drawnFrom]] = ["boot_samples", "boot_seed"].map(noteNames);
  const how: [string, string][] = [
    ...(judged ? [[L(["Significance level", "مستوى الدلالة"]), L(result.details?.oneSided ? ["0.05, one-sided", "0.05 من طرف واحد"] : ["0.05, two-sided", "0.05 من طرفين"])] as [string, string]] : []),
    ...(intervals.length > 0 ? [[L(["Confidence intervals", "فترات الثقة"]), intervals.map((x) => ltr(x === "95%" ? `${intervalPercent(result)}%` : x, locale)).join(comma)] as [string, string]] : []),
    ...(drawnTimes && ["mediation", "pls", "sem"].includes(result.analysis)
      ? [[L(["Bootstrap", "إعادة المعاينة"]), L([`${drawnTimes} samples, ${bootstrapOf(result)[0]}, seed ${drawnFrom} (${seedWord(result)[0].toLowerCase()})`, `${ltr(drawnTimes, locale)} عينة، ${ltr(bootstrapOf(result)[1], locale)}، والبداية ${ltr(drawnFrom, locale)} (${seedWord(result)[1]})`])] as [string, string]]
      : []),
    ...(isOrdered(result) ? [[L(["Answers", "الإجابات"]), L(["Taken as an order (WLSMV)", "مأخوذة كترتيب (WLSMV)"])] as [string, string]] : []),
    ...(keepsEveryone(result) ? [[L(["Missing answers", "الإجابات الناقصة"]), L(KEPT)] as [string, string]] : []),
    ...(result.details?.fillMeans ? [[L(["Missing answers", "الإجابات الناقصة"]), L(["The mean of the column", "متوسط العمود"])] as [string, string]] : []),
    ...(result.analysis === "pls" ? [[L(["Weighting scheme", "مخطط الأوزان"]), L(schemeOf(result))] as [string, string]] : []),
    ...facts,
    ...(typed || !hash ? [] : [[L(["Fingerprint of the file", "بصمة الملف"]), ltr(hash, locale)] as [string, string]]),
  ];
  return {
    locale,
    title: (about ? `${title}: ${about}` : title) + without,
    ...(about ? { heading: { name: title, about: about + without } } : {}),
    paragraphs,
    ...(cautions.length > 0 ? { cautions } : {}),
    tables,
    footnotes: starsExplained(footnotes, tables, locale),
    ...(ofCells.length > 0 ? { ofCells } : {}),
    facts,
    how,
    ...(result.dataName ? { from: L([`Data: “${result.dataName}”`, `البيانات: «${result.dataName}»`]) } : {}),
    ...(figures.length > 0 ? { figures } : {}),
    ...(behind.tables.length + behind.figures.length > 0 ? { more: behind } : {}),
    ...(printout && printout.tables.length > 0 ? { printout } : {}),
    ...(explained ? { explained } : {}),
  };
}
