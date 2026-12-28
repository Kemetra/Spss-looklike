import type { AnalysisReport, ReportTable } from "../types/dataAnalysis";
import { starsExplained } from "./analysisReport";
import { plainTitle } from "./presentation";
import { inThesisVoice } from "./thesisVoice";

/** What a result looks like as it is handed in: which of its parts are in the file, and the words over its tables. The numbers are never touched. */
export const PRESETS = ["publication", "review", "evidence"] as const;
export type Preset = (typeof PRESETS)[number];

export interface PublishChoice {
  preset: Preset;
  sentences: boolean;
  drawings: boolean;
  notes: boolean;
  /** Tables that stay out, by their key. */
  without: string[];
  /** Tables about single people that may go in, by their key. Without the word of the researcher they stay out. */
  allowed: string[];
  /** Columns that stay out of a table, by their place after the row's name. */
  hidden: Record<string, number[]>;
  /** The person's own words over a table. */
  titles: Record<string, string>;
  /** A note of the person under everything. */
  note: string;
  /** The answers of each person. Only for the page for a browser, and only after the person says that they may share them. */
  people: boolean;
}

export const newChoice = (preset: Preset): PublishChoice => ({ preset, sentences: true, drawings: true, notes: true, without: [], allowed: [], hidden: {}, titles: {}, note: "", people: false });

/** The same choice for another result: what the person wants in a file, without what they said about the tables and the people of the last one. */
export const choiceFor = ({ preset, sentences, drawings, notes }: PublishChoice): PublishChoice => ({ ...newChoice(preset), sentences, drawings, notes });

/** Every table that this preset offers, in order, each with a key that it keeps when others are left out or added. */
export function tablesIn(report: AnalysisReport, preset: Preset): { key: string; table: ReportTable }[] {
  const seen = new Map<string, number>();
  return (preset === "publication" ? report.tables : [...report.tables, ...(report.more?.tables ?? [])]).map((table) => {
    const id = table.of?.id ?? plainTitle(table);
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return { key: `${id}-${n}`, table };
  });
}

/** Whether a table goes into the file. */
export const isIn = (choice: PublishChoice, { key, table }: { key: string; table: ReportTable }) => (table.people ? choice.allowed.includes(key) : !choice.without.includes(key));

function shaped(t: ReportTable, title: string | undefined, hidden: number[] = []): ReportTable {
  const own = title?.trim();
  // The researcher has allowed what is here, so it is a table like the others.
  const named = { ...t, people: undefined, ...(own ? { title: own, term: undefined } : {}) };
  if (hidden.length === 0) return named;
  const keep = <T>(list: T[], names = 0) => list.filter((_, i) => i < names || !hidden.includes(i - names));
  return {
    ...named,
    headers: keep(t.headers, 1),
    rows: t.rows.map((r) => keep(r, 1)),
    ...(t.numbers ? { numbers: t.numbers.map((r) => keep(r)) } : {}),
    ...(t.marks ? { marks: t.marks.map((r) => keep(r)) } : {}),
    ...(t.of ? { of: { ...t.of, columns: keep(t.of.columns) } } : {}),
    ...(t.from ? { from: t.from.map((r) => keep(r)) } : {}),
  };
}

/** The title without the names after it, which stay as the person wrote them. */
export const beforeNames = (title: string, change: (text: string) => string) => {
  const [name, ...names] = title.split(": ");
  return [change(name), ...names].join(": ");
};

