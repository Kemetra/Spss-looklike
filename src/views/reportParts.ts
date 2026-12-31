import { PRODUCT_GUIDE } from "./plsModeratedReport";
import type { AnalysisKind, CellMark, Place, Structure } from "../types/dataAnalysis";
import { predictMarks } from "./plsPredictReport";

/** The parts, cards and tabs of the report that opens in a browser, and the marks beside its numbers. */
type Pair = readonly [en: string, ar: string];

const MATRIX: Pair = ["Matrix", "مصفوفة"];
const LIST: Pair = ["List", "قائمة"];
const SAMPLES: Pair = ["Bootstrap", "إعادة المعاينة"];
const SCORES: Pair = ["Scores", "الدرجات"];
const JOINED: Pair = ["Correlations", "الارتباطات"];
const SEEN: Pair = ["Descriptives", "الوصف الإحصائي"];
const DRAWN: Pair = ["Drawing", "رسم"];
const RAW: Pair = ["Matrix, unstandardised", "مصفوفة غير معيارية"];
const STANDARD: Pair = ["Standardised", "بالقيم المعيارية"];
const ROBUST: Pair = ["Robust errors (MLR)", "بأخطاء معيارية متينة (MLR)"];
const VS_AVERAGE: Pair = ["Model vs. average (IA)", "النموذج مقابل المتوسط (IA)"];
const VS_LINES: Pair = ["Model vs. linear model (LM)", "النموذج مقابل الانحدار الخطي (LM)"];
/** Drawings that stand under the tabs, always in sight. */
const BELOW: Pair = ["", ""];
/** One matrix of a model that is fitted to covariances. */
const searched = (id: string): [tab: Pair, ...ids: string[]][] => [
  [["Estimated", "القيم المقدَّرة"], `${id}_found`],
  [["Design", "التصميم"], `${id}_numbers`],
  [["Starting values", "قيم البداية"], `${id}_start`],
];

/**
 * The report of a model, in the order that programs for such models print it: the drawing, the results, their quality, the samples,
 * the calculation and the data. Each part has cards, and each card has tabs with the ids of its tables and drawings.
 */
