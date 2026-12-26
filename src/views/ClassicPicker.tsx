import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { classicText } from "../i18n/classicAnalyses";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Factoring } from "../types/dataAnalysis";
import { besideName, madeFirst, type Choices, type readChoices } from "./analysisChoices";
import { FactorRule } from "./DetailsPicker";

type Part = { form: ReturnType<typeof readChoices>; choices: Choices; change: (patch: Partial<Choices>) => void };

/** Which of the two answers a logistic regression is about. */
export const EventChoice: React.FC<Part> = ({ form, change }) => {
  const { locale } = useI18n();
  const t = classicText[locale].logistic;
  if (form.outcomes.length === 0) return <p className="callout callout-warn">{t.none}</p>;
  if (form.answers.length !== 2) return null;
  return (
    <fieldset className="da-question">
      <legend>{t.event}</legend>
      <p className="sheet-meta">{t.eventHint}</p>
      {form.answers.map((a) => (
        <label key={a.value} className="da-check">
          <input type="radio" name="da-event" checked={form.event?.value === a.value} onChange={() => change({ event: String(a.value) })} />
          <Mixed>{a.text}</Mixed>
        </label>
      ))}
    </fieldset>
  );
};

/** The second grouping of a comparison, and the columns held constant. */
export const FactorialPicker: React.FC<Part> = ({ form, choices, change }) => {
  const { locale } = useI18n();
  const t = classicText[locale].factorial;
  const d = dataAnalysisText[locale];
  const toggle = (key: string) =>
    change({ covariates: form.variables.includes(key) ? form.variables.filter((k) => k !== key) : [...form.variables, key] });
  return (
    <>
      <div className="da-field">
        <label className="field-label" htmlFor="da-second">
          {t.second}
        </label>
        <select id="da-second" className="select" value={form.second} onChange={(e) => change({ second: e.target.value })}>
          <option value="">{t.noSecond}</option>
          {form.seconds.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
              {besideName(c) ? ` - ${besideName(c)}` : ""}
            </option>
          ))}
        </select>
      </div>
      {form.constants.length > 0 && (
        <details className="da-preview" open={form.variables.length > 0 || undefined}>
          <summary>
            {t.covariates}
            {form.variables.length > 0 && ` (${d.selected(form.variables.length)})`}
          </summary>
          <p className="sheet-meta">{t.covariatesHint}</p>
          <div className="da-columns">
            {madeFirst(form.constants).map((c) => (
              <label key={c.key} className="da-check">
                <input type="checkbox" checked={form.variables.includes(c.key)} onChange={() => toggle(c.key)} />
                <span>
                  <Mixed>{c.name}</Mixed>
                  {" "}
                  <Mixed className="sheet-meta">{besideName(c)}</Mixed>
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      {form.outcome && form.group && !form.second && form.variables.length === 0 && <p role="status">{t.need}</p>}
      <label className="da-check">
        <input type="checkbox" checked={choices.robust} onChange={(e) => change({ robust: e.target.checked })} />
        <span>{d.robust}</span>
      </label>
    </>
  );
};

/** How to look for the axes behind the chosen items. */
export const FactoringPicker: React.FC<Part> = ({ form, choices, change }) => {
  const { locale } = useI18n();
  const t = classicText[locale].factors;
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <label className="ask-part">
          <span>{t.count}</span>
          <input className="input ask-number" type="number" step="1" min="1" dir="ltr" value={choices.factorCount} aria-describedby="da-count" onChange={(e) => change({ factorCount: e.target.value })} />
        </label>
        <span id="da-count" className="sheet-meta">{t.countHint}</span>
        {form.factorCount === "wrong" && form.variables.length > 0 && <span role="status">{t.countWrong}</span>}
      </div>
      <FactorRule choices={choices} change={change} />
      <fieldset className="da-question">
        <legend>{t.rotation}</legend>
        {(["promax", "oblimin", "varimax", "none"] as Factoring["rotation"][]).map((v) => (
          <label key={v} className="da-check">
            <input type="radio" name="da-rotation" checked={choices.rotation === v} onChange={() => change({ rotation: v })} />
            <span>{t[v]}</span>
          </label>
        ))}
      </fieldset>
      <div className="da-field">
        <label className="field-label" htmlFor="da-extraction">
          {t.extraction}
        </label>
        <select id="da-extraction" className="select" value={choices.extraction} onChange={(e) => change({ extraction: e.target.value as Factoring["extraction"] })}>
          <option value="axis">{t.axis}</option>
          <option value="components">{t.components}</option>
        </select>
      </div>
    </>
  );
};
