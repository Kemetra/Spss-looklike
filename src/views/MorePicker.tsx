import React, { useState } from "react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { moreText } from "../i18n/more";
import type { CorrelationMethod, DataColumn } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { MAX_HIDDEN_GROUPS } from "./analysisChoices";
import { MAX_STEPS, TASKS, readKey, stepOf, type MoreForm } from "./moreChoices";

type Part = { form: MoreForm; columns: DataColumn[]; choices: Choices; change: (patch: Partial<Choices>) => void };
const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((k) => k !== x) : [...list, x]);

const Select: React.FC<{ id: string; label: string; value: string; options: DataColumn[]; empty: string; onPick: (key: string) => void }> = ({ id, label, value, options, empty, onPick }) => (
  <div className="da-field">
    <label className="field-label" htmlFor={id}>{label}</label>
    <select id={id} className="select" value={value} onChange={(e) => onPick(e.target.value)}>
      <option value="">{empty}</option>
      {options.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
    </select>
  </div>
);

/** Which form of the analysis, the column in question, and the groups: what stands above the list of columns. */
export const MoreAbove: React.FC<Part> = ({ form, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const tasks = TASKS[form.kind];
  return (
    <>
      {tasks && (
        <fieldset className="da-question">
          <legend>{t.task[form.kind]}</legend>
          {tasks.map((task) => (
            <label key={task} className="da-check">
              <input type="radio" name="da-task" checked={form.task === task} onChange={() => change({ task })} />
              <span>
                {t.tasks[task][0]}
                <span className="sheet-meta"> {t.tasks[task][1]}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {form.hasOutcome && <Select id="da-outcome" label={t.outcome[form.kind]!} value={form.outcome} options={form.outcomes} empty={dataAnalysisText[locale].choose} onPick={(outcome) => change({ outcome })} />}
      {form.answers.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.event}</legend>
          {form.answers.map((a) => (
            <label key={a.value} className="da-check">
              <input type="radio" name="da-event" checked={form.event?.value === a.value} onChange={() => change({ event: String(a.value) })} />
              <bdi>{a.text}</bdi>
            </label>
          ))}
        </fieldset>
      )}
      {form.kind === "known_number" && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{t.known[form.task]}</span>
            <input className="input ask-number" type="number" step="any" dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          {form.numberWrong && <span role="status">{t.knownWrong}</span>}
        </div>
      )}
      {form.hasGroup && <Select id="da-group" label={t.group[form.kind]!} value={form.group} options={form.groups} empty={form.groupOptional ? (form.kind === "trend_change" ? t.noTime : t.noGroup) : dataAnalysisText[locale].choose} onPick={(group) => change({ group })} />}
      {form.kind === "trend_change" && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{form.group ? t.changeTime : t.changeRow}</span>
            <input className="input ask-number" type="number" step="any" dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          <span className="sheet-meta">{form.group ? t.changeTimeHint : t.changeRowHint}</span>
        </div>
      )}
      {form.kind === "clusters" && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-count">{t.count}</label>
          <select id="da-count" className="select" value={choices.count ?? ""} onChange={(e) => change({ count: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t.countBest}</option>
            {Array.from({ length: MAX_HIDDEN_GROUPS - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2}</option>)}
          </select>
        </div>
      )}
    </>
  );
};

/** The right answer of each item: one by one, or the whole key at once. */
const RightAnswers: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const fill = () => {
    const key = readKey(typed, form.items);
    setWrong(key === null);
    if (key) change({ right: { ...choices.right, ...key } });
  };
  return (
    <fieldset className="da-question">
      <legend>{t.right}</legend>
      <div className="row-wrap">
        <label className="ask-part">
          <span>{t.key}</span>
          <input className="input" dir="auto" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <button type="button" className="btn btn-sm" onClick={fill} disabled={typed.trim() === ""}>{t.keyFill}</button>
      </div>
      {wrong ? <p role="status">{t.keyWrong(form.items.length)}</p> : <p className="sheet-meta">{t.keyHint}</p>}
      <div className="ask-sentence">
        {form.items.map(({ key, answers }, i) => (
          <label key={key} className="ask-part">
            <bdi>{columns.find((c) => c.key === key)?.name ?? key}</bdi>
            <select className="select" value={form.right[i]} onChange={(e) => change({ right: { ...choices.right, [key]: e.target.value } })}>
              <option value="">{dataAnalysisText[locale].choose}</option>
              {answers.map((a) => <option key={a.value} value={a.value}>{a.text}</option>)}
            </select>
          </label>
        ))}
      </div>
      {form.right.includes("") && <p role="status">{t.rightNeed(form.right.filter((r) => r === "").length)}</p>}
    </fieldset>
  );
};

/** What the list of columns needs beside it: steps, columns to hold constant, and the answers that mean "chosen". */
export const MoreBelow: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const words = dataAnalysisText[locale];
  const nameOf = (key: string) => columns.find((c) => c.key === key)?.name ?? key;
  return (
    <>
      {form.kind === "blocks" && form.variables.length > 1 && (
        <fieldset className="da-question">
          <legend>{t.steps}</legend>
          <p className="sheet-meta">{t.stepsHint}</p>
          <div className="ask-sentence">
            {form.variables.map((key) => (
              <label key={key} className="ask-part">
                <bdi>{nameOf(key)}</bdi>
                <select className="select ask-number" value={stepOf(choices.steps, key)} onChange={(e) => change({ steps: { ...choices.steps, [key]: e.target.value } })}>
                  {Array.from({ length: MAX_STEPS }, (_, i) => <option key={i} value={i + 1}>{t.step(i + 1)}</option>)}
                </select>
              </label>
            ))}
          </div>
          {form.stepsWrong && <p role="status">{t.stepsWrong}</p>}
        </fieldset>
      )}
      {form.kind === "partial" && (
        <>
          <fieldset className="da-field">
            <legend className="field-label">{t.held}</legend>
            <p className="sheet-meta">{t.heldHint}</p>
            <div className="da-columns">
              {form.otherOptions.map((c) => (
                <label key={c.key} className="da-check">
                  <input type="checkbox" checked={form.others.includes(c.key)} onChange={() => change({ others: flip(form.others, c.key) })} />
                  <bdi>{c.name}</bdi>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="da-field">
            <label className="field-label" htmlFor="da-method">{t.method}</label>
            <select id="da-method" className="select" value={choices.method} onChange={(e) => change({ method: e.target.value as CorrelationMethod })}>
              <option value="pearson">{words.pearson}</option>
              <option value="spearman">{words.spearman}</option>
            </select>
          </div>
        </>
      )}
      {form.items.length > 0 && <RightAnswers form={form} columns={columns} choices={choices} change={change} />}
      {form.opinions.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.accepted}</legend>
          {form.opinions.map((text) => (
            <label key={text} className="da-check">
              <input type="checkbox" checked={form.accepted.includes(text)} onChange={() => change({ accepted: flip(form.accepted, text) })} />
              <bdi>{text}</bdi>
            </label>
          ))}
          {form.accepted.length === 0 && <p role="status">{t.acceptedNeed}</p>}
        </fieldset>
      )}
    </>
  );
};
