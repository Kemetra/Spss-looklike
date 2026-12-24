import React from "react";
import type { FocusTarget, WorkspaceOverview } from "../types/domain";
import { useI18n } from "../i18n";
import { EmptyState } from "../components/EmptyState";
import { ArchivePanel } from "./evidence/ArchivePanel";
import { ExplainerPanel } from "./evidence/ExplainerPanel";
import { LineagePanel } from "./evidence/LineagePanel";
import { ReportPanel } from "./evidence/ReportPanel";

type Tab = "reports" | "lineage" | "archive" | "explainer";

export const EvidenceReportsView: React.FC<{
  overview: WorkspaceOverview | null;
  focusTarget: FocusTarget | null;
  onRefresh: () => Promise<void>;
  onNavigate: (target: FocusTarget) => void;
}> = ({ overview, focusTarget, onRefresh, onNavigate }) => {
  const { t } = useI18n();

  if (!overview) {
    return (
      <EmptyState
        title={t.noStudyTitle}
        description={t.noStudyDesc}
        action={
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ section: "research" })}>
            {t.goToStart}
          </button>
        }
      />
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "reports", label: t.evidence.tabReports },
    { id: "explainer", label: t.evidence.tabExplainer },
    { id: "lineage", label: t.evidence.tabLineage },
    { id: "archive", label: t.evidence.tabArchive },
  ];
  const tab = tabs.find((x) => x.id === focusTarget?.tab)?.id ?? "reports";

  return (
    <div className="stack stack-page">
      <div className="page-tabs" role="tablist" aria-label={t.evidence.title} style={{ marginTop: -10 }}>
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            className="page-tab"
            aria-selected={tab === x.id}
            onClick={() => onNavigate({ section: "evidence", tab: x.id })}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab === "reports" && <ReportPanel overview={overview} onRefresh={onRefresh} />}
      {tab === "lineage" && (
        <LineagePanel
          key={`${focusTarget?.lineageType ?? ""}|${focusTarget?.lineageId ?? ""}`}
          overview={overview}
          focusTarget={focusTarget}
        />
      )}
      {tab === "archive" && <ArchivePanel overview={overview} />}
      {tab === "explainer" && <ExplainerPanel overview={overview} onRefresh={onRefresh} />}
    </div>
  );
};
