import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { detailsText } from "../i18n/details";
import { LEVELS } from "../look";
import { NO_CHOICES, SPSS_WAY, asksLevel, canFill, detailsAsked, hasDetails, isDrawn, isSeedWrong, type Choices, type ModelInUse } from "./analysisChoices";
import { DEFAULT_SEED } from "./chosenSettings";

type Part = { choices: Choices; model?: ModelInUse | null; change: (patch: Partial<Choices>) => void };

/** Loadings that people usually hide, in hundredths. */
const HIDDEN = [30, 40, 50];

/** What brings the settings of a model back to those of the app. */
const { manySamples, level, corrected, seed, oneSided, factorScheme, fillMeans, aroundMean, contrasts, ordered, everyone } = NO_CHOICES;
const USUAL = { manySamples, level, corrected, seed, oneSided, factorScheme, fillMeans, aroundMean, contrasts, ordered, everyone };

/** Closed until someone needs it: what most people leave as it is. */
export const DetailsPicker: React.FC<Part & { sides?: boolean }> = ({ choices, model, change, sides = false }) => {
  const { locale } = useI18n();
  const t = detailsText[locale];
  const { kind } = choices;
  const { changer, mediators } = model ?? choices;
  // A choice of one side that this analysis cannot use is not shown, so it does not hold the part open either.
  const asked = detailsAsked(sides || kind === "pls" ? choices : { ...choices, oneSided: false }, { changer, mediators });
  const [open, setOpen] = React.useState(asked);
  if (!hasDetails(choices)) return null;
  const both = (x: string) => [x, t.gaps].join(locale === "ar" ? "، " : ", ");
  const inside: Partial<Record<Choices["kind"], string>> = { descriptives: t.shape, item_table: t.levels, moderation: `${t.probe} ${t.level}`, find_factors: both(t.hide), regression: both(t.level), sem: t.settings.sem };
  return (
    <details className="an-more" open={open || asked} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {asksLevel(choices) ? t.own : t.more} <span className="sheet-meta">{inside[kind] ?? (kind === "pls" ? t.settings.pls : isDrawn(choices) ? t.settings.drawn : sides ? t.settings.sides : t.level)}</span>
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
      {kind === "sem" && (
        <fieldset className="da-question">
          <legend>{t.answers}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-answers" checked={choices.ordered === v} onChange={() => change({ ordered: v })} />
              <span>{v ? t.asOrder : t.usual(t.asNumbers)}</span>
            </label>
          ))}
          <p className="sheet-meta">{t.answersHint}</p>
        </fieldset>
      )}
      {kind === "sem" && (
        <fieldset className="da-question" disabled={choices.ordered}>
          <legend>{t.gaps}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-everyone" checked={(choices.everyone && !choices.ordered) === v} onChange={() => change({ everyone: v })} />
              <span>{v ? t.everyone : t.usual(t.leaveOut)}</span>
            </label>
          ))}
          <p className="sheet-meta">{choices.ordered ? t.everyoneNotOrdered : t.everyoneHint}</p>
        </fieldset>
      )}
      {isDrawn(choices) && (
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
      {asksLevel(choices) && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-level">{t.level}</label>
          <select id="da-level" className="select" value={choices.level} aria-describedby="da-level-hint" onChange={(e) => change({ level: Number(e.target.value) as Choices["level"] })}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>{l === 95 ? t.usual(`${l}%`) : `${l}%`}</option>
            ))}
          </select>
          <span id="da-level-hint" className="sheet-meta">{t.levelHint}</span>
        </div>
      )}
      {sides && (
        <fieldset className="da-question">
          <legend>{t.sides}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-sides" checked={choices.oneSided === v} onChange={() => change({ oneSided: v })} />
              <span>{v ? t.oneSided : t.usual(t.twoSided)}</span>
            </label>
          ))}
          <p className="sheet-meta">{t.sidesHint}</p>
        </fieldset>
      )}
      {isDrawn(choices) && (
        <>
          <fieldset className="da-question">
            <legend>{t.kindOfInterval}</legend>
            {[false, true].map((v) => (
              <label key={String(v)} className="da-check">
                <input type="radio" name="da-corrected" checked={choices.corrected === v} onChange={() => change({ corrected: v })} />
                <span>{v ? t.corrected : t.usual(t.percentile)}</span>
              </label>
            ))}
            <p className="sheet-meta">{t.kindHint}</p>
          </fieldset>
          {kind === "pls" && (
            <fieldset className="da-question">
              <legend>{t.scheme}</legend>
              {[false, true].map((v) => (
                <label key={String(v)} className="da-check">
                  <input type="radio" name="da-scheme" checked={choices.factorScheme === v} onChange={() => change({ factorScheme: v })} />
                  <span>{v ? t.factorScheme : t.usual(t.pathScheme)}</span>
                </label>
              ))}
              <p className="sheet-meta">{t.schemeHint}</p>
            </fieldset>
          )}
          <div className="da-field">
            <label className="field-label" htmlFor="da-seed">{t.seed}</label>
            <input id="da-seed" className="input qn-number" inputMode="numeric" dir="ltr" maxLength={10} placeholder={String(DEFAULT_SEED)} value={choices.seed} aria-describedby="da-seed-hint" aria-invalid={isSeedWrong(choices)} onChange={(e) => change({ seed: e.target.value })} />
            {isSeedWrong(choices) && <span role="status">{t.seedWrong}</span>}
            <span id="da-seed-hint" className="sheet-meta">{t.seedHint}</span>
          </div>
        </>
      )}
      {canFill(choices) && (
        <fieldset className="da-question">
          <legend>{t.gaps}</legend>
          {[false, true].map((v) => (
            <label key={String(v)} className="da-check">
              <input type="radio" name="da-gaps" checked={choices.fillMeans === v} onChange={() => change({ fillMeans: v })} />
              <span>{v ? t.fillMeans : t.usual(t.leaveOut)}</span>
            </label>
          ))}
          <p className="sheet-meta">{t.gapsHint}</p>
        </fieldset>
      )}
      {(asksLevel(choices) || canFill(choices)) && asked && (
        <div>
          <button type="button" className="btn btn-sm" onClick={() => change(USUAL)}>{t.backToUsual}</button>
        </div>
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
