import React, { useMemo } from "react";
import { setText } from "../look";
import type { AnalysisReport } from "../types/dataAnalysis";
import { LookFrame } from "./LookFrame";
import { useTerms } from "../views/thesisFiles";
import { reportWith } from "../views/thesisWords";
import { ReportFigures } from "./ReportFigures";

/** Brackets that are not seen, because the words have a line of their own, but are read aloud and copied. */
const Bracketed: React.FC<{ children: string }> = ({ children }) => (
  <>
    <span className="bracket">(</span>
    {children}
    <span className="bracket">)</span>
  </>
);

/** A title of two lines has the number of the table in its first one. */
const TableTitle: React.FC<{ title: string; term?: string }> = ({ title, term }) => {
  const [text, number] = title.replace(` (${term})`, "").split("\n", 2).reverse();
  return (
    <h3 className="da-table-title">
      {number && <span className="title-number">{number}</span>}
      <span className="title-text">{text}</span>
      {term && (
        <span className="title-term" dir="ltr">
          <Bracketed>{term}</Bracketed>
        </span>
      )}
    </h3>
  );
};

/** Headings that say the same thing twice, such as the two ends of an interval, share one heading above both. */
export function sharedHeadings(headers: string[]): { text: string; parts: string[] }[] {
  const split = (h: string) => /^(.+\d+%): (من|إلى)$/.exec(h) ?? /^(.+ CI), (Lower|Upper|low|high)$/.exec(h) ?? /^(.+) \((العدد|count|N)\)$/.exec(h) ?? /^(.+) (%)$/.exec(h);
  const levene = /^(.+) \((Levene|ليفين)\)$/;
  const groups: { text: string; parts: string[]; from: string[] }[] = [];
  for (const h of headers) {
    const [, first, test] = levene.exec(h) ?? [];
    const [, base = h, part = ""] = test ? [h, test === "Levene" ? "Levene's test" : "اختبار ليفين", first] : (split(h) ?? []);
    const last = groups.at(-1);
    // A heading comes once in a group, so two columns of the same name stay apart.
    if (last && part && last.text === base && last.parts[0] && !last.parts.includes(part)) {
      last.parts.push(part);
      last.from.push(h);
    } else groups.push({ text: base, parts: [part], from: [h] });
  }
  return groups.map((g) => (g.from.length > 1 ? { text: g.text, parts: g.parts } : { text: g.from[0], parts: [] }));
}

/** The English term of an Arabic heading has a line of its own, and a letter or a number stays with the word before it. */
const HeadingText: React.FC<{ text: string }> = ({ text }) => {
  const [, name, term] = /^(.*\p{Script=Arabic}.*) \(([^()\p{Script=Arabic}]+)\)$/u.exec(text) ?? [null, text, null];
  return (
    <>
      {name.replace(/ (?=\S(\s|$))/g, "\u00a0")}
      {term && (
        <bdi className="term" dir="ltr">
          <Bracketed>{term}</Bracketed>
        </bdi>
      )}
    </>
  );
};

const Headings: React.FC<{ headers: string[] }> = ({ headers }) => {
  const groups = sharedHeadings(headers);
  const two = groups.some((g) => g.parts.length > 0);
  return (
    <>
      <tr>
        {groups.map(({ text, parts }, i) => (
          <th key={i} scope={parts.length > 0 ? "colgroup" : "col"} colSpan={parts.length || undefined} rowSpan={two && parts.length === 0 ? 2 : undefined} className={parts.length > 0 ? "over" : undefined}>
            <bdi>
              <HeadingText text={text} />
            </bdi>
          </th>
        ))}
      </tr>
      {two && (
        <tr>
          {groups.flatMap(({ parts }, i) =>
            parts.map((part, j) => (
              <th key={`${i}-${j}`} scope="col">
                <HeadingText text={part} />
              </th>
            )),
          )}
        </tr>
      )}
    </>
  );
};

export const ReportTable: React.FC<{ table: AnalysisReport["tables"][number]; id?: string }> = ({ table, id }) => (
  <div id={id} className="report-table">
    <TableTitle title={table.title} term={table.term} />
    <div className="table-scroll">
      <table className={`data-table result-table${table.headers.length > 9 ? " many" : ""}`}>
        <thead>
          <Headings headers={table.headers} />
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

/** The first sentence is the answer, unless it is only the first line of a list such as an average for each column. */
export function isAnswer([first, second]: string[]): boolean {
  const frame = (text: string) => text.replace(/«[^»]*»|“[^”]*”|[-\d.\u200e]+/g, "");
  return second !== undefined && frame(first) !== frame(second);
}

/** The sentences, drawings, tables and footnotes of one result. `tableId` gives each table an address to go to. */
export const ReportBody: React.FC<{ report: AnalysisReport; tableId?: (index: number) => string }> = ({ report: plain, tableId }) => {
  const terms = useTerms(plain.locale);
  const report = useMemo(() => reportWith(plain, terms), [plain, terms]);
  return (
    <LookFrame>
      <div className={`da-summary${isAnswer(report.paragraphs) ? " has-answer" : ""}`}>
        {report.paragraphs.map((p) => (
          <p key={p}>{setText(p)}</p>
        ))}
      </div>
      <ReportFigures figures={report.figures} />
      {/* Every way stays in sight, without scrolling inside the table. */}
      <div className={report.figures?.some((f) => f.type === "ways") ? "da-tables all-rows" : "da-tables"}>
        {report.tables.map((table, n) => (
          <ReportTable key={table.title} table={table} id={tableId?.(n)} />
        ))}
      </div>
      <div className="sheet-meta da-notes">
        {report.footnotes.map((f, i) => (
          // The last one says where the numbers come from.
          <p key={f} className={i > 0 && i === report.footnotes.length - 1 && f.includes("Thesis Studio") ? "da-source" : undefined}>
            {setText(f)}
          </p>
        ))}
      </div>
    </LookFrame>
  );
};
