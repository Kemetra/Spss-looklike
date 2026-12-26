import type { VersionChanges } from "../types/dataAnalysis";
import type { SavedSession } from "./analysisChoices";
import type { AnalysisItem, OutputItem } from "./outputs";
import { columnsOf, isStep, placeOf } from "./repeat";

/** Why a saved result may no longer hold on the new file. */
export type Reason = "people" | "order" | "columns";
export interface Touched {
  item: AnalysisItem;
  reasons: Reason[];
  /** The changed columns that it uses, by their names in the old file. */
  columns: string[];
}

/** The files behind the saved results, newest first. */
export function filesBehind(items: OutputItem[]): SavedSession[] {
  const works = items.filter(isStep).sort((a, b) => b.addedAt.localeCompare(a.addedAt)).map((i) => i.made.work);
  return works.filter((w, i) => w.source.type === "file" && works.findIndex((x) => placeOf(x) === placeOf(w)) === i);
}

/** Sorts the saved results by what the changes mean for them. */
export function touchedBy(items: OutputItem[], changes: VersionChanges): { touched: Touched[]; same: AnalysisItem[]; others: AnalysisItem[] } {
  // A column with a new name and the same contents changes no result.
  const moved = new Set([...changes.changed.map((c) => c.name), ...changes.columnsRemoved]);
  const touched: Touched[] = [];
  const same: AnalysisItem[] = [];
  const others: AnalysisItem[] = [];
  for (const item of items) {
    if (item.kind !== "analysis") continue;
    // Only a result made from exactly these contents can be told about.
    if (!isStep(item) || item.result.fileSha256 !== changes.old.sha256 || item.result.sheet !== changes.old.sheet) {
      others.push(item);
      continue;
    }
    const columns = columnsOf(item.made).filter((c) => moved.has(c.trim()));
    const { work, request, leaveOut } = item.made;
    // Rows left out by number, in the preparation or for this one result, and rows that are themselves the periods.
    const byPlace = (work.preparation?.excluded?.some((e) => e.type === "rows") ?? false) || ((leaveOut?.length ?? 0) > 0 && !request.only) || (request.analysis === "trend_change" && !request.group);
    const reasons: Reason[] = [
      ...(changes.rowsAddedTotal + changes.rowsRemovedTotal > 0 ? ["people" as const] : []),
      ...(changes.reordered && byPlace ? ["order" as const] : []),
      ...(columns.length > 0 ? ["columns" as const] : []),
    ];
    if (reasons.length > 0) touched.push({ item, reasons, columns });
    else same.push(item);
  }
  return { touched, same, others };
}
