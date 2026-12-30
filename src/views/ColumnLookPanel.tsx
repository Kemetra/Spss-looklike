import React, { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { api } from "../api/client";
import { ColumnOptions } from "../components/ColumnOptions";
import { ColumnRows, useColumnFacts } from "../components/ColumnRows";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { ReportTable } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import type { ColumnsLook } from "../types/columnLook";
import type { DatasetSummary } from "../types/dataAnalysis";
import { besideName } from "./analysisChoices";
import { shownLook } from "./columnLook";
import { useTerms } from "./thesisFiles";

/** The data, and one look at a column, or at two side by side, before an analysis. The look opens beside the data once a column is chosen.
    It is only on the screen: no result, no chapter and no file gets it. */
export const ColumnLookPanel: React.FC<{ data: DatasetSummary; /** The rows of the data, whose headings choose a column too. */ table?: (chosen: string[], onLook: (key: string) => void) => React.ReactNode }> = ({ data, table }) => {
  const { locale, tx } = useI18n();
  const say = useTerms(locale);
  const { kindOf, needsText } = useColumnFacts();
  const id = useId();
  const [chosen, setChosen] = useState<[string, string]>(["", ""]);
  const [found, setFound] = useState<ColumnsLook | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [arrived, setArrived] = useState(0);
  const known = (key: string) => (data.columns.some((c) => c.key === key) ? key : "");
  const first = known(chosen[0]);
  const second = first && known(chosen[1]) !== first ? known(chosen[1]) : "";

  useEffect(() => {
    if (!first) return;
    let current = true;
    setError(null);
    api.lookAtColumns(data.token, second ? [first, second] : [first]).then(
      (look) => {
        if (!current) return;
        setFound(look);
        setArrived((n) => n + 1);
      },
      (e) => {
        if (!current) return;
        setError(e);
        setArrived((n) => n + 1);
      },
    );
    return () => {
      current = false;
    };
  }, [data.token, first, second]);

  // The last look stays until the next one is counted. It has its own names, so it never says something wrong.
  const look = first && error === null ? found : null;
  const names = look?.columns.map((c) => say(data.columns.find((x) => x.key === c.key)?.name ?? c.key));
  const shown = look && names && shownLook(look, data.columns, names, locale);
  const pick = (place: 0 | 1, label: string, empty: string) => (
    <div className="da-field">
      <label className="field-label" htmlFor={`${id}${place}`}>
        {label}
      </label>
      <select id={`${id}${place}`} className="select" value={place === 0 ? first : second} onChange={(e) => {
        if (place === 0) pressed.current = null;
        setChosen(place === 0 ? [e.target.value, chosen[1]] : [chosen[0], e.target.value]);
      }}>
        <option value="">{empty}</option>
        <ColumnOptions columns={place === 0 ? data.columns : data.columns.filter((c) => c.key !== first)} />
      </select>
    </div>
  );

  const column = data.columns.find((c) => c.key === first);
  const [Kind, kind] = column ? kindOf(column) : [null, ""];
  const attention = column ? needsText(column) : "";
  const shownColumns = [first, second].filter(Boolean);
  const place = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement | null>(null);
  /** The name that was pressed, and whether its look still has to be brought into sight. */
  const pressed = useRef<HTMLElement | null>(null);
  const waiting = useRef(false);
  const lookAt = (key: string) => {
    pressed.current = document.activeElement as HTMLElement | null;
    waiting.current = true;
    if (key === first && !second) setArrived((n) => n + 1);
    else setChosen([key, ""]);
  };
  // Only now is the look as high as it stays. Its beginning comes into sight, and where that moves the pressed name
  // out of the window, the keyboard goes on from the look.
  useEffect(() => {
    if (!waiting.current || !place.current) return;
    waiting.current = false;
    const page = place.current.closest(".main-content")?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    const look = place.current.getBoundingClientRect();
    const fits = look.height <= page.bottom - page.top;
    // A look that can be read already stays where it is, so that several presses do not move the page bit by bit.
    const readable = look.top >= page.top && (fits ? look.bottom <= page.bottom : look.top < page.top + (page.bottom - page.top) / 4);
    if (!readable) place.current.scrollIntoView?.({ block: fits ? "nearest" : "start" });
    const name = pressed.current?.getBoundingClientRect();
    const middle = name && (name.top + name.bottom) / 2;
    if (middle !== undefined && pressed.current === document.activeElement && (middle < page.top || middle > page.bottom)) title.current?.focus({ preventScroll: true });
  }, [arrived]);
  const close = () => {
    waiting.current = false;
    // The page is as short as it stays before the keyboard goes back, or it would go back to the wrong place.
    flushSync(() => setChosen(["", ""]));
    const name = pressed.current;
    pressed.current = null;
    if (name && name !== document.body) name.focus();
    // Chosen in the list, or the name is gone or folded away.
    if (!name || name === document.body || document.activeElement !== name) document.getElementById(`${id}0`)?.focus();
  };

  return (
    <div className="data-desk" data-looking={first ? "" : undefined}>
      {table && <div className="data-desk-table">{table(shownColumns, lookAt)}</div>}
      <section ref={place} className="column-look" aria-label={tx("Look at a column", "نظرة على عمود")}>
        <div className="column-look-head">
          <h2 ref={title} tabIndex={-1} className="sheet-title">{tx("Look at a column", "نظرة على عمود")}</h2>
          {first && (
            <button type="button" className="column-look-close" onClick={close} title={tx("Close the look", "أغلق النظرة")} aria-label={tx("Close the look", "أغلق النظرة")}>
              <X size={17} aria-hidden="true" />
            </button>
          )}
          <p className="sheet-meta">{tx("See how the answers are spread before you choose an analysis. This look tests nothing, and it does not enter any result or the thesis.", "شاهد كيف تتوزع الإجابات قبل أن تختار التحليل. هذه النظرة لا تختبر شيئًا، ولا تدخل في أي نتيجة ولا في الرسالة.")}</p>
        </div>
        <div className="column-look-choice">
          {pick(0, tx("Column", "العمود"), tx("Choose...", "اختر..."))}
          {first && pick(1, tx("Beside another column", "بجانب عمود آخر"), tx("None", "بدون"))}
        </div>
        {column && Kind && (
          <div className="column-look-facts">
            {besideName(column) && (
              <p>
                <Mixed>{besideName(column)}</Mixed>
              </p>
            )}
            <span className="qn-file-kind sheet-meta">
              <Kind size={14} aria-hidden="true" />
              {kind}
            </span>
            {attention && (
              <span className="qn-file-needs">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>{attention}</span>
              </span>
            )}
          </div>
        )}
        {first && error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
        {first && error === null && (
          <p className="sheet-meta" role="status">
            {shown?.notes.join(" ")}
            {shown && data.weightedBy && ` ${tx("The weights of the file are not applied.", "الأوزان الموجودة في الملف غير مطبقة هنا.")}`}
          </p>
        )}
        {shown && (
          <>
            {shown.figure && <ReportFigures figures={[shown.figure]} />}
            <ReportTable table={shown.numbers} />
            {shown.table && (
              <Disclosure title={tx("The picture as a table", "الرسم في جدول")}>
                <ReportTable table={shown.table} />
              </Disclosure>
            )}
          </>
        )}
      </section>
      <div className="data-desk-columns">
        <ColumnRows columns={data.columns} chosen={shownColumns} onLook={lookAt} />
      </div>
    </div>
  );
};