const MODEL_LAYOUT: [part: Pair, cards: [card: Pair, tabs: [tab: Pair, ...ids: string[]][]][]][] = [
  [
    ["The model", "النموذج"],
    [
      [
        ["Path model", "رسم النموذج"],
        [
          [["Coefficients and loadings", "المعاملات والتشبعات"], "whole_model"],
          [["t values", "قيم ت (t)"], "whole_model_t"],
          [["z values", "قيم z"], "whole_model_z"],
          [["Axes only", "المحاور فقط"], "structure"],
          [["Items and axes", "الفقرات والمحاور"], "measurement"],
        ],
      ],
    ],
  ],
  [
    ["Final results", "النتائج النهائية"],
    [
      [["Path coefficients", "معاملات المسار (العلاقات المباشرة)"], [[MATRIX, "paths_square"], [RAW, "paths_raw_square"], [LIST, "pls_paths", "sem_paths"], [ROBUST, "sem_paths_robust"], [SAMPLES, "pls_paths_boot"], [BELOW, "paths_forest"]]],
      [
        ["Indirect effects", "العلاقات غير المباشرة"],
        [
          [["Each route", "كل مسار"], "pls_indirect", "sem_indirect"],
          [["Together: matrix", "المجموع: مصفوفة"], "indirect_square"],
          [["Together: list", "المجموع: قائمة"], "pls_total_indirect", "sem_total_indirect"],
          [SAMPLES, "pls_indirect_boot", "pls_total_indirect_boot"],
        ],
      ],
      [["Moderation", "المتغير المعدِّل"], [[LIST, "pls_moderation"], [["Simple slopes", "العلاقة عند قيم المعدِّل"], "pls_slopes"], [SAMPLES, "pls_moderation_boot"]]],
      [["Total effects", "العلاقات الكلية"], [[MATRIX, "total_square"], [RAW, "total_raw_square"], [LIST, "pls_total", "sem_total", "total_list"], [SAMPLES, "pls_total_boot"], [BELOW, "total_forest"]]],
      [["Outer loadings", "تشبعات الفقرات"], [[MATRIX, "loadings_square"], [LIST, "pls_loadings"], [SAMPLES, "pls_loadings_boot"], [DRAWN, "loadings_forest"]]],
      [["Factor loadings", "تشبعات الفقرات على العوامل"], [[MATRIX, "sem_loadings_square"], [RAW, "sem_loadings_raw_square"], [LIST, "sem_loadings", "sem_parts"], [ROBUST, "sem_loadings_robust"], [DRAWN, "sem_loadings_forest"]]],
      [
        ["Factors", "المحاور (العوامل)"],
        [
          [["Relationships: list", "الارتباطات: قائمة"], "sem_joined"],
          [["Unexplained parts of two axes", "الأجزاء غير المفسَّرة في محورين"], "sem_rests"],
          [["Relationships: matrix", "الارتباطات: مصفوفة"], "sem_axes_joined"],
          [["Covariances: matrix", "التغاير: مصفوفة"], "sem_axes_covariance"],
          [["Variances and covariances", "التباين والتغاير"], "sem_axes_robust"],
          [["Scores: Thurstone", "الدرجات: Thurstone"], "sem_scores_thurstone"],
          [["Scores: Bartlett", "الدرجات: Bartlett"], "sem_scores_bartlett"],
          [["Scores: ten Berge", "الدرجات: ten Berge"], "sem_scores_berge"],
        ],
      ],
      [
        ["Indicator error terms", "أخطاء الفقرات"],
        [
          [LIST, "sem_errors_robust"],
          [["Covariances", "التغاير"], "sem_errors_covariance"],
          [JOINED, "errors_joined"],
          [["Correlated errors", "الأخطاء المرتبطة"], "sem_errors"],
          [["Usual errors", "بالأخطاء المعيارية المعتادة"], "sem_variances"],
        ],
      ],
      [
        ["Indicator data", "بيانات الفقرات والنموذج"],
        [
          [["Correlations in the answers", "الارتباطات في الإجابات"], "sem_items_joined"],
          [["Correlations behind the answers", "الارتباطات خلف الإجابات"], "sem_behind"],
          [["Correlations from the model", "الارتباطات من النموذج"], "sem_items_given_joined"],
          [["Covariances in the answers", "التغاير في الإجابات"], "sem_items_covariance"],
          [["Covariances from the model", "التغاير من النموذج"], "sem_items_given"],
          [["Normality (Mardia)", "التوزيع الطبيعي (Mardia)"], "sem_mardia"],
          [["Normality as in AMOS", "التوزيع الطبيعي كما في AMOS"], "sem_normality"],
        ],
      ],
      [["Outer weights", "أوزان الفقرات"], [[MATRIX, "weights_square"], [LIST, "pls_item_weights", "pls_weights"], [SAMPLES, "pls_weights_boot"], [DRAWN, "weights_forest"]]],
      [["Latent variables", "درجات المحاور"], [[SCORES, "pls_scores"], [JOINED, "pls_joined"], [SEEN, "pls_scores_seen"], [["Correlations: bootstrap", "الارتباطات: إعادة المعاينة"], "pls_joined_boot"]]],
      [
        ["Residuals", "البواقي"],
        [
          [["Items", "الفقرات"], "pls_item_left"],
          [["Items: correlations", "الفقرات: ارتباطات"], "pls_item_left_joined"],
          [["Items: descriptives", "الفقرات: وصف"], "pls_item_left_seen"],
          [["Axes", "المحاور"], "pls_result_left"],
          [["Axes: correlations", "المحاور: ارتباطات"], "pls_result_left_joined"],
          [["Axes: descriptives", "المحاور: وصف"], "pls_result_left_seen"],
        ],
      ],
    ],
  ],
  [
    ["Quality criteria", "معايير الجودة"],
    [
      [["R-square", "معامل التحديد (R²)"], [[LIST, "pls_r2", "sem_r2"], [SAMPLES, "pls_r2_boot"], [BELOW, "r2_bars", "adj_r2_bars"]]],
      [["f-square", "حجم الأثر (f²)"], [[MATRIX, "f2_square"], [LIST, "f2_list"], [SAMPLES, "pls_f2_boot"], [BELOW, "f2_bars"]]],
      [
        ["Construct reliability and validity", "الثبات والصدق التقاربي"],
        [[LIST, "pls_quality", "sem_quality", "sem_made"], [["Raw and standardised", "أصلي ومعياري"], "sem_quality_two"], [SAMPLES, "pls_quality_boot"], [BELOW, "alpha_bars", "rho_a_bars", "rho_c_bars", "ave_bars"]],
      ],
      [
        ["Discriminant validity", "الصدق التمايزي"],
        [
          [["HTMT: matrix", "HTMT: مصفوفة"], "htmt_square"],
          [["HTMT: list", "HTMT: قائمة"], "htmt"],
          [["HTMT2: matrix", "HTMT2: مصفوفة"], "htmt2_square"],
          [["HTMT2: list", "HTMT2: قائمة"], "htmt2"],
          [["Fornell-Larcker", "فورنل-لاركر"], "fornell_larcker"],
          [["Fornell-Larcker: inner axes", "فورنل-لاركر: المحاور الداخلية"], "fornell_larcker_parts"],
          [["Cross-loadings", "التشبعات المتقاطعة"], "cross_loadings"],
          [["HTMT: bootstrap", "HTMT: إعادة المعاينة"], "pls_htmt_boot"],
          [BELOW, "htmt_forest", "htmt2_forest"],
        ],
      ],
      [
        ["Collinearity statistics (VIF)", "التداخل الخطي (VIF)"],
        [
          [["Items", "الفقرات"], "item_vif_list"],
          [["Axes: matrix", "المحاور: مصفوفة"], "vif_square"],
          [["Axes: list", "المحاور: قائمة"], "vif_list"],
          [["Items: bootstrap", "الفقرات: إعادة المعاينة"], "pls_item_vif_boot"],
          [["Axes: bootstrap", "المحاور: إعادة المعاينة"], "pls_vif_boot"],
        ],
      ],
      [
        ["Model fit", "مطابقة النموذج للبيانات"],
        [
          [["All measures", "كل المؤشرات"], "sem_fit_all"],
          [["Fit measures", "أهم المؤشرات"], "sem_fit"],
          [["Chi-square", "مربع كاي"], "sem_test"],
          [["Measurement model", "نموذج القياس"], "sem_measurement"],
          [["Who counts", "من يدخل في الحساب"], "sem_people"],
          [["This model", "هذا النموذج"], "pls_fit"],
          [["As common factors", "كعوامل مشتركة"], "pls_fit_factors"],
          [SAMPLES, "pls_fit_boot"],
        ],
      ],
      [["Model selection criteria", "معيار المفاضلة بين النماذج"], [[LIST, "bic_list"]]],
      [["Residual covariance matrix", "البواقي: الفرق بين الإجابات والنموذج"], [[JOINED, "sem_left_joined"], [["Covariances", "التغاير"], "sem_left"]]],
      [
        ["Modification indices", "ما لم يشرحه النموذج (مؤشرات التعديل)"],
        [
          [["Largest: errors of two items", "الأكبر: أخطاء فقرتين"], "sem_add_errors"],
          [["Largest: an item with another axis", "الأكبر: فقرة مع محور آخر"], "sem_add_loadings"],
          [["Largest: arrows", "الأكبر: أسهم"], "sem_add_paths"],
          [["Largest: unexplained parts of two axes", "الأكبر: الأجزاء غير المفسَّرة في محورين"], "sem_add_rests"],
          [["All: an item with another axis", "الكل: فقرة مع محور آخر"], "sem_all_loadings"],
          [["All: errors of two items", "الكل: أخطاء فقرتين"], "sem_all_errors"],
          [["All: arrows", "الكل: أسهم"], "sem_all_paths"],
          [["All: unexplained parts of two axes", "الكل: الأجزاء غير المفسَّرة في محورين"], "sem_all_rests"],
        ],
      ],
    ],
  ],
  [
    ["Prediction", "توقع أشخاص لم يرهم النموذج"],
    [
      [["PLSpredict MV summary", "توقع الفقرات"], [[["Overview", "الملخص"], "pls_predict"], [["Errors: descriptives", "وصف الأخطاء"], "pls_predict_items_left_seen"], [["Predictions: descriptives", "وصف القيم المتوقعة"], "pls_predict_items_seen"], [BELOW, "q2_predict_bars"]]],
      [["PLSpredict LV summary", "توقع المحاور"], [[["Overview", "الملخص"], "pls_predict_axes"], [["Errors: descriptives", "وصف الأخطاء"], "pls_predict_axes_left_seen"], [["Predictions: descriptives", "وصف القيم المتوقعة"], "pls_predict_axes_seen"]]],
      [["CVPAT LV summary", "اختبار التوقع للمحاور"], [[VS_AVERAGE, "pls_cvpat_average"], [VS_LINES, "pls_cvpat_lines"]]],
      [["CVPAT MV summary", "اختبار التوقع للفقرات"], [[VS_AVERAGE, "pls_cvpat_items_average"], [VS_LINES, "pls_cvpat_items_lines"]]],
      [["MV predictions and errors", "التوقع والخطأ لكل شخص: الفقرات"], [[["Errors", "الأخطاء"], "pls_predict_items_left"], [["Predictions", "القيم المتوقعة"], "pls_predict_items"]]],
      [["LV predictions and errors", "التوقع والخطأ لكل شخص: المحاور"], [[["Errors", "الأخطاء"], "pls_predict_axes_left"], [["Predictions", "القيم المتوقعة"], "pls_predict_axes_given"]]],
    ],
  ],
  [
    ["More about the results", "تحليلات إضافية"],
    [
      [["Importance-performance map (constructs)", "خريطة الأهمية والأداء للمحاور"], [[LIST, "pls_importance"], [STANDARD, "importance_std"], [BELOW, "priorities"]]],
      [["Importance-performance map (indicators)", "خريطة الأهمية والأداء للفقرات"], [[LIST, "pls_item_importance"], [["Total effects: matrix", "الأثر الكلي: مصفوفة"], "items_total_100_square"], [["Total effects, standardised", "الأثر الكلي المعياري"], "items_total_square"], [BELOW, "item_priorities"]]],
      [["Performance", "المستوى من 100"], [[["Axes", "المحاور"], "pls_axis_levels"], [["Items", "الفقرات"], "pls_item_levels"], [["Scores from 0 to 100", "الدرجات من 0 إلى 100"], "pls_scores_100"], [["Path coefficients", "معاملات المسار"], "paths_100_square"], [["Total effects", "العلاقات الكلية"], "total_100_square"], [BELOW, "axis_level_bars"]]],
      [
        ["Comparison of the two groups", "مقارنة المجموعتين"],
        [
          [["Relationships", "العلاقات"], "pls_group_paths"],
          [["Same meaning?", "تكافؤ القياس"], "pls_invariance"],
          [["The groups", "المجموعتان"], "pls_group_sizes"],
        ],
      ],
      [
        ["Comparison of the groups", "مقارنة المجموعات"],
        [
          [["Does each relationship differ?", "هل تختلف كل علاقة؟"], "sem_group_paths"],
          [["What each step costs", "ما تكلفه كل خطوة"], "sem_group_changes"],
          [["Fit at each step", "الملاءمة في كل خطوة"], "sem_group_steps"],
          [["In each group", "في كل مجموعة"], "sem_group_arrows"],
          [["The groups", "المجموعات"], "sem_group_sizes"],
        ],
      ],
    ],
  ],
  [
    ["Histograms", "رسوم التوزيع"],
    [
      [["Path coefficients: histogram", "توزيع معاملات المسار"], [[BELOW, "spread"]]],
      [["Total effects: histogram", "توزيع العلاقات الكلية"], [[BELOW, "total_spread"]]],
      [["Outer weights: histogram", "توزيع أوزان الفقرات"], [[BELOW, "weights_spread"]]],
      [["MV error histogram", "توزيع أخطاء توقع الفقرات"], [[BELOW, "predict_items_spread"]]],
      [["LV error histogram", "توزيع أخطاء توقع المحاور"], [[BELOW, "predict_axes_spread"]]],
    ],
  ],
  [
    ["Algorithm", "طريقة الحساب"],
    [
      [["Settings", "الإعدادات"], [[["Data", "البيانات"], "data_settings"], [["Algorithm", "الحساب"], "run_settings"], [SAMPLES, "boot_settings"], [["PLSpredict / CVPAT", "التوقع"], "predict_settings"]]],
      [["Stop criterion changes", "خطوات الحساب حتى التوقف"], [[LIST, "pls_rounds", "sem_rounds"]]],
      [["Post-hoc power analysis", "هل كانت العينة كافية؟"], [[["Each relationship", "كل علاقة"], "pls_power"], [["Smallest relationship", "أصغر علاقة"], "pls_least"]]],
    ],
  ],
  [
    ["Model and data", "النموذج والبيانات"],
    [
      [["Inner model", "النموذج الداخلي"], [[MATRIX, "inner_model"]]],
      [["Outer model", "النموذج الخارجي"], [[MATRIX, "outer_model"]]],
      [["Indicator data (original)", "إجابات الفقرات كما في الملف"], [[["Answers", "الإجابات"], "pls_answers", "sem_answers"], [SEEN, "pls_items_seen", "sem_items_seen", "sem_items_answered"], [["Cut points", "النقاط الفاصلة"], "sem_cuts"]]],
      [["Indicator data (standardized)", "إجابات الفقرات بعد المعايرة"], [[["Answers", "الإجابات"], "pls_answers_standard"]]],
      [["Indicator data (rescaled)", "إجابات الفقرات من 0 إلى 100"], [[["Answers", "الإجابات"], "pls_answers_100"]]],
      [
        ["Indicator data (correlations)", "ارتباطات الفقرات"],
        [
          [["In the answers", "في الإجابات"], "pls_items_joined"],
          [["From the saturated model", "من النموذج المشبع"], "pls_items_saturated"],
          [["From the estimated model", "من النموذج المقدَّر"], "pls_items_estimated"],
          [["Covariances", "التغاير"], "pls_items_covariance"],
        ],
      ],
      [["Beta", "الأسهم بين المحاور"], searched("beta")],
      [["Lambda", "تشبعات الفقرات في النموذج"], searched("lambda")],
      [["Psi", "تباين المحاور وتغايرها في النموذج"], searched("psi")],
      [["Theta", "تباين أخطاء الفقرات في النموذج"], searched("theta")],
      [["Free parameters", "القيم التي يقدّرها النموذج"], [[LIST, "free_list"]]],
    ],
  ],
];
const MODEL_PLACES = new Map(
  MODEL_LAYOUT.flatMap(([part, cards]) => cards.flatMap(([card, tabs]) => tabs.flatMap(([tab, ...ids]) => ids.map((id) => ({ part, card, tab, id }))))).map((x, at) => [x.id, { ...x, at }]),
);
const OF_MODELS = new Set<AnalysisKind>(["pls", "sem"]);
const TABLES: Pair = ["The tables", "الجداول"];

