import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ComparisonResult, ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { ChartFrame } from "./ChartFrame";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, CHART_TEXT } from "./theme";

export const ComparisonSensitivityChart: React.FC<{
  comparison: ComparisonResult;
  /** Row label in the reader's language; the file's own codes stay in the table. */
  labelOf: (row: ComparisonResult["rows"][number]) => string;
}> = ({ comparison, labelOf }) => {
  const { tx } = useI18n();
  const numericRows = useMemo(
    () =>
      comparison.rows.filter(
        (r) =>
          (r.leftNumeric !== null && r.leftNumeric !== undefined) ||
          (r.rightNumeric !== null && r.rightNumeric !== undefined),
      ),
    [comparison.rows],
  );

  const syntheticTable = useMemo<ParsedTable>(
    () => ({
      artifactId: comparison.id,
      relativePath: `${comparison.leftSource} vs ${comparison.rightSource}`,
      sha256: comparison.leftSha256,
      schemaKind: "comparison_sensitivity",
      sensitivity: "aggregate_non_sensitive",
      headers: ["term", "statistic", "left", "right", "abs_diff", "status"],
      rows: numericRows.map((r) => [
        { raw: r.termLabel, numeric: null, isNa: false },
        { raw: r.statisticKey, numeric: null, isNa: false },
        { raw: r.leftRaw ?? "NA", numeric: r.leftNumeric ?? null, isNa: r.leftRaw === null || r.leftRaw === undefined },
        { raw: r.rightRaw ?? "NA", numeric: r.rightNumeric ?? null, isNa: r.rightRaw === null || r.rightRaw === undefined },
        {
          raw: r.absDiff !== null && r.absDiff !== undefined ? r.absDiff.toExponential(3) : "—",
          numeric: r.absDiff ?? null,
          isNa: false,
        },
        { raw: r.matchStatus, numeric: null, isNa: false },
      ]),
      totalRows: numericRows.length,
      truncated: false,
      warnings: comparison.limitations,
      malformedRows: 0,
    }),
    [comparison, numericRows],
  );

  const isComparable = comparison.category === "directly_comparable";

  const option = useMemo<echarts.EChartsOption>(() => {
    const labels = numericRows.map((r) => labelOf(r));
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: { top: 4, textStyle: CHART_TEXT },
      grid: { left: 12, right: 28, top: 38, bottom: 34, containLabel: true },
      xAxis: {
        type: "value",
        name: tx("Stored value", "القيمة المحفوظة"),
        nameLocation: "middle",
        nameGap: 28,
        axisLabel: CHART_AXIS_LABEL,
        splitLine: CHART_SPLIT_LINE,
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels,
        axisLabel: CHART_AXIS_LABEL,
      },
      series: [
        {
          name: tx("First source", "المصدر الأول"),
          type: "bar",
          data: numericRows.map((r) => r.leftNumeric ?? null),
          itemStyle: { color: CHART.accent },
          barMaxWidth: 14,
        },
        {
          name: tx("Second source", "المصدر الثاني"),
          type: "bar",
          itemStyle: { color: isComparable ? CHART.tint : CHART.line },
          data: numericRows.map((r) => ({
            value: r.rightNumeric ?? null,
            itemStyle: {
              color: !isComparable
                ? CHART.line
                : r.matchStatus === "out_of_tolerance"
                  ? CHART.err
                  : CHART.tint,
            },
          })),
          barMaxWidth: 14,
        },
      ],
    };
  }, [numericRows, isComparable, labelOf, tx]);

  if (numericRows.length === 0) return null;

  return (
    <ChartFrame
      title={tx("The two sources side by side", "المصدران جنبًا إلى جنب")}
      subtitle={
        isComparable
          ? tx(
              `Largest accepted difference: ${comparison.declaredTolerance ?? "not set"}`,
              `أكبر فرق مقبول: ${comparison.declaredTolerance ?? "غير محدد"}`,
            )
          : tx("Side by side only, not a match test", "عرض للاطلاع فقط، وليس حكمًا بالتطابق")
      }
      sourcePath={`${comparison.leftSource} ↔ ${comparison.rightSource}`}
      height={Math.max(300, 110 + numericRows.length * 40)}
      option={option}
      table={syntheticTable}
      caveat={
        isComparable
          ? tx(
              "A red bar means the difference is larger than accepted.",
              "العمود الأحمر يعني أن الفرق أكبر من المقبول.",
            )
          : tx(
              "The second source is grey because the two do not measure the same thing.",
              "المصدر الثاني رمادي لأن المصدرين لا يقيسان الشيء نفسه.",
            )
      }
    />
  );
};
