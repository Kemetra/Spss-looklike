import React from "react";
import { PageTabs } from "../components/PageTabs";
import { useI18n } from "../i18n";
import { planningText } from "../i18n/planning";
import { ChoiceQuestionsPanel } from "./ChoiceQuestionsPanel";
import { RehearsalPanel } from "./RehearsalPanel";
import { ResponsesPanel } from "./ResponsesPanel";
import { SampleSizePanel } from "./SampleSizePanel";
import { ScaleLibraryPanel } from "./ScaleLibraryPanel";
import type { PlanTab, Planning } from "./usePlanning";
import "../styles/data-analysis.css";
import "../styles/questionnaire.css";
import "../styles/planning.css";

/** Everything about a study before its answers are analysed. */
export const PlanView: React.FC<{ planning: Planning; onAnalyse: (path: string) => void }> = ({ planning, onAnalyse }) => {
  const { locale } = useI18n();
  const t = planningText[locale];
  return (
    <div className="stack stack-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>
      <PageTabs<PlanTab>
        label={t.tabsLabel}
        tabs={(["scales", "sample", "rehearsal", "choices", "responses"] as const).map((id) => ({ id, label: t.tabs[id] }))}
        current={planning.tab}
        onSelect={planning.setTab}
      >
        {planning.tab === "scales" && <ScaleLibraryPanel planning={planning} />}
        {planning.tab === "sample" && <SampleSizePanel planning={planning} />}
        {planning.tab === "rehearsal" && <RehearsalPanel planning={planning} />}
        {planning.tab === "choices" && <ChoiceQuestionsPanel planning={planning} />}
        {planning.tab === "responses" && <ResponsesPanel planning={planning} onAnalyse={onAnalyse} />}
      </PageTabs>
    </div>
  );
};
