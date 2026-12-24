import React from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import type { GateCheck } from "../types/domain";
import { useI18n } from "../i18n";

const CATEGORY_LABEL: Record<string, { en: string; ar: string }> = {
  operational: { en: "R on this computer", ar: "برنامج R" },
  provenance: { en: "Study files", ar: "ملفات الدراسة" },
  academic_approval: { en: "Supervisor approval", ar: "موافقة المشرف" },
  technical_admissibility: { en: "Earlier stages", ar: "المراحل السابقة" },
  interpretation_review: { en: "Results", ar: "النتائج" },
};

const ICON = {
  pass: CheckCircle2,
  blocked: XCircle,
  review_required: AlertTriangle,
  unknown: HelpCircle,
  disabled: HelpCircle,
};

export const GateCard: React.FC<{ check: GateCheck }> = ({ check }) => {
  const { locale, tx, tb } = useI18n();
  const Icon = ICON[check.status];
  const category = CATEGORY_LABEL[check.category]?.[locale] ?? check.category;
  const met = check.status === "pass";
  return (
    <li className="gate-item" title={check.blockingSource ?? undefined} data-gate-category={check.category} data-gate-status={check.status}>
      <Icon size={18} aria-hidden="true" />
      <div>
        <div className="sheet-meta">{category}</div>
        <div className="gate-title">{tb(check.title)}</div>
        <p className="gate-detail">{tb(check.detail)}</p>
        {!met && (
          <p className="gate-meta">
            <strong>
              {tx("Next action:", "المطلوب:")} {tb(check.nextSafeAction)}
            </strong>{" "}
            ({tb(check.responsibleHuman)})
          </p>
        )}
      </div>
    </li>
  );
};
