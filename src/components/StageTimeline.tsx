import React from "react";
import type { AnalysisCatalogItem } from "../types/domain";
import { StatusBadge } from "./StatusBadge";
import { useI18n } from "../i18n";

export const StageTimeline: React.FC<{
  items: AnalysisCatalogItem[];
  onInspect: (analysisId: string) => void;
}> = ({ items, onInspect }) => {
  const { locale, t } = useI18n();
  const ordered = items.filter((i) => !i.definition.disabledPermanent || i.latestRunId);

  return (
    <div className="timeline">
      {ordered.map((item) => {
        const title = locale === "ar" ? item.definition.titleAr : item.definition.title;
        return (
          <div key={item.definition.id} className="timeline-row">
            <span className="catalog-code">{item.definition.stageCode}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{title}</div>
              <div className="sheet-meta">
                {item.gate.canLaunch
                  ? "Eligible for explicit launch"
                  : item.definition.disabledPermanent
                    ? "Read-only historical stage"
                    : item.gate.checks.find((c) => c.status !== "pass" && c.category !== "interpretation_review")
                        ?.title ?? "Review required"}
              </div>
            </div>
            <div className="timeline-actions">
              <StatusBadge status={item.scientificStatus} />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onInspect(item.definition.id)}
              >
                {t.research.inspectGate}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
