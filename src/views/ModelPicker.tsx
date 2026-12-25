import React from "react";
import { PathDiagram } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { DataColumn } from "../types/dataAnalysis";
import { MAX_MEDIATORS, type Choices, type readChoices } from "./analysisChoices";

type Model = NonNullable<ReturnType<typeof readChoices>["model"]>;

/** The columns of a mediation or moderation model, with a drawing of what was chosen so far. */
export const ModelPicker: React.FC<{ model: Model; choices: Choices; change: (patch: Partial<Choices>) => void }> = ({ model, choices, change }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const m = t.model;
  const mediation = choices.kind === "mediation";

  const select = (id: string, label: string, value: string, list: DataColumn[], field: "outcome" | "focal" | "moderator") => (
    <div className="da-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => change({ [field]: e.target.value })}>
        <option value="">{t.choose}</option>
        {list.map((c) => (
          <option key={c.key} value={c.key}>
            {c.name}
            {c.description ? ` - ${c.description}` : ""}
          </option>
        ))}
      </select>
    </div>
  );

  const checks = (list: DataColumn[], chosen: string[], field: "mediators" | "covariates") => (
    <div className="da-columns">
      {list.map((c) => {
        const place = chosen.indexOf(c.key);
        return (
          <label key={c.key} className="da-check">
            <input
              type="checkbox"
              checked={place >= 0}
              onChange={() => change({ [field]: place >= 0 ? chosen.filter((k) => k !== c.key) : [...chosen, c.key] })}
            />
            <span>
              <bdi>{c.name}</bdi>
              {field === "mediators" && place >= 0 && chosen.length > 1 && <span className="sheet-meta"> ({place + 1})</span>}
              {c.description && <span className="sheet-meta"> {c.description}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );

  const nameOf = (key: string) => [...model.outcomes, ...model.focals, ...model.between].find((c) => c.key === key)?.name ?? "";

  return (
    <>
      {select("da-focal", m.focal, model.focal, model.focals, "focal")}
      {mediation ? (
        <fieldset className="da-field">
          <legend className="field-label">{m.mediators}</legend>
          <p className="sheet-meta">{m.mediatorHint}</p>
          {checks(model.between, model.mediators, "mediators")}
          {model.mediators.length > 1 && (
            <label className="da-check">
              <input type="checkbox" checked={model.serial} onChange={(e) => change({ serial: e.target.checked })} />
              <span>{m.serial}</span>
            </label>
          )}
          {model.tooMany && <p className="callout callout-warn">{m.tooMany(model.serial ? MAX_MEDIATORS.serial : MAX_MEDIATORS.parallel)}</p>}
        </fieldset>
      ) : (
        select("da-moderator", m.moderator, model.moderator, model.moderators, "moderator")
      )}
      {select("da-outcome", m.outcome, model.outcome, model.outcomes, "outcome")}

      {mediation && model.complete && (
        <figure className="da-figure" aria-label={m.preview}>
          <PathDiagram
            model={{ focal: nameOf(model.focal), mediators: model.mediators.map(nameOf), outcome: nameOf(model.outcome), serial: model.serial }}
            label={m.preview}
          />
        </figure>
      )}

      {model.others.length > 0 && (
        <details className="da-preview" open={model.covariates.length > 0 || undefined}>
          <summary>
            {m.covariates}
            {model.covariates.length > 0 && ` (${t.selected(model.covariates.length)})`}
          </summary>
          {checks(model.others, model.covariates, "covariates")}
        </details>
      )}
      <label className="da-check">
        <input type="checkbox" checked={choices.robust} onChange={(e) => change({ robust: e.target.checked })} />
        <span>{t.robust}</span>
      </label>
    </>
  );
};
