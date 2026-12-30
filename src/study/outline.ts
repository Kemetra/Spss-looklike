import type { AnalysisCatalogItem, Artifact, GateCheck, WorkspaceOverview } from "../types/domain";
import type { Locale } from "../i18n";
import { shortName } from "./names";

/**
 * What a researcher needs to know about one analysis, separate from process state:
 * a finished run is still "review" until the study itself records it as verified.
 */
export type StudyState = "verified" | "review" | "locked" | "inadmissible" | "ready" | "unavailable";

export type OutlineGroupId = "sample" | "measurement" | "hypotheses" | "tools";

const GROUP_BY_CATEGORY: Record<string, OutlineGroupId> = {
  descriptive: "sample",
  diagnostics: "sample",
  reliability_icc: "measurement",
  efa_cfa_invariance: "measurement",
  operational_smoke: "tools",
  evidence_inventory: "tools",
};

export const GROUP_LABELS: Record<OutlineGroupId, { en: string; ar: string }> = {
  sample: { en: "Sample", ar: "العيّنة" },
  measurement: { en: "Measurement checks", ar: "فحوص القياس" },
  hypotheses: { en: "Hypothesis tests", ar: "اختبار الفرضيات" },
  tools: { en: "Technical checks", ar: "فحوص تقنية" },
};

export const STATE_LABELS: Record<StudyState, { en: string; ar: string }> = {
  verified: { en: "Confirmed", ar: "مؤكَّد" },
  review: { en: "Awaiting review", ar: "ينتظر المراجعة" },
  locked: { en: "Stopped", ar: "متوقف" },
  inadmissible: { en: "Not acceptable", ar: "غير مقبول" },
  ready: { en: "Ready to run", ar: "جاهز للتشغيل" },
  unavailable: { en: "Not available", ar: "غير متاح" },
};

export function groupOf(item: AnalysisCatalogItem): OutlineGroupId {
  return GROUP_BY_CATEGORY[item.definition.category] ?? "hypotheses";
}

export function studyState(item: AnalysisCatalogItem): StudyState {
  if (item.scientificStatus === "verified") return "verified";
  if (item.scientificStatus === "inadmissible") return "inadmissible";
  if (item.definition.disabledPermanent) return item.latestRunId ? "review" : "unavailable";
  if (!item.gate.canLaunch) return "locked";
  return item.latestRunId ? "review" : "ready";
}

/** The study's own path: no technical checks, no unavailable methods, no "resume" duplicates. */
export function outlineItems(catalog: AnalysisCatalogItem[]): AnalysisCatalogItem[] {
  const ids = new Set(catalog.map((c) => c.definition.id));
  return catalog
    .filter((c) => groupOf(c) !== "tools" && studyState(c) !== "unavailable")
    .filter((c) => !(c.definition.id.endsWith("_resume") && ids.has(c.definition.id.replace(/_resume$/, ""))))
    .sort((a, b) => a.definition.orderIndex - b.definition.orderIndex);
}

export interface StudyStage {
  key: string;
  name: string;
  state: StudyState;
  items: AnalysisCatalogItem[];
}

/** Consecutive finished analyses of one group read as a single step. */
export function studyStages(catalog: AnalysisCatalogItem[], locale: Locale): StudyStage[] {
  const chunks: AnalysisCatalogItem[][] = [];
  for (const item of outlineItems(catalog)) {
    const last = chunks[chunks.length - 1];
    const joins =
      last && item.definition.disabledPermanent && last[0].definition.disabledPermanent && groupOf(last[0]) === groupOf(item);
    if (joins) last.push(item);
    else chunks.push([item]);
  }
  return chunks.map((items) => {
    const states = items.map(studyState);
    const state = states.every((s) => s === "verified")
      ? "verified"
      : items.length > 1
        ? "review"
        : states[0];
    const whole = items.length > 1 || (items[0].definition.disabledPermanent && groupOf(items[0]) === "sample");
    return {
      key: items[0].definition.id,
      name: whole ? GROUP_LABELS[groupOf(items[0])][locale] : shortName(items[0].definition, locale),
      state,
      items,
    };
  });
}

export function currentStage(stages: StudyStage[]): StudyStage | null {
  return stages.find((s) => s.state !== "verified") ?? null;
}

export function blockingChecks(item: AnalysisCatalogItem): GateCheck[] {
  return item.gate.checks.filter((c) => c.category !== "interpretation_review" && c.status !== "pass");
}

