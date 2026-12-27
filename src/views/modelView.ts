import type { AnalysisReport, CellMark, DataAnalysisResult, ReportFigure, ReportTable } from "../types/dataAnalysis";
import { partTable } from "./madeOfAxes";
import { usualGuide } from "./reportParts";

/**
 * A model of axes as something to look into: every axis, item and arrow with the numbers that belong to it.
 * All of it is read from the tables and drawings of the report, letter for letter. Nothing is calculated or rounded here.
 */
export interface Fact {
  label: string;
  value: string;
  /** What is usually asked of such a number, in words. */
  guide?: string;
  mark?: CellMark | null;
}
export interface Estimate {
  text: string;
  value: number | null;
  low?: { text: string; value: number };
  high?: { text: string; value: number };
}
export interface ModelItem {
  name: string;
  loading: Estimate;
  facts: Fact[];
}
export interface ModelAxis {
  name: string;
  /** The items make up the axis, so their arrows point to it. */
  makes: boolean;
  /** It is made of axes, which stand here in the place of its items. */
  ofAxes?: true;
  /** The share explained, for an axis that arrows lead to. */
  r2?: string;
  facts: Fact[];
  items: ModelItem[];
}
export interface ModelArrow {
  from: number;
  to: number;
  estimate: Estimate;
  /** As the report has it: its p is below .05. */
  clear: boolean;
  p?: string;
  /** From an axis to one that it is made of. */
  part?: true;
  /** t, or the critical ratio of a model that is fitted to covariances. */
  t?: string;
  facts: Fact[];
}
/** An indirect effect: the axes that it goes through, in order. */
export interface ModelRoute {
  through: number[];
  estimate: Estimate;
}
export interface ModelView {
  axes: ModelAxis[];
  arrows: ModelArrow[];
  /** Axes that are only correlated. */
  joined: { from: number; to: number; text: string; clear: boolean }[];
  routes: ModelRoute[];
  fit: Fact[];
}

type Row = { table: ReportTable; of: NonNullable<ReportTable["of"]>; i: number };

const INTERVAL = [["boot_low", "boot_high"], ["ci_low", "ci_high"]] as const;
/** "Composite reliability (rho_C)" is short enough. "Standard error of the bootstrap samples" stands whole too: the panel has room. */
const heading = (t: ReportTable, c: number) => t.headers[c + 1];

const place = (r: Row, column: string) => r.of.columns.indexOf(column);
const text = (r: Row, column: string) => (place(r, column) < 0 ? "" : (r.table.rows[r.i][place(r, column) + 1] ?? ""));
const number = (r: Row, column: string) => (place(r, column) < 0 ? null : (r.table.numbers?.[r.i]?.[place(r, column)] ?? null));

function estimateOf(r: Row, column: string): Estimate {
  const found: Estimate = { text: text(r, column), value: number(r, column) };
  for (const [low, high] of INTERVAL) {
    const [a, b] = [number(r, low), number(r, high)];
    if (a !== null && b !== null) return { ...found, low: { text: text(r, low), value: a }, high: { text: text(r, high), value: b } };
  }
  return found;
}

/** Every other number of a row, with its name and what is usually asked of it. */
function factsOf(r: Row, locale: "ar" | "en", without: string[]): Fact[] {
  return r.of.columns.flatMap((column, c) => {
    const value = r.table.rows[r.i][c + 1];
    if (!value || without.includes(column) || INTERVAL.flat().includes(column as "boot_low")) return [];
    const guide = usualGuide(r.of.id, column, locale);
    // Beside a standardized number, the raw one has to say so.
    const raw = column === "b" && r.of.columns.includes("beta") ? (locale === "ar" ? " (غير معياري)" : " (unstandardized)") : "";
    return [{ label: `${heading(r.table, c)}${raw}`, value, mark: r.table.marks?.[r.i]?.[c] ?? null, ...(guide ? { guide } : {}) }];
  });
}

