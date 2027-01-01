import React, { createContext, useContext, useMemo, useRef } from "react";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";
import { copiedTable, putWords } from "../copied";
import { inOnePiece, listInOrder, setText, useLook } from "../look";
import type { AnalysisReport, CellSource } from "../types/dataAnalysis";
import { CopyPart, CopyWith } from "./CopyPart";
import { Disclosure } from "./Disclosure";
import { LookFrame } from "./LookFrame";
import { useTerms } from "../views/thesisFiles";
import { reportWith } from "../views/thesisWords";
import { thesisMapText } from "../i18n/thesisMap";
import { InOrder, Mixed } from "./Mixed";
import { PressNumber } from "./NumberRoad";
import { ReportFigures } from "./ReportFigures";
import { TableScroll } from "./TableScroll";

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
      <span className="title-text"><InOrder>{text}</InOrder></span>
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
      <InOrder>{name.replace(/ (?=\S(\s|$))/g, "\u00a0")}</InOrder>
      {term && (
        <bdi className="term" dir="ltr">
          <Bracketed>{term}</Bracketed>
        </bdi>
      )}
    </>
  );
};

/** `words`: the columns that are read and not compared, so their headings start where the words start. */
const Headings: React.FC<{ headers: string[]; words: boolean[] }> = ({ headers, words }) => {
  const { dir } = useI18n();
  let column = 0;
  const groups = sharedHeadings(headers).map((g) => {
    const from = column;
    column += g.parts.length || 1;
    return { ...g, from, name: g.parts.length > 0 ? "over" : words[from] ? "words" : undefined };
  });
  const two = groups.some((g) => g.parts.length > 0);
  return (
    <>
      <tr>
        {groups.map(({ text, parts, name }, i) => (
          <th key={i} scope={parts.length > 0 ? "colgroup" : "col"} colSpan={parts.length || undefined} rowSpan={two && parts.length === 0 ? 2 : undefined} className={name}>
            <bdi dir={directionOn(dir, text)}>
              <HeadingText text={text} />
            </bdi>
          </th>
        ))}
      </tr>
      {two && (
        <tr>
          {groups.flatMap(({ parts, from }, i) =>
            parts.map((part, j) => (
              <th key={`${i}-${j}`} scope="col" className={words[from + j] ? "words" : undefined}>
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

/** A column of numbers, by the rule of the saved page: most of what stands in it is a number without a letter. */
const isNumbers = (rows: string[][], column: number) => {
  const cells = rows.map((r) => r[column] ?? "").filter(Boolean);
  return cells.filter((cell) => /\d/.test(cell) && !/\p{L}/u.test(cell)).length * 2 > cells.length;
};

/** On a page that can show where a number came from: which one it shows, and what a press on another one does. */
export const NumberAt = createContext<{ at: CellSource | null; show: (number: string, at: CellSource) => void } | null>(null);

const isAt = (a: CellSource | null, b: CellSource) => a !== null && a.item === b.item && a.table === b.table && a.row === b.row && a.column === b.column;

export const ReportTable: React.FC<{ table: AnalysisReport["tables"][number]; id?: string }> = ({ table, id }) => {
  const { locale } = useI18n();
  const road = useContext(NumberAt);
  const along = useContext(CopyWith);
  const look = useLook();
  const box = useRef<HTMLDivElement | null>(null);
  const told = table.headers.map((_, column) => isTold(table.rows, column));
  const words = table.headers.map((_, column) => column > 0 && (told[column] || !isNumbers(table.rows, column)));
  return (
    <div id={id} className="report-table" ref={box}>
      {/* What single people answered leaves the app only when the researcher ticks it. */}
      {along && !table.people && !table.onePerRow ? (
        <div className="da-table-top">
          {table.title && <TableTitle title={table.title} term={table.term} />}
          <CopyPart what="table" of={table.title.replace(/[\u200e\u200f\u2066-\u2069]/g, "").replace("\n", " ")} copy={() => putWords(copiedTable(box.current!, [...along.notes, ...along.warnings], look))} />
        </div>
      ) : (
        table.title && <TableTitle title={table.title} term={table.term} />
      )}
      <TableScroll name={table.title}>
        <table className={`data-table result-table${table.headers.length > 9 ? " many" : ""}`}>
          <thead>
            <Headings headers={table.headers} words={words} />
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      <Mixed>{cell}</Mixed>
                    </th>
                  ) : (
                    <td key={j} className={told[j] ? "told" : words[j] ? undefined : "tabular"}>
                      {road && cell && table.from?.[i]?.[j - 1] ? (
                        <PressNumber text={<Mixed>{inOnePiece(cell)}</Mixed>} label={thesisMapText[locale].results.source(cell)} pressed={isAt(road.at, table.from[i][j - 1]!)} onPress={() => road.show(cell, table.from![i][j - 1]!)} />
                      ) : (
                        <Mixed>{inOnePiece(cell)}</Mixed>
                      )}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      {table.note && <p className="muted report-table-note"><InOrder>{table.note}</InOrder></p>}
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
            <p key={n}><InOrder>{setText(n)}</InOrder></p>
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
              <p key={p}><InOrder>{setText(listInOrder(p, report.locale))}</InOrder></p>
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
          <p key={f}><InOrder>{setText(listInOrder(f, report.locale))}</InOrder></p>
        ))}
      </div>
      <HowCalculated report={report} />
    </LookFrame>
  );
};