/** One plain sentence on why an analysis cannot run yet. */
export function lockReason(item: AnalysisCatalogItem, catalog: AnalysisCatalogItem[], locale: Locale): string {
  const isAr = locale === "ar";
  const checks = blockingChecks(item);
  const waits: string[] = [];
  if (checks.some((c) => c.category === "technical_admissibility")) {
    const pending = item.definition.dependencies
      .map((id) => catalog.find((c) => c.definition.id === id))
      .filter((c): c is AnalysisCatalogItem => Boolean(c) && c!.scientificStatus !== "verified")
      .map((c) => shortName(c.definition, locale));
    if (pending.length > 0) waits.push(isAr ? `مراجعة ${pending.join(" و")}` : `review of ${pending.join(" and ")}`);
  }
  if (checks.some((c) => c.category === "academic_approval")) waits.push(isAr ? "موافقة المشرف" : "supervisor approval");
  if (checks.some((c) => c.category === "provenance")) waits.push(isAr ? "سلامة ملفات الدراسة" : "intact study files");
  if (waits.length === 0 && checks.some((c) => c.category === "operational")) {
    return isAr ? "يحتاج إلى برنامج R." : "Needs R on this computer.";
  }
  if (waits.length === 0) return "";
  return isAr ? `ينتظر ${waits.join("، و")}.` : `Waiting for ${waits.join(" and ")}.`;
}

export function publicTables(overview: WorkspaceOverview): Artifact[] {
  return overview.artifacts.filter(
    (a) => a.artifactType === "csv_table" && a.sensitivity !== "restricted_confidential",
  );
}

export function tablesForAnalysis(overview: WorkspaceOverview, analysisId: string): Artifact[] {
  const runIds = new Set(overview.runs.filter((r) => r.analysisId === analysisId).map((r) => r.id));
  // Overlap between scales is read after their reliability, so it never leads.
  const late = (a: Artifact) => (a.schemaKind === "htmt2" || a.relativePath.includes("htmt") ? 1 : 0);
  return publicTables(overview)
    .filter((a) => a.runId && runIds.has(a.runId))
    .sort((a, b) => late(a) - late(b));
}

export function analysisOfArtifact(overview: WorkspaceOverview, artifactId: string): string | null {
  const art = overview.artifacts.find((a) => a.id === artifactId);
  return overview.runs.find((r) => r.id === art?.runId)?.analysisId ?? null;
}

/** The coefficient table that speaks to the hypotheses, preferring the study's own runs over external references. */
export function hypothesisTable(overview: WorkspaceOverview): Artifact | null {
  const tables = publicTables(overview).filter((a) => a.schemaKind === "coefficients");
  const own = tables.filter((a) => {
    const id = analysisOfArtifact(overview, a.id);
    return overview.catalog.some((c) => c.definition.id === id);
  });
  return own[0] ?? tables[0] ?? null;
}

/** The approval still missing on the way out of an analysis: a direct follower first, then the next stage that needs one. */
export function approvalAfter(
  analysisId: string,
  overview: WorkspaceOverview,
): { item: AnalysisCatalogItem; flag: string; file: string } | null {
  const waiting = [...overview.catalog]
    .sort((a, b) => a.definition.orderIndex - b.definition.orderIndex)
    .flatMap((item) => {
      const flag = item.definition.approvalFlag;
      const record = overview.approvals.find((a) => a.flagName === flag && a.analysisId === item.definition.id);
      if (!flag || item.definition.disabledPermanent || !record || record.recordedValue === "true") return [];
      // Only a named file can be opened; "External approval record (none found)" is not one.
      const file = record.sourceOrigin.match(/^(\S+\.\w+) \(/)?.[1];
      return file ? [{ item, flag, file }] : [];
    });
  return waiting.find((w) => w.item.definition.dependencies.includes(analysisId)) ?? waiting[0] ?? null;
}

/**
 * Results with a run whose outcome nobody has settled yet. Technical checks do not count.
 * A study without a list of analyses has nothing that could be reviewed one by one, and a run outside the list counts too.
 */
export function hasPendingReview(overview: WorkspaceOverview): boolean {
  if (overview.catalog.length === 0) return true;
  const listed = new Set(overview.catalog.map((c) => c.definition.id));
  const settled = (status: string) => status === "verified" || status === "inadmissible";
  if (overview.runs.some((r) => !listed.has(r.analysisId) && !settled(r.scientificStatus))) return true;
  return overview.catalog.some(
    (c) =>
      Boolean(c.latestRunId) &&
      groupOf(c) !== "tools" &&
      !settled(c.scientificStatus),
  );
}