export function modelView(result: DataAnalysisResult, report: AnalysisReport): ModelView | null {
  const { structure } = result;
  if ((result.analysis !== "pls" && result.analysis !== "sem") || !structure || structure.constructs.length === 0) return null;
  const { locale } = report;
  const tables = report.tables.filter((t) => t.of);
  const rowsOf = (id: string): Row[] => tables.filter((t) => t.of!.id === id).flatMap((table) => table.rows.map((_, i) => ({ table, of: table.of!, i })));
  const row = (id: string, key: string) => rowsOf(id).find((r) => r.of.rows[r.i] === key);
  const pls = result.analysis === "pls";
  const key = (i: number) => `L${i + 1}`;
  const drawn = (figures: ReportFigure[] | undefined) => figures?.find((f): f is Extract<ReportFigure, { type: "structure" }> => f.type === "structure");
  const inner = drawn(report.figures);
  const measured = report.figures?.find((f): f is Extract<ReportFigure, { type: "measurement" }> => f.type === "measurement");
  const names = structure.constructs.map((c, i) => inner?.constructs[i]?.name ?? measured?.constructs[i]?.name ?? c.name);

  const axes = structure.constructs.map((c, i): ModelAxis => {
    const quality = row(pls ? "pls_quality" : c.parts ? "sem_made" : "sem_quality", key(i));
    const share = row(pls ? "pls_r2" : "sem_r2", key(i));
    const loadings = tables.find((t) => ["pls_loadings", "pls_weights", c.parts ? "sem_parts" : "sem_loadings"].includes(t.of!.id) && t.about === names[i]);
    const column = loadings?.of!.id === "pls_weights" ? "weight_b" : pls ? "loading" : "beta";
    return {
      name: names[i],
      makes: c.formative,
      ...(c.parts && { ofAxes: true }),
      ...(share ? { r2: text(share, "r2") } : {}),
      facts: [...(share ? factsOf(share, locale, []) : []), ...(quality ? factsOf(quality, locale, ["items", "parts"]) : [])],
      items: (c.parts?.map((p) => names[p]) ?? c.items).map((name, n) => {
        const r = loadings && loadings.rows[n] ? { table: loadings, of: loadings.of!, i: n } : undefined;
        return { name: loadings?.rows[n]?.[0] ?? name, loading: r ? estimateOf(r, column) : { text: "", value: null }, facts: r ? factsOf(r, locale, [column]) : [] };
      }),
    };
  });

  const arrows = structure.paths.map(([from, to], n): ModelArrow => {
    const r = row(pls ? "pls_paths" : "sem_paths", `${key(from)}|${key(to)}`);
    const shown = inner?.paths[n];
    const column = pls ? "b" : "beta";
    return {
      from,
      to,
      clear: shown?.clear ?? false,
      estimate: r ? estimateOf(r, column) : { text: shown?.text ?? "", value: null },
      ...(r ? { p: text(r, "p"), t: text(r, pls ? "t" : "z") } : {}),
      facts: r ? factsOf(r, locale, [column]) : [],
    };
  });

  // An axis that is made of axes is joined to them in the same way, by what R calls their loadings.
  structure.constructs.forEach((c, made) => {
    const [id, column] = partTable(result.analysis, c.formative);
    c.parts?.forEach((part) => {
      const [from, to] = c.formative ? [part, made] : [made, part];
      const r = rowsOf(id).find((x) => x.table.about === names[made] && x.of.rows[x.i] === key(part));
      const shown = inner?.paths.find((p) => p.part && p.from === from && p.to === to);
      if (r) arrows.push({ from, to, part: true, clear: shown?.clear ?? true, estimate: estimateOf(r, column), p: text(r, "p"), t: text(r, pls ? "t" : "z"), facts: factsOf(r, locale, [column]) });
    });
  });

  const routes = rowsOf(pls ? "pls_indirect" : "sem_indirect").flatMap((r): ModelRoute[] => {
    const through = r.of.rows[r.i].split("|").map((k) => Number(k.slice(1)) - 1);
    return through.length > 2 && through.every((i) => i in axes) ? [{ through, estimate: estimateOf(r, pls ? "b" : "beta") }] : [];
  });

  const fits = pls ? rowsOf("pls_fit").filter((r) => r.of.rows[r.i] === "srmr") : rowsOf("sem_fit").filter((r) => ["cfi", "tli", "rmsea", "srmr"].includes(r.of.rows[r.i]));
  const fit = fits.flatMap((r): Fact[] => {
    const column = pls ? "estimated" : "value";
    const value = text(r, column);
    const guide = usualGuide(r.of.id, r.of.rows[r.i], locale);
    return value ? [{ label: r.table.rows[r.i][0], value, mark: r.table.marks?.[r.i]?.[place(r, column)] ?? null, ...(guide ? { guide } : {}) }] : [];
  });
  return { axes, arrows, joined: measured?.joined ?? [], routes, fit };
}
