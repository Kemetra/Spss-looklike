import type { Axis, DataColumn, DatasetSummary, Preparation, Reading } from "../types/dataAnalysis";
import type { Combined, CombinedFrom, Combining, Place, Time } from "../types/measurements";
import { NO_PREPARATION, fileColumns, isObject, isTotal, moverBy, preparationBy, sameContents, type SavedSession } from "./analysisChoices";
import type { FilesNow } from "./filesNow";
import { COMPARED } from "./moreChoices";
import { withChanceOf } from "./studyDesign";

/** Several measurements of the same people while they are being put together. */
export interface Measuring {
  how: Combining;
  /** The entry of the thesis that was made from them before, and is made again. */
  into: { id: string; path: string; sha256: string } | null;
}

export const MOST_TIMES = 6;

/** Where a table that the app knows stands, as one measurement. */
export const timeOf = ({ source, sheet, encoding, reading }: Pick<SavedSession, "source" | "sheet" | "encoding"> & { reading?: Reading | null }, name: string): Time | null =>
  source.type === "file" ? { path: source.path, sheet: sheet ?? null, encoding: encoding ?? null, reading: reading ?? null, name, by: null } : null;

export const measuringOf = (times: Time[]): Combining => ({ times, keepApart: false, repeated: "out", once: {}, same: [] });

/** Another measurement comes, or one goes, so what was said about their people and columns is asked again. */
export const withTimes = (how: Combining, times: Time[]): Combining => ({ ...how, times, same: [] });

/** Another column says who is who, so the spellings that were one person may be nobody now. */
export const withBy = (how: Combining, t: number, by: string | null): Combining => ({ ...how, same: [], times: how.times.map((time, i) => (i === t ? { ...time, by } : time)) });

/** A name for the next measurement that none of the others has. */
export function nextName(times: Pick<Time, "name">[], names: string[], more: (n: number) => string): string {
  const free = names.find((n) => !times.some((t) => t.name.trim() === n));
  if (free && times.length < names.length) return free;
  for (let n = times.length + 1; ; n += 1) if (!times.some((t) => t.name.trim() === more(n))) return more(n);
}

