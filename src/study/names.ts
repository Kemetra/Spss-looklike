import type { AnalysisDefinition } from "../types/domain";
import type { Locale } from "../i18n";

/** Short outline names. Unknown analyses fall back to their own title. */
const SHORT_NAMES: Record<string, { en: string; ar: string }> = {
  garden_ready: { en: "Readiness check", ar: "فحص الجاهزية" },
  gd_sample: { en: "Sample and answers", ar: "العيّنة والإجابات" },
  gd_scales: { en: "Consistency and stability", ar: "الاتساق والثبات" },
  gd_factors: { en: "Original factor model", ar: "النموذج العاملي الأصلي" },
  gd_short: { en: "Alternative models", ar: "النماذج البديلة" },
  gd_ages: { en: "Three age groups", ar: "الفئات العمرية الثلاث" },
  gd_main: { en: "Primary model", ar: "النموذج الأساسي" },
  gd_main_resume: { en: "Resume primary model", ar: "استكمال النموذج الأساسي" },
  gd_season: { en: "Without the rainy week", ar: "دون الأسبوع الممطر" },
  gd_inventory: { en: "Results inventory", ar: "حصر ملفات النتائج" },
  ew00_smoke: { en: "Readiness check", ar: "فحص الجاهزية" },
  ew01_descriptives: { en: "Cohort descriptives", ar: "وصف الدفعة" },
  ew02_regression: { en: "Advising and retention", ar: "الإرشاد واستبقاء الطلاب" },
  ew03_multilevel: { en: "Multilevel model", ar: "النموذج متعدد المستويات" },
  custom_smoke: { en: "Readiness check", ar: "فحص الجاهزية" },
  custom_diag: { en: "Missing values", ar: "القيم المفقودة" },
  custom_multilevel: { en: "Multilevel burnout model", ar: "نموذج الإرهاق متعدد المستويات" },
  external_spss: { en: "SPSS results", ar: "نتائج SPSS" },
  external_smartpls: { en: "SmartPLS results", ar: "نتائج SmartPLS" },
};

export function shortNameById(id: string, locale: Locale): string | undefined {
  return SHORT_NAMES[id]?.[locale];
}

export function shortName(def: AnalysisDefinition, locale: Locale): string {
  return shortNameById(def.id, locale) ?? (locale === "ar" ? def.titleAr || def.title : def.title);
}

const COUNT_LABELS: Record<string, { en: string; ar: string }> = {
  invited_people: { en: "people invited", ar: "شخصًا دُعوا" },
  eligible_people: { en: "eligible people", ar: "شخصًا مؤهلًا" },
  participating_people: { en: "people took part", ar: "شخصًا شارك" },
  retest_people: { en: "people answered twice", ar: "شخصًا أجابوا مرتين" },
  total_cohorts: { en: "cohorts", ar: "دفعات" },
  eligible_students: { en: "eligible students", ar: "طالبًا مؤهلًا" },
  participating_students: { en: "students took part", ar: "طالبًا شارك" },
  hospitals: { en: "hospitals", ar: "مستشفى" },
  respondents: { en: "respondents", ar: "مشاركًا" },
};

export function countLabel(key: string, locale: Locale): string {
  return COUNT_LABELS[key]?.[locale] ?? key.replaceAll("_", " ");
}

const FILE_LABELS: Record<string, { en: string; ar: string }> = {
  "sample_overview.csv": { en: "Sample counts", ar: "أعداد العيّنة" },
  "stage_status.csv": { en: "Stage log", ar: "سجل المراحل" },
  "icc_retest.csv": { en: "Stability after two weeks (ICC)", ar: "الثبات بعد أسبوعين ICC" },
  "htmt2_overlap.csv": { en: "Overlap between scales (HTMT2)", ar: "تداخل الأبعاد HTMT2" },
  "reliability_omega_alpha.csv": { en: "Reliability (omega, alpha)", ar: "معاملات الاتساق" },
  "cfa_fit_summary.csv": { en: "Model fit", ar: "مطابقة النموذج" },
  "models_fit_comparison.csv": { en: "Model fit", ar: "مطابقة النماذج" },
  "models_nested_steps.csv": { en: "Step-by-step comparison", ar: "المقارنة خطوة بخطوة" },
  "ages_invariance_steps.csv": { en: "Invariance steps", ar: "خطوات ثبات القياس" },
  "main_coefficients.csv": { en: "Coefficients", ar: "معاملات الانحدار" },
  "spss_ols_coefficients.csv": { en: "SPSS coefficients", ar: "معاملات SPSS" },
  "smartpls_path_coefficients.csv": { en: "SmartPLS paths", ar: "مسارات SmartPLS" },
  "cohort_descriptives.csv": { en: "Cohort descriptives", ar: "وصف الدفعة" },
  "advising_regression_ci.csv": { en: "Coefficients", ar: "معاملات الانحدار" },
  "missingness_diagnostics.csv": { en: "Missing values", ar: "القيم المفقودة" },
  "custom_coefficients.csv": { en: "Coefficients", ar: "معاملات الانحدار" },
};

export function fileLabel(relativePath: string, locale: Locale): string {
  const file = relativePath.split("/").pop() ?? relativePath;
  return FILE_LABELS[file]?.[locale] ?? file;
}
