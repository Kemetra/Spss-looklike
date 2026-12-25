import type { AnalysisReport } from "../types/dataAnalysis";

type Table = AnalysisReport["tables"][number];
/** A cell in both results; null where that result has no such cell. */
export interface CellPair {
  before: string | null;
  after: string | null;
}
export interface TablePair {
  title: string;
  headers: string[];
  rows: { label: string; cells: CellPair[] }[];
}

/** Pairs up what has the same name, in order. When the names say nothing, equally long lists are paired by place. */
function pairUp<T>(before: T[], after: T[], nameOf: (x: T) => string): [T | null, T | null][] {
  const left = [...before];
  const found = after.map((a): [T | null, T | null] => {
    const at = left.findIndex((b) => nameOf(b) === nameOf(a));
    return [at < 0 ? null : left.splice(at, 1)[0], a];
  });
  if (before.length === after.length && left.length === before.length) return after.map((a, i) => [before[i], a]);
  return [...found, ...left.map((b): [T | null, T | null] => [b, null])];
}

function pairTables(before: Table | null, after: Table | null): TablePair {
  const columns = pairUp(
    (before?.headers ?? []).map((name, at) => ({ name, at })).slice(1),
    (after?.headers ?? []).map((name, at) => ({ name, at })).slice(1),
    (c) => c.name,
  );
  const shown = after ?? before!;
  return {
    title: shown.title,
    headers: [shown.headers[0], ...columns.map(([b, a]) => (a ?? b)!.name)],
    rows: pairUp(before?.rows ?? [], after?.rows ?? [], (r) => r[0]).map(([b, a]) => ({
      label: (a ?? b)![0],
      cells: columns.map(([bc, ac]) => ({ before: b && bc ? b[bc.at] : null, after: a && ac ? a[ac.at] : null })),
    })),
  };
}

/** The tables in which something that people see is different, with the old and the new number of every cell. */
export function changedTables(before: AnalysisReport, after: AnalysisReport): TablePair[] {
  return pairUp(before.tables, after.tables, (t) => t.title)
    .map(([b, a]) => pairTables(b, a))
    .filter((t) => t.rows.some((r) => r.cells.some((c) => c.before !== c.after)));
}
