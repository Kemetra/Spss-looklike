import { withoutTurned } from "./agreementInterval";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";

/** Where eta squared stands: its table, the column of its value, and the ends of its interval. */
const PLACES: { table: string; row?: string; value: string; ends: [string, string] }[] = [
  { table: "effect_size", row: "eta_squared", value: "value", ends: ["ci_low", "ci_high"] },
  { table: "outcome_tests", value: "eta_squared", ends: ["effect_low", "effect_high"] },
];

/**
 * The result as it is shown. Groups can be more alike than chance makes them even where nothing differs. The rule for
 * the interval of eta squared then ends at [0, 0], beside a value that lies outside it. That reads as proof of no
 * difference, so no interval is shown there, as for partial eta squared and Cramer's V. The saved numbers stay. The interval
 * of an agreement that turns round is left out too (`agreementInterval.ts`).
 */
export function withoutEmptyIntervals(result: DataAnalysisResult): DataAnalysisResult {
  const shown = (t: ResultTable): ResultTable => {
    const place = PLACES.find((p) => p.table === t.id);
    if (!place) return withoutTurned(t);
    const [value, low, high] = [place.value, ...place.ends].map((key) => t.columns.findIndex((c) => c.key === key));
    const empty = (r: ResultTable["rows"][number]) => (!place.row || r.label.key === place.row) && (r.cells[value] ?? 0) > 0 && r.cells[low] === 0 && r.cells[high] === 0;
    if (value < 0 || low < 0 || high < 0 || !t.rows.some(empty)) return t;
    return { ...t, rows: t.rows.map((r) => (empty(r) ? { ...r, cells: r.cells.map((c, i) => (i === low || i === high ? null : c)) } : r)) };
  };
  const tables = result.tables.map(shown);
  return tables.every((t, i) => t === result.tables[i]) ? result : { ...result, tables };
}
