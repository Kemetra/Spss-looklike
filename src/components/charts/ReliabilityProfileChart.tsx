import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { inLines, ownWay } from "./panels";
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

  const { option, height } = useMemo(() => {
    const items = table.rows.map((r) => ({
      label: inLines(`${nameOf(r[cIdx]?.raw ?? "")}\n${(r[stIdx]?.raw ?? "").replaceAll("_", " ")}`, 16).split("\n").map(ownWay).join("\n"),
      est: r[estIdx]?.numeric ?? null,
      lo: r[loIdx]?.numeric ?? null,
      hi: r[hiIdx]?.numeric ?? null,
    }));

    // A coefficient of agreement or consistency can be below zero, and that is the most important thing to see.
    const lowest = Math.min(0, ...items.flatMap((i) => [i.est, i.lo]).filter((v) => v !== null));
    const highest = Math.max(1, ...items.flatMap((i) => [i.est, i.hi]).filter((v) => v !== null));

    // Long names get their room below the drawing, and take none from the bars.
    const names = 12 + 18 * Math.max(4, ...items.map((i) => i.label.split("\n").length));
    const option: echarts.EChartsOption = {
      animation: false,
      tooltip: { trigger: "axis" },
      grid: { left: 52, right: 24, top: 28, bottom: names },
      xAxis: {
        type: "category",
        // The names stay below the drawing when a bar goes below zero.
        axisLine: { onZero: false },
        data: items.map((i) => i.label),
        axisLabel: { ...CHART_AXIS_LABEL, interval: 0, lineHeight: 18 },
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
            // An end that the file does not have is not drawn; the line then goes from the estimate to the other end.
            const [lo, hi, est] = [1, 2, 3].map((k) => api.value(k)).map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null));
            const from = lo ?? est ?? hi;
            const to = hi ?? est ?? lo;
            if ((lo === null && hi === null) || from === null || to === null) return null;
            const at = (v: number) => api.coord([api.value(0), v]);
            const style = { stroke: CHART.ink, lineWidth: 1.8 };
            const cap = (v: number) => ({ type: "line" as const, shape: { x1: at(v)[0] - 6, y1: at(v)[1], x2: at(v)[0] + 6, y2: at(v)[1] }, style });
            return {
              type: "group",
              children: [
                { type: "line" as const, shape: { x1: at(from)[0], y1: at(from)[1], x2: at(to)[0], y2: at(to)[1] }, style },
                ...[lo, hi].filter((v) => v !== null).map(cap),
              ],
            };
          },
          data: items.map((it, i) => [i, it.lo, it.hi, it.est]),
          z: 4,
        },
      ],
    };
    return { option, height: 236 + names };
  }, [table, cIdx, stIdx, estIdx, loIdx, hiIdx, nameOf, tx]);

  return (
    <ChartFrame
      title={table.schemaKind === "icc" ? tx("Agreement (ICC)", "الاتفاق ICC") : tx("Internal consistency", "الاتساق الداخلي")}
      subtitle={tx(`Sample size: ${table.sampleNSummary ?? "NA"}`, `حجم العيّنة: ${table.sampleNSummary ?? "NA"}`)}
      sourcePath={table.relativePath}
      option={option}
      height={height}
      table={table}
      caveat={tx(
        "No cutoff lines are drawn. Agreement (ICC) and consistency (omega, alpha) are different properties.",
        "لا نرسم حدود قبول. الاتفاق ICC والاتساق (أوميجا وألفا) خاصيتان مختلفتان.",
      )}
      onTraceSource={onTraceSource}
    />
  );
};
