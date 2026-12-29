import React, { useMemo } from "react";
import type * as echarts from "echarts";
import type { ParsedTable } from "../../types/domain";
import { useI18n } from "../../i18n";
import { formatNumber } from "../../study/findings";
import { ChartFrame } from "./ChartFrame";
import { inLines, ownWay } from "./panels";
import { CHART, CHART_AXIS_LABEL, CHART_SPLIT_LINE, columnIndex as idx, escapeHtml } from "./theme";

/** More names than this lie over one another below the bars. They then stand beside them, in rows. */
const MOST_BELOW = 6;
const LINE = 14;
/** Beside the bars, a longer name leaves out its middle: the row of one whole question would else be the height of all. */
const MOST_LINES = 3;
const cut = (name: string) => {
  const lines = inLines(name).split("\n");
  return lines.length > MOST_LINES ? `${lines.slice(0, MOST_LINES - 1).join("\n")}…\n${lines[lines.length - 1]}` : lines.join("\n");
};
/** The names beside the bars. Two that would read the same stay whole. */
function namesBeside(names: string[]): string[] {
  const short = names.map(cut);
  return short.map((s, i) => (short.some((x, k) => x === s && names[k] !== names[i]) ? inLines(names[i]) : s));
}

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
    const inRows = table.rows.length > MOST_BELOW;
    const whole = table.rows.map((r) => nameOf(r[cIdx]?.raw ?? ""));
    const beside = namesBeside(whole);
    const items = table.rows.map((r, i) => {
      const type = (r[stIdx]?.raw ?? "").replaceAll("_", " ");
      return {
        label: (inRows ? `${beside[i]}\n${inLines(type)}` : inLines(`${whole[i]}\n${type}`, 16)).split("\n").map(ownWay).join("\n"),
        name: [whole[i], type],
        est: r[estIdx]?.numeric ?? null,
        lo: r[loIdx]?.numeric ?? null,
        hi: r[hiIdx]?.numeric ?? null,
      };
    });

    // A coefficient of agreement or consistency can be below zero, and that is the most important thing to see.
    const lowest = Math.min(0, ...items.flatMap((i) => [i.est, i.lo]).filter((v) => v !== null));
    const highest = Math.max(1, ...items.flatMap((i) => [i.est, i.hi]).filter((v) => v !== null));

    // Long names get their room below the drawing, and take none from the bars.
    const names = 12 + 18 * Math.max(4, ...items.map((i) => i.label.split("\n").length));
    const rows = items.length * Math.max(30, 8 + LINE * Math.max(...items.map((i) => i.label.split("\n").length)));
    const scales = {
      type: "category" as const,
      // The names stay at the edge of the drawing when a bar goes below zero.
      axisLine: { onZero: false },
      data: items.map((i) => i.label),
      axisLabel: { ...CHART_AXIS_LABEL, interval: 0, lineHeight: inRows ? LINE : 18 },
    };
    const values = {
      type: "value" as const,
      min: Math.floor(lowest * 5) / 5,
      max: Math.ceil(highest * 5) / 5,
      interval: highest - lowest <= 2 ? 0.2 : undefined,
      splitLine: CHART_SPLIT_LINE,
    };
    const option: echarts.EChartsOption = {
      animation: false,
      tooltip: {
        trigger: "axis",
        // The whole name, of which the drawing can leave out the middle. ECharts itself breaks no line here.
        ...(inRows && {
          formatter: (params) => {
            const { name, est, lo, hi } = items[[params].flat()[0].dataIndex];
            const shown = (v: number | null) => (v === null ? "NA" : formatNumber(v, 4));
            return `${name.flatMap((part) => inLines(part, 48).split("\n")).map(escapeHtml).join("<br/>")}<br/>${tx("Estimate", "التقدير")}: <bdi dir="ltr">${shown(est)}</bdi><br/>${tx("Confidence interval", "فترة الثقة")}: <bdi dir="ltr">[${shown(lo)}, ${shown(hi)}]</bdi>`;
          },
        }),
      },
      grid: inRows ? { left: 220, right: 24, top: 12, height: rows } : { left: 52, right: 24, top: 28, bottom: names },
      // The first row of the table stands at the top.
      xAxis: inRows ? values : scales,
      yAxis: inRows ? { ...scales, inverse: true } : values,
      series: [
        {
          name: tx("Estimate", "التقدير"),
          type: "bar",
          barMaxWidth: inRows ? 16 : 34,
          data: items.map((i) => i.est),
          itemStyle: { color: CHART.tint },
          markLine: lowest < 0 ? { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: CHART.ink, type: "solid", width: 1 }, data: [inRows ? { xAxis: 0 } : { yAxis: 0 }] } : undefined,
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
            const at = (v: number) => api.coord(inRows ? [v, api.value(0)] : [api.value(0), v]);
            const style = { stroke: CHART.ink, lineWidth: 1.8 };
            const [across, down] = inRows ? [0, 5] : [6, 0];
            const cap = (v: number) => ({ type: "line" as const, shape: { x1: at(v)[0] - across, y1: at(v)[1] - down, x2: at(v)[0] + across, y2: at(v)[1] + down }, style });
            return {
              type: "group",
              children: [
                { type: "line" as const, shape: { x1: at(from)[0], y1: at(from)[1], x2: at(to)[0], y2: at(to)[1] }, style },
                ...[lo, hi].filter((v) => v !== null).map(cap),
              ],
            };
          },
          // Which numbers belong to which axis: without it the drawing in rows would take the row for a value.
          ...(inRows && { encode: { x: [1, 2], y: 0 } }),
          data: items.map((it, i) => [i, it.lo, it.hi, it.est]),
          z: 4,
        },
      ],
    };
    return { option, height: inRows ? 12 + rows + 34 : 236 + names };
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
