import React from "react";
import { useI18n } from "../i18n";
import { importText } from "../i18n/import";
import { oldFileText } from "../i18n/oldFile";
import type { DatasetSummary, ReadAs, Reading } from "../types/dataAnalysis";
import type { useDataAnalysis } from "../views/useDataAnalysis";
import type { useOutputs } from "../views/useOutputs";

type Session = ReturnType<typeof useDataAnalysis>;
/** How a file is read when its reading is the ordinary one, apart from what the person changes now. */
const PLAIN: Reading = { header: null, decimalComma: false };

type Look = NonNullable<Session["look"]>;
const readAgain = ({ path, summary: { sheet, encoding, reading } }: Look, lookAt: Session["lookAt"]) => (change: Partial<Reading>) =>
  lookAt(path, { sheet, encoding, reading: { ...PLAIN, ...reading, ...change } } satisfies ReadAs);

export const isSpss = (fileName: string) => /\.z?sav$/i.test(fileName);

/** Whether the columns of an SPSS file are called by their questions, and the way to change that. */
export const NamesNote: React.FC<{ data: DatasetSummary; busy: boolean; onName: (byQuestions: boolean) => void; quiet?: boolean }> = ({ data, busy, onName, quiet }) => {
  const { locale } = useI18n();
  const t = oldFileText[locale];
  const first = data.columns.find((c) => c.code);
  if (!isSpss(data.fileName) || data.joined || (!first && !data.columns.some((c) => c.description && !c.origin))) return null;
  return (
    <div className={quiet ? "row-wrap sheet-meta" : "callout row-wrap"}>
      <span>{first ? t.questionsOn(`\u2068${first.code}\u2069`) : t.questionsOff}</span>
      <button type="button" className={quiet ? "link" : "btn btn-sm"} disabled={busy} onClick={() => onName(!first)}>
        {first ? t.toCodes : t.toQuestions}
      </button>
    </div>
  );
};

/** Above the first rows of a file: where its table starts, and what in it needs the person's word. */
export const FileNotes: React.FC<{ session: Session }> = ({ session: { look, busy, lookAt } }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  if (!look) return null;
  const { reading, noticed } = look.summary;
  const { top, namesRow, startsWithPerson, withComma, below, underOneQuestion } = noticed;
  const questions = [...new Set(look.summary.columns.flatMap((c) => c.question ?? []))];
  const again = readAgain(look, lookAt);
  const off = busy !== null;
  const comma = locale === "ar" ? "، " : ", ";
  const button = (label: string, change: Partial<Reading>) => (
    <button type="button" className="btn btn-sm" disabled={off} onClick={() => again(change)}>
      {label}
    </button>
  );
  return (
    <>
      {startsWithPerson && (
        <div className="callout callout-warn row-wrap">
          <span>{t.isPerson}</span>
          {button(t.hasNoNames, { header: 0 })}
        </div>
      )}
      {namesRow === 0 && top.length > 0 && <p className="callout">{t.noNames}</p>}
      {namesRow !== null && namesRow > (top[0]?.number ?? namesRow) && <p className="callout">{t.startedAt(namesRow)}</p>}
      {/* Until the names are right, the question would call a column after somebody's answer. */}
      {withComma && !startsWithPerson && (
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
          <span>{!reading?.shortNames ? t.wholeNames(underOneQuestion) : questions.length === 1 ? t.shortNames(underOneQuestion, `\u2068${questions[0]}\u2069`) : t.shortNamesMany(underOneQuestion)}</span>
          {button(reading?.shortNames ? t.makeWhole : t.makeShort, { shortNames: !reading?.shortNames })}
        </div>
      )}
      <NamesNote data={look.summary} busy={off} onName={(labelNames) => again({ labelNames })} />
      {reading?.arabicLetters && <p className="callout">{oldFileText[locale].oldLetters}</p>}
      {below.length > 0 && (
        <div className={`callout row-wrap${reading?.withoutEnd ? "" : " callout-warn"}`}>
          <span>{(reading?.withoutEnd ? t.below : t.belowCounted)(below.map((r) => t.belowRow(r.number, `\u2068${r.cells.slice(0, 3).join(comma)}\u2069`)).join(comma))}</span>
          {button(reading?.withoutEnd ? t.belowPeople : t.belowLeave, { withoutEnd: !reading?.withoutEnd })}
        </div>
      )}
    </>
  );
};

/** The row that holds the names of the columns, to choose another one. */
export const NamesRow: React.FC<{ session: Session }> = ({ session: { look, busy, lookAt } }) => {
  const { locale } = useI18n();
  const t = importText[locale];
  if (!look || look.summary.noticed.top.length === 0) return null;
  const { top, namesRow } = look.summary.noticed;
  return (
    <label className="row-wrap sheet-meta">
      {t.namesIn}
      <select className="select da-names" value={namesRow ?? ""} disabled={busy !== null} onChange={(e) => readAgain(look, lookAt)({ header: Number(e.target.value) })}>
        {top.map(({ number, cells }) => (
          <option key={number} value={number}>
            {t.row(number, cells.join(locale === "ar" ? "، " : ", "))}
          </option>
        ))}
        {namesRow !== null && namesRow > 0 && !top.some((r) => r.number === namesRow) && <option value={namesRow}>{t.row(namesRow, "")}</option>}
        <option value={0}>{t.hasNoNames}</option>
      </select>
    </label>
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
