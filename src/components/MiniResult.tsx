import React from "react";
import { useI18n } from "../i18n";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { sayLevel } from "../views/chosenSettings";
import { cell, find } from "../views/findings";
import { formatNumber } from "../views/analysisReport";

interface Line {
  name: string;
  value: number;
  low: number;
  high: number;
}
const [WIDTH, ROW, EDGE] = [180, 14, 8];

/** Where a result has a value with its interval. The first table that is there speaks for the result. */
const SOURCES: { table: string; value: string; low: string; high: string; none: number | null; most?: number }[] = [
  { table: "correlation_pairs", value: "r", low: "ci_low", high: "ci_high", none: 0 },
  { table: "outcome_relations", value: "r", low: "ci_low", high: "ci_high", none: 0 },
  { table: "indirect", value: "b", low: "boot_low", high: "boot_high", none: 0 },
  // The same difference by two tests: the first one is the one that the text reports.
  { table: "t_test", value: "diff", low: "ci_low", high: "ci_high", none: 0, most: 1 },
  { table: "group_ranges", value: "mean", low: "ci_low", high: "ci_high", none: null },
  { table: "group_stats", value: "mean", low: "ci_low", high: "ci_high", none: null },
  { table: "coefficients", value: "b", low: "ci_low", high: "ci_high", none: 0 },
];

/** `about`: the names that a hypothesis speaks of. Of a result with a line for each factor, only theirs are drawn. */
export function miniLines(result: DataAnalysisResult, about: string[] = []): { none: number | null; lines: Line[] } | null {
  for (const { table, value, low, high, none, most = 5 } of SOURCES) {
    const t = find(result, table);
    const own = t?.rows.filter((r) => r.label.names.length > 0 && r.label.names.every((n) => about.includes(n))) ?? [];
    const lines = t?.rows.flatMap((r, i): Line[] => {
      if (own.length > 0 && !own.includes(r)) return [];
      const [v, a, b] = [value, low, high].map((key) => cell(t, i, key));
      return v === null || a === null || b === null || r.label.key === "constant" || r.label.key === "total" ? [] : [{ name: r.label.names.join(" - "), value: v, low: a, high: b }];
    });
    if (lines && lines.length > 0) return { none, lines: lines.slice(0, most) };
  }
  return null;
}

/** The result as a small drawing: a point with its 95% interval, and a dashed line where nothing would be. */
export const MiniResult: React.FC<{ result: DataAnalysisResult; about?: string[] }> = ({ result, about }) => {
  const { tx } = useI18n();
  const drawing = miniLines(result, about);
  if (!drawing) return null;
  const { none, lines } = drawing;
  const ends = [...lines.flatMap((l) => [l.low, l.high]), ...(none === null ? [] : [none])];
  const [from, to] = [Math.min(...ends), Math.max(...ends)];
  const x = (v: number) => EDGE + ((v - from) / (to - from || 1)) * (WIDTH - 2 * EDGE);
  const height = lines.length * ROW + 10;
  const said = lines.map((l) => `${l.name}: ${formatNumber("b", l.value)} [${formatNumber("b", l.low)}, ${formatNumber("b", l.high)}]`).join("; ");
  return (
    <svg className="tm-mini" viewBox={`0 0 ${WIDTH} ${height}`} width={WIDTH} height={height} role="img" aria-label={sayLevel(tx(`Drawing of the result with its 95% interval. ${said}`, `رسم للنتيجة مع فترة الثقة 95%. ${said}`), result)}>
      {none !== null && <line className="tm-none" x1={x(none)} x2={x(none)} y1={1} y2={height - 1} />}
      {lines.map((l, i) => {
        const y = 5 + ROW / 2 + i * ROW;
        return (
          <g key={i}>
            <line className="tm-range" x1={x(l.low)} x2={x(l.high)} y1={y} y2={y} />
            <circle className="tm-point" cx={x(l.value)} cy={y} r={4.5} />
          </g>
        );
      })}
    </svg>
  );
};
