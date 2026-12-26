import React, { useState } from "react";
import { Check, LoaderCircle, Minus, Play, Undo2 } from "lucide-react";
import { Disclosure } from "../components/Disclosure";
import { MiniResult } from "../components/MiniResult";
import { useI18n } from "../i18n";
import { assistantText } from "../i18n/assistant";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import { questionnaireText } from "../i18n/questionnaire";
import { thesisMapText } from "../i18n/thesisMap";
import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { PLANNED_KINDS, needsOf } from "./assistantPlan";
import { recordOf } from "./PlanPanel";
import { leftOut } from "./planText";
import { guessRange, itemColumns, questionName } from "./questionnaire";
import { NumberQuestions } from "./StepQuestions";
import { formOf, isReady, keysOf, readForm, type MapAxis, type MapRow, type MapStep, type StepForm } from "./thesisMap";
import type { OutputItem } from "./outputs";
import type { MapSession, ThesisMap } from "./useThesisMap";

/** Yes or no, as two buttons of which one is chosen. */
const Answer: React.FC<{ question: React.ReactNode; name: string; value: boolean | null; yes: string; no: string; onChange: (value: boolean) => void; children?: React.ReactNode }> = ({ question, name, value, yes, no, onChange, children }) => (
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

/** The columns of the steps: axes filled, plain columns outlined. */
const Chips: React.FC<{ data: DatasetSummary; steps: MapStep[] }> = ({ data, steps }) => {
  const keys = [...new Set(steps.flatMap((s) => keysOf(s.choices)))];
  return (
    <ul className="tm-chips">
      {keys.map((key) => {
        const column = data.columns.find((c) => c.key === key);
        return (
          column && (
            <li key={key} className={column.origin?.type === "score" ? "tm-axis" : undefined}>
              <bdi>{questionName(data, column)}</bdi>
            </li>
          )
        );
      })}
    </ul>
  );
};

/** The person's own choice of an analysis and its columns. */
const StepEditor: React.FC<{ data: DatasetSummary; text: string; from: StepForm | null; onKeep: (choices: Choices) => void; onCancel: () => void; onRemove: () => void }> = ({ data, text, from, onKeep, onCancel, onRemove }) => {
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
                  <bdi>{c.name}</bdi>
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
        <button type="button" className="link" onClick={onRemove}>
          {t.remove}
        </button>
      </div>
    </div>
  );
};

const AxisCard: React.FC<{ map: ThesisMap; axis: MapAxis; used: boolean; onItems: (items: string[]) => void }> = ({ map, axis, used, onItems }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].map;
  const { data } = map;
  const open = map.state === "open" && !axis.own;
  const all = itemColumns(data);
  const [low, high] = guessRange(all.filter((c) => axis.items.includes(c.key)));
  // An item that was unticked stays on the list, so that it can come back.
  const [seen, setSeen] = useState(axis.items);
  const free = all.filter((c) => !seen.includes(c.key));
  return (
    <fieldset className="tm-axis-card">
      <legend>
        <bdi>{axis.name}</bdi>
      </legend>
      <p className="sheet-meta">{axis.own ? t.axisOwn : used ? t.axisMean(low, high) : t.axisUnused}</p>
      {seen.map((key) => {
        const column = data.columns.find((c) => c.key === key);
        const on = axis.items.includes(key);
        return (
          column && (
            <label key={key} className="da-check">
              <input type="checkbox" checked={on} disabled={!open || (on && axis.items.length <= 2)} onChange={(e) => onItems(e.target.checked ? [...axis.items, key] : axis.items.filter((k) => k !== key))} />
              <span>
                <bdi>{questionName(data, column)}</bdi> {axis.turn[key] === true && <span className="tm-muted">({t.turned})</span>}
              </span>
            </label>
          )
        );
      })}
      {open && free.length > 0 && (
        <select
          className="select"
          aria-label={`${t.addItem} ${axis.name}`}
          value=""
          onChange={(e) => {
            setSeen([...seen, e.target.value]);
            onItems([...axis.items, e.target.value]);
          }}
        >
          <option value="">{t.addItem}</option>
          {free.map((c) => (
            <option key={c.key} value={c.key}>
              {questionName(data, c)}
            </option>
          ))}
        </select>
      )}
    </fieldset>
  );
};