/** The report as somebody else reads it. The page talks to the researcher ("check it in your file"); a file that is handed in talks about the study, as the chapter does. No number changes. */
export function asHandedIn(report: AnalysisReport): AnalysisReport {
  const voice = (text: string) => inThesisVoice(text, report.locale);
  // A sentence that only advises the researcher leaves nothing behind.
  const said = (list: string[]) => list.map(voice).filter((t) => t.trim());
  const titled = (tables: ReportTable[]) => tables.map((t) => ({ ...t, title: beforeNames(t.title, voice) }));
  const behind = <T extends { tables: ReportTable[]; notes: string[] }>(part: T): T => ({ ...part, tables: titled(part.tables), notes: said(part.notes) });
  return {
    ...report,
    title: beforeNames(report.title, voice),
    ...(report.heading ? { heading: { ...report.heading, name: voice(report.heading.name) } } : {}),
    paragraphs: said(report.paragraphs),
    footnotes: said(report.footnotes),
    ...(report.cautions ? { cautions: said(report.cautions) } : {}),
    tables: titled(report.tables),
    ...(report.more ? { more: behind(report.more) } : {}),
    ...(report.printout ? { printout: behind(report.printout) } : {}),
  };
}

/** The report with only what was chosen. */
export function publication(report: AnalysisReport, choice: PublishChoice): AnalysisReport {
  const { more, printout, ...rest } = report;
  // They stand among the sentences, and the last note says where the numbers come from, as in the file.
  for (const only of ["cautions", "how", "from"] as const) delete rest[only];
  const tables = tablesIn(report, choice.preset).flatMap((t) => (isIn(choice, t) ? [shaped(t.table, choice.titles[t.key], choice.hidden[t.key])] : []));
  const wanted = choice.preset === "publication" ? (report.figures ?? []).filter((f) => !f.again) : [...(report.figures ?? []), ...(more?.figures ?? [])];
  const figures = choice.drawings ? wanted : [];
  const own = choice.note.split("\n").filter((l) => l.trim());
  const notes = [...(choice.notes && choice.preset !== "publication" ? (more?.notes ?? []) : []), ...(choice.notes ? report.footnotes : report.footnotes.slice(-1))];
  // What warns the reader about a result goes with it, even where its sentences or its notes are left out.
  const said = choice.sentences ? report.paragraphs : [];
  const paragraphs = [...said, ...(report.cautions ?? []).filter((c) => !said.includes(c) && !notes.includes(c))];
  const kept = printout && choice.preset === "evidence" ? { ...printout, tables: printout.tables.filter((t) => choice.people || !t.people) } : null;
  return {
    ...rest,
    paragraphs,
    tables,
    figures,
    footnotes: [...own, ...starsExplained(notes, [...tables, ...(kept?.tables ?? [])], report.locale)],
    ...(kept ? { printout: kept, more: { tables: [], figures: [], notes: [] } } : {}),
  };
}

/** The report with what a file says of its result beside the locked plan. It stands before the last note, which says where the numbers come from, and no choice about the file takes it out. */
export const withPlanLine = (report: AnalysisReport, line: string): AnalysisReport =>
  line ? { ...report, footnotes: [...report.footnotes.slice(0, -1), line, ...report.footnotes.slice(-1)] } : report;

/** The report as a file may hold it when nobody was asked about the people in it. It says what it leaves out. */
export function withoutPeople(report: AnalysisReport): AnalysisReport {
  const keep = (tables: ReportTable[]) => tables.filter((t) => !t.people);
  const out = [...report.tables, ...(report.more?.tables ?? [])].filter((t) => t.people).map(plainTitle);
  const { more, printout } = report;
  const comma = report.locale === "ar" ? "، " : ", ";
  const note = report.locale === "ar" ? `جداول ليست في هذا الملف لأنها عن أشخاص بعينهم: ${out.join(comma)}.` : `Not in this file, because it is about single people: ${out.join(comma)}.`;
  return {
    ...report,
    tables: keep(report.tables),
    ...(more ? { more: { ...more, tables: keep(more.tables) } } : {}),
    ...(printout ? { printout: { ...printout, tables: keep(printout.tables) } } : {}),
    footnotes: out.length > 0 ? [...report.footnotes.slice(0, -1), note, ...report.footnotes.slice(-1)] : report.footnotes,
  };
}
