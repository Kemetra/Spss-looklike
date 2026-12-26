import React from "react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { mendsText } from "../i18n/mends";
import type { DataColumn } from "../types/dataAnalysis";
import { isTaken, nameOfJoin, type Join } from "../views/mends";

/** Answers of a column that become one, and what they are called then. `used`: answers of the column that are in another group. */
export const JoinAnswers: React.FC<{ columns: DataColumn[]; value: Join; used?: string[]; onChange: (next: Join) => void }> = ({ columns, value, used = [], onChange }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const column = columns.find((c) => c.key === value.column);
  const { texts, to } = value;
  const tick = (text: string, on: boolean) => {
    const next = column!.answers.map((a) => a.text).filter((x) => (x === text ? on : texts.includes(x)));
    // The name follows the ticks until somebody types one.
    onChange({ ...value, texts: next, to: to === nameOfJoin(column!, texts, locale) ? nameOfJoin(column!, next, locale) : to });
  };
  return (
    <>
      {columns.length > 1 && (
        <label className="da-field">
          <span>{t.groupColumn}</span>
          <select className="select" value={value.column} onChange={(e) => onChange({ column: e.target.value, texts: [], to: "" })}>
            <option value="">{t.pick}</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {column && (
        <>
          <fieldset className="da-field">
            <legend>{t.groupAnswers}</legend>
            <div className="tm-columns">
              {column.answers.map((a) => (
                <label key={a.text} className="da-check">
                  <input type="checkbox" checked={texts.includes(a.text)} disabled={used.includes(a.text)} onChange={(e) => tick(a.text, e.target.checked)} />
                  <span>
                    <Mixed>{a.text}</Mixed> <span className="tm-muted">({a.count})</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="da-field">
            <span>{t.groupName}</span>
            <input className="input" dir={to ? "auto" : undefined} maxLength={120} value={to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
          </label>
          {isTaken(column, texts, to.trim()) && (
            <p className="callout callout-warn" role="status">
              {t.groupTaken}
            </p>
          )}
        </>
      )}
    </>
  );
};
