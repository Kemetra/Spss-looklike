import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n, type Locale } from "../../i18n";
import { formatNumber } from "../../study/findings";
import type { HypothesisData } from "../HypothesisFigure";
import { ChartFrame } from "./ChartFrame";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, CHART_TEXT, escapeHtml } from "./theme";

/** The chart lays text out left to right, so Arabic that mixes in "H1" or "HC3" is isolated. */
const isolate = (s: string, locale: Locale) => (locale === "ar" ? `\u2067${s}\u2069` : s);

/** The figure to save for the thesis: same names and same hollow points as the figure on the page. */
export const ForestPlotChart: React.FC<{
  table: ParsedTable;
  data: HypothesisData;
  verified: boolean;
  onTraceSource?: () => void;
}> = ({ table, data, verified, onTraceSource }) => {
  const { locale, tx } = useI18n();
  const robustName = isolate(
    tx(`Interval, ${data.robustName ?? "robust"}`, `فترة بخطأ معياري ${data.robustName ?? "متين"}`),
    locale,
  );
  const conventionalName = tx("Interval, conventional", "فترة بخطأ معياري تقليدي");

  const option = useMemo<echarts.EChartsOption>(() => {
    const kinds = [
      { key: "robust" as const, name: robustName, color: CHART.accent },
      { key: "conventional" as const, name: conventionalName, color: CHART.amber },
    ].filter((k) => data.rows.some((r) => r[k.key]));
    const labels = data.rows.map((r) => (isolate(r.hypothesis ? `${r.hypothesis}  ${r.label}` : r.label, locale)));

    return {
      animation: false,
      tooltip: { trigger: "item" },
      legend: { top: 4, textStyle: CHART_TEXT, data: kinds.map((k) => k.name) },
      grid: { left: 12, right: 32, top: 44, bottom: 40, containLabel: true },
      xAxis: {
        type: "value",
        name: tx("Estimate and confidence interval", "التقدير وفترة الثقة"),
        nameLocation: "middle",
        nameGap: 28,
        scale: false,
        splitLine: CHART_SPLIT_LINE,
        axisLabel: { ...CHART_AXIS_LABEL, formatter: (v: number) => String(Number(v.toFixed(6))).replace("-", "−") },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: CHART_AXIS_LABEL,
      },
      series: kinds.flatMap((kind, k): echarts.SeriesOption[] => {
        const shift = kinds.length > 1 ? (k === 0 ? -9 : 9) : 0;
        const rows = data.rows.flatMap((r, i) => {
          const e = r[kind.key];
          return e ? [{ i, e, label: labels[i] }] : [];
        });
        return [
          {
            name: `${kind.name} `,
            type: "custom",
            silent: true,
            encode: { x: [1, 2], y: 0 },
            renderItem: (_params, api) => {
              const [xLo, mid] = api.coord([api.value(1), api.value(0)]);
              const xHi = api.coord([api.value(2), api.value(0)])[0];
              const y = mid + shift;
              const style = { stroke: kind.color, lineWidth: 2 };
              return {
                type: "group",
                children: [
                  { type: "line", shape: { x1: xLo, y1: y, x2: xHi, y2: y }, style },
                  { type: "line", shape: { x1: xLo, y1: y - 5, x2: xLo, y2: y + 5 }, style },
                  { type: "line", shape: { x1: xHi, y1: y - 5, x2: xHi, y2: y + 5 }, style },
                ],
              };
            },
            data: rows.map(({ i, e }) => [i, e.lo, e.hi]),
            z: 2,
          },
          {
            name: kind.name,
            type: "scatter",
            symbol: "circle",
            symbolSize: 10,
            symbolOffset: [0, shift],
            itemStyle: { color: verified ? kind.color : "#ffffff", borderColor: kind.color, borderWidth: 2.5, opacity: 1 },
            tooltip: {
              formatter: (params) => {
                const row = rows[(params as { dataIndex: number }).dataIndex];
                return `${escapeHtml(row.label)}<br/>${escapeHtml(kind.name)}<br/>${tx("Estimate", "التقدير")}: <bdi dir="ltr">${formatNumber(row.e.est, 6)} [${formatNumber(row.e.lo, 6)}, ${formatNumber(row.e.hi, 6)}]</bdi>`;
              },
            },
            data: rows.map(({ i, e }) => [e.est, i]),
            markLine:
              k === 0
                ? {
                    silent: true,
                    symbol: "none",
                    lineStyle: { color: CHART.ink, type: "solid", width: 1.5 },
                    label: { show: false },
                    data: [{ xAxis: 0 }],
                  }
                : undefined,
            z: 3,
          },
        ];
      }),
    };
  }, [data, verified, robustName, conventionalName, locale, tx]);

  const missing = data.missing.join(locale === "ar" ? "، " : ", ");

  return (
    <ChartFrame
      title={tx("Coefficients and confidence intervals", "المعاملات وفترات الثقة")}
      subtitle={tx(
        `Sample size: ${data.sampleN ?? "NA"} · Interval level: ${data.level ?? "NA"}`,
        `حجم العيّنة: ${data.sampleN ?? "NA"} · مستوى الثقة: ${data.level ?? "NA"}`,
      )}
      height={Math.max(260, 110 + data.rows.length * 52)}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={
        (verified
          ? tx("Filled points are reviewed estimates.", "الدوائر الممتلئة تقديرات تمت مراجعتها.")
          : tx("Hollow points are estimates not reviewed yet.", "الدوائر المفرّغة تقديرات لم تُراجَع بعد.")) +
        " " +
        tx("Rows keep the order of the file.", "ترتيب الصفوف كما في الملف.") +
        (missing ? tx(` No estimate for: ${missing}.`, ` بلا تقدير: ${missing}.`) : "")
      }
      onTraceSource={onTraceSource}
    />
  );
};
