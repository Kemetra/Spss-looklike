import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { fileLabel } from "../../study/names";
import { EvidenceTable } from "../EvidenceTable";
import { ChartFrame } from "./ChartFrame";
import { CHART_AXIS_LABEL, CHART_SERIES, CHART_SPLIT_LINE, CHART_TEXT } from "./theme";

export const DiagnosticOverviewChart: React.FC<{
  table: ParsedTable;
  /** Turns a scale code from the file into the name the study gives it. */
  nameOf?: (code: string) => string;
  onTraceSource?: () => void;
}> = ({ table, nameOf = (code) => code, onTraceSource }) => {
  const { locale, tx } = useI18n();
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
      const a = nameOf(r[0]?.raw ?? "");
      const b = table.headers[1]?.toLowerCase().includes("pair") || table.headers[1]?.toLowerCase().includes("step")
        ? ` / ${nameOf(r[1]?.raw ?? "")}`
        : "";
      return `${a}${b}`;
    });
    return { labels: lbls, seriesCols: candidateCols };
  }, [table, nameOf]);

  const option = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 4, textStyle: CHART_TEXT },
      grid: { left: 56, right: 24, top: 40, bottom: 52 },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { ...CHART_AXIS_LABEL, rotate: labels.length > 5 ? 20 : 0 },
      },
      yAxis: { type: "value", splitLine: CHART_SPLIT_LINE, axisLabel: CHART_AXIS_LABEL },
      series: seriesCols.map((col, idx) => ({
        name: col.name,
        type: "bar",
        barMaxWidth: 26,
        itemStyle: { color: CHART_SERIES[idx % CHART_SERIES.length] },
        data: table.rows.map((r) => {
          const cell = r[col.idx];
          return !cell || cell.isNa ? null : (cell.numeric ?? null);
        }),
      })),
    }),
    [labels, seriesCols, table.rows],
  );

  if (seriesCols.length === 0) return <EvidenceTable table={table} onInspectSource={onTraceSource} />;

  const titleMap: Record<string, string> = {
    diagnostics: tx("Missing values and diagnostics", "القيم المفقودة والفحوص"),
    invariance: tx("Invariance steps", "خطوات ثبات القياس"),
    htmt2: tx("Overlap between scales (HTMT2)", "تداخل الأبعاد HTMT2"),
    nested_steps: tx("Step-by-step comparison", "المقارنة خطوة بخطوة"),
  };

  return (
    <ChartFrame
      title={titleMap[table.schemaKind] ?? fileLabel(table.relativePath, locale)}
      sourcePath={table.relativePath}
      option={option}
      table={table}
      caveat={tx(
        "Missing values stay blank, not zero. No cutoff lines are drawn: judge the numbers by your study's own criteria.",
        "القيم المفقودة تبقى فارغة ولا تُرسم صفرًا. لا نرسم حدود قبول، فاحكم على الأرقام بمعايير دراستك.",
      )}
      onTraceSource={onTraceSource}
    />
  );
};
