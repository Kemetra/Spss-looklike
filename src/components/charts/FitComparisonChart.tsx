import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, CHART_TEXT, columnIndex as idx } from "./theme";

export const FitComparisonChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const { tx } = useI18n();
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
      return row?.[admIdx]?.raw.toUpperCase() === "FALSE" ? `${m}\n(${tx("not acceptable", "غير مقبول")})` : m;
    });

    return {
      animation: false,
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: CHART_TEXT },
      grid: { left: 56, right: 56, top: 52, bottom: 56 },
      xAxis: {
        type: "category",
        data: admLabels,
        axisLabel: { ...CHART_AXIS_LABEL, lineHeight: 18 },
      },
      yAxis: [
        {
          type: "value",
          name: "CFI",
          min: 0.8,
          max: 1.0,
          splitLine: CHART_SPLIT_LINE,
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
        { name: "CFI (Scaled)", type: "bar", data: pick("Scaled", cfiIdx), itemStyle: { color: CHART.accent }, barMaxWidth: 28 },
        { name: "CFI (Robust)", type: "bar", data: pick("Robust", cfiIdx), itemStyle: { color: CHART.tint }, barMaxWidth: 28 },
        { name: "RMSEA (Scaled)", type: "line", yAxisIndex: 1, data: pick("Scaled", rmseaIdx), symbolSize: 8, itemStyle: { color: CHART.amber } },
        { name: "RMSEA (Robust)", type: "line", yAxisIndex: 1, data: pick("Robust", rmseaIdx), symbolSize: 8, lineStyle: { type: "dashed" }, itemStyle: { color: CHART.ink } },
      ],
    };
  }, [table, mIdx, ftIdx, cfiIdx, rmseaIdx, admIdx, tx]);

  return (
    <ChartFrame
      title={tx("Model fit: scaled and robust shown apart", "مطابقة النماذج (Scaled, Robust)")}
      subtitle={tx(`Sample size: ${table.sampleNSummary ?? "NA"}`, `حجم العيّنة: ${table.sampleNSummary ?? "NA"}`)}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={tx(
        "No cutoff lines are drawn, because no cutoff suits every model. Unacceptable models stay visible with a label. The CFI axis starts at 0.80.",
        "لا نرسم حدود قبول لأنها لا تناسب كل نموذج. النماذج غير المقبولة تبقى ظاهرة ومكتوبًا عليها ذلك. محور CFI يبدأ من 0.80.",
      )}
      onTraceSource={onTraceSource}
    />
  );
};
