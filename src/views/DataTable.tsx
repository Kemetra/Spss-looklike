import React, { useState } from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { questionnaireText } from "../i18n/questionnaire";
import type { DatasetSummary } from "../types/dataAnalysis";
import { besideName } from "./analysisChoices";

/** The first rows of the data. With `onLook`, the name of a column is a button that opens the look at it. The names are one stop of the Tab key, and the arrow keys go from one to the next. */
export const DataTable: React.FC<{ data: DatasetSummary; rows: number; /** The columns that are being looked at. */ chosen?: string[]; onLook?: (key: string) => void }> = ({ data, rows, chosen = [], onLook }) => {
  const { locale, dir, tx } = useI18n();
  const t = dataAnalysisText[locale];
  const [stop, setStop] = useState("");
  const keys = data.columns.map((c) => c.key);
  const reached = [stop, chosen[0], keys[0]].find((k) => k && keys.includes(k));
  const walk = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const names = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(".data-head")];
    const at = names.indexOf(e.target as HTMLButtonElement);
    const [next, before] = dir === "rtl" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
    const to = e.key === next ? at + 1 : e.key === before ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? names.length - 1 : null;
    if (at < 0 || to === null) return;
    e.preventDefault();
    names[to]?.focus();
  };
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr onKeyDown={onLook && walk}>
            {data.columns.map((c) => (
              <th key={c.key} data-chosen={chosen.includes(c.key) || undefined}>
                {onLook ? (
                  <button type="button" className="data-head" aria-pressed={chosen.includes(c.key)} title={tx("Look at this column", "نظرة على هذا العمود")} tabIndex={c.key === reached ? 0 : -1} onFocus={() => setStop(c.key)} onClick={() => onLook(c.key)}>
                    <Mixed>{c.name}</Mixed>
                  </button>
                ) : (
                  <Mixed>{c.name}</Mixed>
                )}
                {besideName(c) && (
                  <div className="sheet-meta da-beside">
                    <Mixed>{besideName(c)}</Mixed>
                  </div>
                )}
                <div className="sheet-meta">
                  {c.kind === "numeric" ? t.number : t.text}
                  {c.missing > 0 && `${locale === "ar" ? "،" : ","} ${t.missingCount(c.missing)}`}
                  {c.origin && `${locale === "ar" ? "،" : ","} ${questionnaireText[locale].added}`}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.preview.slice(0, rows).map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} data-chosen={chosen.includes(data.columns[j]?.key) || undefined}>
                  <Mixed>{cell}</Mixed>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
