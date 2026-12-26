import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { mendsText, quoted } from "../i18n/mends";
import { questionnaireText, whoIsOut } from "../i18n/questionnaire";
import { JoinAnswers } from "../components/JoinAnswers";
import { Mended, SameWords, StrayWords } from "../components/MendAnswers";
import type { DataCheck, DataColumn, DatasetSummary, Exclusion, Mend, Preparation } from "../types/dataAnalysis";
import { fileColumns } from "./analysisChoices";
import { canJoin, groupable, isJoin, joinOf, nameOfJoin, strayWords, withMend, withoutMend, type Join } from "./mends";
import { readRows } from "./questionnaire";
import type { useDataAnalysis } from "./useDataAnalysis";

const LISTED = 12;

/** Everyone with one answer, or rows by number. */
const LeaveOutForm: React.FC<{ data: DatasetSummary; busy: boolean; onLeaveOut: (e: Exclusion) => void }> = ({ data, busy, onLeaveOut }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].exclude;
  const [column, setColumn] = useState("");
  const [text, setText] = useState("");
  const [rows, setRows] = useState("");
  const columns = fileColumns(data).filter((c) => c.answers.length > 1);
  const numbers = readRows(rows);
  const answers = columns.find((c) => c.key === column)?.answers ?? [];
  return (
    <div className="stack">
      <div className="row-wrap sheet-meta">
        <label className="row-wrap">
          {t.column}
          <select
            className="select"
            value={column}
            onChange={(e) => {
              setColumn(e.target.value);
              setText("");
            }}
          >
            <option value="">{t.choose}</option>
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="row-wrap">
          {t.is}
          <select className="select" value={text} disabled={!column} onChange={(e) => setText(e.target.value)}>
            <option value="">{t.choose}</option>
            {answers.map((a) => (
              <option key={a.text} value={a.text}>
                {`${a.text} (${a.count})`}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-sm" disabled={busy || !text} onClick={() => onLeaveOut({ type: "answer", column, text })}>
          {t.apply}
        </button>
      </div>
      <form
        className="row-wrap sheet-meta"
        onSubmit={(e) => {
          e.preventDefault();
          if (numbers) onLeaveOut({ type: "rows", rows: numbers });
        }}
      >
        <label className="row-wrap">
          {t.rows}
          <input className="input" dir="ltr" placeholder={t.rowsExample} value={rows} onChange={(e) => setRows(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={busy || !numbers}>
          {t.apply}
        </button>
        {rows.trim() !== "" && !numbers && <span role="status">{t.unreadable}</span>}
      </form>
    </div>
  );
};

/** Puts small groups of a column in one with a name. */
const GroupForm: React.FC<{ column: DataColumn; small: string[]; busy: boolean; onMend: (mend: Mend) => void }> = ({ column, small, busy, onMend }) => {
  const { locale } = useI18n();
  const t = mendsText[locale];
  const [join, setJoin] = useState<Join | null>(null);
  if (!join)
    return (
      <button type="button" className="btn btn-sm" disabled={busy} aria-label={t.groupIt(column.name)} onClick={() => setJoin({ column: column.key, texts: small, to: nameOfJoin(column, small, locale) })}>
        {t.group}
      </button>
    );
  return (
    <form
      className="stack mend-group"
      aria-label={t.groupIt(column.name)}
      onSubmit={(e) => {
        e.preventDefault();
        if (isJoin(column, join)) onMend(joinOf(column, join.texts, join.to.trim()));
      }}
    >
      <JoinAnswers columns={[column]} value={join} onChange={setJoin} />
      <div className="row-wrap">
        <button type="submit" className="btn btn-sm" disabled={busy || !isJoin(column, join)}>
          {t.groupDone}
        </button>
        <button type="button" className="link" onClick={() => setJoin(null)}>
          {t.cancel}
        </button>
      </div>
    </form>
  );
};

export const DataCheckPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis> }> = ({ session }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].check;
  const { data, preparation, prepare, busy } = session;
  const token = data?.token;
  const joined = Boolean(data?.joined);
  const [found, setFound] = useState<DataCheck | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token || joined) return;
    let current = true;
    api.checkDataset(token).then(
      (check) => current && setFound(check),
      (e) => current && setError(e),
    );
    return () => {
      current = false;
    };
  }, [token, joined]);

  if (!data) return null;
  if (data.joined) return <p className="callout">{questionnaireText[locale].joined.locked}</p>;
  const list = (parts: string[]) => parts.join(locale === "ar" ? "، " : ", ");
  const some = (parts: string[], total = parts.length) =>
    list(parts.slice(0, LISTED)) + (total > LISTED ? `${locale === "ar" ? "، " : ", "}${t.more(total - Math.min(LISTED, parts.length))}` : "");
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const ltr = (v: number) => `\u2066${v}\u2069`;

  const decide = async (missing: typeof preparation.missing) => {
    setError(null);
    setError(await prepare({ ...preparation, missing, words: questionnaireText[locale].words }));
  };

  const mends = preparation.mends ?? [];
  const mendAs = async (next: Preparation) => {
    setError(null);
    setError(await prepare({ ...next, words: questionnaireText[locale].words }));
  };
  const onMend = (m: Mend) => mendAs(withMend(preparation, m));
  const strays = fileColumns(data)
    .map((column) => ({ column, words: strayWords(column, preparation) }))
    .filter((s) => s.words.length > 0);

  const inGroups = groupable(data, preparation);

  const x = questionnaireText[locale].exclude;
  const excluded = preparation.excluded ?? [];
  const exclude = async (next: Exclusion[]) => {
    setError(null);
    setError(await prepare({ ...preparation, excluded: next, words: questionnaireText[locale].words }));
  };
  const leaveOut = (e: Exclusion) => exclude([...excluded, e]);
  /** Offered only when the list holds everyone. */
  const leaveOutButton = (label: string, rows: number[], listed: number, total: number) =>
    listed === total && (
      <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => leaveOut({ type: "rows", rows })}>
        {label}
      </button>
    );

  const errorMessage = error !== null && (
    <p className="callout callout-err" role="alert">
      {explainError(error, locale)}
    </p>
  );
  if (!found) return errorMessage || <p role="status">{t.loading}</p>;

  const empty = fileColumns(data)
    .filter((c) => c.missing > 0)
    .sort((a, b) => b.missing - a.missing);
  const clean =
    strays.length + found.odd.length + empty.length + found.incompleteTotal + found.repeatedTotal + found.sameAnswerTotal + found.spellings.length + found.smallGroups.length === 0;

  return (
    <section className="sheet stack qn" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.intro}</p>
      </div>
      {errorMessage}
      {clean && <p className="callout callout-ok">{t.clean}</p>}

      {strays.length > 0 && (
        <div className="stack">
          <h3>{mendsText[locale].strayTitle}</h3>
          {strays.map(({ column, words }) => (
            <StrayWords key={column.key} column={column} words={words} busy={busy !== null} onMend={onMend} />
          ))}
        </div>
      )}

      <Mended mends={mends} kept={(m) => !canJoin(m.column, preparation)} nameOf={nameOf} busy={busy !== null} onUndo={(m) => mendAs(withoutMend(preparation, m))} />

      {found.odd.length > 0 && (
        <div>
          <h3>{t.oddTitle}</h3>
          <ul className="qn-list">
            {found.odd.map((o) => (
              <li key={`${o.column}:${o.value}`}>
                <div>
                  <strong>{t.oddLine(nameOf(o.column), ltr(o.value), o.count)}</strong>
                  <p className="sheet-meta">
                    {t.oddReason[o.reason]} {t.row(some(o.rows.map(String), o.count))}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null}
                  aria-label={`${t.asMissing}: ${nameOf(o.column)} ${o.value}`}
                  onClick={() => decide([...preparation.missing, { column: o.column, value: o.value }])}
                >
                  {t.asMissing}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {preparation.missing.length > 0 && (
        <div>
          <h3>{t.decided}</h3>
          <ul className="qn-list">
            {preparation.missing.map((m) => (
              <li key={`${m.column}:${m.value}`}>
                <span>
                  <bdi>{nameOf(m.column)}</bdi>: {ltr(m.value)}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null}
                  aria-label={`${t.undo}: ${nameOf(m.column)} ${m.value}`}
                  onClick={() => decide(preparation.missing.filter((x) => x !== m))}
                >
                  {t.undo}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {found.repeatedTotal > 0 && (
        <div>
          <h3>{t.repeatedTitle}</h3>
          <p>{t.repeated(found.comparedColumns)}</p>
          <p className="sheet-meta">
            {some(
              found.repeated.map((rows) => t.same(rows.slice(0, LISTED).join(locale === "ar" ? " و" : " and "))),
              found.repeatedTotal,
            )}
          </p>
          {leaveOutButton(x.copies, found.repeated.flatMap((rows) => rows.slice(1)), found.repeated.length, found.repeatedTotal)}
        </div>
      )}

      {found.sameAnswerTotal > 0 && (
        <div>
          <h3>{t.sameTitle}</h3>
          <p>{t.sameText(found.items)}</p>
          <p className="sheet-meta">
            {some(
              found.sameAnswer.map((s) => t.sameRow(s.row, s.answer)),
              found.sameAnswerTotal,
            )}
          </p>
          {leaveOutButton(x.these, found.sameAnswer.map((s) => s.row), found.sameAnswer.length, found.sameAnswerTotal)}
        </div>
      )}

      {found.incompleteTotal > 0 && (
        <div>
          <h3>{t.incompleteTitle}</h3>
          <p>{t.incomplete(found.incompleteTotal, found.countedColumns)}</p>
          <p className="sheet-meta">
            {some(
              found.incomplete.map((r) => t.incompleteRow(r.row, r.missing)),
              found.incompleteTotal,
            )}
          </p>
          {leaveOutButton(x.these, found.incomplete.map((r) => r.row), found.incomplete.length, found.incompleteTotal)}
        </div>
      )}

      {empty.length > 0 && (
        <div>
          <h3>{t.emptyTitle}</h3>
          <div className="table-scroll qn-empty">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.column}</th>
                  <th>{t.empty}</th>
                  <th>{t.share}</th>
                </tr>
              </thead>
              <tbody>
                {empty.map((c) => (
                  <tr key={c.key}>
                    <td>
                      <bdi>{c.name}</bdi>
                    </td>
                    <td className="tabular">{c.missing}</td>
                    <td className="tabular">{((100 * c.missing) / data.rows).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {found.spellings.length > 0 && (
        <div>
          <h3>{t.spellingTitle}</h3>
          {found.spellings.map((s) =>
            canJoin(s.column, preparation) ? (
              <SameWords key={s.column + s.texts[0]} name={nameOf(s.column)} found={s} busy={busy !== null} onMend={onMend} />
            ) : (
              <p key={s.column + s.texts[0]}>{t.spelling(nameOf(s.column), list(s.texts.map((x) => (locale === "ar" ? `«${x}»` : `“${x}”`))))}</p>
            ),
          )}
        </div>
      )}

      {found.smallGroups.length > 0 && (
        <div>
          <h3>{t.groupsTitle}</h3>
          {inGroups.some((c) => found.smallGroups.some((g) => g.column === c.key)) && <p className="sheet-meta">{mendsText[locale].groupHint}</p>}
          <ul className="qn-list">
            {[...new Set(found.smallGroups.map((g) => g.column))].map((key) => {
              const small = found.smallGroups.filter((g) => g.column === key);
              const column = inGroups.find((c) => c.key === key);
              return (
                <li key={key}>
                  <div>
                    {small.map((g) => (
                      <p key={g.text}>{t.group(nameOf(key), quoted(g.text, locale), g.count)}</p>
                    ))}
                  </div>
                  {column && <GroupForm column={column} small={small.map((g) => g.text)} busy={busy !== null} onMend={onMend} />}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="stack" role="group" aria-label={x.title}>
        <div>
          <h3>{x.title}</h3>
          <p className="sheet-meta">{x.hint}</p>
        </div>
        {data.excluded && (
          <div>
            <p>{x.done(data.excluded.total, data.rows)}</p>
            <ul className="qn-list">
              {excluded.map((e) => {
                const about =
                  e.type === "rows"
                    ? x.byRows(e.rows.length, some(e.rows.map(String)))
                    : e.type === "answer"
                      ? `${nameOf(e.column)}: ${e.text}`
                      : (["below", "above"] as const).flatMap((side) => (e[side] === undefined ? [] : [whoIsOut(nameOf(e.column), { text: String(e[side]), side }, locale)])).join(locale === "ar" ? "، " : ", ");
                return (
                  <li key={JSON.stringify(e)}>
                    <bdi>{about}</bdi>
                    <button type="button" className="btn btn-sm" disabled={busy !== null} aria-label={`${x.undo}: ${about}`} onClick={() => exclude(excluded.filter((o) => o !== e))}>
                      {x.undo}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <LeaveOutForm key={excluded.length} data={data} busy={busy !== null} onLeaveOut={leaveOut} />
      </div>

      {found.items === 0 && <p className="sheet-meta">{t.notChecked}</p>}
    </section>
  );
};
