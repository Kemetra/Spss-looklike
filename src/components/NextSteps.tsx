import React from "react";
import { useI18n } from "../i18n";
import { nextStepsText } from "../i18n/nextSteps";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { nextSteps, type Around, type StepGoal } from "../views/nextSteps";

/** What people usually do after this result, from fixed rules. */
export const NextSteps: React.FC<{ result: DataAnalysisResult; around: Around; onGo: (goal: StepGoal) => void; /** Where nothing else can start while an analysis runs. */ busy?: boolean }> = ({ result, around, onGo, busy }) => {
  const { locale } = useI18n();
  const t = nextStepsText[locale];
  return (
    <section className="next-steps" aria-labelledby="next-steps-title">
      <h3 id="next-steps-title">{t.title}</h3>
      <p className="sheet-meta">{t.hint}</p>
      <ol>
        {nextSteps(result, around).map(({ id, go }) => (
          <li key={id} data-step={id}>
            <div>
              <strong>{t.steps[id][0]}</strong>
              <p>{t.steps[id][1]}</p>
            </div>
            {go && (
              <button type="button" className="btn btn-sm" aria-label={`${t.open}: ${t.steps[id][0]}`} onClick={() => onGo(go)} disabled={busy}>
                {t.open}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
};
