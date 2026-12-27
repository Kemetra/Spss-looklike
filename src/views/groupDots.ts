import { createContext } from "react";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { cell, find } from "./findings";

/** How many people of one group gave each value. */
export type Dots = { value: number; people: number }[];

/** The dots of each group of the comparison on the screen, in the order of its drawing. Only the screen gives them, so a file never has them. */
export const DotsOnScreen = createContext<Dots[] | null>(null);

/** One list for each row of the drawing of the averages, or null where a result has none, such as one of an older version. */
export function groupDots(result: DataAnalysisResult): Dots[] | null {
  if (result.analysis !== "compare_groups") return null;
  const groups = (find(result, "group_ranges") ?? find(result, "group_stats"))?.rows.filter((r) => r.label.key !== "total") ?? [];
  const all = groups.map((g) => result.tables.find((t) => t.id === "group_dots" && t.subject?.key === g.label.key));
  if (all.length === 0) return null;
  const dots: Dots[] = [];
  for (const t of all) {
    if (!t) return null;
    dots.push(t.rows.flatMap((_, i) => {
      const [value, people] = [cell(t, i, "value"), cell(t, i, "people")];
      return value === null || people === null ? [] : [{ value, people }];
    }));
  }
  return dots;
}
