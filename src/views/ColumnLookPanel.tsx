import React, { useEffect, useId, useState } from "react";
import { api } from "../api/client";
import { ColumnOptions } from "../components/ColumnOptions";
import { ColumnRows } from "../components/ColumnRows";
import { Disclosure } from "../components/Disclosure";
import { ReportTable } from "../components/ReportBody";
import { ReportFigures } from "../components/ReportFigures";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import type { ColumnsLook } from "../types/columnLook";
import type { DatasetSummary } from "../types/dataAnalysis";
import { shownLook } from "./columnLook";
import { useTerms } from "./thesisFiles";

/** One look at a column, or at two side by side, before an analysis. It is only on the screen: no result, no chapter and no file gets it. */
export const ColumnLookPanel: React.FC<{ data: DatasetSummary }> = ({ data }) => {
  const { locale, tx } = useI18n();
  const say = useTerms(locale);
  const id = useId();
  const [chosen, setChosen] = useState<[string, string]>(["", ""]);
  const [found, setFound] = useState<ColumnsLook | null>(null);
  const [error, setError] = useState<unknown>(null);
  const known = (key: string) => (data.columns.some((c) => c.key === key) ? key : "");
  const first = known(chosen[0]);
  const second = first && known(chosen[1]) !== first ? known(chosen[1]) : "";

  useEffect(() => {
    if (!first) return;
    let current = true;
    setError(null);
    api.lookAtColumns(data.token, second ? [first, second] : [first]).then(
      (look) => current && setFound(look),
      (e) => current && setError(e),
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
      <select id={`${id}${place}`} className="select" value={place === 0 ? first : second} onChange={(e) => setChosen(place === 0 ? [e.target.value, chosen[1]] : [chosen[0], e.target.value])}>
        <option value="">{empty}</option>
        <ColumnOptions columns={place === 0 ? data.columns : data.columns.filter((c) => c.key !== first)} />
      </select>
    </div>
  );

  return (
    <section className="sheet stack" aria-label={tx("Look at a column", "نظرة على عمود")}>
      <div>
        <h2 className="sheet-title">{tx("Look at a column", "نظرة على عمود")}</h2>
        <p className="sheet-meta">{tx("See how the answers are spread before you choose an analysis. This look tests nothing, and it does not enter any result or the thesis.", "شاهد كيف تتوزع الإجابات قبل أن تختار التحليل. هذه النظرة لا تختبر شيئًا، ولا تدخل في أي نتيجة ولا في الرسالة.")}</p>
      </div>
      <ColumnRows columns={data.columns} chosen={[first, second].filter(Boolean)} onLook={(key) => setChosen([key, ""])} />
      <div className="row-wrap">
        {pick(0, tx("Column", "العمود"), tx("Choose...", "اختر..."))}
        {first && pick(1, tx("Beside another column", "بجانب عمود آخر"), tx("None", "بدون"))}
      </div>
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
  );
};
