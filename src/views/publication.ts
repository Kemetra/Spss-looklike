import type { AnalysisReport, ReportTable } from "../types/dataAnalysis";

/** What a result looks like as it is handed in: which of its parts are in the file, and the words over its tables. The numbers are never touched. */
export const PRESETS = ["publication", "review", "evidence"] as const;
export type Preset = (typeof PRESETS)[number];

export interface PublishChoice {
  preset: Preset;
  sentences: boolean;
  drawings: boolean;
  notes: boolean;
  /** Tables that stay out, by `tableKey`. */
  without: string[];
  /** Columns that stay out of a table, by their place after the row's name. */
  hidden: Record<string, number[]>;
  /** The person's own words over a table. */
  titles: Record<string, string>;
  /** A note of the person under everything. */
  note: string;
  /** The answers of each person. Only for the page for a browser, and only after the person says that they may share them. */
  people: boolean;
}

export const newChoice = (preset: Preset): PublishChoice => ({ preset, sentences: true, drawings: true, notes: true, without: [], hidden: {}, titles: {}, note: "", people: false });

/** A table keeps its key when another one is left out. */
export const tableKey = (t: ReportTable, i: number) => `${t.of?.id ?? "table"}-${i}`;

/** Every table that this preset offers, in order. */
export const tablesIn = (report: AnalysisReport, preset: Preset): ReportTable[] => (preset === "publication" ? report.tables : [...report.tables, ...(report.more?.tables ?? [])]);

function shaped(t: ReportTable, title: string | undefined, hidden: number[] = []): ReportTable {
  const own = title?.trim();
  const named = own ? { ...t, title: own, term: undefined } : t;
  if (hidden.length === 0) return named;
  const keep = <T>(list: T[], names = 0) => list.filter((_, i) => i < names || !hidden.includes(i - names));
  return {
    ...named,
    headers: keep(t.headers, 1),
    rows: t.rows.map((r) => keep(r, 1)),
    ...(t.numbers ? { numbers: t.numbers.map((r) => keep(r)) } : {}),
    ...(t.marks ? { marks: t.marks.map((r) => keep(r)) } : {}),
    ...(t.of ? { of: { ...t.of, columns: keep(t.of.columns) } } : {}),
  };
}

/** The report with only what was chosen. */
export function publication(report: AnalysisReport, choice: PublishChoice): AnalysisReport {
  const { more, printout, ...rest } = report;
  // They stand among the sentences, and the last note says where the numbers come from, as in the file.
  for (const only of ["cautions", "how", "from"] as const) delete rest[only];
  const tables = tablesIn(report, choice.preset).flatMap((t, i) => {
    const key = tableKey(t, i);
    return choice.without.includes(key) ? [] : [shaped(t, choice.titles[key], choice.hidden[key])];
  });
  const figures = choice.drawings ? [...(report.figures ?? []), ...(choice.preset === "publication" ? [] : (more?.figures ?? []))] : [];
  const own = choice.note.split("\n").filter((l) => l.trim());
  // What warns the reader about a result goes with it, even where its sentences are left out.
  const paragraphs = choice.sentences ? report.paragraphs : (report.cautions ?? []);
  const kept = printout && choice.preset === "evidence" ? { ...printout, tables: printout.tables.filter((t) => choice.people || !t.onePerRow) } : null;
  return {
    ...rest,
    paragraphs,
    tables,
    figures,
    footnotes: [...own, ...(choice.notes && choice.preset !== "publication" ? (more?.notes ?? []) : []), ...(choice.notes ? report.footnotes : report.footnotes.slice(-1))],
    ...(kept ? { printout: kept, more: { tables: [], figures: [], notes: [] } } : {}),
  };
}
