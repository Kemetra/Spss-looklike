import React, { useState } from "react";
import { Check } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { questionnaireText } from "../i18n/questionnaire";
import { thesisMapText } from "../i18n/thesisMap";
import type { DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { closestTo, columnsToName, itemsToChoose, makeOneAxis, namesAsked, type Meaning } from "./mapNames";
import { questionName } from "./questionnaire";
import type { MapSession, ThesisMap } from "./useThesisMap";

const SEVERAL = "+";
const NONE = "-";

/** The items of a name: from one question to another, and out of them those that belong to it. */
const Items: React.FC<{ file: DatasetSummary; base: Preparation; name: string; onMake: (items: string[]) => void; onCancel: () => void }> = ({ file, base, name, onMake, onCancel }) => {
  const { locale } = useI18n();
  const { names: t, pick, cancel } = thesisMapText[locale].map;
  const all = itemsToChoose(file, base);
  const [ends, setEnds] = useState({ from: "", to: "" });
  const [off, setOff] = useState<string[]>([]);
  const places = [ends.from, ends.to].map((key) => all.findIndex((c) => c.key === key)).sort((a, b) => a - b);
  const range = places[0] < 0 ? [] : all.slice(places[0], places[1] + 1);
  const items = range.map((c) => c.key).filter((k) => !off.includes(k));
  const fits = makeOneAxis(file, base, items);
  const end = (which: "from" | "to") => (
    <label className="da-field">
      <span>{t[which]}</span>
      <select className="select" value={ends[which]} onChange={(e) => setEnds({ ...ends, [which]: e.target.value })}>
        <option value="">{pick}</option>
        {all.map((c) => (
          <option key={c.key} value={c.key}>
            {questionName(file, c)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="tm-editor stack" role="group" aria-label={t.what(name)}>
      <div className="tm-fields">
        {end("from")}
        {end("to")}
      </div>
      {range.length > 0 && (
        <fieldset className="da-field">
          <legend>{t.untick}</legend>
          <div className="tm-columns">
            {range.map((c) => (
              <label key={c.key} className="da-check">
                <input type="checkbox" checked={!off.includes(c.key)} onChange={(e) => setOff(e.target.checked ? off.filter((k) => k !== c.key) : [...off, c.key])} />
                <Mixed>{questionName(file, c)}</Mixed>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {items.length > 1 && !fits && (
        <p className="callout callout-warn" role="status">
          {t.unlike}
        </p>
      )}
      <div className="row-wrap">
        <button type="button" className="btn" disabled={!fits} onClick={() => onMake(items)}>
          <Check size={15} aria-hidden="true" />
          {t.make(name)}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          {cancel}
        </button>
      </div>
    </div>
  );
};

/** One question for every name of the plan that no column has. The answer completes all the hypotheses that speak of it. */
export const NameQuestions: React.FC<{ session: MapSession; map: ThesisMap; file: DatasetSummary }> = ({ session, map, file }) => {
  const { locale } = useI18n();
  const { names: t } = thesisMapText[locale].map;
  const { words } = questionnaireText[locale];
  const [choosing, setChoosing] = useState<string | null>(null);
  const asked = namesAsked(map);
  if (asked.length === 0) return null;
  const { data } = map;
  const columns = columnsToName(data);
  const label = (c: DataColumn) => (c.origin?.type === "score" ? `${c.name} (${t.items(c.origin.items.length)})` : c.name);
  const say = (name: string, means: Meaning) => {
    setChoosing(null);
    void session.sayName(name, means, words);
  };
  return (
    <section className="sheet stack tm-names" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <ul>
        {asked.map(({ name, rows, key }) => {
          const close = closestTo(name, data);
          const group = (title: string, list: DataColumn[]) =>
            list.length > 0 && (
              <optgroup label={title}>
                {list.map((c) => (
                  <option key={c.key} value={c.key}>
                    {label(c)}
                  </option>
                ))}
              </optgroup>
            );
          const rest = columns.filter((c) => !close.includes(c.key));
          return (
            <li key={name}>
              <div className="tm-name">
                <strong>
                  <Mixed>{name}</Mixed>
                </strong>
                {key === undefined ? (
                  <small className="tm-muted">{t.rows(rows)}</small>
                ) : (
                  <small className="tm-ready">
                    <Check size={14} aria-hidden="true" /> {t.rows(rows)}
                  </small>
                )}
              </div>
              <select
                className="select"
                aria-label={t.what(name)}
                disabled={session.stale}
                value={choosing === name ? SEVERAL : key === undefined ? "" : (key ?? NONE)}
                onChange={(e) => {
                  const { value } = e.target;
                  if (value === SEVERAL) setChoosing(name);
                  else if (value) say(name, value === NONE ? "none" : { key: value });
                }}
              >
                <option value="" disabled={key !== undefined}>
                  {t.pick}
                </option>
                <option value={SEVERAL}>{t.several}</option>
                {group(t.closest, columns.filter((c) => close.includes(c.key)))}
                {group(t.axes, rest.filter((c) => c.origin?.type === "score"))}
                {group(t.columns, rest.filter((c) => c.origin === null))}
                <option value={NONE}>{t.none}</option>
              </select>
              {choosing === name && <Items file={file} base={map.base} name={name} onMake={(items) => say(name, { items })} onCancel={() => setChoosing(null)} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
