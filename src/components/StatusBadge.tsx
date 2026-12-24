import React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleDot,
  FileText,
  Clock,
  HelpCircle,
  Loader2,
  XCircle,
} from "lucide-react";
import { useI18n } from "../i18n";
import type { StudyState } from "../study/outline";
import { StateIcon } from "./StateIcon";

type Tone = "ok" | "warn" | "err" | "info" | "muted";

const STATUS_META: Record<string, { label: string; ar: string; tone: Tone }> = {
  // Workspace health
  ready: { label: "Ready", ar: "سليمة", tone: "ok" },
  hold: { label: "Hold", ar: "تغيّرت ملفاتها", tone: "err" },
  incomplete: { label: "Incomplete", ar: "غير مكتملة", tone: "warn" },
  // Gate status
  pass: { label: "Pass", ar: "مستوفى", tone: "ok" },
  blocked: { label: "Blocked", ar: "متوقف", tone: "err" },
  disabled: { label: "Disabled", ar: "غير متاح", tone: "muted" },
  // Scientific status (never green for finished process alone!)
  verified: { label: "Confirmed", ar: "مؤكَّد", tone: "ok" },
  review_required: { label: "Awaiting review", ar: "ينتظر المراجعة", tone: "warn" },
  inadmissible: { label: "Inadmissible", ar: "غير مقبول", tone: "err" },
  not_run: { label: "Not run yet", ar: "لم يعمل بعد", tone: "muted" },
  unknown: { label: "Unknown", ar: "غير معروف", tone: "muted" },
  // Process status (finished_process intentionally uses info/neutral slate, NOT success green!)
  queued: { label: "Queued", ar: "في الانتظار", tone: "info" },
  starting: { label: "Starting", ar: "يبدأ الآن", tone: "info" },
  running: { label: "Running", ar: "يعمل الآن", tone: "info" },
  finished_process: { label: "Process Exited", ar: "انتهى التشغيل", tone: "info" },
  interrupted: { label: "Interrupted", ar: "انقطع", tone: "warn" },
  cancelled: { label: "Cancelled", ar: "أُلغي", tone: "warn" },
  error: { label: "Process Error", ar: "توقف بخطأ", tone: "err" },
  unknown_recovery_required: { label: "Recovery Required", ar: "يحتاج إلى فحص", tone: "err" },
  // Comparability & reconciliation
  directly_comparable: { label: "The two can be compared", ar: "المصدران قابلان للمقارنة", tone: "ok" },
  descriptive_side_by_side_different_estimands: {
    label: "Different quantities (side by side only)", ar: "كميتان مختلفتان (عرض متجاور فقط)",
    tone: "warn",
  },
  unknown_or_insufficient_metadata: { label: "Unknown Metadata", ar: "المعلومات لا تكفي للمقارنة", tone: "muted" },
  within_tolerance: { label: "Match", ar: "متطابق", tone: "ok" },
  out_of_tolerance: { label: "Different", ar: "مختلف", tone: "err" },
  side_by_side_only: { label: "Side-by-Side Only", ar: "عرض متجاور فقط", tone: "warn" },
  missing_left: { label: "Not in the first", ar: "غير موجود في الأول", tone: "warn" },
  missing_right: { label: "Not in the second", ar: "غير موجود في الثاني", tone: "warn" },
  na_value: { label: "NA", ar: "بلا قيمة", tone: "muted" },
  duplicate_key: { label: "Duplicate Key", ar: "مكرر", tone: "err" },
  // File verification
  match: { label: "SHA256 Match", ar: "لم يتغير", tone: "ok" },
  modified: { label: "Modified", ar: "تغيّر", tone: "err" },
  missing: { label: "Missing", ar: "غير موجود", tone: "warn" },
  escape_rejected: { label: "Escape Rejected", ar: "خارج المجلد", tone: "err" },
  // Passport diff
  same_spec_and_runtime: { label: "Same Spec & Runtime", ar: "المواصفات والبيئة متطابقة", tone: "ok" },
  documented_differences: { label: "Documented Differences", ar: "اختلافات موثّقة", tone: "warn" },
  unknown_metadata: { label: "Unknown Metadata", ar: "معلومات ناقصة", tone: "muted" },
  incompatible: { label: "Incompatible", ar: "غير متوافق", tone: "err" },
  // Hypothesis / link
  evidence_linked: { label: "Evidence Linked", ar: "لها نتائج", tone: "info" },
  pending_review: { label: "Awaiting review", ar: "ينتظر المراجعة", tone: "warn" },
  planned: { label: "Planned", ar: "مخطط لها", tone: "muted" },
  parsed: { label: "Read", ar: "مقروء", tone: "muted" },
  malformed: { label: "Malformed CSV", ar: "ملف به أخطاء", tone: "err" },
  metadata_only: { label: "Record only", ar: "للتوثيق فقط", tone: "muted" },
  restricted_hidden: { label: "Restricted (hidden)", ar: "سري (مخفي)", tone: "warn" },
  skipped_oversize: { label: "Skipped (Oversize)", ar: "كبير جدًا", tone: "warn" },
  same: { label: "Same", ar: "متطابق", tone: "ok" },
  different: { label: "Different", ar: "مختلف", tone: "warn" },
  // Environment doctor & advisory explainer
  version_mismatch: { label: "Version Mismatch", ar: "إصدار مختلف", tone: "warn" },
  r_not_detected: { label: "R Not Detected", ar: "R غير موجود", tone: "warn" },
  no_lockfile: { label: "No renv.lock", ar: "لا يوجد ملف إصدارات", tone: "muted" },
  mismatch: { label: "Version Mismatch", ar: "إصدار مختلف", tone: "warn" },
  advisory_only: { label: "Advisory Only", ar: "استرشادي", tone: "info" },
  deterministic_offline: { label: "Offline Deterministic", ar: "دون إنترنت", tone: "info" },
  local_ollama_http: { label: "Local Loopback LLM", ar: "نموذج على جهازك", tone: "info" },
};

