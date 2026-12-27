import type { Axis, DataAnalysisResult, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { guessRange, itemColumns, nextAxisKey } from "./questionnaire";

/** A loading from here on counts as belonging, by the usual convention. */
export const BELONGS = 0.4;

export interface FoundItem {
  /** The item before any turning round. */
  key: string;
  name: string;
  loading: number;
  /** Its answers run against most items of the axis. */
  reversed: boolean;
  /** In this axis and in no other. */
  clear: boolean;
}

/** The items that a factor analysis put together, one list for each axis it found. */
export function foundAxes(result: DataAnalysisResult, data: DatasetSummary): FoundItem[][] {
  const t = result.tables.find((x) => x.id === "factor_loadings");
  if (!t) return [];
  const places = t.columns.flatMap((c, i) => (c.key === "extraction" ? [] : [i]));
  const items = new Set(itemColumns(data).map((c) => c.key));
  const groups: FoundItem[][] = places.map(() => []);
  for (const row of t.rows) {
    const values = places.map((i) => row.cells[i] ?? 0);
    const sizes = values.map(Math.abs);
    const home = sizes.indexOf(Math.max(...sizes));
    // An item that was turned round already goes back to the answers people gave.
    const origin = data.columns.find((c) => c.key === row.label.key)?.origin;
    const turned = origin?.type === "reversed";
    const key = turned ? origin.from : row.label.key;
    if (sizes[home] < BELONGS || !items.has(key)) continue;
    groups[home].push({ key, name: row.label.names.join(" - ") || row.label.key, loading: values[home], reversed: values[home] < 0 !== turned, clear: sizes.filter((v) => v >= BELONGS).length === 1 });
  }
  return groups.map((group) => {
    // The direction of an axis is a matter of choice, so most of its items stay as they are.
    const flip = group.filter((i) => i.reversed).length > group.length / 2;
    return group.map((i) => ({ ...i, reversed: i.reversed !== flip }));
  });
}

/** The preparation with these axes added to it. */
export function withFoundAxes(preparation: Preparation, data: DatasetSummary, chosen: { name: string; items: FoundItem[] }[], words: Preparation["words"]): Preparation {
  const axes: Axis[] = [...preparation.axes];
  for (const { name, items } of chosen) {
    const keys = items.map((i) => i.key);
    const [min, max] = guessRange(data.columns.filter((c) => keys.includes(c.key)), itemColumns(data));
    axes.push({ key: nextAxisKey(axes), name: name.trim(), items: keys, reversed: items.filter((i) => i.reversed).map((i) => i.key), min, max, minAnswered: 0.8 });
  }
  return { ...preparation, axes, words };
}
