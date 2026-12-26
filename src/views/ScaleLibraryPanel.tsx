import React, { useState } from "react";
import { Plus } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { planningText } from "../i18n/planning";
import { questionnaireText } from "../i18n/questionnaire";
import type { Scale } from "../types/planning";
import { blankScale, newId, readItems, scaleProblem } from "./scales";
import type { Planning } from "./usePlanning";

/** The parts of a scale. `keepAxes`: they come from an open file, so only names and words are written here. */
export const ScaleForm: React.FC<{ start: Scale; others: Scale[]; keepAxes?: boolean; onSave: (scale: Scale) => Promise<unknown>; onCancel: () => void }> = ({ start, others, keepAxes = false, onSave, onCancel }) => {
  const { locale } = useI18n();
  const t = planningText[locale].scales;
  const shares = questionnaireText[locale].axis.shares;
  const [scale, setScale] = useState(start);
  const [ends, setEnds] = useState([String(start.min), String(start.max)]);
  // The box keeps what was typed, such as an empty last line.
  const [texts, setTexts] = useState(start.axes.map((a) => a.items.map((i) => i.text).join("\n")));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const values = scale.max - scale.min <= 10 ? Array.from({ length: Math.max(0, scale.max - scale.min + 1) }, (_, i) => scale.min + i) : [];
  const inWords = scale.answers.length > 0;
  const wordsFor = (from: Scale, min: number, max: number) =>
    max > min && max - min <= 10 ? Array.from({ length: max - min + 1 }, (_, i) => ({ value: min + i, text: from.answers.find((a) => a.value === min + i)?.text ?? "" })) : from.answers;
  const writeEnd = (at: number, text: string) => {
    const next = ends.map((e, i) => (i === at ? text : e));
    setEnds(next);
    const [min, max] = next.map((e) => (/^-?\d{1,3}$/.test(e.trim()) ? Number(e) : NaN));
    setScale({ ...scale, min, max, answers: inWords ? wordsFor(scale, min, max) : [] });
  };
  const setAxis = (at: number, patch: Partial<Scale["axes"][number]>) => setScale({ ...scale, axes: scale.axes.map((a, i) => (i === at ? { ...a, ...patch } : a)) });
  const writeItems = (at: number, text: string) => {
    setTexts(texts.map((x, i) => (i === at ? text : x)));
    const reversed = new Set(scale.axes[at].items.filter((i) => i.reversed).map((i) => i.text));
    setAxis(at, { items: readItems(text).map((x) => ({ text: x, reversed: reversed.has(x) })) });
  };
  const problem = scaleProblem(scale, others);
  const agree = t.agree[values.length];

  const save = async () => {
    setTried(true);
    if (problem) return;
    setBusy(true);
    const clean = { ...scale, name: scale.name.trim(), source: scale.source.trim(), total: scale.total?.trim() ?? null, answers: scale.answers.map((a) => ({ ...a, text: a.text.trim() })), axes: scale.axes.map((a) => ({ ...a, name: a.name.trim() })) };
    setError(await onSave(clean));
    setBusy(false);
  };

  return (
    <div className="qn-card stack">
      <label className="da-field">
        <span className="field-label">{t.name}</span>
        <input className="input" value={scale.name} maxLength={120} onChange={(e) => setScale({ ...scale, name: e.target.value })} />
      </label>
      <label className="da-field">
        <span className="field-label">{t.source}</span>
        <input className="input pl-wide" value={scale.source} maxLength={400} onChange={(e) => setScale({ ...scale, source: e.target.value })} />
        <span className="sheet-meta pl-hint">{t.sourceHint}</span>
      </label>
      <fieldset className="da-field stack">
        <legend className="field-label">{t.answers}</legend>
        {!keepAxes && (
          <div className="row-wrap">
            {[t.from, t.to].map((label, i) => (
              <label key={label} className="row-wrap sheet-meta">
                {label}
                <input className="input qn-number" inputMode="numeric" dir="ltr" value={ends[i]} onChange={(e) => writeEnd(i, e.target.value)} />
              </label>
            ))}
          </div>
        )}
        <label className="da-check">
          <input type="checkbox" checked={inWords} onChange={(e) => setScale({ ...scale, answers: e.target.checked ? wordsFor({ ...scale, answers: [] }, scale.min, scale.max) : [] })} />
          <span>{t.words}</span>
        </label>
        {inWords && (
          <div className="pl-words">
            {scale.answers.map((a, i) => (
              <label key={a.value} className="row-wrap">
                <span className="tabular pl-value">{a.value}</span>
                <input className="input" aria-label={t.wordFor(a.value)} value={a.text} onChange={(e) => setScale({ ...scale, answers: scale.answers.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              </label>
            ))}
            {agree && (
              <div>
                <button type="button" className="btn btn-sm" onClick={() => setScale({ ...scale, answers: scale.answers.map((a, i) => ({ ...a, text: agree[i] })) })}>
                  {t.fill}
                </button>
              </div>
            )}
          </div>
        )}
      </fieldset>

      {!keepAxes &&
        scale.axes.map((axis, at) => (
          <fieldset key={at} className="pl-axis stack">
            <legend className="field-label">{t.axis(at + 1)}</legend>
            <label className="da-field">
              <span className="field-label">{t.axisName}</span>
              <input className="input" value={axis.name} maxLength={120} onChange={(e) => setAxis(at, { name: e.target.value })} />
            </label>
            <label className="da-field">
              <span className="field-label">{t.items}</span>
              <textarea className="input ai-area" dir="auto" rows={6} value={texts[at]} onChange={(e) => writeItems(at, e.target.value)} />
              <span className="sheet-meta pl-hint">{t.itemsHint}</span>
            </label>
            {axis.items.length > 0 && (
              <details open={axis.items.some((i) => i.reversed)}>
                <summary className="pl-summary">{t.reversedTitle}</summary>
                <p className="sheet-meta">{t.reversedHint}</p>
                {axis.items.map((item, i) => (
                  <label key={item.text} className="da-check">
                    <input type="checkbox" checked={item.reversed} onChange={() => setAxis(at, { items: axis.items.map((x, j) => (j === i ? { ...x, reversed: !x.reversed } : x)) })} />
                    <Mixed>{item.text}</Mixed>
                  </label>
                ))}
              </details>
            )}
            {scale.axes.length > 1 && (
              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setTexts(texts.filter((_, i) => i !== at));
                    setScale({ ...scale, axes: scale.axes.filter((_, i) => i !== at), total: scale.axes.length > 2 ? scale.total : null });
                  }}
                >
                  {t.removeAxis}
                </button>
              </div>
            )}
          </fieldset>
        ))}
      {!keepAxes && (
        <div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setTexts([...texts, ""]);
              setScale({ ...scale, axes: [...scale.axes, { name: "", items: [] }] });
            }}
          >
            <Plus size={14} aria-hidden="true" />
            {t.addAxis}
          </button>
        </div>
      )}
      {scale.axes.length > 1 && (
        <div className="row-wrap">
          <label className="da-check">
            <input type="checkbox" checked={scale.total !== null} onChange={(e) => setScale({ ...scale, total: e.target.checked ? "" : null })} />
            <span>{t.total}</span>
          </label>
          {scale.total !== null && <input className="input" aria-label={t.totalName} placeholder={t.totalName} value={scale.total} onChange={(e) => setScale({ ...scale, total: e.target.value })} />}
        </div>
      )}
      <label className="row-wrap sheet-meta">
        {t.enough}
        <select className="select" value={String(scale.minAnswered)} onChange={(e) => setScale({ ...scale, minAnswered: Number(e.target.value) })}>
          {["1", "0.8", "0.5"].map((s) => (
            <option key={s} value={s}>
              {shares[s]}
            </option>
          ))}
        </select>
      </label>
      {tried && problem && (
        <p className="callout callout-err" role="alert">
          {t.problems[problem]}
        </p>
      )}
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {t.failed} {explainError(error, locale)}
        </p>
      )}
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {t.save}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
};

