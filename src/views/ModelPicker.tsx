import React from "react";
import { ColumnOptions } from "../components/ColumnOptions";
import { Mixed } from "../components/Mixed";
import { PathDiagram } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { sixQuestionsText } from "../i18n/sixQuestions";
import type { DataColumn } from "../types/dataAnalysis";
import { MAX_MEDIATORS, ROUTE_ARROWS, besideName, changesRoute, madeFirst, type Choices, type readChoices } from "./analysisChoices";

type Model = NonNullable<ReturnType<typeof readChoices>["model"]>;

/** The columns of a model with one main factor or two people, with a drawing of what was chosen so far. */
export const ModelPicker: React.FC<{ model: Model; choices: Choices; change: (patch: Partial<Choices>) => void }> = ({ model, choices, change }) => {
  const { locale } = useI18n();
  const t = dataAnalysisText[locale];
  const m = t.model;
  const { kind } = choices;
  const mediation = kind === "mediation";
  const pair = kind === "agreement" ? sixQuestionsText[locale].agreement : null;

  /** Where two people share a row, "S1a" and "S1b" are one score from both of them. */
  const patchOf = (field: "outcome" | "focal" | "moderator" | "changer", key: string): Partial<Choices> => {
    const partner = pair && field === "focal" && key.endsWith("a") ? `${key.slice(0, -1)}b` : "";
    return { [field]: key, ...(!model.moderator && model.moderators.some((c) => c.key === partner) && { moderator: partner }) };
  };

  const select = (id: string, label: string, value: string, list: DataColumn[], field: "outcome" | "focal" | "moderator" | "changer") => (
    <div className="da-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="select" value={value} onChange={(e) => change(patchOf(field, e.target.value))}>
        <option value="">{t.choose}</option>
        <ColumnOptions columns={list} />
      </select>
    </div>
  );

  const checks = (list: DataColumn[], chosen: string[], field: "mediators" | "covariates") => (
    <div className="da-columns">
      {madeFirst(list).map((c) => {
        const place = chosen.indexOf(c.key);
        return (
          <label key={c.key} className="da-check">
            <input
              type="checkbox"
              checked={place >= 0}
              onChange={() => change({ [field]: place >= 0 ? chosen.filter((k) => k !== c.key) : [...chosen, c.key] })}
            />
            <span>
              <Mixed>{c.name}</Mixed>
              {field === "mediators" && place >= 0 && chosen.length > 1 && <span className="sheet-meta"> ({place + 1})</span>}
              {" "}
              <Mixed className="sheet-meta">{besideName(c)}</Mixed>
            </span>
          </label>
        );
      })}
    </div>
  );

  const nameOf = (key: string) => [...model.outcomes, ...model.focals, ...model.between, ...model.changers].find((c) => c.key === key)?.name ?? "";

  return (
    <>
      {pair && <p className="sheet-meta">{pair.hint}</p>}
      {select("da-focal", pair?.first ?? m.focal, model.focal, model.focals, "focal")}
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
        kind !== "turning" && select("da-moderator", pair?.second ?? m.moderator, model.moderator, model.moderators, "moderator")
      )}
      {mediation && model.changers.length > 0 && model.mediators.length > 0 && (
        <details className="da-preview" open={model.changer !== "" || undefined}>
          <summary>{m.changer}</summary>
          <p className="sheet-meta">{m.changerHint}</p>
          {select("da-changer", m.changerColumn, model.changer, model.changers, "changer")}
          {model.changer && (
            <fieldset className="da-question">
              <legend>{m.changed}</legend>
              {ROUTE_ARROWS.map((arrow) => (
                <label key={arrow} className="da-check">
                  <input
                    type="checkbox"
                    checked={model.moderates.includes(arrow)}
                    onChange={() => change({ moderates: ROUTE_ARROWS.filter((a) => (a === arrow) !== choices.moderates.includes(a)) })}
                  />
                  <span>{m.arrows[arrow]}</span>
                </label>
              ))}
              {!changesRoute(model.moderates) && <p className="callout callout-warn">{m.changeRoute}</p>}
            </fieldset>
          )}
        </details>
      )}
      {select("da-outcome", pair?.outcome ?? m.outcome, model.outcome, model.outcomes, "outcome")}

      {mediation && model.complete && (
        <figure className="da-figure" aria-label={m.preview}>
          <PathDiagram
            model={{ focal: nameOf(model.focal), mediators: model.mediators.map(nameOf), outcome: nameOf(model.outcome), serial: model.serial, ...(model.changer && { moderator: { name: nameOf(model.changer), arrows: model.moderates } }) }}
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
      {kind !== "turning" && (
        <label className="da-check">
          <input type="checkbox" checked={choices.robust} onChange={(e) => change({ robust: e.target.checked })} />
          <span>{t.robust}</span>
        </label>
      )}
    </>
  );
};
