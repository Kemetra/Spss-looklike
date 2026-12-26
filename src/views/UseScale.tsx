import React, { useMemo, useState } from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import type { Scale } from "../types/planning";
import { besideName } from "./analysisChoices";
import { answersToCode, applyScale, axesForScale, countMatched, findScale, matchInOrder, matchScale, numberedOtherwise, openColumns, scaleFromAxes, type ItemMatch } from "./scales";
import { ScaleForm } from "./ScaleLibraryPanel";
import type { Planning } from "./usePlanning";
import "../styles/planning.css";

type Apply = (change: Partial<Preparation>) => Promise<unknown>;

const UseForm: React.FC<{ data: DatasetSummary; preparation: Preparation; scale: Scale; busy: boolean; onApply: (change: Pick<Preparation, "codings" | "axes">) => Promise<unknown>; onCancel: () => void }> = ({ data, preparation, scale, busy, onApply, onCancel }) => {
  const { locale } = useI18n();
  const t = planningText[locale].scales.use;
  const [found, setFound] = useState<ItemMatch[][]>(() => matchScale(data, preparation, scale));
  const [first, setFirst] = useState("");
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const columns = openColumns(data, preparation);
  const chosen = found.flat().map((m) => m.column).filter(Boolean);
  const twice = new Set(chosen).size < chosen.length;
  const { answers } = answersToCode(data, preparation, scale, found);
  const unknown = answers.filter((a) => a.value === undefined);
  const values = Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i);
  const otherwise = numberedOtherwise(data, preparation, scale, found);
  const left = found.flat().length - chosen.length;
  const dropped = scale.axes.filter((_, a) => countMatched([found[a]]) < 2);
  const some = dropped.length < scale.axes.length;
  const choose = (a: number, i: number, column: string) => setFound(found.map((axis, x) => axis.map((m, y) => (x === a && y === i ? { column, unsure: false } : m))));

  return (
    <div className="qn-card stack">
      <div>
        <h3>{t.heading(scale.name)}</h3>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <label className="row-wrap sheet-meta">
        {t.order}
        <select
          className="select"
          value={first}
          onChange={(e) => {
            setFirst(e.target.value);
            setFound(e.target.value ? matchInOrder(data, preparation, scale, e.target.value) : matchScale(data, preparation, scale));
          }}
        >
          <option value="">{t.none}</option>
          {columns.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {scale.axes.map((axis, a) => (
        <table key={axis.name} className="data-table pl-match">
          <caption>
            <Mixed>{axis.name}</Mixed>
          </caption>
          <thead>
            <tr>
              <th>{t.item}</th>
              <th>{t.column}</th>
            </tr>
          </thead>
          <tbody>
            {axis.items.map((item, i) => (
              <tr key={item.text}>
                <td>
                  <Mixed>{item.text}</Mixed>
                  {item.reversed && <span className="sheet-meta"> ({t.reversed})</span>}
                </td>
                <td>
                  <select className="select" aria-label={`${t.column}: ${item.text}`} value={found[a][i].column} onChange={(e) => choose(a, i, e.target.value)}>
                    <option value="">{t.missing}</option>
                    {columns.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name}
                        {besideName(c) ? ` - ${besideName(c)}` : ""}
                      </option>
                    ))}
                  </select>
                  {found[a][i].unsure && <div className="sheet-meta pl-unsure">{t.unsure}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      {unknown.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.answers}</legend>
          {unknown.map((a) => (
            <label key={a.text} className="row-wrap">
              <Mixed>{a.text}</Mixed>
              <span className="sheet-meta tabular">({a.count})</span>
              <select className="select" value={meanings[a.text] ?? ""} onChange={(e) => setMeanings({ ...meanings, [a.text]: e.target.value })}>
                <option value="">{t.none}</option>
                {values.map((v) => (
                  <option key={v} value={v}>
                    {v}
                    {scale.answers.find((x) => x.value === v)?.text ? ` - ${scale.answers.find((x) => x.value === v)!.text}` : ""}
                  </option>
                ))}
                <option value="none">{t.noAnswer}</option>
              </select>
            </label>
          ))}
        </fieldset>
      )}
      {twice && <p className="callout callout-err">{t.twice}</p>}
      {!some && <p className="callout callout-warn">{t.nothing}</p>}
      {otherwise.length > 0 && <p className="callout callout-err">{t.otherwise(otherwise.map((c) => c.name).join(locale === "ar" ? "، " : ", "))}</p>}
      {some && left > 0 && <p className="callout callout-warn">{t.left(left)}</p>}
      {some && dropped.length > 0 && <p className="callout callout-warn">{t.dropped(dropped.map((a) => a.name).join(locale === "ar" ? "، " : ", "))}</p>}
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      <div className="row-wrap">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || twice || !some || otherwise.length > 0 || unknown.some((a) => !meanings[a.text])}
          onClick={async () => {
            const known = answers.map((a) => ({ text: a.text, value: a.value !== undefined ? a.value : meanings[a.text] === "none" ? null : Number(meanings[a.text]) }));
            setError(await onApply(applyScale(data, preparation, scale, found, known)));
          }}
        >
          {t.apply}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
};

/** Offers the scales of the library for the open file. */
export const UseScale: React.FC<{ data: DatasetSummary; preparation: Preparation; library: Scale[]; busy: boolean; apply: Apply }> = ({ data, preparation, library, busy, apply }) => {
  const { locale } = useI18n();
  const t = planningText[locale].scales.use;
  const fits = useMemo(() => findScale(data, preparation, library), [data, preparation, library]);
  const [using, setUsing] = useState<Scale | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (library.length === 0) return null;
  return (
    <section className="sheet stack" aria-label={t.title}>
      <h2 className="sheet-title">{t.title}</h2>
      {done && <p role="status">{t.done(done)}</p>}
      {using ? (
        <UseForm
          key={using.id}
          data={data}
          preparation={preparation}
          scale={using}
          busy={busy}
          onCancel={() => setUsing(null)}
          onApply={async (change) => {
            const problem = await apply(change);
            if (problem === null) {
              setUsing(null);
              setDone(using.name);
            }
            return problem;
          }}
        />
      ) : (
        <>
          {fits.map((f) => (
            <div key={f.scale.id} className="callout callout-info qn-hint">
              <span>{t.found(f.scale.name, f.matched, f.of)}</span>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setUsing(f.scale)}>
                {t.review}
              </button>
            </div>
          ))}
          <label className="row-wrap sheet-meta">
            {t.choose}
            <select className="select" value="" disabled={busy} onChange={(e) => setUsing(library.find((s) => s.id === e.target.value) ?? null)}>
              <option value="">{t.none}</option>
              {library.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </section>
  );
};

/** Keeps the axes of the open file for other studies. */
export const KeepAsScale: React.FC<{ data: DatasetSummary; preparation: Preparation; planning: Planning }> = ({ data, preparation, planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].scales;
  const axes = axesForScale(preparation);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [start, setStart] = useState<Scale | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (axes.length === 0 || planning.library === null) return null;
  const close = () => {
    setChosen(null);
    setStart(null);
  };
  if (start) {
    return (
      <ScaleForm
        start={start}
        others={planning.library}
        keepAxes
        onCancel={close}
        onSave={async (scale) => {
          const problem = await planning.keepScale(scale);
          if (problem === null) {
            close();
            setDone(scale.name);
          }
          return problem;
        }}
      />
    );
  }
  if (chosen) {
    const more = preparation.axes.some((a) => (a.min !== axes[0].min || a.max !== axes[0].max) && !a.items[0].startsWith("S"));
    return (
      <div className="qn-card stack">
        <h3>{t.keep.title}</h3>
        <fieldset className="da-field">
          <legend className="field-label">{t.keep.axes}</legend>
          {axes.map((a) => (
            <label key={a.key} className="da-check">
              <input type="checkbox" checked={chosen.includes(a.key)} onChange={() => setChosen(chosen.includes(a.key) ? chosen.filter((k) => k !== a.key) : [...chosen, a.key])} />
              <Mixed>{a.name}</Mixed>
            </label>
          ))}
          {more && <p className="sheet-meta">{t.keep.differ}</p>}
        </fieldset>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary" disabled={chosen.length === 0} onClick={() => setStart(scaleFromAxes(data, preparation, chosen))}>
            {t.keep.next}
          </button>
          <button type="button" className="btn" onClick={close}>
            {t.cancel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="row-wrap">
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          setDone(null);
          setChosen(axes.map((a) => a.key));
        }}
      >
        {t.keep.button}
      </button>
      {done && <span role="status">{t.keep.done(done)}</span>}
    </div>
  );
};
