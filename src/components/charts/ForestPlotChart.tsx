import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { ChartFrame } from "./ChartFrame";

function idx(headers: string[], name: string): number {
  return headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
}

export const ForestPlotChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const termIdx = idx(table.headers, "term_id");
  const labelIdx = idx(table.headers, "term_label");
  const seTypeIdx = idx(table.headers, "se_type");
  const estIdx = idx(table.headers, "estimate");
  const loIdx = idx(table.headers, "ci_lower");
  const hiIdx = idx(table.headers, "ci_upper");
  const ciLvlIdx = idx(table.headers, "ci_level");

  const option = useMemo<echarts.EChartsOption>(() => {
    // Preserve exact source ordering (NEVER sort by p-value!). Exclude NA estimate rows from plotted dots while keeping them in Table View.
    const plotted = table.rows
      .filter((r) => r[estIdx]?.numeric !== null && r[estIdx]?.numeric !== undefined)
      .map((r) => {
        const label = `${r[labelIdx]?.raw || r[termIdx]?.raw} [${r[seTypeIdx]?.raw || ""}]`;
        return {
          label,
          seType: r[seTypeIdx]?.raw || "",
          est: r[estIdx]?.numeric as number,
          lo: (r[loIdx]?.numeric ?? r[estIdx]?.numeric) as number,
          hi: (r[hiIdx]?.numeric ?? r[estIdx]?.numeric) as number,
        };
      });

    const categories = plotted.map((p) => p.label);
    const allVals = plotted.flatMap((p) => [p.lo, p.hi, 0]);
    const minV = Math.floor((Math.min(...allVals, -0.2) - 0.05) * 10) / 10;
    const maxV = Math.ceil((Math.max(...allVals, 0.2) + 0.05) * 10) / 10;

    return {
      animation: false,
      tooltip: {
        trigger: "item",
        formatter: (params: unknown) => {
          const p = params as { dataIndex?: number };
          const d = plotted[p.dataIndex ?? 0];
          if (!d) return "";
          return `${d.label}<br/>Estimate: ${d.est.toFixed(6)}<br/>CI: [${d.lo.toFixed(6)}, ${d.hi.toFixed(6)}]`;
        },
      },
      grid: { left: 215, right: 32, top: 34, bottom: 42 },
      xAxis: {
        type: "value",
        name: "Estimate & CI",
        nameLocation: "middle",
        nameGap: 26,
        min: minV,
        max: maxV,
        splitLine: { lineStyle: { color: "#E8E5DC" } },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: categories,
        axisLabel: { color: "#181D24", fontSize: 11 },
      },
      series: [
        {
          name: "CI Interval",
          type: "custom",
          renderItem: (_params, api) => {
            const y = api.coord([0, api.value(0)])[1];
            const xLo = api.coord([api.value(1), api.value(0)])[0];
            const xHi = api.coord([api.value(2), api.value(0)])[0];
            const seType = String(api.value(3));
            const color = seType.toUpperCase() === "HC3" ? "#B45309" : "#1E4E79";
            return {
              type: "group",
              children: [
                { type: "line", shape: { x1: xLo, y1: y, x2: xHi, y2: y }, style: { stroke: color, lineWidth: 2 } },
                { type: "line", shape: { x1: xLo, y1: y - 5, x2: xLo, y2: y + 5 }, style: { stroke: color, lineWidth: 2 } },
                { type: "line", shape: { x1: xHi, y1: y - 5, x2: xHi, y2: y + 5 }, style: { stroke: color, lineWidth: 2 } },
              ],
            };
          },
          data: plotted.map((p, i) => [i, p.lo, p.hi, p.seType]),
          z: 2,
        },
        {
          name: "Point Estimate",
          type: "scatter",
          symbolSize: 8,
          data: plotted.map((p, i) => ({
            value: [p.est, i],
            itemStyle: { color: p.seType.toUpperCase() === "HC3" ? "#B45309" : "#1E4E79" },
          })),
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: "#374151", type: "dashed", width: 1.5 },
            label: { formatter: "0 (null ref)", position: "start", align: "center", distance: 8, color: "#374151", fontSize: 10 },
            data: [{ xAxis: 0 }],
          },
          z: 3,
        },
      ],
    };
  }, [table, termIdx, labelIdx, seTypeIdx, estIdx, loIdx, hiIdx]);

  const ciLvl = table.rows[0]?.[ciLvlIdx]?.raw ?? "0.95";
  const naCount = table.rows.filter((r) => r[estIdx]?.isNa).length;

  return (
    <ChartFrame
      title="Coefficient & Confidence Interval Forest Plot"
      subtitle={`Estimator: ${table.estimatorSummary ?? "unknown"} · Sample N: ${table.sampleNSummary ?? "NA"} · CI level: ${ciLvl}`}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={`Blue = conventional SE, amber = HC3 robust SE. Preserves source order, negative values, and non-significant estimates (zero p-value sorting). ${naCount > 0 ? `${naCount} NA row(s) excluded from plotted points and preserved in Table View.` : ""}`}
      onTraceSource={onTraceSource}
    />
  );
};
