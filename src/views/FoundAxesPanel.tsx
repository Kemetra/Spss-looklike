import React, { useMemo, useState } from "react";
import { ListPlus } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { foundAxesText } from "../i18n/foundAxes";
import { questionnaireText } from "../i18n/questionnaire";
import type { Axis, DataAnalysisResult } from "../types/dataAnalysis";
import { foundAxes, withFoundAxes } from "./foundAxes";
import type { useDataAnalysis } from "./useDataAnalysis";

/** Turns the axes that a factor analysis found into axes of the questionnaire, once the person has named them. */
export const FoundAxesPanel: React.FC<{ result: DataAnalysisResult; session: ReturnType<typeof useDataAnalysis> }> = ({ result, session }) => {
  const { locale } = useI18n();
  const t = foundAxesText[locale];
  const { data, preparation, prepareWith, busy, fresh, change } = session;
  const [names, setNames] = useState<Record<number, string>>({});
  const [out, setOut] = useState<Record<string, boolean>>({});
  const [made, setMade] = useState<{ name: string; items: string[] }[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const found = useMemo(() => (data ? foundAxes(result, data) : []), [result, data]);
  if (!data || data.joined || found.every((f) => f.length === 0)) return null;

  const taken = (key: string, place: number) => out[`${place}|${key}`] ?? !found[place].find((i) => i.key === key)!.clear;
  const chosen = found.flatMap((items, i) => (names[i]?.trim() ? [{ name: names[i], items: items.filter((x) => !taken(x.key, i)) }] : []));
  const few = chosen.some((c) => c.items.length < 2);
  const all = [...preparation.axes.map((a) => a.name.trim()), ...chosen.map((c) => c.name.trim())];
  const twice = !made && new Set(all).size < all.length;
  const used = !made && chosen.some((c) => c.items.some((i) => preparation.axes.some((a) => a.items.includes(i.key))));
  const make = async () => {
    let added: Axis[] = [];
    const problem = await prepareWith((now) => {
      const next = withFoundAxes(now, data, chosen, questionnaireText[locale].words);
      added = next.axes.slice(now.axes.length);
      return next;
    });
    setError(problem);
    if (problem === null) setMade(added.map(({ name, items }) => ({ name, items })));
  };
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {made ? (
        <div className="row-wrap">
          <span role="status">{t.done(made.map((m) => m.name).join(locale === "ar" ? "، " : ", "))}</span>
          <button type="button" className="btn btn-sm" onClick={() => change({ kind: "reliability", chosen: made[0].items })}>
            {t.alpha}
          </button>
        </div>
      ) : (
        <>
          {found.map((items, i) => items.length > 0 && (
            <fieldset key={i} className="da-field">
              <label className="field-label" htmlFor={`found-axis-${i}`}>{t.name(i + 1)}</label>
              <input id={`found-axis-${i}`} className="input" value={names[i] ?? ""} placeholder={t.leave} onChange={(e) => setNames({ ...names, [i]: e.target.value })} />
              <div className="da-columns">
                {items.map((x) => (
                  <label key={x.key} className="da-check">
                    <input type="checkbox" checked={!taken(x.key, i)} onChange={() => setOut({ ...out, [`${i}|${x.key}`]: !taken(x.key, i) })} />
                    <span>
                      <Mixed>{x.name}</Mixed>
                      {(x.reversed || !x.clear) && <span className="sheet-meta"> ({[x.reversed && t.reversed, !x.clear && t.double].filter(Boolean).join(locale === "ar" ? "، " : ", ")})</span>}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {few && <p role="status">{t.few}</p>}
          {twice && <p role="status">{t.taken}</p>}
          {used && <p className="sheet-meta">{t.used}</p>}
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={make} disabled={busy !== null || !fresh || chosen.length === 0 || few || twice}>
              <ListPlus size={15} aria-hidden="true" />
              {busy === "prepare" ? t.running : t.run}
            </button>
          </div>
        </>
      )}
      {error !== null && <p className="callout callout-err" role="alert">{explainError(error, locale)}</p>}
    </section>
  );
};