export const ScaleLibraryPanel: React.FC<{ planning: Planning }> = ({ planning }) => {
  const { locale } = useI18n();
  const t = planningText[locale].scales;
  const { library, keepScale, removeScale } = planning;
  const [editing, setEditing] = useState<Scale | null>(null);
  const [removing, setRemoving] = useState<Scale | null>(null);
  const [error, setError] = useState<unknown>(planning.error);
  const isNew = editing !== null && !library?.some((s) => s.id === editing.id);

  const form = editing && (
    <ScaleForm
      key={editing.id}
      start={editing}
      others={library ?? []}
      onCancel={() => setEditing(null)}
      onSave={async (scale) => {
        const problem = await keepScale(scale);
        if (problem === null) setEditing(null);
        return problem;
      }}
    />
  );
  return (
    <section className="sheet stack qn" aria-label={planningText[locale].tabs.scales}>
      <p>{t.hint}</p>
      {(error ?? planning.error) !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error ?? planning.error, locale)}
        </p>
      )}
      {library?.length === 0 && !editing && <p className="sheet-meta">{t.none}</p>}
      <ul className="qn-list">
        {library?.map((s) => (
          <li key={s.id}>
            {editing?.id === s.id ? (
              form
            ) : (
              <>
                <div>
                  <strong>
                    <Mixed>{s.name}</Mixed>
                  </strong>
                  <p className="sheet-meta">
                    {t.summary(s.axes.length, s.axes.flatMap((a) => a.items).length, s.min, s.max)}
                    {s.axes.some((a) => a.items.some((i) => i.reversed)) && `${locale === "ar" ? "، " : ", "}${t.reversed(s.axes.flatMap((a) => a.items).filter((i) => i.reversed).length)}`}
                  </p>
                  {s.source && (
                    <p className="sheet-meta">
                      <Mixed>{s.source}</Mixed>
                    </p>
                  )}
                </div>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm" disabled={editing !== null} onClick={() => setEditing(s)}>
                    {t.edit}
                  </button>
                  <button type="button" className="btn btn-sm" disabled={editing !== null} onClick={() => setEditing({ ...s, id: newId(), name: t.copyOf(s.name) })}>
                    {t.copy}
                  </button>
                  <button type="button" className="btn btn-sm" disabled={editing !== null} onClick={() => setRemoving(s)}>
                    {t.remove}
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {isNew && form}
      {!editing && library && (
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setEditing(blankScale())}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </button>
        </div>
      )}
      <ConfirmDialog
        open={removing !== null}
        title={t.remove}
        description={removing ? t.removeSure(removing.name) : ""}
        confirmLabel={t.remove}
        cancelLabel={t.cancel}
        tone="danger"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) setError(await removeScale(removing.id));
          setRemoving(null);
        }}
      />
    </section>
  );
};
