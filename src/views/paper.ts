import { sharedHeadings } from "../components/ReportBody";
import type { AnalysisReport, ReportFigure, ReportTable } from "../types/dataAnalysis";

/** The width between the margins of a page, the room at the sides of a cell, and the smallest letters that read well, as `table_shape.rs` has them. */
const PAGE = 9026;
const SIDES = 180;
const LETTERS = 8 * 20;
/** Fewer columns than this always find room, with smaller letters. */
const MANY = 8;

const room = (text: string) => [...text].reduce((sum, c) => sum + (/[\u064b-\u065f\u200e\u200f]/.test(c) ? 0 : /[.,:|'ilIj ]/.test(c) ? 0.28 : /[-()[\]ftr]/.test(c) ? 0.33 : /\p{Lu}/u.test(c) ? 0.7 : 0.54), 0);
const longestWord = (text: string) => Math.max(0, ...text.split(/\s+/).map(room));
const plain = (text: string) => text.replace(/[\u200e\u200f]/g, "").trim();

/**
 * A table as a printed page can hold it. Where many columns have long names, as the axes of a large model do, their numbers would be cut in two.
 * The columns then get the numbers 1, 2, 3 of their names, the usual form of a correlation table in a thesis, and no number of the table changes.
 */
export function onPaper<T extends Pick<ReportTable, "headers" | "rows" | "note">>(table: T, locale: "ar" | "en"): T {
  const [first, ...names] = table.headers;
  if (names.length < MANY || names.some((n) => !n.trim()) || sharedHeadings(table.headers).some((h) => h.parts.length > 0)) return table;
  const wide = (c: number) => Math.max(longestWord(names[c]) * 1.4, ...table.rows.map((r) => room(plain(r[c + 1] ?? ""))));
  const needed = Math.max(0, ...table.rows.map((r) => longestWord(r[0] ?? "") * 1.15)) + names.reduce((sum, _, c) => sum + wide(c), 0);
  if (needed * LETTERS + table.headers.length * SIDES <= PAGE) return table;

  const numbers = names.map((_, i) => String(i + 1));
  const at = (row: string[]) => names.findIndex((n) => plain(n) === plain(row[0] ?? ""));
  const headers = [first, ...numbers];
  // The rows of a square have the same names, so the number stands before each.
  if (names.every((_, i) => table.rows.some((r) => at(r) === i))) return { ...table, headers, rows: table.rows.map((r) => (at(r) < 0 ? r : [`${at(r) + 1}. ${r[0]}`, ...r.slice(1)])) };
  const key = names.map((n, i) => `${i + 1} = ${n}`).join(locale === "ar" ? "، " : ", ");
  return { ...table, headers, note: [table.note, locale === "ar" ? `الأعمدة: ${key}.` : `Columns: ${key}.`].filter(Boolean).join(" ") };
}

/** A drawing as a printed page can hold it: the items of a large model in two columns, because one long column would be made too small to read. */
export const drawnOnPaper = (figure: ReportFigure): ReportFigure => (figure.type === "measurement" ? { ...figure, onPage: true } : figure);

/** A report of our own, such as the chapter, with its tables and drawings as the page holds them. */
export const blocksOnPaper = (report: AnalysisReport, locale: "ar" | "en"): AnalysisReport => ({
  ...report,
  blocks: report.blocks?.map((b) => (b.type === "table" && b.own ? onPaper(b, locale) : b.type === "figure" ? { ...b, figure: drawnOnPaper(b.figure) } : b)),
});
