import React, { useId, useState } from "react";
import { Disclosure } from "./Disclosure";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { codebookText } from "../i18n/codebook";
import { explainError } from "../i18n/dataAnalysis";
import { isolated } from "../i18n/direction";
import type { DataColumn, DatasetSummary, Meaning, Preparation } from "../types/dataAnalysis";
import type { Choices } from "../views/analysisChoices";
import { codebookOf, columnsAnswered, openIn, type Definition } from "../views/codebook";

type Draft = Partial<Pick<Meaning, "text" | "unit">>;

/** Where the person writes what the columns of the file mean. What is not clear yet comes first, and nothing is proposed. */
export const ColumnMeanings: React.FC<{
  data: DatasetSummary;
  preparation: Preparation;
  choices: Pick<Choices, "noAnswer" | "roles">;
  busy: boolean;
  onSave: (meanings: Meaning[]) => Promise<unknown>;
}> = ({ data, preparation, choices, busy, onSave }) => {
  const { locale } = useI18n();
  const t = codebookText[locale].ask;
  const id = useId();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [all, setAll] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  const said = (key: string) => preparation.meanings?.find((m) => m.column === key);
  const book = codebookOf(data, preparation, choices.noAnswer);
  const rows = columnsAnswered(data).flatMap((column, i) => (column.origin || column.aboutReply ? [] : [{ column, d: book.columns[i], open: openIn(book.columns[i], column, choices) }]));
  const waiting = rows.filter((r) => r.open.length > 0);
  // A row with words that are not saved yet stays where it is.
  const shown = all ? rows : rows.filter((r) => r.open.length > 0 || drafts[r.d.key]);
  const numbers = (values: number[]) => values.map((v) => `\u2066${v}\u2069`).join(codebookText[locale].comma);
  const write = (key: string, draft: Draft) => {
    setSaved(false);
    setDrafts((now) => ({ ...now, [key]: { ...now[key], ...draft } }));
  };
  const isChanged = Object.entries(drafts).some(([key, d]) => (d.text ?? said(key)?.text ?? "") !== (said(key)?.text ?? "") || (d.unit ?? said(key)?.unit ?? "") !== (said(key)?.unit ?? ""));

  const save = async () => {
    const meanings = rows.flatMap(({ column: { key } }): Meaning[] => {
      const [text, unit] = [drafts[key]?.text ?? said(key)?.text ?? "", drafts[key]?.unit ?? said(key)?.unit ?? ""].map((x) => x.trim());
      return text || unit ? [{ column: key, text, unit }] : [];
    });
    const problem = await onSave(meanings);
    setError(problem);
    setSaved(problem === null);
    // What was typed while this was being saved is still to be saved.
    if (problem === null) setDrafts((now) => Object.fromEntries(Object.entries(now).filter(([key, draft]) => draft !== drafts[key])));
  };

  const row = ({ column, d, open }: { column: DataColumn; d: Definition; open: string[] }) => {
    const name = isolated(d.name, locale);
    // Only an amount has a unit: numbers that stand for answers are not counted in anything.
    const isAmount = d.holds === "numbers" && d.names.length === 0 && d.axes.length === 0;
    const about = open.length > 0 ? `${id}${d.key}a` : undefined;
    return (
      <li key={d.key}>
        <strong>
          <Mixed>{d.name}</Mixed>
        </strong>
        {open.length > 0 && (
          <div id={about}>
            {open.includes("meaning") && <p className="sheet-meta">{t.empty}</p>}
            {open.includes("names") && <p className="sheet-meta">{t.names(numbers(column.answers.map((a) => a.value).slice(0, 5)))}</p>}
            {open.includes("code") && <p className="sheet-meta">{t.code(numbers(column.suspectCodes), column.suspectCodes.length)}</p>}
          </div>
        )}
        <label className="sr-only" htmlFor={`${id}${d.key}`}>
          {t.meaning(name)}
        </label>
        <input id={`${id}${d.key}`} aria-describedby={about} className="input" value={drafts[d.key]?.text ?? said(d.key)?.text ?? ""} placeholder={d.meaningBy === "file" ? d.meaning : t.meaning(name)} onChange={(e) => write(d.key, { text: e.target.value })} />
        {isAmount && (
          <>
            <label className="sr-only" htmlFor={`${id}${d.key}u`}>
              {t.unit(name)}
            </label>
            <input id={`${id}${d.key}u`} aria-describedby={about} className="input" value={drafts[d.key]?.unit ?? said(d.key)?.unit ?? ""} placeholder={`${t.unit(name)}. ${t.unitExample}`} onChange={(e) => write(d.key, { unit: e.target.value })} />
          </>
        )}
      </li>
    );
  };

  return (
    <Disclosure title={t.title} hint={waiting.length > 0 ? t.waiting(waiting.length) : t.clear}>
      <div className="stack">
        <p className="sheet-meta">{t.hint}</p>
        {shown.length > 0 && <ul className="pp-meanings">{shown.map(row)}</ul>}
        {(all || rows.length > shown.length) && rows.length > waiting.length && (
          <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t.less : t.more(rows.length - shown.length)}
          </button>
        )}
        {error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
        <div className="row-wrap">
          <button type="button" className="btn" disabled={busy || !isChanged} onClick={() => void save()}>
            {t.save}
          </button>
          {saved && !isChanged && <span role="status">{t.saved}</span>}
        </div>
      </div>
    </Disclosure>
  );
};
