import { DATA_EXTENSIONS } from "../api/client";
import { samePlace } from "../recentTheses";
import type { ReadAs, Reading } from "../types/dataAnalysis";
import type { CombinedFrom } from "../types/measurements";
import { NO_PREPARATION, inOrder, isBlank, isObject, readSession, type DataSource, type SavedSession } from "./analysisChoices";
import { readCombinedFrom } from "./measurements";

/** One data file of the thesis, or a copy of one, with a preparation and choices of its own. It holds no rows. */
export interface DataEntry {
  id: string;
  /** What the person calls it; null for the name of the file. */
  name: string | null;
  /** The entry that it is a copy of. */
  from: string | null;
  madeAt: string;
  /** As it was when the person left it. What is changed in the open one waits in the automatic saving until then. */
  work: SavedSession;
  /** Set for a file that the app made from several measurements of the same people. */
  combined?: CombinedFrom;
}

/** The data files of one thesis. The fictional sample is for practice and never stands here. */
export interface DataShelf {
  open: string | null;
  all: DataEntry[];
}
export const NO_SHELF: DataShelf = { open: null, all: [] };

/** The computer of the network that a place names. `\\\\?\\` and `\\\\.\\` only begin other ways to write a place. */
const serverOf = (path: string) => /^[\\/]{2}([^\\/?.][^\\/]*)/.exec(path)?.[1].toLowerCase() ?? null;
/** A place on another computer of a network. Windows signs in to a computer that a path names, and a thesis from someone else could name any. The one that `thesis` was opened from is no stranger. */
export const isFar = (source: DataSource, thesis: string | null = null) => source.type === "file" && /^[\\/]{2}/.test(source.path) && (serverOf(source.path) === null || serverOf(source.path) !== serverOf(thesis ?? ""));

/** Names the data that a result or a step came from. */
export type EntryName = Pick<DataEntry, "id" | "name">;

/** Whether both give the same table. What the columns of an SPSS file are called on the page makes no other one. */
export const sameReading = (a: Reading | null | undefined, b: Reading | null | undefined) => (a?.header ?? null) === (b?.header ?? null) && (["decimalComma", "withoutEnd", "shortNames", "turned", "twoRows", "arabicLetters", "answerOrder", "asWritten", "namesApart"] as const).every((k) => (a?.[k] ?? false) === (b?.[k] ?? false));
type FilePlace = ReadAs & { source: DataSource };
/** Two sheets of one file are two tables, and so is a file that is read in another way. */
const isSameFile = (a: FilePlace, b: FilePlace) =>
  a.source.type === "file" && b.source.type === "file" && samePlace(a.source.path, b.source.path) && (a.sheet ?? null) === (b.sheet ?? null) && (a.encoding ?? null) === (b.encoding ?? null) && sameReading(a.reading, b.reading);

export const openEntry = (shelf: DataShelf) => shelf.all.find((e) => e.id === shelf.open);
export const nameOf = (entry: DataEntry) => entry.name ?? entry.work.fileName;

/** The entry of a file: the open one, else the first one and not a copy of it. */
export function entryFor(shelf: DataShelf, file: FilePlace): DataEntry | undefined {
  const all = shelf.all.filter((e) => isSameFile(e.work, file));
  return all.find((e) => e.id === shelf.open) ?? all.find((e) => e.from === null) ?? all[0];
}

/** What was opened of a file before, whichever way it was read or only on the side of `turned`: the open entry, else the one that was added last. */
export const readBefore = (shelf: DataShelf, path: string, sheet: string | null | undefined, turned?: boolean): DataEntry | undefined => {
  const all = shelf.all.filter(({ from, work }) => from === null && work.source.type === "file" && samePlace(work.source.path, path) && (!sheet || work.sheet === sheet) && (turned === undefined || (work.reading?.turned ?? false) === turned));
  return all.find((e) => e.id === shelf.open) ?? all.at(-1);
};

/** The list with `work` as the open data: in the entry `into`, or in a new one, which takes the name that it had. */
export function withOpen(shelf: DataShelf, work: SavedSession, into?: EntryName): DataShelf {
  if (work.source.type !== "file") return shelf.open === null ? shelf : { ...shelf, open: null };
  if (into && shelf.all.some((e) => e.id === into.id)) return { open: into.id, all: shelf.all.map((e) => (e.id === into.id ? { ...e, work } : e)) };
  const entry: DataEntry = { id: into?.id ?? crypto.randomUUID(), name: into?.name ?? null, from: null, madeAt: new Date().toISOString(), work };
  return { open: entry.id, all: [...shelf.all, entry] };
}

/** Puts what is open in its place in the list. An open entry of another file never takes it. */
export const parked = (shelf: DataShelf, work: SavedSession | null): DataShelf => (work?.source.type === "file" ? withOpen(shelf, work, entryFor(shelf, work)) : shelf);