/** Scientific states share the shapes used in the outline and on the study track. */
const SCIENTIFIC: Record<string, StudyState> = {
  verified: "verified",
  review_required: "review",
  pending_review: "review",
  inadmissible: "inadmissible",
};

function renderIcon(tone: Tone, status: string) {
  if (SCIENTIFIC[status]) return <StateIcon state={SCIENTIFIC[status]} size={14} />;
  if (status === "parsed" || status === "metadata_only") return <FileText size={14} aria-hidden="true" />;
  if (status === "running" || status === "starting") return <Loader2 size={14} aria-hidden="true" />;
  if (status === "disabled") return <Ban size={14} aria-hidden="true" />;
  if (status === "not_run" || status === "queued") return <Clock size={14} aria-hidden="true" />;
  switch (tone) {
    case "ok":
      return <CheckCircle2 size={14} aria-hidden="true" />;
    case "warn":
      return <AlertTriangle size={14} aria-hidden="true" />;
    case "err":
      return <XCircle size={14} aria-hidden="true" />;
    case "info":
      return <CircleDot size={14} aria-hidden="true" />;
    default:
      return <HelpCircle size={14} aria-hidden="true" />;
  }
}

export const StatusBadge: React.FC<{ status: string; labelOverride?: string }> = ({
  status,
  labelOverride,
}) => {
  const { locale } = useI18n();
  const key = status.toLowerCase();
  const raw = status.replaceAll("_", " ");
  const meta = STATUS_META[key] ?? { label: raw, ar: raw, tone: "muted" as Tone };
  return (
    <span className={`status-badge status-${meta.tone}`} data-status={key}>
      {renderIcon(meta.tone, key)}
      <span>{labelOverride ?? (locale === "ar" ? meta.ar : meta.label)}</span>
    </span>
  );
};
