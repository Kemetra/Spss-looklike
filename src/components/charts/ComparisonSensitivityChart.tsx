import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ComparisonResult, ParsedTable } from "../../types/domain";
import { ChartFrame } from "./ChartFrame";

export const ComparisonSensitivityChart: React.FC<{
  comparison: ComparisonResult;
}> = ({ comparison }) => {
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
    const labels = numericRows.map((r) => `${r.termId} (${r.statisticKey})`);
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      legend: { top: 4 },
      grid: { left: 150, right: 28, top: 38, bottom: 44 },
      xAxis: { type: "value", name: "Stored Estimate", nameLocation: "middle", nameGap: 26 },
      yAxis: {
        type: "category",
        inverse: true,
        data: labels,
        axisLabel: { fontSize: 10 },
      },
      series: [
        {
          name: "Left Source",
          type: "bar",
          data: numericRows.map((r) => r.leftNumeric ?? null),
          itemStyle: { color: "#1e4b6e" },
          barMaxWidth: 14,
        },
        {
          name: "Right Source",
          type: "bar",
          data: numericRows.map((r) => ({
            value: r.rightNumeric ?? null,
            itemStyle: {
              color: !isComparable
                ? "#7b8794"
                : r.matchStatus === "out_of_tolerance"
                  ? "#a62b2b"
                  : "#2d6a4f",
            },
          })),
          barMaxWidth: 14,
        },
      ],
    };
  }, [numericRows, isComparable]);

  if (numericRows.length === 0) return null;

  return (
    <ChartFrame
      title="Comparison Sensitivity & Parity Chart"
      subtitle={
        isComparable
          ? `Directly comparable · Declared tolerance: ${comparison.declaredTolerance ?? "unspecified"}`
          : "DESCRIPTIVE SIDE-BY-SIDE ONLY (different estimands / insufficient metadata — no equivalence shading)"
      }
      sourcePath={`${comparison.leftSource} ↔ ${comparison.rightSource}`}
      option={option}
      table={syntheticTable}
      caveat={
        isComparable
          ? "Red right-hand bars mark statistics exceeding declared tolerance; inspect |Diff| in the table below."
          : "Right-hand bars are intentionally neutral gray because estimands or sample N differ; do not interpret bar deltas as equivalence failures."
      }
    />
  );
};
