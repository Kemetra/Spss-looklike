import type { AnalysisKind, CellMark, Place } from "../types/dataAnalysis";

/** The parts, cards and tabs of the report that opens in a browser, and the marks beside its numbers. */
type Pair = readonly [en: string, ar: string];

const PART: Record<string, Pair> = {
  answer: ["The answer", "النتيجة"],
  results: ["The relationships", "العلاقات"],
  measurement: ["Quality of the measurement", "جودة القياس"],
  quality: ["Quality of the model", "جودة النموذج"],
  spread: ["Bootstrap samples", "عينات إعادة المعاينة"],
  data: ["The data", "البيانات"],
  tables: ["The tables", "الجداول"],
};
const TAB: Record<string, Pair> = {
  table: ["Table", "جدول"],
  drawing: ["Drawing", "رسم"],
  square: ["Matrix", "مصفوفة"],
  samples: ["Bootstrap", "إعادة المعاينة"],
};
const CARD: Record<string, Pair> = {
  model: ["The model", "النموذج"],
  direct: ["Direct relationships (path coefficients)", "العلاقات المباشرة (معاملات المسار)"],
  indirect: ["Indirect relationships", "العلاقات غير المباشرة"],
  total: ["Total relationship (total effects)", "العلاقة الكلية (Total effects)"],
  importance: ["Importance and level", "الأهمية والمستوى"],
  groups: ["Comparison of the two groups", "مقارنة المجموعتين"],
  joined: ["Relationships between the axes", "ارتباط المحاور ببعضها"],
  items: ["Items and their axes", "الفقرات ومحاورها"],
  reliability: ["Reliability and convergent validity", "الثبات والصدق التقاربي"],
  apart: ["Discriminant validity", "الصدق التمايزي"],
  explained: ["What the model explains (R²)", "ما يفسره النموذج (R²)"],
  effect: ["Effect size (f²)", "حجم الأثر (f²)"],
  fit: ["How well the model fits", "مطابقة النموذج للبيانات"],
  enough: ["Was the sample enough?", "هل كانت العينة كافية؟"],
  changes: ["What the model leaves over", "ما لم يشرحه النموذج"],
  spread: ["Path coefficients in the samples", "معاملات المسار في العينات"],
  answers: ["Answers to each item", "إجابات الفقرات"],
  rest: ["Variances and errors", "التباين والأخطاء"],
};

/** What stands where, in the order of reading. A tab is a word of `TAB`, or its own words. */
const MODEL_PLACES: [id: string, part: string, card: string, tab: string | Pair][] = [
  ["whole_model", "answer", "model", ["With its items", "بالفقرات"]],
  ["structure", "answer", "model", ["Axes only", "المحاور فقط"]],
  ["pls_paths", "results", "direct", "table"],
  ["sem_paths", "results", "direct", "table"],
  ["paths_forest", "results", "direct", "drawing"],
  ["pls_paths_square", "results", "direct", "square"],
  ["pls_paths_boot", "results", "direct", "samples"],
  ["pls_indirect", "results", "indirect", ["Each route", "كل مسار"]],
  ["sem_indirect", "results", "indirect", ["Each route", "كل مسار"]],
  ["pls_total_indirect", "results", "indirect", ["Together", "المجموع"]],
  ["sem_total_indirect", "results", "indirect", ["Together", "المجموع"]],
  ["pls_indirect_boot", "results", "indirect", "samples"],
  ["pls_total", "results", "total", "table"],
  ["sem_total", "results", "total", "table"],
  ["sem_joined", "results", "joined", "table"],
  ["priorities", "results", "importance", "drawing"],
  ["pls_importance", "results", "importance", "table"],
  ["pls_group_paths", "results", "groups", ["Relationships", "العلاقات"]],
  ["pls_invariance", "results", "groups", ["Same meaning?", "تكافؤ القياس"]],
  ["pls_group_sizes", "results", "groups", ["The groups", "المجموعتان"]],
  ["measurement", "measurement", "items", "drawing"],
  ["pls_loadings", "measurement", "items", ["Loadings", "التشبعات"]],
  ["sem_loadings", "measurement", "items", ["Loadings", "التشبعات"]],
  ["pls_weights", "measurement", "items", ["Items that make up an axis", "الفقرات المكوِّنة"]],
  ["pls_item_weights", "measurement", "items", ["Weights", "الأوزان"]],
  ["pls_quality", "measurement", "reliability", "table"],
  ["sem_quality", "measurement", "reliability", "table"],
  ["rho_c_bars", "measurement", "reliability", "drawing"],
  ["ave_bars", "measurement", "reliability", "drawing"],
  ["pls_quality_boot", "measurement", "reliability", "samples"],
  ["htmt", "measurement", "apart", ["HTMT", "HTMT"]],
  ["htmt_square", "measurement", "apart", ["HTMT matrix", "مصفوفة HTMT"]],
  ["fornell_larcker", "measurement", "apart", ["Fornell-Larcker", "فورنل-لاركر"]],
  ["cross_loadings", "measurement", "apart", ["Cross-loadings", "التشبعات المتقاطعة"]],
  ["sem_fit", "quality", "fit", ["Fit measures", "مؤشرات المطابقة"]],
  ["sem_test", "quality", "fit", ["Chi-square", "مربع كاي"]],
  ["pls_r2", "quality", "explained", "table"],
  ["sem_r2", "quality", "explained", "table"],
  ["r2_bars", "quality", "explained", "drawing"],
  ["pls_r2_boot", "quality", "explained", "samples"],
  ["f2_bars", "quality", "effect", "drawing"],
  ["pls_f2_boot", "quality", "effect", "samples"],
  ["pls_fit", "quality", "fit", ["This model", "هذا النموذج"]],
  ["pls_fit_factors", "quality", "fit", ["As common factors", "كعوامل مشتركة"]],
  ["pls_power", "quality", "enough", ["Each relationship", "كل علاقة"]],
  ["pls_least", "quality", "enough", ["Smallest relationship", "أصغر علاقة"]],
  ["sem_add_errors", "quality", "changes", ["Errors of two items", "أخطاء فقرتين"]],
  ["sem_add_loadings", "quality", "changes", ["An item with another axis", "فقرة مع محور آخر"]],
  ["sem_add_paths", "quality", "changes", ["Arrows", "أسهم"]],
  ["spread", "spread", "spread", "drawing"],
  ["pls_items_seen", "data", "answers", "table"],
  ["sem_normality", "data", "answers", ["Normality", "التوزيع الطبيعي"]],
  ["sem_variances", "data", "rest", ["Variances", "التباين"]],
  ["sem_errors", "data", "rest", ["Correlated errors", "الأخطاء المرتبطة"]],
];
const OF_MODELS = new Set<AnalysisKind>(["pls", "sem"]);

