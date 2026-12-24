import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { ChartFrame } from "./ChartFrame";

const PALETTE = ["#1e4b6e", "#2d6a4f", "#a66318", "#6b4c9a"];

export const DiagnosticOverviewChart: React.FC<{
  table: ParsedTable;
  onTraceSource?: () => void;
}> = ({ table, onTraceSource }) => {
  const { labels, seriesCols } = useMemo(() => {
    const labelIdx = 0;
    const candidateCols = table.headers
      .map((h, i) => ({ name: h, idx: i }))
      .filter((c) => {
        if (c.idx === labelIdx) return false;
        const low = c.name.toLowerCase();
        if (low.includes("n_") || low === "df" || low.includes("step")) return false;
        return table.rows.some((r) => r[c.idx]?.numeric !== null && r[c.idx]?.numeric !== undefined);
      })
      .slice(0, 4);

    const lbls = table.rows.map((r) => {
      const a = r[0]?.raw ?? "";
      const b = table.headers[1]?.toLowerCase().includes("pair") || table.headers[1]?.toLowerCase().includes("step")
        ? ` / ${r[1]?.raw ?? ""}`
        : "";
      return `${a}${b}`;
    });
    return { labels: lbls, seriesCols: candidateCols };
  }, [table]);

  const option = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 4 },
      grid: { left: 56, right: 24, top: 40, bottom: 52 },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { fontSize: 10, rotate: labels.length > 5 ? 20 : 0 },
      },
      yAxis: { type: "value" },
      series: seriesCols.map((col, idx) => ({
        name: col.name,
        type: "bar",
        barMaxWidth: 26,
        itemStyle: { color: PALETTE[idx % PALETTE.length] },
        data: table.rows.map((r) => {
          const cell = r[col.idx];
          return !cell || cell.isNa ? null : (cell.numeric ?? null);
        }),
      })),
    }),
    [labels, seriesCols, table.rows],
  );

  if (seriesCols.length === 0) return null;

  const titleMap: Record<string, string> = {
    diagnostics: "Missingness & Diagnostic Profile",
    invariance: "Measurement Invariance Steps Profile",
    htmt2: "HTMT2 Discriminant Overlap Profile",
    nested_steps: "Nested Model Comparison Steps",
  };

  return (
    <ChartFrame
      title={titleMap[table.schemaKind] ?? "Aggregate Diagnostic Profile"}
      subtitle={`Schema: ${table.schemaKind} · Missing values remain blank (NA != 0)`}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat="No automated cutoff bands or pass/fail thresholds are drawn; review exact stored values and warnings against study criteria."
      onTraceSource={onTraceSource}
    />
  );
};
