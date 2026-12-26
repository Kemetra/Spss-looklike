import type { DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION, fileColumnNames, type Made, type SavedSession } from "./analysisChoices";
import { keysOf, suggestRenames, type Renames } from "./repeat";

/** What the person is asked when a newer version of their file has no column under a name that their work uses. */
export interface OtherNames {
  gone: string[];
  /** New columns, each of which can be one of the gone ones under another name. */
  free: string[];
  suggested: Renames;
  /** Axes that are calculated from fewer items until then, or not at all. */
  axes: { name: string; was: number; now: number }[];
}

const columnOf = ({ columns }: Pick<SavedSession, "columns">, key: string): string | undefined => columns[Number(/\d+/.exec(key)?.[0]) - 1];

export function otherNames(saved: SavedSession, opened: DatasetSummary): OtherNames | null {
  const names = fileColumnNames(opened);
  const preparation = saved.preparation ?? NO_PREPARATION;
  const nameOf = (key: string) => columnOf(saved, key);
  // Every key of a column begins a text: "V2", "V2:99", "C4".
  const used = [...JSON.stringify([preparation, saved.choices]).matchAll(/"([VCRTU]\d+)/g)].map((m) => nameOf(m[1]));
  const isGone = (name: string | undefined): name is string => name !== undefined && !names.includes(name);
  const gone = [...new Set(used)].filter(isGone);
  if (gone.length === 0) return null;
  const free = names.filter((n) => !saved.columns.includes(n));
  const axes = preparation.axes.flatMap(({ name, items }) => {
    const left = items.filter((i) => !isGone(nameOf(i))).length;
    return left < items.length ? [{ name, was: items.length, now: left > 1 ? left : 0 }] : [];
  });
  return { gone, free, suggested: suggestRenames(gone, free), axes };
}

/** The same work on a file in which the columns have these names. */
export const calledAs = <T extends Pick<SavedSession, "columns">>(work: T, names: Renames): T => ({ ...work, columns: work.columns.map((n) => names[n] || n) });

/** Axes of a result that stand today without one of the `matched` columns, by the old names of these. */
export function axesWithout({ work, request }: Made, today: SavedSession | null, matched: string[]): string[] {
  const then = work.preparation ?? NO_PREPARATION;
  const keys = keysOf(request, then);
  return then.axes.flatMap(({ key, name, items }) => {
    if (!keys.has(key) || !items.some((i) => matched.includes(columnOf(work, i) ?? ""))) return [];
    const now = today?.preparation?.axes.find((a) => a.key === key);
    return now && now.items.length < items.length ? [name] : [];
  });
}
