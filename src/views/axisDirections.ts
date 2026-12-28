import { api } from "../api/client";
import type { Axis, DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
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

/**
 * Which suggested axes can be made as they are, and which a person has to look at: an item seems worded in reverse, the
 * file marks one as turned, the name is a whole question, or nobody gave the answer at the end of a usual scale. Without
 * R nothing is known about the directions, and the axis is made all the same, as when it is saved alone.
 */
export async function sortSuggested(data: DatasetSummary, axes: Axis[], onLooked: (count: number) => void): Promise<{ ready: Axis[]; open: Axis[] }> {
  const ready: Axis[] = [];
  const open: Axis[] = [];
  for (const [i, axis] of axes.entries()) {
    const columns = data.columns.filter((c) => axis.items.includes(c.key));
    let isPlain = axis.reversed.length === 0 && isAxisName(axis.name) && widestRange(columns)[1] <= axis.max;
    if (isPlain) {
      const result = await askDirections(data, axis.items).catch(() => null);
      if (result) {
        const { against, doubled } = directionsOf(result, axis);
        isPlain = against.length + doubled.length === 0;
      }
    }
    (isPlain ? ready : open).push(axis);
    onLooked(i + 1);
  }
  return { ready, open };
}
