import React from "react";
import type { AnalysisReport } from "../types/dataAnalysis";
import { ReportFigures } from "./ReportFigures";

/** The sentences, drawings, tables and footnotes of one result. `tableId` gives each table an address to go to. */
export const ReportBody: React.FC<{ report: AnalysisReport; tableId?: (index: number) => string }> = ({ report, tableId }) => (
  <>
    <div className="da-summary">
      {report.paragraphs.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </div>
    <ReportFigures figures={report.figures} />
    {report.tables.map((table, n) => (
      <div key={table.title} id={tableId?.(n)}>
        <h3 className="da-table-title">{table.title}</h3>
        <div className="table-scroll">
          <table className="data-table result-table">
            <thead>
              <tr>
                {table.headers.map((h, i) => (
                  <th key={i}>
                    <bdi>{h}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) =>
                    j === 0 ? (
                      <td key={j}>
                        <bdi>{cell}</bdi>
                      </td>
                    ) : (
                      <td key={j} className="tabular">
                        <bdi dir="ltr">{cell}</bdi>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    ))}
    <div className="sheet-meta">
      {report.footnotes.map((f) => (
        <p key={f}>{f}</p>
      ))}
    </div>
  </>
);
