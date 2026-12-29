import React, { useId, useMemo, useState } from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { studyTemplateText } from "../i18n/studyTemplate";
import type { DatasetSummary, Design } from "../types/dataAnalysis";
import type { Have } from "./chapterNeeds";
import { isTooWideToCompare, pairMeasures, pairsPlan, pairsState, startAnswers, stillOpen, type About, type PairAnswers } from "./studyTemplate";
import type { PlanSession } from "./usePlan";

const ABOUT: About[] = ["own", "same", "mixed"];

/** The way to a ready plan for a study of pairs: what has to be true first, and three questions that only the person can answer. */
export const PairsTemplate: React.FC<{
  data: DatasetSummary;
  design: Design | undefined;
  /** What the chapter tells of these pairs already. */
  have: () => Have[];
  busy: boolean;
  /** Its last plan was taken away because the columns or the file changed: the questions that the person had written for it. null: it was not. */
  outdated: string[] | null;
  onOffer: PlanSession["offer"];
  onJoin: () => void;
}> = ({ data, design, have, busy, outdated, onOffer, onJoin }) => {
  const { locale } = useI18n();
  const t = studyTemplateText[locale];
  const id = useId();
  const state = pairsState(data, design);
  const measures = useMemo(() => pairMeasures(data), [data]);
  const [answers, setAnswers] = useState<PairAnswers>(() => startAnswers(measures));
  const [none, setNone] = useState(false);
  if (state === "none") return null;
  const change = (patch: Partial<PairAnswers>) => {
    setNone(false);
    setAnswers((a) => ({ ...a, ...patch }));
  };
  const toggled = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  const chosen = measures.filter((m) => answers.chosen.includes(m.keys[0]));
  const outcome = chosen.some((m) => m.keys[0] === answers.outcome) ? answers.outcome : "";
  const open = stillOpen(measures, answers);
  const make = () => {
    const plan = pairsPlan(data, answers, locale, have());
    if (!plan || plan.hypotheses.length === 0) return setNone(true);
    onOffer("pairs", plan, t.caution);
    // The plan takes the place of these questions, and with them of the button that was pressed.
    setTimeout(() => document.querySelector<HTMLElement>(".as-plan h2")?.focus(), 0);
  };
  const ticks = (legend: React.ReactNode, list: typeof measures, on: string[], put: (keys: string[]) => void, hint?: string) => (
    <fieldset className="da-question">
      <legend>{legend}</legend>
      {hint && <p className="sheet-meta">{hint}</p>}
      {list.map((m) => (
        <label key={m.keys[0]} className="da-check">
          <input type="checkbox" checked={on.includes(m.keys[0])} onChange={() => put(toggled(on, m.keys[0]))} />
          <span>
            <Mixed>{m.name}</Mixed>
            {m.parts.length > 0 && <small className="sheet-meta"> ({t.total})</small>}
          </span>
        </label>
      ))}
    </fieldset>
  );

  return (
    <details className="sheet qn-join pairs-plan" open={outdated !== null}>
      <summary>{t.title}</summary>
      <div className="stack">
        {outdated && (
          <div className="callout callout-warn callout-lines">
            <p>{t.outdated}</p>
            {outdated.length > 0 && (
              <>
                <p>{t.yourWords}</p>
                <ul>
                  {outdated.map((words) => (
                    <li key={words}>
                      <Mixed>{words}</Mixed>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <p>{t.about}</p>
        {state !== "ready" ? (
          <>
            <p className="callout callout-info">{t.state[state]}</p>
            {state === "apart" && <p className="sheet-meta">{t.roles}</p>}
            {state !== "nameless" && (
              <div>
                <button type="button" className="btn" disabled={busy} onClick={onJoin}>
                  {state === "apart" ? t.toJoin : t.toStep}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {ticks(t.measures, measures, answers.chosen, (keys) => change({ chosen: keys }), t.measuresHint)}
            <fieldset className="da-question">
              <legend>{t.aboutWhat}</legend>
              {(chosen.length > 1 ? ABOUT : ABOUT.slice(0, 2)).map((about) => (
                <label key={about} className="da-check">
                  <input type="radio" name={`${id}-about`} checked={answers.about === about} onChange={() => change({ about })} />
                  <span>
                    {t.kinds[about][0]} <small className="sheet-meta">{t.kinds[about][1]}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            {answers.about === "mixed" && ticks(t.same, chosen, answers.same, (same) => change({ same }))}
            {chosen.length > 1 && (
              <div className="da-field">
                <label className="field-label" htmlFor={`${id}-outcome`}>
                  {t.outcome}
                </label>
                <select id={`${id}-outcome`} className="select" value={outcome} onChange={(e) => change({ outcome: e.target.value, by: chosen.map((m) => m.keys[0]).filter((k) => k !== e.target.value) })}>
                  <option value="">{t.noOutcome}</option>
                  {chosen.map((m) => (
                    <option key={m.keys[0]} value={m.keys[0]}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {outcome && ticks(t.by, chosen.filter((m) => m.keys[0] !== outcome), answers.by, (by) => change({ by }), t.byHint)}
            {isTooWideToCompare(measures, answers) && <p role="status">{t.tooWide}</p>}
            {open && <p id={`${id}-open`} role="status">{t.open[open]}</p>}
            {none && <p className="callout callout-warn" role="status">{t.none}</p>}
            <div>
              <button type="button" className="btn btn-primary" disabled={busy || open !== null} aria-describedby={open ? `${id}-open` : undefined} onClick={make}>
                {t.make}
              </button>
            </div>
            <p className="sheet-meta">{t.places}</p>
          </>
        )}
      </div>
    </details>
  );
};
