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

/** Whether a page holds a table with these headings, without a word or a number cut in two. */
function fits(headers: string[], rows: string[][]): boolean {
  const needed = headers.reduce((sum, h, c) => sum + Math.max(longestWord(h) * (c > 0 ? 1.4 : 1.15), ...rows.map((r) => (c > 0 ? room(plain(r[c] ?? "")) : longestWord(r[0] ?? "") * 1.15))), 0);
  return needed * LETTERS + headers.length * SIDES <= PAGE;
}

/** The table on its side: each column becomes a row. None where the rows have no names of their own to stand over the columns. */
function turned<T extends Paper>(table: T): T | null {
  const [corner, ...names] = table.headers;
  const own = table.rows.map((r) => r[0] ?? "");
  if (corner.trim() || own.some((n) => !n.trim()) || new Set(own.map(plain)).size < own.length || own.length >= names.length) return null;
  const over = <V>(cells: V[][] | undefined) => cells && { cells: names.map((_, c) => cells.map((r) => r[c])) };
  const [numbers, marks, from, kinds] = [over(table.numbers), over(table.marks), over(table.from), over(table.of?.kinds)];
  return {
    ...table,
    headers: [corner, ...own],
    rows: names.map((n, c) => [n, ...table.rows.map((r) => r[c + 1] ?? "")]),
    ...(numbers && { numbers: numbers.cells }),
    ...(marks && { marks: marks.cells }),
    ...(from && { from: from.cells }),
    ...(table.of && { of: { ...table.of, columns: table.of.rows, rows: table.of.columns, ...(kinds && { kinds: kinds.cells }) } }),
  };
}

type Paper = Pick<ReportTable, "headers" | "rows" | "note"> & Partial<Pick<ReportTable, "numbers" | "marks" | "of" | "from">>;

/**
 * A table as a printed page can hold it. Where many columns have long names, as the axes of a large model do, their numbers would be cut in two.
 * The columns then get the numbers 1, 2, 3 of their names, the usual form of a correlation table in a thesis. A few numbers about more questions than that are
 * turned, so that each question is a row. What is still too wide goes on in further parts, which `table_shape.rs` makes. No number of the table changes.
 */
export function onPaper<T extends Paper>(table: T, locale: "ar" | "en"): T {
  const [first, ...names] = table.headers;
  if (names.length < MANY || names.some((n) => !n.trim()) || sharedHeadings(table.headers).some((h) => h.parts.length > 0) || fits(table.headers, table.rows)) return table;

  // "Trust: Pearson Correlation" is a row of "Trust". The longest name that fits is meant.
  const about = (row: string[], name: string) => plain(row[0] ?? "") === plain(name) || plain(row[0] ?? "").startsWith(`${plain(name)}: `);
  const at = (row: string[]) => names.reduce((best, n, i) => (about(row, n) && (best < 0 || plain(n).length > plain(names[best]).length) ? i : best), -1);
  const headers = [first, ...names.map((_, i) => String(i + 1))];
  const places = table.rows.map(at);
  // The rows of a square have the same names, so the number stands before each.
  if (names.every((_, i) => places.includes(i))) return { ...table, headers, rows: table.rows.map((r, n) => (places[n] < 0 ? r : [`${places[n] + 1}. ${r[0]}`, ...r.slice(1)])) };
  if (!fits(headers, table.rows)) {
    // In parts, a reader would look for the names of the numbers on another page.
    const side = turned(table);
    return side && fits(side.headers, side.rows) ? side : table;
  }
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
