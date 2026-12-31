import { documentText } from "../i18n/chapter";
import type { AnalysisReport, DataAnalysisResult } from "../types/dataAnalysis";
import type { OutputItem } from "./outputs";
import { shownOf } from "./chapterTables";
import { plainTitle } from "./presentation";
import { withoutPeople } from "./publication";

/**
 * The report with the tables that a results chapter keeps in its text, and the drawings that go with them. What the chapter puts at its end is left out, and the
 * report says so. No number changes.
 */
export function onlyMain(report: AnalysisReport, item: Extract<OutputItem, { kind: "analysis" }>): AnalysisReport {
  const ofResult = (_: DataAnalysisResult) => report;
  const { first, entries } = shownOf([{ link: { itemId: item.id, findings: null, expected: null, skip: [] }, item, all: [], chosen: [] }], ofResult, () => "", true, documentText(report.locale, false));
  const main = entries.filter((e) => !e.detail);
  const tables = main.map((e) => e.table);
  // The answers of several questions may stand in one table, which says all that theirs say.
  const together = main.some((e) => e.id.endsWith("|together"));
  const { more, printout, ...rest } = withoutPeople(report);
  const out = [...report.tables, ...(more?.tables ?? []), ...(printout?.tables ?? [])].filter((t) => !t.people && !tables.includes(t) && !(together && t.of?.id === "frequencies"));
  // Many tables of one kind are named once: "Coefficients". Where one of the kind stays, or only one goes, the name is in full.
  const kind = (t: AnalysisReport["tables"][number]) => plainTitle(t).split(": ")[0];
  const once = (t: AnalysisReport["tables"][number]) => !tables.some((o) => kind(o) === kind(t)) && new Set(out.filter((o) => kind(o) === kind(t)).map(plainTitle)).size > 1;
  const names = [...new Set(out.map((t) => (once(t) ? kind(t) : plainTitle(t))).filter(Boolean))];
  const ar = report.locale === "ar";
  const note = ar ? `في هذا الملف الجداول الأساسية فقط. وليس فيه: ${names.join("، ")}.` : `This file holds the main tables only. Not in it: ${names.join(", ")}.`;
  return {
    ...rest,
    tables,
    ...(report.figures ? { figures: [...first, ...main.flatMap((e) => e.figures)].map((d) => d.figure) } : {}),
    footnotes: names.length > 0 ? [...rest.footnotes.slice(0, -1), note, ...rest.footnotes.slice(-1)] : rest.footnotes,
  };
}