/** A second working copy stands under the first one. `work`: with the same preparation, or with none. */
export function withCopy(shelf: DataShelf, of: string, name: string, work: SavedSession): { shelf: DataShelf; id: string } {
  const entry: DataEntry = { id: crypto.randomUUID(), name, from: of, madeAt: new Date().toISOString(), work };
  const at = shelf.all.findIndex((e) => e.id === of) + 1;
  return { shelf: { ...shelf, all: [...shelf.all.slice(0, at), entry, ...shelf.all.slice(at)] }, id: entry.id };
}

/** The file was found at another place, so everything that was read from the old one is there too. */
export const withPlace = (shelf: DataShelf, from: string, to: string): DataShelf => ({
  ...shelf,
  all: shelf.all.map((e) => {
    const work: SavedSession = e.work.source.type === "file" && samePlace(e.work.source.path, from) ? { ...e.work, source: { type: "file", path: to } } : e.work;
    const isSource = e.combined?.times.some((t) => samePlace(t.path, from));
    return work === e.work && !isSource ? e : { ...e, work, ...(e.combined && { combined: { ...e.combined, times: e.combined.times.map((t) => (samePlace(t.path, from) ? { ...t, path: to } : t)) } }) };
  }),
});

export const withCombined = (shelf: DataShelf, id: string, combined: CombinedFrom): DataShelf => ({ ...shelf, all: shelf.all.map((e) => (e.id === id ? { ...e, combined } : e)) });

/** Below this share of columns in common, two files are about two things. */
export const ENOUGH = 0.8;
export const plainColumn = (name: string) => name.normalize("NFC").replace(/[\s[\]]/g, "").toLowerCase();
/** Whether two files ask the same questions, by the names of their columns. */
export function sameQuestions(a: string[], b: string[]): boolean {
  const [one, two] = [a, b].map((names) => new Set(names.map(plainColumn)));
  return [...one].filter((n) => two.has(n)).length / Math.max(one.size, two.size, 1) >= ENOUGH;
}

const plainName = (name: string) => name.normalize("NFC").trim().toLowerCase();
/** "X - copy", then "X - copy (2)". A copy of a copy is called after the first one. */
export function copyName(shelf: DataShelf, entry: DataEntry, ending: string): string {
  const base = nameOf(entry)
    .replace(new RegExp(`\\.(${DATA_EXTENSIONS.join("|")})$`, "i"), "")
    .replace(/ - (نسخة|copy)( \(\d+\))?$/i, "");
  const taken = shelf.all.map((e) => plainName(nameOf(e)));
  for (let n = 1; ; n += 1) {
    const name = `${base} - ${ending}${n > 1 ? ` (${n})` : ""}`;
    if (!taken.includes(plainName(name))) return name;
  }
}

export const isPrepared = ({ preparation: p }: SavedSession) => p !== undefined && ([p.mends, p.orders, p.excluded, p.missing, p.codings, p.themes, p.axes, p.meanings].some((part) => (part?.length ?? 0) > 0) || Boolean(p.joined ?? p.design));
const samePreparation = (a: SavedSession, b: SavedSession) => JSON.stringify(a.preparation ?? NO_PREPARATION, inOrder) === JSON.stringify(b.preparation ?? NO_PREPARATION, inOrder);
/** Whether the person did more with it than look. */
const isWorkedOn = ({ name, from, work, combined }: DataEntry) => name !== null || from !== null || combined !== undefined || isPrepared(work);
/** The order of the answers is no decision of the person, and neither is that codes stay as they are written and apart. */
const isOrdinary = ({ answerOrder: _, asWritten: __, namesApart: ___, ...reading }: Reading) => sameReading(reading, null);
/** Only opened, with nothing done in it and nothing decided about how it is read. */
export const isGlance = (entry: DataEntry) => !isWorkedOn(entry) && (!entry.work.reading || isOrdinary(entry.work.reading)) && isBlank(entry.work.choices);
/** Whether `now` holds preparation that `before` does not. */
export const hasNewWork = (now: DataShelf, before: DataShelf) =>
  now !== before && now.all.some((e) => {
    const old = before.all.find((b) => b.id === e.id);
    return old ? old.work !== e.work && !samePreparation(old.work, e.work) : isWorkedOn(e);
  });

/** The list in a file or in the automatic saving. Work from before there was a list stands in a list of one. */
export function readShelf(raw: unknown, work: SavedSession | null): DataShelf {
  const all = (isObject(raw) && Array.isArray(raw.all) ? raw.all : []).flatMap((e): DataEntry[] => {
    const kept = isObject(e) && readSession(e.work);
    if (!kept || typeof e.id !== "string" || typeof e.madeAt !== "string") return [];
    const combined = readCombinedFrom(e.combined);
    return [{ id: e.id, name: typeof e.name === "string" ? e.name : null, from: typeof e.from === "string" ? e.from : null, madeAt: e.madeAt, work: kept, ...(combined && { combined }) }];
  });
  if (all.length === 0) return work ? withOpen(NO_SHELF, work) : NO_SHELF;
  const open = isObject(raw) && all.some((e) => e.id === raw.open) ? (raw.open as string) : null;
  return { open, all };
}
