import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { ChartFrame } from "./ChartFrame";

function idx(headers: string[], name: string): number {
  return headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
}

export const FitComparisonChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const mIdx = idx(table.headers, "model_id");
  const ftIdx = idx(table.headers, "fit_type");
  const cfiIdx = idx(table.headers, "cfi");
  const rmseaIdx = idx(table.headers, "rmsea");
  const admIdx = idx(table.headers, "admissible");

  const option = useMemo<echarts.EChartsOption>(() => {
    const models = Array.from(new Set(table.rows.map((r) => r[mIdx]?.raw ?? "")));
    const pick = (fitType: string, metricIdx: number) =>
      models.map((m) => {
        const row = table.rows.find(
          (r) => r[mIdx]?.raw === m && r[ftIdx]?.raw.toLowerCase() === fitType.toLowerCase(),
        );
        const val = row?.[metricIdx]?.numeric;
        return val === undefined || val === null ? null : val;
      });
    const admLabels = models.map((m) => {
      const row = table.rows.find((r) => r[mIdx]?.raw === m);
      return row?.[admIdx]?.raw.toUpperCase() === "FALSE" ? `${m}\n(INADMISSIBLE)` : m;
    });

    return {
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11, color: "#434C59" } },
      grid: { left: 56, right: 56, top: 52, bottom: 56 },
      xAxis: {
        type: "category",
        data: admLabels,
        axisLabel: { color: "#181D24", fontSize: 11, lineHeight: 15 },
      },
      yAxis: [
        {
          type: "value",
          name: "CFI",
          min: 0.8,
          max: 1.0,
          splitLine: { lineStyle: { color: "#E8E5DC" } },
        },
        {
          type: "value",
          name: "RMSEA",
          min: 0,
          max: 0.12,
          splitLine: { show: false },
        },
      ],
      series: [
        { name: "CFI (Scaled)", type: "bar", data: pick("Scaled", cfiIdx), itemStyle: { color: "#1E4E79" }, barMaxWidth: 28 },
        { name: "CFI (Robust)", type: "bar", data: pick("Robust", cfiIdx), itemStyle: { color: "#648FB5" }, barMaxWidth: 28 },
        { name: "RMSEA (Scaled)", type: "line", yAxisIndex: 1, data: pick("Scaled", rmseaIdx), symbolSize: 8, itemStyle: { color: "#B45309" } },
        { name: "RMSEA (Robust)", type: "line", yAxisIndex: 1, data: pick("Robust", rmseaIdx), symbolSize: 8, lineStyle: { type: "dashed" }, itemStyle: { color: "#D97706" } },
      ],
    };
  }, [table, mIdx, ftIdx, cfiIdx, rmseaIdx, admIdx]);

  return (
    <ChartFrame
      title="Measurement Model Fit Profile (Scaled vs Robust Separated)"
      subtitle={`Estimator: ${table.estimatorSummary ?? "unknown"} · Sample N: ${table.sampleNSummary ?? "NA"}`}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat="Scaled and Robust indices are plotted as distinct series without universal pass/fail threshold bands. Inadmissible models remain visible and explicitly flagged."
      onTraceSource={onTraceSource}
    />
  );
};