/** The place of one table or drawing. What has none of its own gets a card with its own name, at the end. */
export function placeOf(analysis: AnalysisKind, id: string, name: string, locale: "ar" | "en"): Place {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const found = OF_MODELS.has(analysis) ? MODEL_PLACES.get(id) : undefined;
  if (!found) return { part: L(TABLES), card: name, at: MODEL_PLACES.size };
  const { part, card, tab, at } = found;
  // A name that has the English letters in it already, such as R², needs no second one.
  return { part: L(part), card: L(card), ...(locale === "ar" ? { term: card[0] } : {}), tab: L(tab), at };
}

/** In a model, the drawing and the numbers come first, and the sentences explain them at the end. */
export const explainedIn = (analysis: AnalysisKind, locale: "ar" | "en"): Place | undefined =>
  OF_MODELS.has(analysis) ? { part: locale === "ar" ? "شرح النتيجة" : "The result in words", card: locale === "ar" ? "الخلاصة" : "In short", at: MODEL_PLACES.size + 1 } : undefined;

/** The usual guides: Cohen (1988), Hair et al. (2019), Henseler et al. (2015), Hu & Bentler (1999). Conventions, not laws. */
const LOWEST: Record<string, number> = { loading: 0.7, rho_c: 0.7, rho_sum: 0.7, rho_a: 0.7, alpha_std: 0.7, alpha: 0.7, rho_c_std: 0.7, ave: 0.5, f2: 0.02, cfi: 0.9, tli: 0.9, cfi_robust: 0.9, tli_robust: 0.9 };
const HIGHEST: Record<string, number> = { htmt: 0.9, htmt2: 0.9, vif: 5, srmr: 0.08, usrmr: 0.08, rmsea: 0.08, rmsea_robust: 0.08 };
/** A share of what is shared cannot be more than the whole. Above it the estimate failed, and is no better than a low one. */
const IMPOSSIBLE: Record<string, number> = Object.fromEntries(["rho_c", "rho_sum", "rho_a", "alpha_std", "alpha", "rho_c_std", "ave"].map((k) => [k, 1 + 1e-9]));
const GUIDED: Record<string, string[]> = {
  pls_loadings: ["loading", "vif"],
  loadings_square: ["loading"],
  sem_loadings_square: ["loading"],
  sem_loadings: ["loading"],
  pls_quality: ["rho_c", "rho_a", "alpha_std", "ave"],
  sem_quality: ["rho_c", "rho_sum", "alpha", "alpha_std", "ave"],
  sem_made: ["rho_c", "ave"],
  sem_quality_two: ["rho_c", "rho_c_std", "alpha", "alpha_std"],
  sem_fit: ["cfi", "tli", "rmsea", "srmr", "usrmr"],
  sem_fit_all: ["cfi", "tli", "rmsea", "srmr", "cfi_robust", "tli_robust", "rmsea_robust"],
  htmt: ["htmt"],
  htmt_square: ["htmt"],
  htmt2: ["htmt2"],
  htmt2_square: ["htmt2"],
  pls_paths: ["vif", "f2"],
  pls_moderation: ["vif"],
  f2_square: ["f2"],
  f2_list: ["f2"],
  vif_square: ["vif"],
  vif_list: ["vif"],
  item_vif_list: ["vif"],
  pls_weights: ["vif"],
  pls_fit: ["srmr"],
  reliability: ["alpha"],
  coefficients: ["vif"],
};
const NAMES: Record<string, Pair> = {
  loading: ["loading", "التشبع"],
  rho_c: ["rho_C", "rho_C"],
  rho_sum: ["reliability of the sum", "ثبات المجموع"],
  rho_a: ["rho_A", "rho_A"],
  alpha: ["alpha", "ألفا"],
  alpha_std: ["alpha", "ألفا"],
  ave: ["AVE", "AVE"],
  f2: ["f²", "f²"],
  htmt: ["HTMT", "HTMT"],
  htmt2: ["HTMT2", "HTMT2"],
  vif: ["VIF", "VIF"],
  srmr: ["SRMR", "SRMR"],
  usrmr: ["SRMR (unbiased)", "SRMR غير المتحيز"],
  rho_c_std: ["rho_C", "rho_C"],
  cfi: ["CFI", "CFI"],
  cfi_robust: ["CFI", "CFI"],
  tli: ["TLI", "TLI"],
  tli_robust: ["TLI", "TLI"],
  rmsea: ["RMSEA", "RMSEA"],
  rmsea_robust: ["RMSEA", "RMSEA"],
};

