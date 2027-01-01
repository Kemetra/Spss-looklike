import React, { useState } from "react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { isolated } from "../i18n/direction";
import { fileNowText } from "../i18n/fileNow";
import { mendsText, quoted, readBeside, shortList } from "../i18n/mends";
import type { DataCheck, DataColumn, Mend } from "../types/dataAnalysis";
import { isUnderGroup } from "../views/mends";
import { readNumber } from "../views/planning";

/** More numbers that the app read itself than this stay folded. */
const FEW = 8;

/** The words of a column of numbers, with a place for the number that each stands for. */
export const StrayWords: React.FC<{
  column: DataColumn;
  words: DataColumn["strayText"];
  /** What the person said about these words in an older version of the file. */
  before?: { text: string; value: number | null }[];
  busy: boolean;
  onMend: (mend: Mend) => void;
}> = ({ column, words: all, before = [], busy, onMend }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const [typed, setTyped] = useState<Record<string, string>>({});
  const knownAs = (text: string) => before.find((b) => b.text === text);
  const fresh = before.length > 0 ? all.filter((w) => !knownAs(w.text)) : [];
  /** New words come first: they are what is left to answer. */
  const words = fresh.length > 0 ? [...fresh, ...all.filter((w) => knownAs(w.text))] : all;
  /** What the person typed, now or before, or else the number that the app read in "35 years". */
  const shown = ({ text, number }: (typeof words)[number]) => typed[text] ?? String((knownAs(text) ? knownAs(text)!.value : number) ?? "");
  const answers = words.map((word) => {
    const { text } = word;
    const said = shown(word).trim();
    return { text, value: said ? readNumber(said) : null, wrong: said !== "" && readNumber(said) === null };
  });
  const wrong = answers.some((a) => a.wrong);
  const allRead = words.every((w) => w.number !== undefined);
  const table = (
    <div className="table-scroll qn-empty">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t.word}</th>
            <th>{t.cells}</th>
            <th>{t.number}</th>
          </tr>
        </thead>
        <tbody>
          {words.map((word, i) => {
            const { text, count } = word;
            return (
              <tr key={text}>
                <td>
                  <Mixed>{text}</Mixed>
                </td>
                <td className="tabular">{count}</td>
                <td>
                  <input
                    className="input mend-number"
                    dir={shown(word) ? "ltr" : undefined}
                    inputMode="decimal"
                    maxLength={20}
                    placeholder={t.none}
                    aria-label={t.numberOf(text)}
                    aria-invalid={answers[i].wrong || undefined}
                    value={shown(word)}
                    onChange={(e) => setTyped({ ...typed, [text]: e.target.value })}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <form
      id={`stray-${column.key}`}
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!wrong) onMend({ type: "numbers", column: column.key, answers: answers.map(({ text, value }) => ({ text, value })) });
      }}
    >
      <p>{allRead ? t.strayRead(column.name, words[0].text, `\u2066${words[0].number}\u2069`) : t.stray(column.name, words.reduce((n, w) => n + w.count, 0))}</p>
      {fresh.length > 0 && fresh.length < all.length && <p>{fileNowText[locale].keptNumbers(shortList(fresh.map((w) => quoted(w.text, locale)), locale))}</p>}
      {!allRead && <p className="sheet-meta">{t.strayHint}</p>}
      {allRead && words.length > FEW ? (
        <details>
          <summary>{t.strayAll(words.length)}</summary>
          {table}
        </details>
      ) : (
        table
      )}
      <div className="row-wrap">
        <button type="submit" className="btn btn-sm" disabled={busy || wrong} aria-label={t.useColumn(column.name)}>
          {t.use}
        </button>
        {wrong && <span role="status">{t.notNumber}</span>}
      </div>
    </form>
  );
};

/** Columns of codes such as 007, which stay words. A mark of 05 or a long amount can be among them, so each has a way to become numbers. */
export const Codes: React.FC<{ columns: DataColumn[]; busy: boolean; onMend: (mend: Mend) => void }> = ({ columns, busy, onMend }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  if (columns.length === 0) return null;
  return (
    <div>
      <h3>{t.codesTitle}</h3>
      <p className="sheet-meta">{t.codesHint}</p>
      <ul className="qn-list">
        {columns.map((c) => (
          <li key={c.key}>
            <span>{t.codes(isolated(c.name, locale), isolated(c.codes ?? "", locale))}</span>
            <button type="button" className="btn btn-sm" disabled={busy} aria-label={t.useColumn(c.name)} onClick={() => onMend({ type: "numbers", column: c.key, answers: [] })}>
              {t.use}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** One answer that was written in several ways: the person chooses the one that stays. */
export const SameWords: React.FC<{ name: string; found: DataCheck["spellings"][number]; busy: boolean; onMend: (mend: Mend) => void }> = ({ name, found: { column, texts, counts }, busy, onMend }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const [chosen, setChosen] = useState<string | null>(null);
  const to = chosen ?? texts[counts.indexOf(Math.max(...counts))];
  return (
    <fieldset className="mend-ways">
      <legend>{t.same(name)}</legend>
      <div className="row-wrap">
        {texts.map((text, i) => (
          <label key={text} className="row-wrap">
            <input type="radio" name={`way-${column}-${texts[0]}`} checked={text === to} onChange={() => setChosen(text)} />
            <Mixed>{t.way(text, counts[i])}</Mixed>
          </label>
        ))}
        <button type="button" className="btn btn-sm" disabled={busy} aria-label={t.joinColumn(name, to)} onClick={() => onMend({ type: "same", column, texts, to })}>
          {t.join}
        </button>
      </div>
    </fieldset>
  );
};

/** What the person mended, each with a way back. `kept`: a decision that others rest on. */
export const Mended: React.FC<{ mends: Mend[]; kept: (mend: Mend) => boolean; nameOf: (key: string) => string; busy: boolean; onUndo: (mend: Mend) => void }> = ({ mends, kept, nameOf, busy, onUndo }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  if (mends.length === 0) return null;
  const list = (texts: string[]) => shortList(texts, locale);
  const said = (m: Mend) => {
    if (m.type === "same") return t.became(list(m.texts.filter((x) => x !== m.to).map((x) => quoted(x, locale))), quoted(m.to, locale));
    if (m.type === "names") return t.named(list(m.answers.map((a) => `\u2066${a.value}\u2069 = ${quoted(a.text, locale)}`)));
    if (m.answers.length === 0) return t.fromCodes;
    const numbers = m.answers.filter((a) => a.value !== null);
    const given = numbers.map((a) => `${quoted(a.text, locale)} = \u2066${a.value}\u2069`);
    const none = m.answers.filter((a) => a.value === null).map((a) => quoted(a.text, locale));
    return [given.length > 0 && (readBeside(numbers) ? t.beside(given.length, given[0]) : t.given(list(given))), none.length > 0 && t.noAnswer(list(none))].filter(Boolean).join(" ");
  };
  return (
    <div>
      <h3>{t.title}</h3>
      <p className="sheet-meta">{t.hint}</p>
      <ul className="qn-list">
        {mends.map((m) => (
          <li key={JSON.stringify(m)}>
            <span>
              <Mixed>{nameOf(m.column)}</Mixed>: {said(m)} {kept(m) && <span className="sheet-meta">{isUnderGroup(m, mends) ? t.groupFirst : t.readAlready}</span>}
            </span>
            {!kept(m) && (
              <button type="button" className="btn btn-sm" disabled={busy} aria-label={`${t.undo}: ${nameOf(m.column)}, ${said(m)}`} onClick={() => onUndo(m)}>
                {t.undo}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};
