import type { DataAnalysisResult, DesignRecord } from "../types/dataAnalysis";
import { NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import type { OutputItem } from "./outputs";
import { isStep, keysOf, numberOf, withKeys, type Step } from "./repeat";
import { GUESSES, NEEDS, NONE_OF_THESE, ROW_NOTES } from "./studyDesign";

type Notes = DataAnalysisResult["notes"];

const nameOf = ({ columns }: SavedSession, key: string) => columns[Number(numberOf(key)) - 1];
const text = (work: SavedSession) => {
  const design = work.preparation?.design;
  return design && JSON.stringify([design.rows, design.unit && nameOf(work, design.unit)]);
};

/** The columns of a request that say the same about everybody in a place. A score does when all of its items do. */
function samePlaces({ request, work }: Made, now: SavedSession, same: string[]): [string, string][] {
  const named = new Set(same.map((key) => nameOf(now, key)));
  const axisOf = (key: string) => work.preparation?.axes.find((a) => a.key === key.replace(/[abdg]$/, ""));
  const isSame = (key: string): boolean => axisOf(key)?.items.every(isSame) ?? named.has(nameOf(work, key));
  const asked = new Set<string>();
  withKeys({ ...request, only: undefined }, (key) => (asked.add(key), key));
  return [...asked].filter(isSame).map((key) => [key, axisOf(key)?.name ?? nameOf(work, key)]);
}

/** What the engine would say of the rows of this result, had it known the answer; null where only a new calculation can tell. */
function toldOf(made: Made, now: SavedSession, before: Notes): { design: DesignRecord; notes: Notes } | null {
  const { request, work } = made;
  const design = now.preparation?.design;
  // Two people in one row were one row of these data already.
  if (!design || work.preparation?.joined) return null;
  const { rows, level } = NEEDS[request.analysis];
  const unit = design.unit && nameOf(now, design.unit);
  const { units = 0, shared = 0, same } = now.together ?? {};
  const told = (...notes: [string, string[], string[]][]) => ({
    design: { rows: design.rows, unit: unit || null, units, shared },
    notes: notes.map(([code, keys, names]) => ({ code, detail: { key: keys.join("|"), names } })) as Notes,
  });
  if (design.rows === "apart" || rows === "own") return told();
  // A result that names the pairs or the places can already allow for them.
  if (unit && [...keysOf(request, work.preparation ?? NO_PREPARATION)].some((k) => nameOf(work, k) === unit)) return null;
  // Whoever has put the two people in one row since then has no rows left that share a unit. This result still has them.
  const isCounted = now.together !== undefined && !now.preparation?.joined;
  if (isCounted && shared === 0) return told();
  const isFew = isCounted && shared * 20 < (now.rows ?? 0);
  const by = (code: string): [string, string[], string[]] => [code, design.unit ? [design.unit] : [], unit ? [unit] : []];
  const isApart = rows !== "counted" || Boolean(request.group);
  if (design.rows !== "places") {
    if (!isApart) return isFew || request.only ? told() : told(by("rows_counted"));
    // One group of the file may hold one row of each pair, such as the managers alone.
    if (request.only && !isFew) return told(["rows_may_share", [], []]);
    return told(by(isFew ? "rows_may_share" : "rows_not_apart"));
  }
  if (!isApart) return level ? told(by("places_ignored")) : told();
  const about = same && samePlaces(made, now, same);
  // Without the list of such columns, what the engine found before still stands.
  const kept = about ? [] : before.filter((n) => n.code === NONE_OF_THESE);
  const read = about?.length ? told([NONE_OF_THESE, about.map(([key]) => key), about.map(([, name]) => name)], by("places_ignored")) : told(by("places_ignored"));
  return { ...read, notes: [...kept, ...read.notes] };
}

/** Kept, so that a page does not read every result again each time that something else changes. */
const known = new WeakMap<DataAnalysisResult, { said: string; result: DataAnalysisResult }>();

/**
 * A result as it has to be read since the person said how the answers were collected, when it was calculated before that.
 * No number changes, and the list keeps the result as it was: once it is calculated again, the engine says the same itself.
 */
export function readToday(item: Step, now: SavedSession | null): Step {
  if (!now || !text(now) || text(now) === text(item.made.work)) return item;
  const told = toldOf(item.made, now, item.result.notes);
  if (!told) return item;
  const said = JSON.stringify(told);
  const before = known.get(item.result);
  if (before?.said === said) return { ...item, result: before.result };
  const others = item.result.notes.filter((n) => !ROW_NOTES.includes(n.code) && !GUESSES.includes(n.code));
  const result = { ...item.result, preparation: { ...item.result.preparation, design: told.design }, notes: [...told.notes, ...others] };
  known.set(item.result, { said, result });
  return { ...item, result };
}

export const allToday = (items: OutputItem[], preparedNow: (made: Made) => SavedSession | null): OutputItem[] => {
  const read = items.map((i) => (isStep(i) ? readToday(i, preparedNow(i.made)) : i));
  // The same list stays the same, so that no page works again for nothing.
  return read.some((r, i) => r !== items[i]) ? read : items;
};