/** What is usually asked of one number of a table, in words: "usual guide: 0.70 or more". Null where there is no such custom. */
export function usualGuide(table: string, key: string, locale: "ar" | "en"): string | null {
  const ar = locale === "ar";
  if (key === "f2_product") return PRODUCT_GUIDE[ar ? 1 : 0];
  if (key === "f2") return ar ? "كوهين: 0.02 صغير، 0.15 متوسط، 0.35 كبير" : "Cohen: 0.02 small, 0.15 medium, 0.35 large";
  const known = table === "sem_loadings" && key === "beta" ? "loading" : key;
  if (!(GUIDED[table] ?? []).includes(known)) return null;
  const limit = (LOWEST[known] ?? HIGHEST[known]).toFixed(known === "vif" ? 0 : 2);
  return ar ? `الحد المعتاد: ${limit} ${known in LOWEST ? "فأكثر" : "فأقل"}` : `usual guide: ${limit} or ${known in LOWEST ? "more" : "less"}`;
}

export interface Marks {
  marks?: (CellMark | null)[][];
  legend?: string;
}

/** Every value at which the tables or the sentences begin to say something else about a number. */
const GUIDES: Record<string, number[]> = {
  ...Object.fromEntries(["alpha", "alpha_std", "omega", "kr20", "rho_a", "rho_c", "rho_sum", "rho_c_std"].map((k) => [k, [0.7, 0.95]])),
  ...Object.fromEntries(["cfi", "tli", "cfi_robust", "tli_robust"].map((k) => [k, [0.9, 0.95]])),
  ...Object.fromEntries(["rmsea", "rmsea_robust"].map((k) => [k, [0.06, 0.08]])),
  ...Object.fromEntries(["d", "cohen_d"].map((k) => [k, [0.2, 0.5, 0.8]])),
  ...Object.fromEntries(["r", "phi", "steps_d"].map((k) => [k, [0.1, 0.3, 0.5]])),
  ...Object.fromEntries(["kmo", "msa"].map((k) => [k, [0.5, 0.6]])),
  loading: [0.7],
  ave: [0.5],
  htmt: [0.85, 0.9],
  htmt2: [0.85, 0.9],
  srmr: [0.08],
  usrmr: [0.08],
  f2: [0.02, 0.15, 0.35],
  vif: [5, 10],
  partial_eta2: [0.01, 0.06, 0.14],
  kappa: [0.2, 0.4, 0.6, 0.8],
  icc: [0.5, 0.75, 0.9],
  discrimination: [0.2],
  consistency: [0.9],
  ron: [0.5],
};
/** The standardised estimate of an item is its loading. */
export const guideKey = (table: string, key: string) => (table === "sem_loadings" && key === "beta" ? "loading" : key);
/** Whether the size of a number still reads the same after it was rounded: above, on or below each guide. */
export const sameSide = (key: string, size: number, shown: number) => (GUIDES[key] ?? []).every((g) => Math.sign(size - g) === Math.sign(shown - g));

