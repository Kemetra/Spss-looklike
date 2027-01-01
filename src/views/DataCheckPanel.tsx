import React, { useEffect, useState } from "react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { mendsText, quoted } from "../i18n/mends";
import { questionnaireText, whoIsOut } from "../i18n/questionnaire";
import { studyDesignText } from "../i18n/studyDesign";
import { JoinAnswers } from "../components/JoinAnswers";
import { Codes, Mended, SameWords, StrayWords } from "../components/MendAnswers";
import { Mixed, NameOption } from "../components/Mixed";
import { Reaches } from "../components/Reaches";
import type { DataCheck, DataColumn, DatasetSummary, Exclusion, Mend, Preparation } from "../types/dataAnalysis";
import { fileColumns } from "./analysisChoices";
import { canBeNumbers, canJoin, groupable, isJoin, isUnderGroup, joinOf, nameOfJoin, strayWords, withMend, withoutMend, type Join } from "./mends";
import { readNumber } from "./planning";
import { readRows } from "./questionnaire";
import { emptyMeansNo } from "./tickQuestions";
import type { useDataAnalysis } from "./useDataAnalysis";
import { isolated } from "../i18n/direction";

const LISTED = 12;

/** Everyone with one answer, or rows by number. */
const LeaveOutForm: React.FC<{ data: DatasetSummary; busy: boolean; without: (e: Exclusion) => Preparation; onLeaveOut: (e: Exclusion) => void }> = ({ data, busy, without, onLeaveOut }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].exclude;
  const [column, setColumn] = useState("");
  const [how, setHow] = useState<"is" | "below" | "above">("is");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState("");
  const [rows, setRows] = useState("");
  const columns = fileColumns(data).filter((c) => c.answers.length > 1 || (c.kind === "numeric" && c.distinct > 1));
  const numbers = readRows(rows);
  const chosen = columns.find((c) => c.key === column);
  const answers = chosen?.answers ?? [];
  const isNumber = chosen?.kind === "numeric";
  const side = isNumber && answers.length <= 1 && how === "is" ? "below" : how;
  const value = readNumber(limit);
  const wanted: Exclusion | null = side === "is" ? (text ? { type: "answer", column, text } : null) : value === null ? null : { type: "range", column, [side]: value };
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
              setHow("is");
            }}
          >
            <option value="">{t.choose}</option>
            {columns.map((c) => (
              <NameOption key={c.key} value={c.key}>{c.name}</NameOption>
            ))}
          </select>
        </label>
        {isNumber && (
          <select className="select" aria-label={t.how} value={side} onChange={(e) => setHow(e.target.value as typeof how)}>
            {answers.length > 1 && <option value="is">{t.is}</option>}
            <option value="below">{t.under}</option>
            <option value="above">{t.over}</option>
          </select>
        )}
        {side === "is" ? (
          <label className="row-wrap">
            {!isNumber && t.is}
            <select className="select" aria-label={t.is} value={text} disabled={!column} onChange={(e) => setText(e.target.value)}>
              <option value="">{t.choose}</option>
              {answers.map((a) => (
                <option key={a.text} value={a.text}>
                  {`${a.text} (${a.count})`}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input className="input mend-number" dir="ltr" inputMode="decimal" maxLength={20} aria-label={t.number} placeholder={t.number} value={limit} onChange={(e) => setLimit(e.target.value)} />
        )}
        <button type="button" className="btn btn-sm" disabled={busy || !wanted} onClick={() => wanted && onLeaveOut(wanted)}>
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
      {(wanted || numbers) && <Reaches next={without(wanted ?? { type: "rows", rows: numbers! })} />}
    </div>
  );
};

/** Puts small groups of a column in one with a name. */
const GroupForm: React.FC<{ column: DataColumn; small: string[]; busy: boolean; preparation: Preparation; onMend: (mend: Mend) => void }> = ({ column, small, busy, preparation, onMend }) => {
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
      {isJoin(column, join) && <Reaches next={withMend(preparation, joinOf(column, join.texts, join.to.trim()))} />}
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

/** `goTo`: a column whose words the person wants to give a meaning, a new object for each press. `onCount`: counts the choices that stand together in the cells of a column. */
export const DataCheckPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis>; goTo?: { column: string } | null; onCount: (column: string) => void; /** Leads to the question how the answers were collected. */ onDesign?: () => void }> = ({ session, goTo = null, onCount, onDesign }) => {
  const { locale } = useI18n();
  const t = questionnaireText[locale].check;
  const { data, preparation, prepareWith, busy } = session;
  const token = data?.token;
  const joined = Boolean(data?.joined);
  const [found, setFound] = useState<DataCheck | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!token || joined) return;
    let current = true;
    api.checkDataset(token).then(
      (check) => {
        if (!current) return;
        setFound(check);
        // It can be about the version of the file that was open a moment ago.
        setError(null);
      },
      (e) => current && setError(e),
    );
    return () => {
      current = false;
    };
  }, [token, joined]);

  const ready = found !== null;
  useEffect(() => {
    if (ready && goTo) document.getElementById(`stray-${goTo.column}`)?.querySelector<HTMLElement>("summary, input")?.focus();
  }, [ready, goTo]);

  if (!data) return null;
  if (data.joined) return <p className="callout">{questionnaireText[locale].joined.locked}</p>;
  const list = (parts: string[]) => parts.join(locale === "ar" ? "، " : ", ");
  const some = (parts: string[], total = parts.length) =>
    list(parts.slice(0, LISTED)) + (total > LISTED ? `${locale === "ar" ? "، " : ", "}${t.more(total - Math.min(LISTED, parts.length))}` : "");
  const and = (rows: number[]) => rows.slice(0, LISTED).join(locale === "ar" ? " و" : " and ");
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const ltr = (v: number) => `\u2066${v}\u2069`;

  const save = async (part: (now: Preparation) => Partial<Preparation>) => {
    setError(null);
    setError(await prepareWith((now) => ({ ...part(now), words: questionnaireText[locale].words })));
  };

  const mends = preparation.mends ?? [];
  const onMend = (m: Mend) => save((now) => withMend(now, m));
  const strays = fileColumns(data)
    .map((column) => ({ column, words: strayWords(column, preparation) }))
    .filter((s) => s.words.length > 0);

  /** Once its words have numbers or were read, the column is no question any more. */
  const codes = fileColumns(data).filter((c) => c.codes && canBeNumbers(c, preparation));
  const inGroups = groupable(data, preparation);

  const x = questionnaireText[locale].exclude;
  const excluded = preparation.excluded ?? [];
  const leaveOut = (e: Exclusion) => save((now) => ({ excluded: [...(now.excluded ?? []), e] }));
  const without = (e: Exclusion): Preparation => ({ ...preparation, excluded: [...excluded, e] });
  /** Offered only when the list holds everyone. */
  const leaveOutButton = (label: string, rows: number[], listed: number, total: number, isSaid = false) =>
    listed === total && (
      <>
        <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={() => leaveOut({ type: "rows", rows })}>
          {label}
        </button>{" "}
        {!isSaid && <Reaches next={without({ type: "rows", rows })} />}
      </>
    );

  /** The rows of the people who stand twice, without the one that stays. */
  const twiceBut = (others: (rows: number[]) => number[]) => [...new Set(found?.twice.flatMap((s) => others(s.rows)))].sort((a, b) => a - b);

  const errorMessage = error !== null && (
    <p className="callout callout-err" role="alert">
      {explainError(error, locale)}
    </p>
  );
  if (!found) return errorMessage || <p role="status">{t.loading}</p>;

  const notChosen = emptyMeansNo(data.columns);
  const empty = fileColumns(data)
    .filter((c) => c.missing > 0 && !c.aboutReply && !notChosen.has(c.key))
    .sort((a, b) => b.missing - a.missing);
  /** The column whose answers repeat, while nobody has said whether its rows belong together. */
  const together = preparation.design || data.joined ? undefined : data.designSign?.unit;
  const clean =
    !together &&
    strays.length + found.odd.length + empty.length + found.incompleteTotal + found.repeatedTotal + found.twice.length + found.below.length + found.hidden.length + found.several.length + found.sameAnswerTotal + found.spellings.length + found.smallGroups.length === 0;

  return (
    <section className="sheet stack qn" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.intro}</p>
      </div>
      {errorMessage}
      {clean && error === null && <p className="callout callout-ok">{t.clean}</p>}

      {together && (
        <div>
          <h3>{t.togetherTitle}</h3>
          <p className="row-wrap">
            <span>{studyDesignText[locale].sign(nameOf(together))}</span>
            {onDesign && (
              <button type="button" className="btn btn-sm" disabled={busy !== null} onClick={onDesign}>
                {t.togetherGo}
              </button>
            )}
          </p>
        </div>
      )}

      {found.below.length > 0 && (
        <div>
          <h3>{t.belowTitle}</h3>
          <p>{t.below(some(found.below.map(String)))}</p>
          {leaveOutButton(x.theseRows, found.below, 1, 1)}
        </div>
      )}

      {found.hidden.length > 0 && (
        <div>
          <h3>{t.hiddenTitle}</h3>
          <p>{t.hidden(found.hidden.length, some(found.hidden.map(String)))}</p>
          {leaveOutButton(x.theseRows, found.hidden, 1, 1)}
        </div>
      )}

      {found.twice.length > 0 && (
        <div>
          <h3>{t.twiceTitle}</h3>
          {found.twice.slice(0, LISTED).map(({ rows, mail }) => (
            <p key={rows.join()}>{mail === null ? t.twiceSame(and(rows)) : t.twiceMail(nameOf(mail), and(rows))}</p>
          ))}
          {found.twice.length > LISTED && <p>{t.more(found.twice.length - LISTED)}</p>}
          <p className="row-wrap">
            {leaveOutButton(x.copies, twiceBut((rows) => rows.slice(1)), 1, 1)}
            {found.twice.some((s) => s.mail !== null) && leaveOutButton(x.earlier, twiceBut((rows) => rows.slice(0, -1)), 1, 1, true)}
          </p>
        </div>
      )}

      {strays.length > 0 && (
        <div className="stack">
          <h3>{mendsText[locale].strayTitle}</h3>
          {strays.map(({ column, words }) => (
            <StrayWords key={column.key} column={column} words={words} before={session.lostSteps.flatMap(({ mend }) => (mend?.type === "numbers" && mend.column === column.key ? mend.answers : []))} busy={busy !== null} onMend={onMend} />
          ))}
        </div>
      )}

      <Codes columns={codes} busy={busy !== null} onMend={onMend} />

      <Mended mends={mends} kept={(m) => !canJoin(m.column, preparation) || isUnderGroup(m, mends)} nameOf={nameOf} busy={busy !== null} onUndo={(m) => save((now) => withoutMend(now, m))} />

      {found.several.length > 0 && (
        <div>
          <h3>{t.severalTitle}</h3>
          {found.several.map(({ column, example }) => (
            <p key={column} className="row-wrap">
              <span>{t.several(nameOf(column), isolated(example, locale))}</span>
              <button type="button" className="btn btn-sm" disabled={busy !== null} aria-label={`${t.severalGo}: ${nameOf(column)}`} onClick={() => onCount(column)}>
                {t.severalGo}
              </button>
            </p>
          ))}
        </div>
      )}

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
                  <Reaches next={{ ...preparation, missing: [...preparation.missing, { column: o.column, value: o.value }] }} />
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null}
                  aria-label={`${t.asMissing}: ${nameOf(o.column)} ${o.value}`}
                  onClick={() => save((now) => ({ missing: [...now.missing, { column: o.column, value: o.value }] }))}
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
                  <Mixed>{nameOf(m.column)}</Mixed>: {ltr(m.value)}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null}
                  aria-label={`${t.undo}: ${nameOf(m.column)} ${m.value}`}
                  onClick={() => save((now) => ({ missing: now.missing.filter((x) => x !== m) }))}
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
          <p>{found.repeatedIn > 0 ? t.repeatedRows(found.repeatedIn) : t.repeated(found.comparedColumns)}</p>
          <p className="sheet-meta">
            {some(
              found.repeated.map((rows) => t.same(and(rows))),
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
                      <Mixed>{c.name}</Mixed>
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
                  {column && <GroupForm column={column} small={small.map((g) => g.text)} busy={busy !== null} preparation={preparation} onMend={onMend} />}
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
                    <Mixed>{about}</Mixed>
                    <button type="button" className="btn btn-sm" disabled={busy !== null} aria-label={`${x.undo}: ${about}`} onClick={() => save((now) => ({ excluded: (now.excluded ?? []).filter((o) => o !== e) }))}>
                      {x.undo}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <LeaveOutForm key={excluded.length} data={data} busy={busy !== null} without={without} onLeaveOut={leaveOut} />
      </div>

      {found.items === 0 && <p className="sheet-meta">{found.repeatedIn > 0 ? t.oneNotChecked : t.notChecked}</p>}
    </section>
  );
};
