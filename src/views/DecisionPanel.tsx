import React from "react";
import { CopyButton } from "../components/CopyButton";
import { useI18n } from "../i18n";
import { decisionPaperText } from "../i18n/decisionPaper";
import { planningText } from "../i18n/planning";
import type { PlanResult } from "../types/planning";
import { chosenIn, decide, decisionPaper, isDecisionOld, isReasonOld, toFindOut } from "./decisionPaper";
import type { Study, Tested } from "./planning";

/** What a person and a supervisor need to choose between designs. It stands apart from the invented answers, and only while that is about this study. */
export const DecisionPanel: React.FC<{ study: Study; tested: Tested[]; result: PlanResult; onChange: (study: Study) => void }> = ({ study, tested, result, onChange }) => {
  const { locale } = useI18n();
  const t = decisionPaperText[locale];
  const chosen = chosenIn(study);
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <div>
        <strong>{t.first}</strong>
        <ul>
          {toFindOut(study, tested, result, locale).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      {isDecisionOld(study) && <p className="callout callout-warn">{t.changed}</p>}
      <label className="row-wrap">
        <strong>{t.chosen}</strong>
        <select className="select" value={chosen === null ? "" : study.designs![chosen].id} onChange={(e) => onChange(decide(study, { design: e.target.value }))}>
          <option value="">{t.open}</option>
          {study.designs!.map((d, i) => (
            <option key={d.id} value={d.id}>
              {planningText[locale].rehearsal.designs.name(i)}
            </option>
          ))}
        </select>
      </label>
      <label className="stack">
        <span>{t.why}</span>
        <textarea className="textarea" rows={2} maxLength={1000} value={study.decision?.why ?? ""} onChange={(e) => onChange(decide(study, { why: e.target.value }))} />
      </label>
      {isReasonOld(study) && (
        <div className="callout callout-warn row-wrap">
          <span>{t.reasonIsOld}</span>
          <button type="button" className="btn btn-sm" onClick={() => onChange(decide(study, { why: study.decision!.why }))}>
            {t.holds}
          </button>
        </div>
      )}
      <div className="row-wrap">
        <CopyButton text={decisionPaper(study, tested, result, locale)} label={t.copy} />
      </div>
    </section>
  );
};
