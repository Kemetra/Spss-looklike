import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, columnIndex as idx } from "./theme";

export const ReliabilityProfileChart: React.FC<{
  table: ParsedTable;
  /** Turns a scale code from the file into the name the study gives it. */
  nameOf?: (code: string) => string;
  onTraceSource?: () => void;
}> = ({
  table,
  nameOf = (code) => code,
  onTraceSource,
}) => {
  const { tx } = useI18n();
  const cIdx = idx(table.headers, "construct");
  const stIdx = idx(table.headers, "statistic_type");
  const estIdx = idx(table.headers, "estimate");
  const loIdx = idx(table.headers, "ci_lower");
  const hiIdx = idx(table.headers, "ci_upper");

  const option = useMemo<echarts.EChartsOption>(() => {
    const items = table.rows.map((r) => ({
      label: `${nameOf(r[cIdx]?.raw ?? "")}\n${(r[stIdx]?.raw ?? "").replaceAll("_", " ")}`,
      est: r[estIdx]?.numeric ?? null,
      lo: r[loIdx]?.numeric ?? null,
      hi: r[hiIdx]?.numeric ?? null,
    }));

    // A coefficient of agreement or consistency can be below zero, and that is the most important thing to see.
    const lowest = Math.min(0, ...items.flatMap((i) => [i.est, i.lo]).filter((v) => v !== null));
    const highest = Math.max(1, ...items.flatMap((i) => [i.est, i.hi]).filter((v) => v !== null));

    return {
      animation: false,
      tooltip: { trigger: "axis" },
      grid: { left: 52, right: 24, top: 28, bottom: 84 },
      xAxis: {
        type: "category",
        // The names stay below the drawing when a bar goes below zero.
        axisLine: { onZero: false },
        data: items.map((i) => i.label),
        axisLabel: { ...CHART_AXIS_LABEL, interval: 0, lineHeight: 18, width: 104, overflow: "break" },
      },
      yAxis: {
        type: "value",
        min: Math.floor(lowest * 5) / 5,
        max: Math.ceil(highest * 5) / 5,
        interval: highest - lowest <= 2 ? 0.2 : undefined,
        splitLine: CHART_SPLIT_LINE,
      },
      series: [
        {
          name: tx("Estimate", "التقدير"),
          type: "bar",
          barMaxWidth: 34,
          data: items.map((i) => i.est),
          itemStyle: { color: CHART.tint },
          markLine: lowest < 0 ? { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: CHART.ink, type: "solid", width: 1 }, data: [{ yAxis: 0 }] } : undefined,
        },
        {
          name: tx("Confidence interval", "فترة الثقة"),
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
                { type: "line", shape: { x1: pLo[0], y1: pLo[1], x2: pHi[0], y2: pHi[1] }, style: { stroke: CHART.ink, lineWidth: 1.8 } },
                { type: "line", shape: { x1: pLo[0] - 6, y1: pLo[1], x2: pLo[0] + 6, y2: pLo[1] }, style: { stroke: CHART.ink, lineWidth: 1.8 } },
                { type: "line", shape: { x1: pHi[0] - 6, y1: pHi[1], x2: pHi[0] + 6, y2: pHi[1] }, style: { stroke: CHART.ink, lineWidth: 1.8 } },
              ],
            };
          },
          data: items.map((it, i) => [i, it.lo, it.hi]),
          z: 4,
        },
      ],
    };
  }, [table, cIdx, stIdx, estIdx, loIdx, hiIdx, nameOf, tx]);

  return (
    <ChartFrame
      title={table.schemaKind === "icc" ? tx("Agreement (ICC)", "الاتفاق ICC") : tx("Internal consistency", "الاتساق الداخلي")}
      subtitle={tx(`Sample size: ${table.sampleNSummary ?? "NA"}`, `حجم العيّنة: ${table.sampleNSummary ?? "NA"}`)}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={tx(
        "No cutoff lines are drawn. Agreement (ICC) and consistency (omega, alpha) are different properties.",
        "لا نرسم حدود قبول. الاتفاق ICC والاتساق (أوميجا وألفا) خاصيتان مختلفتان.",
      )}
      onTraceSource={onTraceSource}
    />
  );
};
