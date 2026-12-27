import type { DataAnalysisResult, DesignRecord } from "../types/dataAnalysis";
import { NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import type { OutputItem } from "./outputs";
import { isStep, keysOf, numberOf, type Step } from "./repeat";
import { GUESSES, NEEDS, ROW_NOTES } from "./studyDesign";

const nameOf = ({ columns }: SavedSession, key: string) => columns[Number(numberOf(key)) - 1];
const text = (work: SavedSession) => {
  const design = work.preparation?.design;
  return design && JSON.stringify([design.rows, design.unit && nameOf(work, design.unit)]);
};

/** What the engine would say of the rows of this result, had it known the answer; null where only a new calculation can tell. */
function toldOf({ request, work }: Made, now: SavedSession): { design: DesignRecord; notes: DataAnalysisResult["notes"] } | null {
  const design = now.preparation?.design;
  // A result of one group, or of two people in one row, looks at other rows than the whole file has.
  if (!design || request.only || work.preparation?.joined || now.preparation?.joined) return null;
  const { rows, level } = NEEDS[request.analysis];
  const unit = design.unit && nameOf(now, design.unit);
  const { units = 0, shared = 0 } = now.together ?? {};
  const record: DesignRecord = { rows: design.rows, unit: unit || null, units, shared };
  if (design.rows === "apart" || rows === "own") return { design: record, notes: [] };
  // A result that names the pairs or the places can already allow for them.
  if (unit && [...keysOf(request, work.preparation ?? NO_PREPARATION)].some((k) => nameOf(work, k) === unit)) return null;
  const isFew = now.together !== undefined && shared * 20 < (now.rows ?? 0);
  if (now.together && shared === 0) return { design: record, notes: [] };
  const isPlaces = design.rows === "places";
  const code = rows === "counted" && !request.group ? (isPlaces ? (level ? "places_ignored" : null) : isFew ? null : "rows_counted") : isPlaces ? "places_ignored" : isFew ? "rows_may_share" : "rows_not_apart";
  return { design: record, notes: code ? [{ code, detail: { key: design.unit ?? "", names: unit ? [unit] : [] } }] : [] };
}

/** Kept, so that a page does not read every result again each time that something else changes. */
const known = new WeakMap<DataAnalysisResult, { said: string; result: DataAnalysisResult }>();

/**
 * A result as it has to be read since the person said how the answers were collected, when it was calculated before that.
 * No number changes, and the list keeps the result as it was: once it is calculated again, the engine says the same itself.
 */
export function readToday(item: Step, now: SavedSession | null): Step {
  if (!now || !text(now) || text(now) === text(item.made.work)) return item;
  const told = toldOf(item.made, now);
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
