import React from "react";
import { ClipboardCheck, ClipboardList, Compass, TriangleAlert } from "lucide-react";
import { useI18n } from "../i18n";
import { planRecordText, sayDifference, sayWhen, upper } from "../i18n/planRecord";
import type { DatasetSummary } from "../types/dataAnalysis";
import { calledIn } from "../views/analysisChoices";
import type { OutputItem } from "../views/outputs";
import { readPlan, type Difference } from "../views/planRecord";
import { usePlansNow } from "../views/plansNow";
import { Mixed } from "./Mixed";
import "../styles/plan-record.css";

/** What is not as in the plan, one line for each. */
export const Differences: React.FC<{ list: Difference[]; data?: DatasetSummary | null }> = ({ list, data }) => {
  const { locale } = useI18n();
  if (list.length === 0) return null;
  return (
    <ul className="pr-differences">
      {list.map((d, i) => (
        <li key={i}>
          <Mixed>{upper(sayDifference(d, locale, calledIn(data)))}</Mixed>
        </li>
      ))}
    </ul>
  );
};

/** Says beside a result whether it was planned. A thesis without a plan gets no such line. */
export const PlanMark: React.FC<{ item: OutputItem; data: DatasetSummary | null }> = ({ item, data }) => {
  const { locale } = useI18n();
  const { standing, open } = usePlansNow();
  const t = planRecordText[locale];
  const is = standing(item);
  if (!is) return null;
  const { state, differences, approved } = is;
  const when = (record: typeof approved) => sayWhen((record && readPlan(record)?.at) ?? "", locale);
  const Icon = state === "broken" ? TriangleAlert : state === "planned" ? ClipboardCheck : state === "exploratory" || state === "outside" ? Compass : ClipboardList;
  return (
    <div className={`pr-mark pr-${state}`} role="note" aria-label={t.open}>
      <Icon size={18} aria-hidden="true" />
      <div>
        <p>
          <strong>{t.state[state]}.</strong> {state === "broken" ? t.file.broken : state === "planned" || state === "late" || state === "changed" ? t.about[state](when(is.plan)) : t.about[state]}
        </p>
        <Differences list={differences} data={data} />
        {approved && <p>{(state === "changed" ? t.about.approved : t.about.again)(when(approved))}</p>}
        {open && (
          <button type="button" className="link" onClick={open}>
            {t.show}
          </button>
        )}
      </div>
    </div>
  );
};
