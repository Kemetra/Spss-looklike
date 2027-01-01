import React, { useEffect, useRef, useState } from "react";
import { Mixed, NameOption } from "./Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { mendsText } from "../i18n/mends";
import type { DatasetSummary, Mend, Preparation } from "../types/dataAnalysis";
import { nameable } from "../views/mends";

/** The numbers of a column that stand for answers, with a place for the name of each. `start`: the column that the person came for. */
export const NameAnswers: React.FC<{ data: DatasetSummary; preparation: Preparation; busy: boolean; start?: string; onMend: (mend: Mend) => Promise<unknown> }> = ({ data, preparation, busy, start, onMend }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const [key, setKey] = useState(start ?? "");
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [said, setSaid] = useState("");
  const [error, setError] = useState<unknown>(null);

  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (start !== undefined) first.current?.focus({ preventScroll: true });
  }, [start]);

  const columns = nameable(data, preparation);
  if (columns.length === 0 && said === "") return null;
  const column = columns.find((c) => c.key === key);
  const answers = (column?.answers ?? []).map(({ value, count }) => ({ value, count, text: (typed[value] ?? "").trim() }));
  const given = answers.filter((a) => a.text !== "");
  /** One name for two numbers would show two groups as if they were one. */
  const isTwice = given.some((a) => answers.some((b) => b.value !== a.value && (b.text === a.text || String(b.value) === a.text)));

  const show = (next: string) => {
    setKey(next);
    setTyped({});
    setSaid("");
    setError(null);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!column || given.length === 0 || isTwice || busy) return;
    const problem = await onMend({ type: "names", column: column.key, answers: given.map(({ text, value }) => ({ text, value })) });
    setError(problem);
    if (problem !== null) return;
    show("");
    setSaid(t.namesSaved);
  };

  return (
    <details id="qn-names" className="sheet qn-join" aria-label={t.namesTitle} open={start !== undefined || undefined}>
      <summary className="sheet-title">{t.namesTitle}</summary>
      <form className="stack" onSubmit={save}>
        <p className="sheet-meta">{t.namesHint}</p>
        <label className="row-wrap sheet-meta">
          {t.groupColumn}
          <select className="select" value={column ? key : ""} onChange={(e) => show(e.target.value)}>
            <option value="">{t.pick}</option>
            {columns.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
        </label>
        {column && (
          <>
            <ul className="qn-names" aria-label={t.namesOf(column.name)}>
              {answers.map(({ value, count }, i) => (
                <li key={value}>
                  <label>
                    <span className="tabular"><Mixed>{String(value)}</Mixed></span>
                    <span className="sheet-meta">{t.namesCount(count)}</span>
                    <input ref={i === 0 ? first : undefined} className="input" type="text" dir="auto" maxLength={120} aria-label={t.nameFor(value, count)} value={typed[value] ?? ""} disabled={busy} onChange={(e) => setTyped((now) => ({ ...now, [value]: e.target.value }))} />
                  </label>
                </li>
              ))}
            </ul>
            <div className="row-wrap">
              <button type="submit" className="btn btn-primary" disabled={busy || given.length === 0 || isTwice}>
                {t.namesSave}
              </button>
              <span role="status">{isTwice && t.namesTwice}</span>
            </div>
          </>
        )}
        <p className="sheet-meta" role="status">{said}</p>
        {error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
      </form>
    </details>
  );
};
