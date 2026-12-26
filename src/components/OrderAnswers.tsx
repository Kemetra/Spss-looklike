import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { mendsText, quoted } from "../i18n/mends";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { orderable, withOrder } from "../views/mends";

/** The answers of a column of words from the first to the last, for the person to put in another order. */
export const OrderAnswers: React.FC<{ data: DatasetSummary; preparation: Preparation; busy: boolean; onSave: (next: Preparation) => Promise<unknown> }> = ({ data, preparation, busy, onSave }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const [key, setKey] = useState("");
  const [draft, setDraft] = useState<string[] | null>(null);
  const [said, setSaid] = useState("");
  const [error, setError] = useState<unknown>(null);
  const list = useRef<HTMLOListElement>(null);
  /** The button that was pressed goes along with its answer, and so does the focus. */
  const pressed = useRef<{ text: string; by: number } | null>(null);
  useLayoutEffect(() => {
    const { text, by } = pressed.current ?? {};
    pressed.current = null;
    const row = [...(list.current?.children ?? [])].find((li) => li.getAttribute("data-answer") === text);
    if (!row || by === undefined) return;
    const [up, down] = row.querySelectorAll("button");
    const [same, other] = by < 0 ? [up, down] : [down, up];
    (same.disabled ? other : same).focus();
  }, [draft]);

  const columns = orderable(data, preparation);
  if (columns.length === 0) return null;
  const column = columns.find((c) => c.key === key);
  const now = column?.answers.map((a) => a.text) ?? [];
  const texts = draft ?? now;
  const own = preparation.orders?.some((o) => o.column === key) ?? false;
  const changed = texts.some((text, i) => text !== now[i]);
  const count = new Map(column?.answers.map((a) => [a.text, a.count]));

  const show = (next: string) => {
    setKey(next);
    setDraft(null);
    setSaid("");
    setError(null);
  };
  const move = (i: number, by: number) => {
    const next = [...texts];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    pressed.current = { text: texts[i], by };
    setDraft(next);
    setSaid(t.orderPlace(quoted(texts[i], locale), i + by + 1, texts.length));
  };
  const save = async (answers: string[] | null) => {
    const problem = await onSave(withOrder(preparation, key, answers));
    setError(problem);
    if (problem !== null) return;
    setDraft(null);
    setSaid(t.orderSaved);
  };

  return (
    <details className="sheet qn-join" aria-label={t.orderTitle}>
      <summary className="sheet-title">{t.orderTitle}</summary>
      <div className="stack">
        <p className="sheet-meta">{t.orderHint}</p>
        <label className="row-wrap sheet-meta">
          {t.groupColumn}
          <select className="select" value={column ? key : ""} onChange={(e) => show(e.target.value)}>
            <option value="">{t.pick}</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {column && (
          <>
            <ol ref={list} className="qn-order" aria-label={t.orderOf(column.name)}>
              {texts.map((text, i) => (
                <li key={text} data-answer={text}>
                  <span className="tabular">{i + 1}</span>
                  <span>
                    <Mixed>{text}</Mixed> <span className="tm-muted">({count.get(text)})</span>
                  </span>
                  <button type="button" className="btn btn-sm" disabled={busy || i === 0} aria-label={t.orderUp(quoted(text, locale))} onClick={() => move(i, -1)}>
                    <ArrowUp size={15} aria-hidden="true" />
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy || i === texts.length - 1} aria-label={t.orderDown(quoted(text, locale))} onClick={() => move(i, 1)}>
                    <ArrowDown size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => save(texts)}>
                {t.orderSave}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => setDraft([...texts].reverse())}>
                {t.orderTurn}
              </button>
              {own && (
                <button type="button" className="btn" disabled={busy} onClick={() => save(null)}>
                  {t.orderReset}
                </button>
              )}
            </div>
          </>
        )}
        <p className="sheet-meta" role="status">
          {said}
        </p>
        {error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
      </div>
    </details>
  );
};
