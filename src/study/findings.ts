import type { Artifact, ParsedTable } from "../types/domain";

function column(table: ParsedTable, name: string): number {
  return table.headers.findIndex((h) => h.toLowerCase() === name);
}

function numbers(table: ParsedTable, name: string, keep: (row: number) => boolean = () => true): number[] {
  const idx = column(table, name);
  if (idx < 0) return [];
  return table.rows
    .filter((_, i) => keep(i))
    .map((r) => r[idx]?.numeric)
    .filter((n): n is number => typeof n === "number");
}

export function formatNumber(value: number, digits = 2): string {
  return value.toFixed(digits).replace("-", "−");
}

function range(values: number[]): string | null {
  if (values.length === 0) return null;
  const lo = formatNumber(Math.min(...values));
  const hi = formatNumber(Math.max(...values));
  return lo === hi ? lo : `${lo} – ${hi}`;
}

/** Order in which an analysis' tables speak for it on the study page. */
const PRIORITY = ["cfa_fit", "icc", "reliability", "invariance", "coefficients", "diagnostics"];

export function leadTable(tables: Artifact[]): Artifact | null {
  const htmt = tables.find((a) => a.relativePath.includes("htmt"));
  if (htmt) return htmt;
  return (
    [...tables].sort((a, b) => {
      const pa = PRIORITY.indexOf(a.schemaKind ?? "");
      const pb = PRIORITY.indexOf(b.schemaKind ?? "");
      return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
    })[0] ?? null
  );
}

export interface KeyFigure {
  value: string;
  /** Name of the statistic, kept in its international form. */
  metric: string;
}

/** One number (or range) read verbatim from the table, rounded for display only. */
export function keyFigure(table: ParsedTable): KeyFigure | null {
  const htmt = numbers(table, "htmt2");
  if (htmt.length > 0) return { value: formatNumber(Math.max(...htmt)), metric: "HTMT2" };
  if (table.schemaKind === "cfa_fit") {
    const warnIdx = column(table, "warning");
    const heywood = table.rows
      .map((r) => r[warnIdx]?.raw.match(/negative residual variance.*\((-?\d+\.\d+)\)/)?.[1])
      .find(Boolean);
    if (heywood) return { value: formatNumber(Number(heywood), 3), metric: "Heywood" };
    const fit = column(table, "fit_type");
    const robust = range(numbers(table, "cfi", (i) => table.rows[i][fit]?.raw === "Robust"));
    const any = robust ?? range(numbers(table, "cfi"));
    return any ? { value: any, metric: "CFI" } : null;
  }
  if (table.schemaKind === "icc") {
    const r = range(numbers(table, "estimate"));
    return r ? { value: r, metric: "ICC" } : null;
  }
  if (table.schemaKind === "reliability") {
    const r = range(numbers(table, "estimate"));
    return r ? { value: r, metric: "ω / α" } : null;
  }
  if (table.schemaKind === "diagnostics") {
    const missing = numbers(table, "missing_pct");
    return missing.length > 0 ? { value: `${Math.max(...missing)}%`, metric: "max. missing" } : null;
  }
  return null;
}
