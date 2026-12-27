import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { detailsText } from "../i18n/details";
import { SPSS_WAY, detailsAsked, hasDetails, type Choices, type ModelInUse } from "./analysisChoices";

type Part = { choices: Choices; model?: ModelInUse | null; change: (patch: Partial<Choices>) => void };

/** Loadings that people usually hide, in hundredths. */
const HIDDEN = [30, 40, 50];

/** Closed until someone needs it: what most people leave as it is. */
export const DetailsPicker: React.FC<Part> = ({ choices, model, change }) => {
  const { locale } = useI18n();
  const t = detailsText[locale];
  const { kind } = choices;
  const { changer, mediators } = model ?? choices;
  const asked = detailsAsked(choices, { changer, mediators });
  const [open, setOpen] = React.useState(asked);
  if (!hasDetails(choices)) return null;
  const inside: Partial<Record<Choices["kind"], string>> = { descriptives: t.shape, item_table: t.levels, moderation: t.probe, find_factors: t.hide };
  return (
    <details className="an-more" open={open || asked} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {t.more} <span className="sheet-meta">{inside[kind] ?? t.samples}</span>
      </summary>
      {kind === "descriptives" && (
        <>
          <label className="da-check">
            <input type="checkbox" checked={choices.shape} aria-describedby="da-shape" onChange={(e) => change({ shape: e.target.checked })} />
            <span>{t.shape}</span>
          </label>
          <span id="da-shape" className="sheet-meta">{t.shapeHint}</span>
        </>
      )}
      {kind === "item_table" && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-levels">{t.levels}</label>
          <select id="da-levels" className="select" value={choices.levels} aria-describedby="da-levels-hint" onChange={(e) => change({ levels: e.target.value as Choices["levels"] })}>
            <option value="">{t.levelsAuto}</option>
            <option value="7">{t.levels7}</option>
            <option value="5">{t.levels5}</option>
            <option value="3">{t.levels3}</option>
            <option value="none">{t.levelsNone}</option>
          </select>
          <span id="da-levels-hint" className="sheet-meta">{t.levelsHint}</span>
        </div>
      )}
      {(kind === "moderation" || (kind === "mediation" && changer !== "")) && (
        <fieldset className="da-question">
          <legend>{t.probe}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-probe" checked={choices.aroundMean === v} onChange={() => change({ aroundMean: v })} />
              <span>{v ? t.aroundMean : t.percentiles}</span>
            </label>
          ))}
        </fieldset>
      )}
      {kind === "mediation" && changer === "" && mediators.length > 1 && (
        <>
          <label className="da-check">
            <input type="checkbox" checked={choices.contrasts} aria-describedby="da-contrasts" onChange={(e) => change({ contrasts: e.target.checked })} />
            <span>{t.contrasts}</span>
          </label>
          <span id="da-contrasts" className="sheet-meta">{t.contrastsHint}</span>
        </>
      )}
      {["mediation", "pls", "sem"].includes(kind) && (
        <fieldset className="da-question">
          <legend>{t.samples}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-samples" checked={choices.manySamples === v} onChange={() => change({ manySamples: v })} />
              <Mixed>{v ? "10,000" : "5,000"}</Mixed>
            </label>
          ))}
          <p className="sheet-meta">{t.samplesHint}</p>
        </fieldset>
      )}
      {kind === "find_factors" && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-hide">{t.hide}</label>
          <select id="da-hide" className="select" value={choices.hideBelow} aria-describedby="da-hide-hint" onChange={(e) => change({ hideBelow: Number(e.target.value) })}>
            <option value={0}>{t.hideNone}</option>
            {HIDDEN.map((h) => (
              <option key={h} value={h}>{t.hideBelow(`0.${h}`)}</option>
            ))}
          </select>
          <span id="da-hide-hint" className="sheet-meta">{t.hideHint}</span>
        </div>
      )}
    </details>
  );
};

/** One press for the settings that many theses used, and how the number of axes is found. */
export const FactorRule: React.FC<Part> = ({ choices, change }) => {
  const { locale } = useI18n();
  const t = detailsText[locale];
  const set = Object.entries(SPSS_WAY).every(([k, v]) => choices[k as keyof Choices] === v);
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <button type="button" className="btn btn-sm" aria-pressed={set} aria-describedby="da-spss-way" onClick={() => change(SPSS_WAY)}>
          {set && <span aria-hidden="true">✓ </span>}
          {t.spssWay}
        </button>
        <span id="da-spss-way" className="sheet-meta">{t.spssWayHint}</span>
      </div>
      {choices.factorCount.trim() === "" && (
        <fieldset className="da-question">
          <legend>{t.rule}</legend>
          {(["parallel", "eigenvalue"] as const).map((v) => (
            <label key={v} className="da-check">
              <input type="radio" name="da-rule" checked={choices.countRule === v} onChange={() => change({ countRule: v })} />
              <span>{t[v]}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
};
