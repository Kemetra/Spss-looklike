import React, { useState } from "react";
import { AlertTriangle } from "lucide-react";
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
  const { t } = useI18n();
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
      <div className="row-wrap" style={{ justifyContent: "space-between" }}>
        <div className="row-wrap" style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
          <span className="mono">{table.relativePath}</span>
          <span>·</span>
          <span className="tabular">
            {q ? `${visibleRows.length} / ${table.rows.length} rows` : `${table.totalRows} rows`}
          </span>
          {table.estimatorSummary && (
            <>
              <span>·</span>
              <span>
                Estimator: <strong>{table.estimatorSummary}</strong>
              </span>
            </>
          )}
          {table.sampleNSummary && (
            <>
              <span>·</span>
              <span>
                Sample N: <strong className="tabular">{table.sampleNSummary}</strong>
              </span>
            </>
          )}
        </div>
        <div className="row-wrap">
          <input
            type="search"
            className="input"
            style={{ width: 170, paddingBlock: 4, fontSize: "var(--text-xs)" }}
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
              Trace Lineage
            </button>
          )}
        </div>
      </div>

      {table.warnings.length > 0 && (
        <div className="callout callout-warn" role="alert">
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div className="stack" style={{ gap: 2 }}>
            {table.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        </div>
      )}

      {!fullPrecision && (
        <div className="sheet-meta">
          Display rounding active (4 decimals) for readability; stored source precision and SHA256 (
          <span className="mono">{table.sha256.slice(0, 12)}</span>) remain untouched. Missing values appear as{" "}
          <span className="na-chip">NA</span> (never zero).
        </div>
      )}

      <div className="table-scroll" role="region" aria-label={`Evidence table ${table.relativePath}`} tabIndex={0}>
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
                      title={cell.raw !== formatCellDisplay(cell, fullPrecision) ? `Stored raw: ${cell.raw}` : undefined}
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
                  No rows match &ldquo;{filterQuery}&rdquo;.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {table.truncated && (
        <div className="sheet-meta">
          Showing first {table.rows.length} of {table.totalRows} rows (bounded preview). Original CSV on disk is complete.
        </div>
      )}
    </div>
  );
};
