import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { ChartFrame } from "./ChartFrame";

function idx(headers: string[], name: string): number {
  return headers.findIndex((h) => h.toLowerCase() === name.toLowerCase());
}

export const ReliabilityProfileChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const cIdx = idx(table.headers, "construct");
  const stIdx = idx(table.headers, "statistic_type");
  const estIdx = idx(table.headers, "estimate");
  const loIdx = idx(table.headers, "ci_lower");
  const hiIdx = idx(table.headers, "ci_upper");

  const option = useMemo<echarts.EChartsOption>(() => {
    const items = table.rows.map((r) => ({
      label: `${r[cIdx]?.raw ?? ""}\n(${r[stIdx]?.raw ?? ""})`,
      est: r[estIdx]?.numeric ?? null,
      lo: r[loIdx]?.numeric ?? null,
      hi: r[hiIdx]?.numeric ?? null,
    }));

    return {
      animation: false,
      tooltip: { trigger: "axis" },
      grid: { left: 52, right: 24, top: 28, bottom: 64 },
      xAxis: {
        type: "category",
        data: items.map((i) => i.label),
        axisLabel: { color: "#181D24", fontSize: 10 },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 1,
        splitLine: { lineStyle: { color: "#E8E5DC" } },
      },
      series: [
        {
          name: "Estimate",
          type: "bar",
          barMaxWidth: 34,
          data: items.map((i) => i.est),
          itemStyle: { color: "#1E4E79" },
        },
        {
          name: "CI Bounds",
          type: "custom",
          renderItem: (_params, api) => {
            const lo = api.value(1);
            const hi = api.value(2);
            if (lo === null || hi === null || Number.isNaN(lo) || Number.isNaN(hi)) return null;
            const pLo = api.coord([api.value(0), lo]);
            const pHi = api.coord([api.value(0), hi]);
            return {
              type: "group",
              children: [
                { type: "line", shape: { x1: pLo[0], y1: pLo[1], x2: pHi[0], y2: pHi[1] }, style: { stroke: "#181D24", lineWidth: 1.8 } },
                { type: "line", shape: { x1: pLo[0] - 6, y1: pLo[1], x2: pLo[0] + 6, y2: pLo[1] }, style: { stroke: "#181D24", lineWidth: 1.8 } },
                { type: "line", shape: { x1: pHi[0] - 6, y1: pHi[1], x2: pHi[0] + 6, y2: pHi[1] }, style: { stroke: "#181D24", lineWidth: 1.8 } },
              ],
            };
          },
          data: items.map((it, i) => [i, it.lo, it.hi]),
          z: 4,
        },
      ],
    };
  }, [table, cIdx, stIdx, estIdx, loIdx, hiIdx]);

  return (
    <ChartFrame
      title={table.schemaKind === "icc" ? "Inter-Rater Agreement Profile (ICC)" : "Internal Consistency Profile"}
      subtitle={`Sample N: ${table.sampleNSummary ?? "NA"} · Statistic semantics shown on x-axis`}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat="No arbitrary cutoff lines drawn. Agreement (ICC) and internal consistency (Omega/Alpha) represent distinct psychometric properties."
      onTraceSource={onTraceSource}
    />
  );
};