/** The place of one table or drawing. What has none of its own gets a card with its own name, after the answer. */
export function placeOf(analysis: AnalysisKind, id: string, name: string, locale: "ar" | "en"): Place {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const at = OF_MODELS.has(analysis) ? MODEL_PLACES.findIndex(([x]) => x === id) : -1;
  if (at < 0) return { part: L(PART.tables), card: name, at: MODEL_PLACES.length };
  const [, part, card, tab] = MODEL_PLACES[at];
  return { part: L(PART[part]), card: L(CARD[card]), tab: L(typeof tab === "string" ? TAB[tab] : tab), at };
}

/** The usual guides: Hair et al. (2022), Henseler et al. (2015), Hu & Bentler (1999). Conventions, not laws. */
const LOWEST: Record<string, number> = { loading: 0.7, rho_c: 0.7, rho_a: 0.7, alpha_std: 0.7, alpha: 0.7, ave: 0.5 };
const HIGHEST: Record<string, number> = { htmt: 0.9, vif: 5, srmr: 0.08 };
const GUIDED: Record<string, string[]> = {
  pls_loadings: ["loading", "vif"],
  pls_quality: ["rho_c", "rho_a", "alpha_std", "ave"],
  sem_quality: ["rho_c", "alpha", "alpha_std", "ave"],
  htmt: ["htmt"],
  htmt_square: ["htmt"],
  pls_paths: ["vif"],
  pls_weights: ["vif"],
  pls_fit: ["srmr"],
  reliability: ["alpha"],
  coefficients: ["vif"],
};
const NAMES: Record<string, Pair> = {
  loading: ["loading", "التشبع"],
  rho_c: ["rho_C", "rho_C"],
  rho_a: ["rho_A", "rho_A"],
  alpha: ["alpha", "ألفا"],
  alpha_std: ["alpha", "ألفا"],
  ave: ["AVE", "AVE"],
  htmt: ["HTMT", "HTMT"],
  vif: ["VIF", "VIF"],
  srmr: ["SRMR", "SRMR"],
};

/** Marks for the numbers of one table, and what they mean. `keys` says what kind of number each cell holds. */
export function marksOf(id: string, numbers: (number | null)[][], keys: string[][], isP: (key: string) => boolean, locale: "ar" | "en"): { marks?: (CellMark | null)[][]; legend?: string } {
  const guided = GUIDED[id] ?? [];
  const seen = new Set<string>();
  const marks = numbers.map((row, r) =>
    row.map((v, c): CellMark | null => {
      const key = keys[r][c];
      if (v === null) return null;
      if (isP(key)) return v < 0.05 ? (seen.add("p"), "clear") : null;
      if (!guided.includes(key)) return null;
      if (v < (LOWEST[key] ?? -Infinity)) return seen.add(key), "low";
      if (v > (HIGHEST[key] ?? Infinity)) return seen.add(key), "high";
      return null;
    }),
  );
  if (seen.size === 0) return {};
  const ar = locale === "ar";
  const outside = [...seen].filter((k) => k !== "p");
  const limits = [...new Set(outside.map((k) => `${NAMES[k][ar ? 1 : 0]} \u200e${k in LOWEST ? "≥" : "≤"} ${(LOWEST[k] ?? HIGHEST[k]).toFixed(k === "vif" ? 0 : 2)}\u200e`))].join(ar ? "، " : ", ");
  const legend = [
    ...(seen.has("p") ? [ar ? "الخط الغامق: القيمة الاحتمالية أقل من \u200e0.05\u200e." : "Bold: p below 0.05."] : []),
    ...(outside.length > 0 ? [ar ? `▾ أو ▴: خارج الحد الإرشادي المعتاد (${limits}).` : `▾ or ▴: outside the usual guide (${limits}).`] : []),
  ].join(" ");
  return { marks, legend };
}
