import { documentText } from "../i18n/chapter";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import { starsExplained } from "./analysisReport";
import { figureWords } from "./figureWords";
import type { OutputItem } from "./outputs";
import { shownOf } from "./chapterTables";
import { plainTitle } from "./presentation";
import { withoutPeople } from "./publication";

type Table = AnalysisReport["tables"][number];

/**
 * The report with the tables that a results chapter keeps in its text, and the drawings that go with them. What the chapter puts at its end is left out, and the
 * report says so. No number changes.
 */
export function onlyMain(report: AnalysisReport, item: Extract<OutputItem, { kind: "analysis" }>): AnalysisReport {
  const ofResult = (_: DataAnalysisResult) => report;
  const { first, entries } = shownOf([{ link: { itemId: item.id, findings: null, expected: null, skip: [] }, item, all: [], chosen: [] }], ofResult, () => "", true, documentText(report.locale, false));
  const main = entries.filter((e) => !e.detail);
  const tables = main.map((e) => e.table);
  const { more, printout, ...rest } = withoutPeople(report);
  const out = [...report.tables, ...(more?.tables ?? []), ...(printout?.tables ?? [])].filter((t) => !t.people && !tables.includes(t));
  // Many tables of one kind are named once: "Coefficients". Where one of the kind stays, or only one goes, the name is in full.
  const kind = (t: Table) => plainTitle(t).split(": ")[0];
  const once = (t: Table) => !tables.some((o) => plainTitle(o).startsWith(kind(t))) && new Set(out.filter((o) => kind(o) === kind(t)).map(plainTitle)).size > 1;
  const names = [...new Set(out.map((t) => (once(t) ? kind(t) : plainTitle(t))).filter(Boolean))];
  const figures = [...first, ...main.flatMap((e) => e.figures)].map((d) => d.figure);
  // A drawing that only repeats another is in no chapter either, and nothing is lost with it.
  const drawn = [...new Set([...(report.figures ?? []), ...(more?.figures ?? []), ...(printout?.figures ?? [])].filter((f) => !f.again && !figures.includes(f)).map((f) => figureWords(f, report.locale).title))];
  const ar = report.locale === "ar";
  const comma = ar ? "، " : ", ";
  const note = [
    ...(names.length > 0 ? [ar ? `في هذا الملف الجداول الأساسية فقط. وليس فيه: ${names.join(comma)}.` : `This file holds the main tables only. Not in it: ${names.join(comma)}.`] : []),
    ...(drawn.length > 0 ? [ar ? `ومن الرسوم ليس فيه: ${drawn.join(comma)}.` : `Drawings not in it: ${drawn.join(comma)}.`] : []),
  ].join(" ");
  // A note that begins with the name of a table explains that table alone.
  const notes = rest.footnotes.filter((n, i) => i === rest.footnotes.length - 1 || !out.some((t) => n.startsWith(`${kind(t)}: `)) || tables.some((t) => n.startsWith(`${kind(t)}: `)));
  return {
    ...rest,
    tables,
    ...(report.figures ? { figures } : {}),
    footnotes: starsExplained(note ? [...notes.slice(0, -1), note, ...notes.slice(-1)] : notes, tables, report.locale),
  };
}

/** What a file of the main tables says of an output of SPSS or of a script, whose tables the app cannot tell apart. */
export const allHere = (report: AnalysisReport): AnalysisReport =>
  !report.blocks?.some((b) => b.type === "table") ? report : { ...report, footnotes: [...report.footnotes, report.locale === "ar" ? "جداول هذه النتيجة كلها هنا، لأن البرنامج لا يعرف أيها الأساسي." : "All the tables of this output are here, because the app cannot tell which are the main ones."] };