/** Marks for the numbers of one table, and what they mean. `keys` says what kind of number each cell holds. */
export function marksOf(id: string, numbers: (number | null)[][], keys: string[][], isP: (key: string) => boolean, locale: "ar" | "en"): Marks {
  const guided = GUIDED[id] ?? [];
  const seen = new Set<string>();
  const kinds = new Set<CellMark>();
  const mark = (key: string, kind: CellMark) => (seen.add(key), kinds.add(kind), kind);
  const marks = numbers.map((row, r) =>
    row.map((v, c): CellMark | null => {
      const key = guideKey(id, keys[r][c]);
      if (v === null) return null;
      // Bold, never green or red: a small p is no success, and a large one no failure.
      if (isP(key)) return v < 0.05 ? mark("p", "clear") : null;
      if (!guided.includes(key) || !(key in LOWEST || key in HIGHEST)) return null;
      if (v > (IMPOSSIBLE[key] ?? Infinity)) return mark(key, "high");
      if (v < (LOWEST[key] ?? -Infinity)) return mark(key, "low");
      if (v > (HIGHEST[key] ?? Infinity)) return mark(key, "high");
      return mark(key, "good");
    }),
  );
  if (seen.size === 0) return {};
  const ar = locale === "ar";
  const guides = [...seen].filter((k) => k !== "p");
  const limits = [...new Set(guides.map((k) => ((limit) => (ar ? `${NAMES[k][1]} ${limit} ${k in LOWEST ? "فأكثر" : "فأقل"}` : `${NAMES[k][0]} ${k in LOWEST ? "≥" : "≤"} ${limit}`))((LOWEST[k] ?? HIGHEST[k]).toFixed(k === "vif" ? 0 : 2))))].join(ar ? "، " : ", ");
  const outside = kinds.has("low") || kinds.has("high");
  const legend = [
    ...(guides.length > 0 ? [ar ? `الأخضر يحقق الحد المعتاد (${limits})${outside ? "، والأحمر ومعه ▾ أو ▴ خارج الحد" : ""}.` : `Green meets the usual guide (${limits})${outside ? "; red with ▾ or ▴ lies outside it" : ""}.`] : []),
    ...(seen.has("p") ? [ar ? "الخط الغامق: القيمة الاحتمالية أقل من \u200e0.05\u200e." : "Bold: p below 0.05."] : []),
  ].join(" ");
  return { marks, legend };
}