/** The map itself: every hypothesis with its columns, its analysis and, after the approval, its result. */
export const MapBoard: React.FC<{ session: MapSession; map: ThesisMap; items: OutputItem[]; busy: boolean }> = ({ session, map, items, busy }) => {
  const { locale } = useI18n();
  const { map: t, results } = thesisMapText[locale];
  const { kinds } = dataAnalysisText[locale];
  const { words } = questionnaireText[locale];
  const [editing, setEditing] = useState<{ row: string; at: number | null } | null>(null);
  const { questions, ready, stale } = session;
  const { data, rows, answers } = map;
  const open = map.state === "open";
  const steps = rows.flatMap((r) => r.steps);
  const used = new Set(steps.flatMap((s) => keysOf(s.choices)));
  const whole = rows.filter((r) => r.steps.length > 0 && r.steps.every((s) => isReady(data, s, { ...answers, once: answers.once ?? true })));
  const missing = open ? leftOut(map.sections, [...rows.map((r) => r.text), ...map.removed.map((r) => r.row.text)]) : [];
  const waiting = (questions?.open ?? 0) > 0;
  const coded = data.columns.flatMap((c) => (c.origin?.type === "coded" && map.codings.some((x) => x.columns.includes(c.origin?.type === "coded" ? c.origin.from : "")) ? [c.origin] : []));
  const scales = [...new Map(coded.map((o) => [JSON.stringify(o.answers), o.answers])).values()];

  const approve = () => session.approve({ record: recordOf(rows, data, items, locale, map.source.from === "ai"), title: assistantText[locale].plan.recordTitle, words });

  const stateOf = (step: MapStep) => {
    if (step.state === "done") {
      const item = items.find((i) => i.id === step.itemId);
      return item?.kind === "analysis" ? <MiniResult result={item.result} /> : <Check size={16} aria-hidden="true" />;
    }
    if (step.state === "failed") return <span className="tm-failed">{`${t.failed}: ${explainError(step.error, locale)}`}</span>;
    if (step.state === "running")
      return (
        <span className="tm-running">
          <LoaderCircle size={16} aria-hidden="true" /> {t.running}
        </span>
      );
    if (!open) return <span className="tm-muted">{t.next}</span>;
    const fits = isReady(data, step, answers);
    return <span className="tm-muted">{fits ? t.waits : answers.once === false || !waiting ? t.cannot : t.waitsAnswer}</span>;
  };

  const lane = (row: MapRow) => {
    const editor = editing?.row === row.id && open ? editing : null;
    const from = editor && editor.at !== null ? row.steps[editor.at] : null;
    const Text = (
      <div role="cell" className="tm-hypothesis">
        <bdi>{row.text}</bdi>
        <small>{row.section ? t.from(row.section) : t.fromPlan}</small>
      </div>
    );
    return (
      <div key={row.id} role="rowgroup" className="tm-row">
        {row.steps.length === 0 ? (
          <div role="row" className="tm-lane tm-gap">
            {Text}
            <div role="cell" className="tm-wide">
              <div className={`callout ${row.lacks ? "callout-warn" : "callout-info"} tm-missing`}>
                <span>{open ? (row.lacks ? t.lacks(row.lacks) : t.noStep) : row.lacks ? results.notTestedLacks(row.lacks) : t.left}</span>
                {open && !editor && (
                  <span className="row-wrap">
                    <button type="button" className="btn btn-sm" onClick={() => setEditing({ row: row.id, at: null })}>
                      {t.choose}
                    </button>
                    <button type="button" className="link" onClick={() => session.removeRow(row.id)}>
                      {t.remove}
                    </button>
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div role="row" className="tm-lane">
            {Text}
            <div role="cell">
              <Chips data={data} steps={row.steps} />
            </div>
            <div role="cell">
              {row.steps.map((step, at) => (
                <div key={at} className="tm-step">
                  <span>
                    <strong>{kinds[step.choices.kind][0]}</strong>{" "}
                    {open && (
                      <button type="button" className="link" aria-label={`${t.change}: ${kinds[step.choices.kind][0]}. ${row.text}`} onClick={() => setEditing({ row: row.id, at })}>
                        {t.change}
                      </button>
                    )}
                  </span>
                  {step.reason && <small dir="auto">{step.reason}</small>}
                </div>
              ))}
            </div>
            <div role="cell" className="tm-states" aria-live={open ? undefined : "polite"}>
              {row.steps.map((step, at) => (
                <div key={at}>{stateOf(step)}</div>
              ))}
            </div>
          </div>
        )}
        {editor && (
          <div role="row">
            <div role="cell">
              <StepEditor
                key={`${row.id}${editor.at}`}
                data={data}
                text={row.text}
                from={from ? formOf(from.choices) : null}
                onKeep={(choices) => {
                  session.setStep(row.id, editor.at, choices);
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
                onRemove={() => {
                  session.removeRow(row.id);
                  setEditing(null);
                }}
              />
              {editor.at !== null && (
                <button type="button" className="link tm-another" onClick={() => setEditing({ row: row.id, at: null })}>
                  {t.another}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="stack stack-page tm-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">{thesisMapText[locale].title}</h1>
          <p className="page-subtitle" role="status">
            {t.summary(rows.length, whole.length)} {open && waiting && t.questionsLeft(questions!.open)}
          </p>
        </div>
        {open ? (
          <button type="button" className="btn btn-primary btn-large" disabled={busy || stale || waiting || ready.length === 0} onClick={approve}>
            <Play size={17} aria-hidden="true" />
            {t.approve(waiting ? whole.reduce((n, r) => n + r.steps.length, 0) : ready.length)}
          </button>
        ) : (
          <button type="button" className="btn btn-large" onClick={map.state === "running" ? session.stop : session.restart}>
            {map.state === "running" ? t.stop : t.restart}
          </button>
        )}
      </div>

      {session.error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(session.error, locale)}
        </p>
      )}
      {stale && (
        <div className="callout callout-warn row-wrap" role="status">
          <span>{t.stale}</span>
          <button type="button" className="btn btn-sm" disabled={busy || session.busy !== null} onClick={() => session.redraw(words)}>
            {t.redraw}
          </button>
        </div>
      )}
      {map.source.note && open && (
        <p className="callout callout-info">
          <span>
            {t.note} <bdi>{map.source.note}</bdi>
          </span>
        </p>
      )}

      {open && questions && (questions.turn.length > 0 || questions.once || questions.twice.length > 0) && (
        <div className="tm-questions">
          {questions.turn.map(({ axis, item, answer }) => (
            <Answer key={`${axis.key}${item.key}`} name={`tm-turn-${axis.key}-${item.key}`} question={t.turn(questionName(data, item), axis.name)} value={answer} yes={t.turnYes} no={t.turnNo} onChange={(v) => session.turn(axis.key, item.key, v)} />
          ))}
          {questions.once && (
            <Answer name="tm-once" question={t.once} value={answers.once} yes={t.onceYes} no={t.onceNo} onChange={(once) => session.answer({ once })}>
              {answers.once === false && <p className="sheet-meta">{t.onceNoNote}</p>}
            </Answer>
          )}
          {questions.twice.map((q) => (
            <Answer key={q.key} name={`tm-twice-${q.key}`} question={`${q.names.join(locale === "ar" ? "، " : ", ")}: ${dataAnalysisText[locale].twiceQuestion}`} value={q.answer} yes={dataAnalysisText[locale].twiceYes} no={dataAnalysisText[locale].twiceNo} onChange={(v) => session.answer({ twice: { ...answers.twice, [q.key]: v } })} />
          ))}
        </div>
      )}
      {open && questions && (questions.askRole.length > 0 || questions.suspects.length > 0) && (
        <div className="sheet stack">
          <NumberQuestions name="tm" form={questions} choices={answers} change={({ roles, noAnswer }) => session.answer({ ...(roles && { roles }), ...(noAnswer && { noAnswer }) })} />
        </div>
      )}

      <section className="sheet tm-map" role="table" aria-label={thesisMapText[locale].title}>
        <div role="rowgroup">
          <div role="row" className="tm-lane tm-heads">
            {t.heads.map((head) => (
              <div key={head} role="columnheader">
                {head}
              </div>
            ))}
          </div>
        </div>
        {rows.map(lane)}
      </section>

      {open && map.removed.length > 0 && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button type="button" className="btn btn-sm" onClick={session.undoRemove}>
            <Undo2 size={15} aria-hidden="true" />
            {t.undo}
          </button>
        </div>
      )}
      {missing.length > 0 && (
        <section className="sheet stack" aria-label={t.leftOut}>
          <div>
            <h2 className="sheet-title">{t.leftOut}</h2>
            <p className="sheet-meta">{t.leftOutHint}</p>
          </div>
          <ul className="tm-left">
            {missing.map((h) => (
              <li key={h.text}>
                <bdi>{h.text}</bdi>
                <button type="button" className="btn btn-sm" aria-label={`${t.add}: ${h.text}`} onClick={() => session.addRow(h)}>
                  {t.add}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(map.axes.length > 0 || scales.length > 0) && (
        <Disclosure title={t.axes} hint={t.axesHint(map.axes.length)}>
          <div className="tm-axes">
            {map.axes.map((axis) => (
              <AxisCard key={axis.key} map={map} axis={axis} used={used.has(axis.key)} onItems={(list) => session.setItems(axis.key, list)} />
            ))}
          </div>
          {scales.length > 0 && (
            <div className="stack tm-scales">
              <h3 className="field-label">{t.numbers}</h3>
              {scales.map((scale) => (
                <p key={JSON.stringify(scale)}>
                  {scale.map((a, i) => (
                    <span key={i} className="tm-scale">
                      <bdi>{a.text}</bdi> {a.value === null ? <Minus size={13} aria-hidden="true" /> : <strong>{a.value}</strong>}
                    </span>
                  ))}
                </p>
              ))}
            </div>
          )}
        </Disclosure>
      )}
      {open && (
        <div className="tm-foot">
          {map.source.from === "ai" && <p>{t.byAi}</p>}
          <p>{t.recorded}</p>
          {map.dropped > 0 && <p>{t.dropped(map.dropped)}</p>}
          {map.source.lost > 0 && <p>{t.lost(map.source.lost)}</p>}
          <button type="button" className="link" onClick={session.restart}>
            {t.restart}
          </button>
        </div>
      )}
    </div>
  );
};
