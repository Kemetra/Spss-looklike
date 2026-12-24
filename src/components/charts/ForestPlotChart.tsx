import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, columnIndex as idx, escapeHtml } from "./theme";

const isConventional = (seType: string) => seType.toLowerCase().startsWith("conventional");

export const ForestPlotChart: React.FC<{ table: ParsedTable; onTraceSource?: () => void }> = ({
  table,
  onTraceSource,
}) => {
  const { tx } = useI18n();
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
          return `${escapeHtml(d.label)}<br/>${tx("Estimate", "التقدير")}: ${d.est.toFixed(6)}<br/>[${d.lo.toFixed(6)}, ${d.hi.toFixed(6)}]`;
        },
      },
      grid: { left: 12, right: 32, top: 34, bottom: 34, containLabel: true },
      xAxis: {
        type: "value",
        name: tx("Estimate and confidence interval", "التقدير وفترة الثقة"),
        nameLocation: "middle",
        nameGap: 26,
        min: minV,
        max: maxV,
        splitLine: CHART_SPLIT_LINE,
        axisLabel: CHART_AXIS_LABEL,
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: categories,
        axisLabel: CHART_AXIS_LABEL,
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
            const color = isConventional(seType) ? CHART.accent : CHART.amber;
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
            itemStyle: { color: isConventional(p.seType) ? CHART.accent : CHART.amber },
          })),
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: CHART.ink, type: "solid", width: 1.5 },
            label: { formatter: "0", position: "end", color: CHART.ink, fontSize: 12 },
            data: [{ xAxis: 0 }],
          },
          z: 3,
        },
      ],
    };
  }, [table, termIdx, labelIdx, seTypeIdx, estIdx, loIdx, hiIdx, tx]);

  const ciLvl = table.rows[0]?.[ciLvlIdx]?.raw ?? "NA";
  const plottedCount = table.rows.filter((r) => typeof r[estIdx]?.numeric === "number").length;
  const naCount = table.rows.filter((r) => r[estIdx]?.isNa).length;

  return (
    <ChartFrame
      title={tx("Coefficients and confidence intervals", "المعاملات وفترات الثقة")}
      subtitle={tx(
        `Sample size: ${table.sampleNSummary ?? "NA"} · Interval level: ${ciLvl}`,
        `حجم العيّنة: ${table.sampleNSummary ?? "NA"} · مستوى الثقة: ${ciLvl}`,
      )}
      height={Math.max(300, 100 + plottedCount * 30)}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={
        tx(
          "Teal: conventional standard error. Amber: robust. Rows keep the order of the file.",
          "الأزرق المخضر: خطأ معياري تقليدي. الكهرماني: خطأ متين. ترتيب الصفوف كما في الملف.",
        ) + (naCount > 0 ? tx(` Rows without an estimate: ${naCount}, shown in the table.`, ` صفوف بلا تقدير: ${naCount}، وتظهر في الجدول.`) : "")
      }
      onTraceSource={onTraceSource}
    />
  );
};
