import React from "react";
import type { GateCheck } from "../types/domain";
import { StatusBadge } from "./StatusBadge";

const CATEGORY_LABEL: Record<string, string> = {
  operational: "Operational",
  provenance: "Provenance",
  academic_approval: "Academic Approval",
  technical_admissibility: "Technical Admissibility",
  interpretation_review: "Interpretation Review",
};

export const GateCard: React.FC<{ check: GateCheck }> = ({ check }) => {
  return (
    <div className="gate-item" data-gate-category={check.category} data-gate-status={check.status}>
      <div className="gate-item-head">
        <div>
          <span className="catalog-code" style={{ marginInlineEnd: 8 }}>
            {CATEGORY_LABEL[check.category] ?? check.category}
          </span>
          <span className="gate-title">{check.title}</span>
        </div>
        <StatusBadge status={check.status} />
      </div>
      <p className="gate-detail">{check.detail}</p>
      <div className="gate-meta">
        <span>
          <strong>Next action:</strong> {check.nextSafeAction}
        </span>
        <span>
          <strong>Owner:</strong> {check.responsibleHuman}
        </span>
        {check.blockingSource && (
          <span>
            <strong>Source:</strong> <span className="mono">{check.blockingSource}</span>
          </span>
        )}
      </div>
    </div>
  );
};
