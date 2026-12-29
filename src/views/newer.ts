import { api } from "../api/client";
import { samePlace } from "../recentTheses";
import type { DatasetSummary, Reading, VersionChanges } from "../types/dataAnalysis";
import { fileColumnNames, ownName, type SavedSession } from "./analysisChoices";
import { measuringOf, timeOf } from "./measurements";
import { ENOUGH, plainColumn as plain, sameReading, type DataEntry, type DataShelf } from "./dataShelf";

/** Data of the thesis that a file under another name could be a newer version of. */
export interface Older {
  entry: DataEntry;
  /** What differs between the two files; null when the older one cannot be read any more. */
  changes: VersionChanges | null;
  /** Its people are in the new file too, with other answers: how many of them, and the column that says so. */
  again: { people: number; by: string } | null;
  /** Its file could not be opened, and the person showed this one instead: the columns that this one does not have. */
  missing?: string[];
  /** Read by the rules of the older one, because its columns are found by them. As another file it is read anew. */
  asOlder?: boolean;
}

/** The names of the columns, each as it is and as it was called whole. Names that the app shortens today were whole when an earlier version of the app read them. */
const waysOf = (seen: DatasetSummary) => {
  const question = new Map(seen.columns.map((c) => [ownName(c), c.question]));
  return fileColumnNames(seen).map((name) => [plain(name), plain(`${question.get(name) ?? ""}${name}`)]);
};

/** The same question about a file that the person shows for one that is gone, whatever its columns are. */
export const insteadOf = (entry: DataEntry, seen: DatasetSummary): Older => {
  const here = new Set(waysOf(seen).flat());
  return { entry, changes: null, again: null, missing: entry.work.columns.filter((n) => !here.has(plain(n))) };
};

/** The data of the thesis that have the columns of a file from a place that the thesis does not know. */
export function olderOf(shelf: DataShelf, path: string, seen: DatasetSummary): DataEntry | undefined {
  const isHere = ({ work }: DataEntry) => work.source.type === "file" && samePlace(work.source.path, path);
  if (shelf.all.some(isHere)) return undefined;
  const names = waysOf(seen);
  const alike = ({ work: { columns } }: DataEntry) => {
    const had = new Set(columns.map(plain));
    return names.filter((ways) => ways.some((n) => had.has(n))).length / Math.max(names.length, had.size);
  };
  const [best] = shelf.all
    .filter((e) => e.from === null && e.work.source.type === "file" && names.length > 1 && alike(e) >= ENOUGH)
    .sort((a, b) => alike(b) - alike(a) || Number(b.id === shelf.open) - Number(a.id === shelf.open));
  return best;
}

/** How the newer file is read, so that its columns have the names that the decisions go by, and its answers the order that the results have. */
export function readingOf(older: { reading?: Reading | null }, seen: DatasetSummary): Reading | undefined {
  const { shortNames = false, labelNames = false, answerOrder, asWritten, namesApart } = older.reading ?? {};
  const reading = { header: null, decimalComma: false, ...seen.reading, shortNames, labelNames, answerOrder, asWritten, namesApart };
  return seen.reading || shortNames || labelNames || answerOrder || asWritten || namesApart ? reading : undefined;
}

/** Compares the two files. It is only help for the person's answer, so a file that cannot be read stops nothing. */
async function compareWith({ work }: DataEntry, path: string, seen: DatasetSummary): Promise<VersionChanges | null> {
  if (work.source.type !== "file") return null;
  const { sheet = null, encoding = null, reading = null } = work;
  const old = { path: work.source.path, sheet, encoding, reading };
  // The language is that of the sample, which is never compared here.
  return api.compareVersions(old, { path, sheet: seen.sheet, encoding: seen.encoding, reading: readingOf(work, seen) ?? null }, "", "en").catch(() => null);
}

/** Looks for the same people, as in a second measurement. A column that only counts the rows is no sign of them. */
async function sameAgain({ work }: DataEntry, path: string, seen: DatasetSummary): Promise<Older["again"]> {
  const first = timeOf(work, "1");
  if (!first) return null;
  const second = { path, sheet: seen.sheet, encoding: seen.encoding, reading: readingOf(work, seen) ?? null, name: "2", by: null };
  const found = await api.previewMeasurements(measuringOf([first, second])).catch(() => null);
  const by = found?.times[0].by;
  return found && by && found.matched * 2 >= Math.min(...found.times.map((t) => t.rows)) ? { people: found.matched, by } : null;
}

/** `mayRead`: whether the app may open the older file by itself. */
export async function lookForOlder(shelf: DataShelf, path: string, seen: DatasetSummary, mayRead: (work: SavedSession) => boolean): Promise<Older | null> {
  const entry = olderOf(shelf, path, seen);
  if (!entry) return null;
  if (!mayRead(entry.work)) return { entry, changes: null, again: null };
  const older = { entry, changes: await compareWith(entry, path, seen), again: null };
  return seemsNewer(older) ? older : { ...older, again: await sameAgain(entry, path, seen) };
}

/** Whether most people of the older file are here with their answers. The same people asked again answer in another way. */
export function seemsNewer({ entry, changes }: Pick<Older, "entry" | "changes">): boolean {
  if (!changes) return false;
  const { old, matched, changed, columnsRemoved } = changes;
  const cells = changed.reduce((n, c) => n + c.cells, 0);
  return matched > 0 && matched * 2 >= old.rows && cells <= 0.1 * matched * (entry.work.columns.length - columnsRemoved.length);
}

/** Where work on the older file stands once `now`, the newer one, has taken its place. */
export const movedTo = (older: SavedSession, now: SavedSession, sheets: string[]) => (work: SavedSession): SavedSession => {
  if (work.source.type !== "file" || older.source.type !== "file" || !samePlace(work.source.path, older.source.path)) return work;
  const { source, sheet, encoding, reading } = now;
  if ((work.sheet ?? null) === (older.sheet ?? null)) return { ...work, source, sheet, encoding, reading: sameReading(work.reading, older.reading) ? reading : work.reading };
  // Another table of the older file goes along if the newer one has it too.
  return work.sheet && sheets.includes(work.sheet) ? { ...work, source, encoding } : work;
};
