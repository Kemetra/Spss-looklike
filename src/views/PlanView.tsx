import React from "react";
import { PageHeader } from "../components/PageHeader";
import { PageTabs } from "../components/PageTabs";
import { useI18n } from "../i18n";
import { planningText } from "../i18n/planning";
import { AnswerSheetPanel } from "./AnswerSheetPanel";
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
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <PageTabs<PlanTab>
        label={t.tabsLabel}
        tabs={(["scales", "sample", "rehearsal", "choices", "sheet", "responses"] as const).map((id) => ({ id, label: t.tabs[id] }))}
        current={planning.tab}
        onSelect={planning.setTab}
      >
        {planning.tab === "scales" && <ScaleLibraryPanel planning={planning} />}
        {planning.tab === "sample" && <SampleSizePanel planning={planning} />}
        {planning.tab === "rehearsal" && <RehearsalPanel planning={planning} />}
        {planning.tab === "choices" && <ChoiceQuestionsPanel planning={planning} />}
        {planning.tab === "sheet" && <AnswerSheetPanel planning={planning} onAnalyse={onAnalyse} />}
        {planning.tab === "responses" && <ResponsesPanel planning={planning} onAnalyse={onAnalyse} />}
      </PageTabs>
    </div>
  );
};
