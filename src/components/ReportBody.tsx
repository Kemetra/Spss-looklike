import React from "react";
import { keepTogether } from "../look";
import type { AnalysisReport } from "../types/dataAnalysis";
import { LookFrame } from "./LookFrame";
import { ReportFigures } from "./ReportFigures";

/** A title of two lines has the number of the table in its first one. */
const TableTitle: React.FC<{ title: string }> = ({ title }) => {
  const [text, number] = title.split("\n", 2).reverse();
  return (
    <h3 className="da-table-title">
      {number && <span className="title-number">{number}</span>}
      <span className="title-text">{text}</span>
    </h3>
  );
};

export const ReportTable: React.FC<{ table: AnalysisReport["tables"][number]; id?: string }> = ({ table, id }) => (
  <div id={id} className="report-table">
    <TableTitle title={table.title} />
    <div className="table-scroll">
      <table className="data-table result-table">
        <thead>
          <tr>
            {table.headers.map((h, i) => (
              <th key={i} scope="col">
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
                    <bdi dir={/\p{L}/u.test(cell) ? "auto" : "ltr"}>{cell}</bdi>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

/** The sentences, drawings, tables and footnotes of one result. `tableId` gives each table an address to go to. */
export const ReportBody: React.FC<{ report: AnalysisReport; tableId?: (index: number) => string }> = ({ report, tableId }) => (
  <LookFrame>
    <div className="da-summary">
      {report.paragraphs.map((p) => (
        <p key={p}>{keepTogether(p)}</p>
      ))}
    </div>
    <ReportFigures figures={report.figures} />
    {/* Every way stays in sight, without scrolling inside the table. */}
    <div className={report.figures?.some((f) => f.type === "ways") ? "da-tables all-rows" : "da-tables"}>
      {report.tables.map((table, n) => (
        <ReportTable key={table.title} table={table} id={tableId?.(n)} />
      ))}
    </div>
    <div className="sheet-meta">
      {report.footnotes.map((f) => (
        <p key={f}>{f}</p>
      ))}
    </div>
  </LookFrame>
);
