import React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  XCircle,
} from "lucide-react";

type Tone = "ok" | "warn" | "err" | "info" | "muted";

const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  // Workspace health
  ready: { label: "Ready", tone: "ok" },
  hold: { label: "Hold", tone: "err" },
  incomplete: { label: "Incomplete", tone: "warn" },
  // Gate status
  pass: { label: "Pass", tone: "ok" },
  blocked: { label: "Blocked", tone: "err" },
  disabled: { label: "Disabled", tone: "muted" },
  // Scientific status (never green for finished process alone!)
  verified: { label: "Verified", tone: "ok" },
  review_required: { label: "Review Required", tone: "warn" },
  inadmissible: { label: "Inadmissible", tone: "err" },
  not_run: { label: "Not Run", tone: "muted" },
  unknown: { label: "Unknown", tone: "muted" },
  // Process status (finished_process intentionally uses info/neutral slate, NOT success green!)
  queued: { label: "Queued", tone: "info" },
  starting: { label: "Starting", tone: "info" },
  running: { label: "Running", tone: "info" },
  finished_process: { label: "Process Exited", tone: "info" },
  interrupted: { label: "Interrupted", tone: "warn" },
  cancelled: { label: "Cancelled", tone: "warn" },
  error: { label: "Process Error", tone: "err" },
  unknown_recovery_required: { label: "Recovery Required", tone: "err" },
  // Comparability & reconciliation
  directly_comparable: { label: "Directly Comparable", tone: "ok" },
  descriptive_side_by_side_different_estimands: {
    label: "Different Estimands (Side-by-Side)",
    tone: "warn",
  },
  unknown_or_insufficient_metadata: { label: "Unknown Metadata", tone: "muted" },
  within_tolerance: { label: "Within Tolerance", tone: "ok" },
  out_of_tolerance: { label: "Out of Tolerance", tone: "err" },
  side_by_side_only: { label: "Side-by-Side Only", tone: "warn" },
  missing_left: { label: "Missing Left", tone: "warn" },
  missing_right: { label: "Missing Right", tone: "warn" },
  na_value: { label: "NA", tone: "muted" },
  duplicate_key: { label: "Duplicate Key", tone: "err" },
  // File verification
  match: { label: "SHA256 Match", tone: "ok" },
  modified: { label: "Modified", tone: "err" },
  missing: { label: "Missing", tone: "warn" },
  escape_rejected: { label: "Escape Rejected", tone: "err" },
  // Passport diff
  same_spec_and_runtime: { label: "Same Spec & Runtime", tone: "ok" },
  documented_differences: { label: "Documented Differences", tone: "warn" },
  unknown_metadata: { label: "Unknown Metadata", tone: "muted" },
  incompatible: { label: "Incompatible", tone: "err" },
  // Hypothesis / link
  evidence_linked: { label: "Evidence Linked", tone: "info" },
  pending_review: { label: "Pending Review", tone: "warn" },
  planned: { label: "Planned", tone: "muted" },
  parsed: { label: "Parsed", tone: "ok" },
  malformed: { label: "Malformed CSV", tone: "err" },
  metadata_only: { label: "Metadata Only", tone: "muted" },
  restricted_hidden: { label: "Restricted (Hidden)", tone: "warn" },
  skipped_oversize: { label: "Skipped (Oversize)", tone: "warn" },
  same: { label: "Same", tone: "ok" },
  different: { label: "Different", tone: "warn" },
  // Environment doctor & advisory explainer
  version_mismatch: { label: "Version Mismatch", tone: "warn" },
  r_not_detected: { label: "R Not Detected", tone: "warn" },
  no_lockfile: { label: "No renv.lock", tone: "muted" },
  mismatch: { label: "Version Mismatch", tone: "warn" },
  advisory_only: { label: "Advisory Only", tone: "info" },
  deterministic_offline: { label: "Offline Deterministic", tone: "info" },
  local_ollama_http: { label: "Local Loopback LLM", tone: "info" },
};

function renderIcon(tone: Tone, status: string) {
  if (status === "running" || status === "starting") return <Loader2 size={12} aria-hidden="true" />;
  if (status === "disabled") return <Ban size={12} aria-hidden="true" />;
  if (status === "not_run" || status === "queued") return <Clock size={12} aria-hidden="true" />;
  switch (tone) {
    case "ok":
      return <CheckCircle2 size={12} aria-hidden="true" />;
    case "warn":
      return <AlertTriangle size={12} aria-hidden="true" />;
    case "err":
      return <XCircle size={12} aria-hidden="true" />;
    case "info":
      return <Clock size={12} aria-hidden="true" />;
    default:
      return <HelpCircle size={12} aria-hidden="true" />;
  }
}

export const StatusBadge: React.FC<{ status: string; labelOverride?: string }> = ({
  status,
  labelOverride,
}) => {
  const key = status.toLowerCase();
  const meta = STATUS_META[key] ?? { label: status.replaceAll("_", " "), tone: "muted" as Tone };
  return (
    <span className={`status-badge status-${meta.tone}`} data-status={key}>
      {renderIcon(meta.tone, key)}
      <span>{labelOverride ?? meta.label}</span>
    </span>
  );
};
