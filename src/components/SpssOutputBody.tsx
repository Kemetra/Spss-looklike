import React from "react";
import { useI18n } from "../i18n";
import { isolated } from "../i18n/direction";
import { spssFilesText } from "../i18n/spssFiles";
import type { SpssOutput, SpssPart } from "../types/spssFiles";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";
import { TableScroll } from "./TableScroll";

/** What an output file of SPSS holds, in its own order. The tables read from left to right, as SPSS made them. */
export const SpssOutputBody: React.FC<{ output: SpssOutput; tableId: (index: number) => string }> = ({ output, tableId }) => {
  const { locale } = useI18n();
  const t = spssFilesText[locale];
  const missing = output.parts.filter((p) => p.type === "missing").length;
  const total = output.parts.filter((p) => p.type === "table").length;

  let tables = 0;
  const show = (part: SpssPart, i: number) => {
    if (part.type === "heading") {
      return (
        <h3 key={i} className="spss-heading" dir="ltr">
          <Mixed>{part.text}</Mixed>
        </h3>
      );
    }
    if (part.type === "text") {
      const text = (
        <pre className="rs-output spss-text" dir="auto">
          {part.text}
        </pre>
      );
      return part.log ? (
        <details key={i}>
          <summary>{t.commands}</summary>
          {text}
        </details>
      ) : (
        <div key={i}>{text}</div>
      );
    }
    if (part.type === "missing") {
      return (
        <p key={i} className="callout">
          {t.missing[part.what](part.title && isolated(part.title, locale))}
        </p>
      );
    }
    return (
      <div key={i} id={tableId(tables++)} className="report-table">
        <h4 className="da-table-title" dir="ltr">
          <Mixed>{part.title}</Mixed>
        </h4>
        <TableScroll name={part.title} dir="ltr">
          <table className="data-table rs-table">
            <thead>
              <tr>
                {part.headers.map((h, j) => (
                  <th key={j} scope="col">
                    <Mixed>{h}</Mixed>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {part.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, j) => (
                    <td key={j} className={j < part.labelColumns ? undefined : "tabular"}>
                      <Mixed>{cell}</Mixed>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {part.footnotes.map((note, n) => (
          <p key={n} className="sheet-meta" dir="auto">
            {note}
          </p>
        ))}
      </div>
    );
  };

  return (
    <>
      <div className="sheet-meta">
        <p>{t.from(isolated(output.fileName, locale), output.version)}</p>
        <p>{total > 0 ? t.tables(total) : t.noTables}</p>
        <p>{t.notCommands}</p>
      </div>
      {missing > 0 && <p className="callout callout-warn">{t.notShown(missing)}</p>}
      <LookFrame>
        <div className="da-tables">{output.parts.map(show)}</div>
      </LookFrame>
    </>
  );
};
