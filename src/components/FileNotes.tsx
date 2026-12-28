import React from "react";
import { useI18n } from "../i18n";
import { importText } from "../i18n/import";
import { oldFileText } from "../i18n/oldFile";
import type { Change, ChangeKind, DatasetSummary, ReadAs, Reading, WithoutResult } from "../types/dataAnalysis";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import type { useOutputs } from "../views/useOutputs";
import { LOST } from "../views/analysisChoices";
import { isolated } from "../i18n/direction";

type Session = ReturnType<typeof useDataAnalysis>;
/** How a file is read when its reading is the ordinary one, apart from what the person changes now. */
const PLAIN: Reading = { header: null, decimalComma: false };

type Look = NonNullable<Session["look"]>;
/** So many columns with formulas and no result are named. */
const NAMED = 3;
/** What is lost in the file itself, or for good, comes first. */
const CHANGES: ChangeKind[] = [...LOST, "codes", "zeros", "empty", "missing", "same_name", "one_answer", "one_name", "days", "old_times", "numbers", "decimals"];
/** How many cells it is says more than how one of them is written. */
const COUNTED: ChangeKind[] = ["empty", "merged", "missing"];
/** Other names can be long again, so they are made short where that says enough. */
const OTHER_NAMES = { shortNames: true };
/** The choice of two rows for the names, among the numbers of the rows. */
const TWO = "two";
const readAgain = ({ path, summary: { sheet, encoding, reading } }: Look, lookAt: Session["lookAt"]) => (change: Partial<Reading>) =>
  lookAt(path, { sheet, encoding, reading: { ...PLAIN, ...reading, ...change } } satisfies ReadAs);

