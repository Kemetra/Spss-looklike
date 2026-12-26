import React, { useMemo } from "react";
import { listInOrder, setText } from "../look";
import type { AnalysisReport } from "../types/dataAnalysis";
import { Disclosure } from "./Disclosure";
import { LookFrame } from "./LookFrame";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";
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
  const split = (h: string) => /^(فترة .+|.+\d+%): (من|إلى)$/.exec(h) ?? /^(.+ CI\b.*), (Lower|Upper|low|high)$/.exec(h) ?? /^(العدد المطلوب|People needed|القوة الإحصائية %|Power %): (.+)$/.exec(h) ?? /^(.+) \((العدد|count|N)\)$/.exec(h) ?? /^(.+) (%)$/.exec(h);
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

const Headings: React.FC<{ headers: string[]; told: boolean[] }> = ({ headers, told }) => {
  const { dir } = useI18n();
  const groups = sharedHeadings(headers);
  const two = groups.some((g) => g.parts.length > 0);
  /** The first column under each heading. */
  const from = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + Math.max(1, g.parts.length), 0));
  return (
    <>
      <tr>
        {groups.map(({ text, parts }, i) => (
          <th key={i} scope={parts.length > 0 ? "colgroup" : "col"} colSpan={parts.length || undefined} rowSpan={two && parts.length === 0 ? 2 : undefined} className={parts.length > 0 ? "over" : told[from[i]] ? "told" : undefined}>
            <bdi dir={directionOn(dir, text)}>
              <HeadingText text={text} />
            </bdi>
          </th>
        ))}
      </tr>
      {two && (
        <tr>
          {groups.flatMap(({ parts }, i) =>
            parts.map((part, j) => (
              <th key={`${i}-${j}`} scope="col" className={told[from[i] + j] ? "told" : undefined}>
                <HeadingText text={part} />
              </th>
            )),
          )}
        </tr>
      )}
    </>
  );
};

/** Sentences, such as the items of a questionnaire, are read from the side where the row starts. The saved files do the same. */
const isTold = (rows: string[][], column: number) => column > 0 && rows.some((r) => (r[column] ?? "").split("\n").some((line) => line.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length >= 5));

export const ReportTable: React.FC<{ table: AnalysisReport["tables"][number]; id?: string }> = ({ table, id }) => {
  const told = table.headers.map((_, column) => isTold(table.rows, column));
  return (
    <div id={id} className="report-table">
      <TableTitle title={table.title} term={table.term} />
      <div className="table-scroll">
        <table className={`data-table result-table${table.headers.length > 9 ? " many" : ""}`}>
          <thead>
            <Headings headers={table.headers} told={told} />
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) =>
                  j === 0 ? (
                    <td key={j}>
                      <Mixed>{cell}</Mixed>
                    </td>
                  ) : (
                    <td key={j} className={told[j] ? "told" : "tabular"}>
                      <Mixed>{cell}</Mixed>
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && <p className="muted report-table-note">{table.note}</p>}
    </div>
  );
};

/** A sentence that only describes one column, and stands beside such sentences about others. */
const DESCRIBES = /^(The average of “[^”]*” is|The most frequent answers? to|متوسط «[^»]*» هو|أكثر إجاب(ة|تين) في)/;

/** The first sentence is the answer, unless it is only the first line of a list such as an average for each column. */
export function isAnswer([first, second]: string[]): boolean {
  if (first !== undefined && second !== undefined && DESCRIBES.test(first) && DESCRIBES.test(second)) return false;
  const frame = (text: string) => text.replace(/«[^»]*»|“[^”]*”|[-\d.\u200e]+/g, "");
  return first !== undefined && (second === undefined || frame(first) !== frame(second));
}

/** Tables and drawings for the reader who asks for more. */
const MoreOfIt: React.FC<{ more: NonNullable<AnalysisReport["more"]>; locale: "ar" | "en" }> = ({ more: { tables, figures, notes }, locale }) => {
  const ar = locale === "ar";
  return (
    <Disclosure title={ar ? "تفاصيل أكثر" : "More detail"} hint={ar ? "تظهر أيضًا في ملفي HTML وExcel" : "Also in the HTML and Excel files"}>
      <div className="da-more">
        <ReportFigures figures={figures} />
        <div className="da-tables">
          {tables.map((table) => (
            <ReportTable key={table.title} table={table} />
          ))}
        </div>
        <div className="sheet-meta da-notes">
          {notes.map((n) => (
            <p key={n}>{setText(n)}</p>
          ))}
        </div>
      </div>
    </Disclosure>
  );
};

/** What the numbers rest on, line by line. */
export const HowList: React.FC<{ report: AnalysisReport }> = ({ report }) => (
  <dl className="da-how">
    {(report.how ?? []).map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>
          <Mixed>{setText(value)}</Mixed>
        </dd>
      </div>
    ))}
  </dl>
);

export const howTitle = (locale: "ar" | "en") => (locale === "ar" ? "كيف حُسبت هذه النتيجة" : "How this was calculated");

export const HowCalculated: React.FC<{ report: AnalysisReport }> = ({ report }) =>
  report.how ? (
    <Disclosure title={howTitle(report.locale)} hint={report.from}>
      <HowList report={report} />
    </Disclosure>
  ) : null;

/** The notes under a report. The last one says where the numbers come from, and so does the fold. */
export const notesUnder = (report: AnalysisReport) => (report.how ? report.footnotes.filter((f) => !f.includes("Thesis Studio")) : report.footnotes);

/** The sentences, drawings, tables and footnotes of one result. `tableId` gives each table an address to go to. `top` stands in the place of the sentences and the drawings. */
export const ReportBody: React.FC<{ report: AnalysisReport; tableId?: (index: number) => string; top?: React.ReactNode }> = ({ report: plain, tableId, top }) => {
  const terms = useTerms(plain.locale);
  const report = useMemo(() => reportWith(plain, terms), [plain, terms]);
  return (
    <LookFrame>
      {top ?? (
        <>
          <div className={`da-summary${isAnswer(report.paragraphs) ? " has-answer" : ""}`}>
            {report.paragraphs.map((p) => (
              <p key={p}>{setText(listInOrder(p, report.locale))}</p>
            ))}
          </div>
          <ReportFigures figures={report.figures} />
        </>
      )}
      {/* Every way stays in sight, without scrolling inside the table. */}
      <div className={report.figures?.some((f) => f.type === "ways") ? "da-tables all-rows" : "da-tables"}>
        {report.tables.map((table, n) => (
          <ReportTable key={table.title} table={table} id={tableId?.(n)} />
        ))}
      </div>
      {report.more && <MoreOfIt more={report.more} locale={report.locale} />}
      <div className="sheet-meta da-notes">
        {notesUnder(report).map((f) => (
          <p key={f}>{setText(listInOrder(f, report.locale))}</p>
        ))}
      </div>
      <HowCalculated report={report} />
    </LookFrame>
  );
};
