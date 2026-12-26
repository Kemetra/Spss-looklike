import { sharedHeadings } from "../components/ReportBody";
import type { DataAnalysisResult, ReportTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { onPaper } from "./paper";
import { columnsIn } from "./resultNames";
import { readNumbers, words } from "./thesisNumbers";
import { inThesisVoice } from "./thesisVoice";
import { sayIn, termsFor, translated, withTerms, type Locale, type ThesisWords } from "./thesisWords";

/** One number of a cell: which statistic it is, and its full value. `at` tells apart two of the same statistic in one row. */
export interface OwnNumber {
  key: string;
  value: number;
  at: number;
}
/** A table of a saved result as the app writes it in a file, which a thesis may hold as it is. Its texts are ready for comparing. */
export interface OwnTable {
  id: string;
  /** As the screen says it, and in the voice of a thesis. */
  titles: string[][];
  /** The columns of the data that the result is about. */
  about: string[][];
  /** The table is about something that its title does not say. */
  vague: boolean;
  /** How many rows of headings stand above the numbers. */
  tall: 1 | 2;
  heads: string[];
  names: string[];
  cells: OwnNumber[][][];
}

export const sameText = (text: string) => words(text).join(" ");
const named = (headers: string[]) => sharedHeadings(headers).flatMap(({ text, parts }) => (parts.length > 0 ? parts.map((p) => `${text} ${p}`) : [text]));

function numbersIn(table: ReportTable): OwnNumber[][][] {
  return table.rows.map((row, r) => {
    const seen = new Map<string, number>();
    return row.map((text, c) => {
      if (c === 0) return [];
      const full = table.numbers?.[r]?.[c - 1];
      const values = full === null || full === undefined ? (readNumbers(text)?.map((n) => n.value) ?? []) : [full];
      const key = table.of?.kinds?.[r]?.[c - 1] ?? "";
      return values.map((value) => {
        const at = seen.get(key) ?? 0;
        seen.set(key, at + 1);
        return { key, value, at };
      });
    });
  });
}

function asOwn(table: ReportTable, about: string[][], locale: Locale): OwnTable {
  const title = table.term ? table.title.replace(` (${table.term})`, "") : table.title;
  return {
    id: table.of?.id ?? "",
    titles: [title, inThesisVoice(title, locale)].map(words),
    about,
    vague: !title.includes(": "),
    tall: sharedHeadings(table.headers).some((h) => h.parts.length > 0) ? 2 : 1,
    heads: named(table.headers).map(sameText),
    names: table.rows.map((r) => sameText(r[0] ?? "")),
    cells: numbersIn(table),
  };
}

const made = new WeakMap<DataAnalysisResult, { words: ThesisWords; tables: OwnTable[] }>();

/** The tables of a result in both languages, and as a printed page holds them. The order is the same for each version of one result. */
export function ownTables(result: DataAnalysisResult, thesis: ThesisWords): OwnTable[] {
  const known = made.get(result);
  if (known?.words === thesis) return known.tables;
  const tables = (["ar", "en"] as Locale[]).flatMap((locale) => {
    const shown = translated(result, sayIn(thesis, locale));
    const report = withTerms(buildReport(shown, locale), termsFor(thesis, locale));
    const names = shown.outcome ? [shown.outcome, shown.group ?? ""] : columnsIn(shown);
    // Of the others the title of the result says it, after its name.
    const about = (names.length > 0 ? names : [report.title.split(": ").slice(1).join(": ")]).map(words).filter((w) => w.length > 0);
    return report.tables.flatMap((t) => {
      const paper = onPaper(t, locale);
      return (paper === t ? [t] : [t, paper]).map((x) => asOwn(x, about, locale));
    });
  });
  made.set(result, { words: thesis, tables });
  return tables;
}