/** How a spreadsheet calls a column: 1 is A, 27 is AA. */
export const columnLetters = (n: number): string => (n > 26 ? columnLetters(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

/** The two rows that can hold the names together, as the file counts them. */
const pairOf = ({ noticed: { top, namesRow }, reading }: Look["summary"]) => {
  const at = top.findIndex((r) => r.number === namesRow);
  const second = top[at + 1];
  const said = (n: number) => (reading?.turned ? columnLetters(n) : String(n));
  return at < 0 || !second ? null : ([said(top[at].number), said(second.number)] as const);
};

/** Reads the table on its other side. */
export const TurnRound: React.FC<{ summary: Pick<DatasetSummary, "sheet" | "encoding" | "reading">; path: string; busy: boolean; turnRound: Session["turnRound"]; quiet?: boolean }> = ({ summary, path, busy, turnRound, quiet }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  return (
    <button type="button" className={quiet ? "link" : "btn btn-sm"} disabled={busy} onClick={() => turnRound(path, summary)}>
      {summary.reading?.turned ? t.turnBack : quiet ? t.turnQuiet : t.turn}
    </button>
  );
};

export const isSpss = (fileName: string) => /\.z?sav$/i.test(fileName);

/** Whether the columns of an SPSS file are called by their questions, and the way to change that. */
export const NamesNote: React.FC<{ data: DatasetSummary; busy: boolean; onName: (byQuestions: boolean) => void; quiet?: boolean }> = ({ data, busy, onName, quiet }) => {
  const { locale } = useI18n();
  const t = oldFileText[locale];
  const first = data.columns.find((c) => c.code);
  if (!isSpss(data.fileName) || data.joined || (!first && !data.columns.some((c) => c.description && !c.origin))) return null;
  return (
    <div className={quiet ? "row-wrap sheet-meta" : "callout row-wrap"}>
      <span>{first?.code ? t.questionsOn(isolated(first.code, locale)) : t.questionsOff}</span>
      <button type="button" className={quiet ? "link" : "btn btn-sm"} disabled={busy} onClick={() => onName(!first)}>
        {first ? t.toCodes : t.toQuestions}
      </button>
    </div>
  );
};

/** What is read in another way than it stands in the file, a line for each kind of change. `quiet`: under the open data, where the codes have a place of their own. */
export const ChangesNote: React.FC<{ changes?: Change[]; quiet?: boolean }> = ({ changes: all = [], quiet = false }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  const changes = quiet ? all.filter((c) => c.what !== "codes") : all;
  const lost = changes.some((c) => LOST.includes(c.what));
  const found = CHANGES.map((what) => ({ what, columns: changes.filter((c) => c.what === what) })).filter((c) => c.columns.length > 0);
  if (found.length === 0) return null;
  const listOf = (what: ChangeKind, columns: Change[]) => {
    // Of what is lost, each column needs the person.
    const most = LOST.includes(what) ? columns.length : NAMED;
    const named = columns.slice(0, most).map((c) => t.changedColumn(isolated(c.column, locale), isolated(c.example, locale), COUNTED.includes(what) ? c.cells : null));
    const others = columns.length - most;
    return [...named, ...(others > 0 ? [t.moreColumns(others)] : [])].join(locale === "ar" ? "، " : ", ");
  };
  const list = (
    <ul>
      {found.map(({ what, columns }) => (
        <li key={what}>{t.changes[what](listOf(what, columns))}</li>
      ))}
    </ul>
  );
  if (quiet)
    return (
      <details className="da-preview" open={lost}>
        <summary>{t.changedColumns(new Set(changes.map((c) => c.column)).size)}</summary>
        {list}
      </details>
    );
  return (
    <div className={`callout${lost ? " callout-warn" : ""}`}>
      <div>
        <p>{t.changed}</p>
        {list}
      </div>
    </div>
  );
};

/** Above the first rows of a file: where its table starts, and what in it needs the person's word. */
export const FileNotes: React.FC<{ session: Session }> = ({ session: { look, busy, lookAt, turnRound } }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  if (!look) return null;
  const { reading, noticed, changes } = look.summary;
  const { top, namesRow, startsWithPerson, withComma, below, underOneQuestion, onItsSide, withoutResult = [] } = noticed;
  const turned = reading?.turned ?? false;
  const questions = [...new Set(look.summary.columns.flatMap((c) => c.question ?? []))];
  const again = readAgain(look, lookAt);
  const off = busy !== null;
  const comma = locale === "ar" ? "، " : ", ";
  const rowSaid = ({ number, cells }: { number: number; cells: string[] }) => {
    const words = isolated(cells.slice(0, 3).join(comma), locale);
    return turned ? t.belowColumn(columnLetters(number), words) : t.belowRow(number, words);
  };
  const pair = reading?.twoRows ? pairOf(look.summary) : null;
  const errors = withoutResult.filter((w) => w.error);
  const notCalculated = withoutResult.filter((w) => !w.error);
  const cellsOf = (columns: WithoutResult[]) => {
    const one = ({ column, error, cells, rows }: WithoutResult) => {
      const places = rows.map((n) => (turned ? columnLetters(n) : n)).join(comma);
      return t.inCells(isolated(column, locale), (turned ? t.inColumns : t.inRows)(places, cells, rows.length), error && isolated(error, locale));
    };
    const others = columns.length - NAMED;
    return [...columns.slice(0, NAMED).map(one), ...(others > 0 ? [t.moreColumns(others)] : [])].join(comma);
  };
  const button = (label: string, change: Partial<Reading>) => (
    <button type="button" className="btn btn-sm" disabled={off} onClick={() => again(change)}>
      {label}
    </button>
  );
  return (
    <>
      {(onItsSide || turned) && (
        <div className={`callout row-wrap${turned ? "" : " callout-warn"}`}>
          <span>{turned ? t.turned : t.onItsSide}</span>
          <TurnRound summary={look.summary} path={look.path} busy={off} turnRound={turnRound} />
        </div>
      )}
      {startsWithPerson && !onItsSide && (
        <div className="callout callout-warn row-wrap">
          <span>{t.isPerson}</span>
          {button(t.hasNoNames, { header: 0 })}
        </div>
      )}
      {namesRow === 0 && top.length > 0 && <p className="callout">{t.noNames}</p>}
      {namesRow !== null && namesRow > (top[0]?.number ?? namesRow) && !turned && <p className="callout">{t.startedAt(namesRow)}</p>}
      {pair && (
        <div className="callout row-wrap">
          <span>{t.inTwoRows(...pair, turned)}</span>
          {button(t.secondIsPerson(pair[1], turned), { twoRows: false })}
        </div>
      )}
      {/* Until the names are right, the question would call a column after somebody's answer. */}
      {withComma && !startsWithPerson && !onItsSide && (
        <div className="callout callout-warn row-wrap">
          <span>{t.comma(withComma.column, withComma.example, withComma.example.replace(/[,،]/, "."))}</span>
          {button(t.commaYes, { decimalComma: true })}
        </div>
      )}
      {reading?.decimalComma && (
        <div className="callout row-wrap">
          <span>{t.commaOn}</span>
          {button(t.commaNo, { decimalComma: false })}
        </div>
      )}
      {underOneQuestion > 0 && (
        <div className="callout row-wrap">
          <span>{!reading?.shortNames ? t.wholeNames(underOneQuestion) : questions.length === 1 ? t.shortNames(underOneQuestion, isolated(questions[0], locale)) : t.shortNamesMany(underOneQuestion)}</span>
          {button(reading?.shortNames ? t.makeWhole : t.makeShort, { shortNames: !reading?.shortNames })}
        </div>
      )}
      <NamesNote data={look.summary} busy={off} onName={(labelNames) => again({ labelNames })} />
      {reading?.arabicLetters && <p className="callout">{oldFileText[locale].oldLetters}</p>}
      {!onItsSide &&
        [errors, notCalculated].map(
          (columns, i) =>
            columns.length > 0 && (
              <div key={i} className="callout callout-warn row-wrap">
                <span>{(columns === errors ? t.errors : t.notCalculated)(cellsOf(columns))}</span>
                {button(t.readAgain, {})}
              </div>
            ),
        )}
      {!onItsSide && <ChangesNote changes={changes} />}
      {below.length > 0 && (
        <div className={`callout row-wrap${reading?.withoutEnd ? "" : " callout-warn"}`}>
          <span>{(reading?.withoutEnd ? t.below : t.belowCounted)(below.map(rowSaid).join(comma), turned)}</span>
          {button(reading?.withoutEnd ? t.belowPeople : t.belowLeave, { withoutEnd: !reading?.withoutEnd })}
        </div>
      )}
    </>
  );
};

/** The row that holds the names of the columns, to choose another one. */
export const NamesRow: React.FC<{ session: Session }> = ({ session: { look, busy, lookAt, turnRound } }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  if (!look || look.summary.noticed.top.length === 0) return null;
  const { top, namesRow, onItsSide } = look.summary.noticed;
  const { turned = false, twoRows = false } = look.summary.reading ?? {};
  const pair = pairOf(look.summary);
  const called = (number: number, words: string) => (turned ? t.column(columnLetters(number), words) : t.row(number, words));
  return (
    <div className="row-wrap">
      <label className="row-wrap sheet-meta">
        {t.namesIn}
        <select className="select da-names" value={twoRows && pair ? TWO : (namesRow ?? "")} disabled={busy !== null} onChange={(e) => readAgain(look, lookAt)({ ...(e.target.value === TWO ? { header: namesRow, twoRows: true } : { header: Number(e.target.value), twoRows: false }), ...OTHER_NAMES })}>
          {top.map(({ number, cells }) => (
            <option key={number} value={number}>
              {called(number, cells.join(locale === "ar" ? "، " : ", "))}
            </option>
          ))}
          {namesRow !== null && namesRow > 0 && !top.some((r) => r.number === namesRow) && <option value={namesRow}>{called(namesRow, "")}</option>}
          {pair && <option value={TWO}>{t.twoRows(...pair, turned)}</option>}
          <option value={0}>{t.hasNoNames}</option>
        </select>
      </label>
      {!turned && !onItsSide && <TurnRound quiet summary={look.summary} path={look.path} busy={busy !== null} turnRound={turnRound} />}
    </div>
  );
};

/** Results of the made-up answers stand among those of the person's own file, and could end in the thesis. */
export const PracticeNotice: React.FC<{ outputs: ReturnType<typeof useOutputs> }> = ({ outputs: { practice, removeAll, keepPractice } }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  if (practice.length === 0) return null;
  return (
    <div className="callout callout-warn row-wrap">
      <span>{t.practice(practice.length)}</span>
      <button type="button" className="btn btn-sm" onClick={() => removeAll(practice)}>
        {t.practiceRemove}
      </button>
      <button type="button" className="btn btn-sm" onClick={keepPractice}>
        {t.practiceKeep}
      </button>
    </div>
  );
};
