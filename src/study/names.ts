import type { AnalysisDefinition } from "../types/domain";
import type { Locale } from "../i18n";

/** Short outline names. Unknown analyses fall back to their own title. */
const SHORT_NAMES: Record<string, { en: string; ar: string }> = {
  parallel_preflight: { en: "Readiness check", ar: "فحص الجاهزية" },
  stage_00_02: { en: "Sample and responses", ar: "الفروع والاستجابات" },
  stage_03: { en: "Manager–deputy agreement", ar: "اتفاق المدير ونائبه" },
  stage_04: { en: "Internal consistency", ar: "الاتساق الداخلي" },
  stage_05: { en: "Original factor model", ar: "النموذج العاملي الأصلي" },
  md01: { en: "Alternative models", ar: "النماذج البديلة" },
  mi01_resume: { en: "Measurement invariance", ar: "ثبات القياس" },
  stage_06: { en: "Primary model", ar: "النموذج الأساسي" },
  stage_06_resume: { en: "Resume primary model", ar: "استكمال النموذج الأساسي" },
  stage_07: { en: "Sensitivity checks", ar: "تحليلات الحساسية" },
  stage_08: { en: "Exploratory analyses", ar: "التحليلات الاستكشافية" },
  stage_09: { en: "Results inventory", ar: "حصر ملفات النتائج" },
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
  total_branches: { en: "branches in total", ar: "فرعًا في المجموع" },
  eligible_branches: { en: "eligible branches", ar: "فرعًا مؤهلًا" },
  participating_branches: { en: "branches took part", ar: "فرعًا شارك" },
  individual_responses: { en: "responses", ar: "استجابة" },
  matched_pairs: { en: "manager–deputy pairs", ar: "زوجًا من مدير ونائبه" },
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
  "icc_agreement.csv": { en: "Agreement (ICC)", ar: "معاملات الاتفاق ICC" },
  "htmt2_overlap.csv": { en: "Overlap between scales (HTMT2)", ar: "تداخل الأبعاد HTMT2" },
  "reliability_omega_alpha.csv": { en: "Reliability (omega, alpha)", ar: "معاملات الاتساق" },
  "cfa_fit_summary.csv": { en: "Model fit", ar: "مطابقة النموذج" },
  "md01_fit_comparison.csv": { en: "Model fit", ar: "مطابقة النماذج" },
  "md01_nested_steps.csv": { en: "Step-by-step comparison", ar: "المقارنة خطوة بخطوة" },
  "mi01_invariance_steps.csv": { en: "Invariance steps", ar: "خطوات ثبات القياس" },
  "primary_coefficients.csv": { en: "Coefficients", ar: "معاملات الانحدار" },
  "spss20_ols_coefficients.csv": { en: "SPSS coefficients", ar: "معاملات SPSS" },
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
