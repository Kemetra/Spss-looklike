import { api } from "../api/client";
import type { Axis, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices } from "./analysisChoices";
import { isAxisName, widestRange } from "./questionnaire";

/** Items whose answers do not go the way that the axis says. */
export interface Directions {
  /** They go against the rest, and are not marked as worded in reverse. */
  against: string[];
  /** They are marked, and go with the rest: perhaps they were turned round in the file already. */
  doubled: string[];
  /** What to mark so that all items go the same way. */
  reversed: string[];
}

const codes = (result: DataAnalysisResult, code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail.key);

/** Reads it from the reliability of the answers as people gave them. Which side is the reversed one is a matter of choice, so the nearer one counts. */
export function directionsOf(result: DataAnalysisResult, axis: Pick<Axis, "items" | "reversed">): Directions {
  const other = new Set(codes(result, "reversed_item"));
  // An item that is hardly linked to the rest has no direction. With several axes R names no such items.
  const weak = new Set(codes(result, "weak_item"));
  const clear = codes(result, "several_axes").length === 0;
  const known = axis.items.filter((k) => !weak.has(k));
  const sides = [known.filter((k) => other.has(k)), known.filter((k) => !other.has(k))].map((side) => ({
    against: side.filter((k) => !axis.reversed.includes(k)),
    doubled: known.filter((k) => axis.reversed.includes(k) && !side.includes(k)),
  }));
  const far = (s: (typeof sides)[number]) => s.against.length + s.doubled.length;
  const near = far(sides[1]) < far(sides[0]) ? sides[1] : sides[0];
  const doubled = clear ? near.doubled : [];
  return { against: near.against, doubled, reversed: axis.items.filter((k) => near.against.includes(k) || (axis.reversed.includes(k) && !doubled.includes(k))) };
}

/** What R says about the items; `null` when there are too few to tell. */
export async function askDirections(data: DatasetSummary, items: string[]): Promise<DataAnalysisResult | null> {
  const { request } = readChoices(data, { ...NO_CHOICES, kind: "reliability", chosen: items });
  return items.length > 2 && request ? api.runDataAnalysis(request) : null;
}

/** As many options as an axis can have, from 0 to 10. */
const MOST_OPTIONS = 11;

/** Whether the answers leave no doubt about the ends of the scale. One item that goes further than the others may hold a slip of the pen. */
function isScaleKnown(columns: DataColumn[], { min, max }: Axis): boolean {
  if (max - min >= MOST_OPTIONS || columns.some((c) => c.suspectCodes.length > 0)) return false;
  // Whoever gave the answers their numbers knew the scale.
  if (columns.every((c) => c.origin?.type === "coded")) return true;
  const ends = columns.map((c) => c.answers.map((a) => a.value));
  return widestRange(columns)[1] === max && ends.every((all) => Math.max(...all) === max && (min === 1 || Math.min(...all) === min));
}

/** A suggested axis of which only one thing is open: whether these items, whose answers go against the rest, are worded in reverse. */
export interface TurnedAxis {
  axis: Axis;
  against: string[];
}

/**
 * Which suggested axes can be made as they are, which wait for one answer, and which a person has to look at first. An axis
 * is made only when all of it is known: R looked at the directions and found one axis whose items go the same way, all of
 * them clearly linked, the file marks none as turned, the name is no whole question, and the answers show where the scale
 * begins and ends. When all of that holds but for the direction of a few items, those items are the one question.
 */
export async function sortSuggested(data: DatasetSummary, axes: Axis[], onLooked: (count: number) => void): Promise<{ ready: Axis[]; turned: TurnedAxis[]; open: Axis[] }> {
  const ready: Axis[] = [];
  const turned: TurnedAxis[] = [];
  const open: Axis[] = [];
  for (const [i, axis] of axes.entries()) {
    const columns = data.columns.filter((c) => axis.items.includes(c.key));
    /** The items that go against the rest; `null` when something else is open too. */
    const look = async (): Promise<string[] | null> => {
      if (axis.reversed.length > 0 || !isAxisName(axis.name) || !isScaleKnown(columns, axis)) return null;
      const result = await askDirections(data, axis.items).catch(() => null);
      if (!result || codes(result, "several_axes").length + codes(result, "weak_item").length > 0) return null;
      return directionsOf(result, axis).against;
    };
    const against = await look();
    // With as many items on one side as on the other, nobody can say which side is the axis without reading them all.
    if (against === null || against.length * 2 >= axis.items.length) open.push(axis);
    else if (against.length > 0) turned.push({ axis, against });
    else ready.push(axis);
    onLooked(i + 1);
  }
  return { ready, turned, open };
}
