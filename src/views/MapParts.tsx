import React, { useState } from "react";
import { Check } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { thesisMapText } from "../i18n/thesisMap";
import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { PLANNED_KINDS, needsOf } from "./assistantPlan";
import { readForm, type StepForm } from "./thesisMap";

/** Yes or no, as two buttons of which one is chosen. */
export const Answer: React.FC<{ question: React.ReactNode; name: string; value: boolean | null; yes: string; no: string; onChange: (value: boolean) => void; children?: React.ReactNode }> = ({ question, name, value, yes, no, onChange, children }) => (
  <fieldset className="tm-question">
    <legend>{question}</legend>
    <div className="tm-options">
      {[true, false].map((v) => (
        <label key={String(v)} className={value === v ? "tm-on" : undefined}>
          <input type="radio" className="sr-only" name={name} checked={value === v} onChange={() => onChange(v)} />
          {v ? yes : no}
        </label>
      ))}
    </div>
    {children}
  </fieldset>
);

/** The person's own choice of an analysis and its columns. */
export const StepEditor: React.FC<{ data: DatasetSummary; text: string; from: StepForm | null; onKeep: (choices: Choices) => void; onCancel: () => void; onRemove?: () => void }> = ({ data, text, from, onKeep, onCancel, onRemove }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].map;
  const plan = assistantText[locale].plan;
  const { kinds } = dataAnalysisText[locale];
  const [form, setForm] = useState<StepForm>(from ?? { analysis: "correlation", outcome: "", group: "", variables: [] });
  const { analysis: kind } = form;
  const needs = needsOf(kind);
  const columns = data.columns.filter((c) => c.valid > 0 && c.distinct > 1);
  // The axes and scores stand first: hypotheses are about them more than about single items.
  const options = [...columns.filter((c) => c.origin?.type === "score"), ...columns.filter((c) => c.origin?.type !== "score")];
  const model = kind === "mediation" || kind === "moderation";
  const choices = readForm(data, form);
  const begun = (!needs?.needsOutcome || form.outcome) && (!needs?.needsGroup || form.group) && form.variables.length >= (needs?.minVariables ?? 0);
  const single = (label: string, key: "outcome" | "group") => (
    <label className="da-field">
      <span>{label}</span>
      <select className="select" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
        <option value="">{t.pick}</option>
        {options.map((c) => (
          <option key={c.key} value={c.key}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="tm-editor stack" role="group" aria-label={t.editor(text)}>
      <div className="tm-fields">
        <label className="da-field">
          <span>{t.analysis}</span>
          <select className="select" value={kind} onChange={(e) => setForm({ ...form, analysis: e.target.value as AnalysisKind })}>
            {PLANNED_KINDS.map((k) => (
              <option key={k} value={k}>
                {kinds[k][0]}
              </option>
            ))}
          </select>
          <span className="sheet-meta">{kinds[kind][1]}</span>
        </label>
        {needs?.needsOutcome && single(t.outcome, "outcome")}
        {needs?.needsGroup && single(model ? t.factor : t.group, "group")}
      </div>
      {needs && needs.minVariables > 0 && (
        <fieldset className="da-field">
          <legend>{kind === "mediation" ? plan.mediators : kind === "moderation" ? plan.moderator : kind === "factorial" ? plan.second : t.variables}</legend>
          <div className="tm-columns">
            {options
              .filter((c) => c.key !== form.outcome && !(needs.needsGroup && c.key === form.group))
              .map((c) => (
                <label key={c.key} className="da-check">
                  <input type="checkbox" checked={form.variables.includes(c.key)} onChange={(e) => setForm({ ...form, variables: e.target.checked ? [...form.variables, c.key] : form.variables.filter((k) => k !== c.key) })} />
                  <Mixed>{c.name}</Mixed>
                </label>
              ))}
          </div>
        </fieldset>
      )}
      {begun && !choices && (
        <p className="callout callout-warn" role="status">
          {t.doesNotFit}
        </p>
      )}
      <div className="row-wrap">
        <button type="button" className="btn" disabled={!choices} onClick={() => choices && onKeep(choices)}>
          <Check size={15} aria-hidden="true" />
          {t.keep}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {t.cancel}
        </button>
        {onRemove && (
          <button type="button" className="link" onClick={onRemove}>
            {t.remove}
          </button>
        )}
      </div>
    </div>
  );
};