/** Whether each axis is closer to its own items than to the other axes: the diagonal of Fornell-Larcker, and the own loading of each item. */
export function ownMarks(id: string, t: { columns: { key: string }[]; rows: { names: string[]; key: string }[] }, numbers: (number | null)[][], structure: Structure | null | undefined, locale: "ar" | "en"): Marks {
  const ar = locale === "ar";
  if (/^pls_(predict|cvpat)/.test(id)) return predictMarks(id, t.columns.map((c) => c.key), numbers, locale);
  if (id === "fornell_larcker" || id === "fornell_larcker_parts") {
    const places = t.columns.map((c) => t.rows.findIndex((r) => r.key === c.key));
    const marks = numbers.map((row, r) =>
      row.map((v, c): CellMark | null => {
        if (places[c] !== r || v === null) return null;
        const others = [...row.filter((_, i) => i !== c), ...numbers.filter((_, i) => i !== r).map((other) => other[c])];
        return others.every((o) => o === null || Math.abs(o) < v) ? "good" : "low";
      }),
    );
    return { marks, legend: ar ? "على القطر: الأخضر أكبر من كل ارتباطات المحور كما هو مطلوب، والأحمر ليس كذلك." : "On the diagonal: green is larger than every correlation of that axis, as it should be; red is not." };
  }
  if (id === "cross_loadings" && structure) {
    const owner = (name: string) => structure.constructs.findIndex((c) => c.items.includes(name) || c.parts?.some((p) => structure.constructs[p].name === name));
    const marks = numbers.map((row, r) => {
      const own = `L${owner(t.rows[r].names[0]) + 1}`;
      return row.map((v, c): CellMark | null => (t.columns[c].key !== own || v === null ? null : row.every((o, i) => i === c || o === null || Math.abs(o) < Math.abs(v)) ? "good" : "low"));
    });
    return { marks, legend: ar ? "تشبع كل فقرة على محورها: الأخضر أكبر من تشبعها على أي محور آخر، والأحمر ليس كذلك." : "The loading of each item on its own axis: green is larger than on any other axis; red is not." };
  }
  return {};
}
