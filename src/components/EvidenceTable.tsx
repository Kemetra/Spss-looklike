import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Mixed } from "./Mixed";
import type { ParsedCell, ParsedTable } from "../types/domain";
import { useI18n } from "../i18n";

export function formatCellDisplay(cell: ParsedCell, fullPrecision: boolean): string {
  if (cell.isNa) return "NA";
  if (cell.numeric !== null && cell.numeric !== undefined && !fullPrecision) {
    // Only round display representation for floats with long decimals; never alter stored value or integers.
    if (!Number.isInteger(cell.numeric) && Math.abs(cell.numeric) < 1e6 && Math.abs(cell.numeric) > 1e-4) {
      return cell.numeric.toFixed(4);
    }
  }
  return cell.raw;
}

export const EvidenceTable: React.FC<{
  table: ParsedTable;
  defaultFullPrecision?: boolean;
  onInspectSource?: () => void;
}> = ({ table, defaultFullPrecision = false, onInspectSource }) => {
  const { t, tx, tb } = useI18n();
  const [fullPrecision, setFullPrecision] = useState(defaultFullPrecision);
  const [filterQuery, setFilterQuery] = useState("");

  const q = filterQuery.trim().toLowerCase();
  const visibleRows = q
    ? table.rows.filter((row) =>
        row.some((c) => (c.isNa ? "na" : c.raw.toLowerCase()).includes(q)),
      )
    : table.rows;

  return (
    <div className="stack">
      <div className="row-wrap row-between">
        <div className="row-wrap sheet-meta">
          <span className="tabular">
            {q
              ? tx(`${visibleRows.length} / ${table.rows.length} rows`, `${visibleRows.length} من ${table.rows.length} صفوف`)
              : tx(`${table.totalRows} rows`, `عدد الصفوف: ${table.totalRows}`)}
          </span>
          {table.sampleNSummary && (
            <span>
              {tx("Sample N:", "حجم العيّنة:")} <strong className="tabular">{table.sampleNSummary}</strong>
            </span>
          )}
          {table.estimatorSummary && (
            <span>
              {tx("Estimator:", "طريقة التقدير:")} <Mixed>{table.estimatorSummary}</Mixed>
            </span>
          )}
        </div>
        <div className="row-wrap">
          <input
            type="search"
            className="input"
            style={{ width: 180, minHeight: 36 }}
            aria-label={t.results.filterRows}
            placeholder={t.results.filterRows}
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setFullPrecision((p) => !p)}
            aria-pressed={fullPrecision}
          >
            {fullPrecision ? t.results.precisionFull : t.results.precisionRounded}
          </button>
          {onInspectSource && (
            <button type="button" className="btn btn-sm" onClick={onInspectSource}>
              {t.research.traceLineage}
            </button>
          )}
        </div>
      </div>

      {table.warnings.length > 0 && (
        <div className="callout callout-warn" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <div className="stack" style={{ gap: 2 }}>
            {table.warnings.map((w, i) => (
              <div key={i}>{tb(w)}</div>
            ))}
          </div>
        </div>
      )}

      {!fullPrecision && (
        <div className="sheet-meta">
          {tx("Rounded to 4 decimals for reading; the stored file is unchanged.", "الأرقام مقرّبة لأربع خانات للقراءة، والملف الأصلي لم يتغير.")}{" "}
          <span className="na-chip">NA</span> {tx("means missing, never zero.", "تعني قيمة غير موجودة، وليست صفرًا.")}
        </div>
      )}

      <div className="table-scroll raw-table" role="region" aria-label={tx(`Evidence table ${table.relativePath}`, "جدول النتائج")} tabIndex={0}>
        <table className="data-table">
          <thead>
            <tr>
              {table.headers.map((h, i) => (
                <th key={`${h}-${i}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => {
                  const isNumericCol = cell.numeric !== null && cell.numeric !== undefined;
                  return (
                    <td
                      key={cIdx}
                      className={isNumericCol ? "num" : undefined}
                      title={cell.raw !== formatCellDisplay(cell, fullPrecision) ? tx(`Stored raw: ${cell.raw}`, `القيمة المحفوظة: ${cell.raw}`) : undefined}
                    >
                      {cell.isNa ? (
                        <span className="na-chip">NA</span>
                      ) : (
                        <span className="ltr-isolate">{formatCellDisplay(cell, fullPrecision)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={table.headers.length} className="sheet-meta" style={{ textAlign: "center", padding: 14 }}>
                  {tx(`No rows match “${filterQuery}”.`, `لا يوجد صف يحتوي على «${filterQuery}».`)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {table.truncated && (
        <div className="sheet-meta">
          {tx(
            `Showing first ${table.rows.length} of ${table.totalRows} rows. The original file is complete.`,
            `نعرض أول ${table.rows.length} من ${table.totalRows} صف. الملف الأصلي كامل.`,
          )}
        </div>
      )}
    </div>
  );
};