/** Beside the first file, called after it and the measurements. */
export function placeFor({ times }: Combining, extension: string): string {
  const { path } = times[0];
  const folder = path.replace(/[^\\/]+$/, "");
  const base = path.slice(folder.length).replace(/\.[^.]+$/, "");
  const ending = times.map((t) => t.name.trim().replace(/[\\/:*?"<>|]/g, "")).join(" - ");
  return `${folder}${base} (${ending}).${extension}`;
}

/** What is kept in the thesis. */
export const keptOf = ({ times, keepApart, repeated, once }: Combining, { times: facts }: Combined, sha256: string): CombinedFrom => ({
  // What the app proposed and the person confirmed is their decision from now on.
  times: times.map((t, i) => ({ ...t, sheet: facts[i].sheet, by: facts[i].by })),
  keepApart, repeated, once, sha256,
  read: facts.map(({ sha256, contents }) => ({ sha256, contents })),
});

const text = (v: unknown): v is string => typeof v === "string";
const maybe = (v: unknown) => (text(v) ? v : null);
/** From a file that could be damaged. Without all of it the file is one like the others. */
export function readCombinedFrom(raw: unknown): CombinedFrom | undefined {
  if (!isObject(raw) || !Array.isArray(raw.times) || !Array.isArray(raw.read) || !text(raw.sha256)) return undefined;
  const times = raw.times.flatMap((t): Time[] => {
    if (!isObject(t) || !text(t.path) || !text(t.name)) return [];
    const { path, name, sheet, encoding, reading, by } = t;
    return [{ path, name, sheet: maybe(sheet), encoding: maybe(encoding), reading: isObject(reading) ? (reading as unknown as Reading) : null, by: maybe(by) }];
  });
  const read = raw.read.flatMap((r) => (isObject(r) && text(r.sha256) && text(r.contents) ? [{ sha256: r.sha256, contents: r.contents }] : []));
  if (times.length < 2 || times.length !== raw.times.length || read.length !== times.length) return undefined;
  const once = Object.fromEntries(Object.entries(isObject(raw.once) ? raw.once : {}).filter((e): e is [string, boolean] => typeof e[1] === "boolean"));
  return { times, read, once, sha256: raw.sha256, keepApart: raw.keepApart === true, repeated: raw.repeated === "first" || raw.repeated === "last" ? raw.repeated : "out" };
}

/** The measurements whose files have other answers now than when they were put together. */
export const changedSources = ({ times, read }: CombinedFrom, files: FilesNow) =>
  times.flatMap(({ path, sheet, encoding, reading }, i) => {
    const now = files({ source: { type: "file", path }, sheet, encoding, reading });
    return now && !sameContents(read[i], now) ? [path.split(/[\\/]/).pop() ?? path] : [];
  });

/** One answer about the rows, and the groups that chance formed under the names that each measurement has for them. */
function designOfAll(sides: Preparation[]): Preparation["design"] {
  const chances = sides.flatMap((p) => p.design?.chance ?? []);
  return withChanceOf(sides[0].design, sides[0].design && chances.length > 0 ? { ...sides[0].design, chance: { ...chances[0], groups: chances[0].groups && [...new Set(chances.flatMap((c) => c.groups ?? []))] } } : undefined);
}

/** What was decided about the answers of one measurement, for all of them: the same questions were asked each time. `at`: the measurement that `work` is about. */
export function carry(work: SavedSession, at: number, places: Place[], names: string[], data: DatasetSummary): Preparation {
  const columns = fileColumns(data);
  // Two people in one row are another table than this one.
  const before: Preparation = { ...(work.preparation ?? NO_PREPARATION), joined: null };
  const sides = names.map((_, t) => {
    // The new file has its columns in this order, whatever they are called in it.
    const mover = moverBy(work.columns, (name) => columns[places.findIndex((p) => p.from[at] === name && (p.time === null || p.time === t))]?.key);
    return preparationBy(before, mover, data);
  });
  const all = <T,>(part: (p: Preparation) => T[]): T[] => [...new Map(sides.flatMap(part).map((x) => [JSON.stringify(x), x])).values()];

  const axes: Axis[] = [];
  const keys = sides.map(() => new Map<string, string>());
  // A total stands on axes, so they come first.
  for (const { key } of [...before.axes].sort((a, b) => Number(isTotal(a)) - Number(isTotal(b)))) {
    const mine = sides.map((p, t) => {
      const axis = p.axes.find((a) => a.key === key);
      if (!axis || !isTotal(axis)) return axis;
      const items = axis.items.flatMap((k) => keys[t].get(k) ?? []);
      // Without one of its axes it would be a total of something else.
      return items.length === axis.items.length ? { ...axis, items, reversed: axis.reversed.flatMap((k) => keys[t].get(k) ?? []) } : undefined;
    });
    // All of its columns can stand in the file once.
    const several = new Set(mine.flatMap((a) => (a ? [JSON.stringify(a.items)] : []))).size > 1;
    mine.forEach((axis, t) => {
      if (!axis) return;
      const there = axes.find((a) => JSON.stringify(a.items) === JSON.stringify(axis.items) && JSON.stringify(a.reversed) === JSON.stringify(axis.reversed) && a.name === axis.name);
      const own = there?.key ?? `S${axes.length + 1}`;
      keys[t].set(key, own);
      if (!there) axes.push({ ...axis, key: own, name: several ? `${axis.name} (${names[t].trim()})` : axis.name });
    });
  }
  return {
    ...before,
    // Each person now has one row with all the times in it. What else was said of the rows holds where every file has its column.
    design: before.design?.rows !== "times" && new Set(sides.map((p) => JSON.stringify(withChanceOf(p.design, undefined)))).size === 1 ? designOfAll(sides) : undefined,
    ...(before.mends && { mends: all((p) => p.mends ?? []) }),
    ...(before.orders && { orders: all((p) => p.orders ?? []) }),
    ...(sides.some((p) => p.meanings) && { meanings: all((p) => p.meanings ?? []) }),
    // A measurement without the column has nobody to leave out by it.
    excluded: all((p) => (p.excluded ?? []).filter((e) => e.type === "rows" || e.column)),
    missing: all((p) => p.missing),
    codings: all((p) => p.codings),
    themes: all((p) => p.themes ?? []),
    axes,
  };
}

/** The first score that every measurement has, else the first question: what a comparison begins with. */
export function firstPair(data: DatasetSummary, places: Place[], names: string[]): string[] {
  const columns = fileColumns(data);
  const ending = (t: number) => ` (${names[t].trim()})`;
  const scores = data.columns.filter((c) => c.origin?.type === "score");
  for (const { name } of scores.filter((c) => c.name.endsWith(ending(0)))) {
    const base = name.slice(0, -ending(0).length);
    const all = names.map((_, t) => scores.find((c) => c.name === base + ending(t))?.key);
    if (all.every((k) => k !== undefined)) return all as string[];
  }
  if (scores.length > 0) return [];
  for (const place of places.filter((p) => p.time === 0 && p.from.every(Boolean))) {
    const all = names.map((_, t) => columns[places.findIndex((p) => p.time === t && p.from[0] === place.from[0])]);
    if (all.every((c) => c?.kind === "numeric")) return all.map((c) => c.key);
  }
  return [];
}

/** What a comparison of those who left with those who stayed begins with. */
export interface Left {
  /** Whoever has none of these left. */
  empty: string[];
  /** What was known before anybody left. */
  known: string[];
}

/** More questions than this are for the person to choose from: each one makes the correction of the others stricter. */
const MOST_KNOWN = 10;
const MOST_EMPTY = 60;

/** Those who are not in the last measurement, and what the first one knew of everybody. Null where nobody left. */
export function whoLeft(data: DatasetSummary, { columns: places, times }: Pick<Combined, "columns" | "times">, names: string[]): Left | null {
  const columns = fileColumns(data);
  const last = names.length - 1;
  const at = (wanted: (p: Place) => boolean) => places.flatMap((p, i) => (columns[i] && wanted(p) ? [columns[i]] : []));
  const empty = at((p) => p.time === last).filter((c) => c.missing > 0).slice(0, MOST_EMPTY);
  if (times[last].missing === 0 || empty.length === 0) return null;
  const [asked, askedOnce] = [at((p) => p.time === 0), at((p) => p.time === 0 && p.from.slice(1).every((name) => name === null))];
  const itemsOf = ({ origin }: DataColumn) => (origin?.type === "score" ? origin.items : []);
  const scores = data.columns.filter((c) => c.origin?.type === "score" && (c.name.endsWith(` (${names[0].trim()})`) || itemsOf(c).every((k) => askedOnce.some((o) => o.key === k))));
  // An axis stands for its questions. What only the first measurement asked, such as age, is in none of the axes over time.
  const behind = scores.flatMap(itemsOf);
  const alone = scores.length > 0 ? askedOnce.filter((c) => !behind.includes(c.key)) : asked;
  // Somebody who joined later has the columns that stand there once too, and nobody can say of them that they stayed.
  const once = times[0].missing > 0 ? [] : at((p) => p.time === null && p.from[0] !== times[0].by);
  const known = [...once, ...scores, ...alone].filter((c) => COMPARED.wanted(c) && c.distinct > 1);
  return { empty: empty.map((c) => c.key), known: known.length > MOST_KNOWN ? [] : known.map((c) => c.key) };
}
