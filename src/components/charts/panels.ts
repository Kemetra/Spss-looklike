import type * as echarts from "echarts";
import { CHART, CHART_AXIS_LABEL, CHART_SERIES, CHART_SPLIT_LINE, CHART_TEXT } from "./theme";

/** One measure: its name and, for each series, the number of each row. `null` is a number that the file does not have. */
export interface Panel {
  name: string;
  values: (number | null)[][];
  /** The usual range of the measure. The axis shows all of it, so that a small distance looks small, and goes on where a number lies outside it. */
  usual?: [number, number];
}

/** More panels than this are a long page of dots; the table is better then. */
export const MOST_PANELS = 6;

const HEAD = 30;
const FOOT = 34;
/** The marks of one row stand below each other. */
const STEP = 12;
const LINE = 14;
/** Letters that surely fit beside the drawing in one line. */
const LETTERS = 26;

/** A name in lines. The lines are made here and not by ECharts, so that the row can be as high as its name: ECharts leaves out a name that finds no room. */
export function inLines(name: string, most = LETTERS): string {
  const lines: string[] = [];
  for (const part of name.split("\n")) {
    let line = "";
    for (const whole of part.split(" ")) {
      let word = whole;
      if (line && `${line} ${word}`.length > most) {
        lines.push(line);
        line = "";
      }
      for (; word.length > most; word = word.slice(most)) lines.push(word.slice(0, most));
      line = line ? `${line} ${word}` : word;
    }
    lines.push(line);
  }
  return lines.join("\n");
}

function heights(rows: string[], series: number) {
  const lines = Math.max(1, ...rows.map((r) => inLines(r).split("\n").length));
  const all = Math.max(rows.length, 1) * Math.max(30, STEP * series + 8, LINE * lines + 8);
  return { all, each: HEAD + all + FOOT };
}

/** The room for the names of the series: another line for each 60 letters, with the room of a mark for each. */
const topOf = (series: string[]) => 36 + 18 * Math.floor(series.reduce((n, name) => n + name.length + 6, 0) / 60);

export const panelsHeight = (panels: number, rows: string[], series: string[] = [""]) => topOf(series) + panels * heights(rows, series.length).each;

/** The drawing goes from left to right. A name that begins in Arabic keeps its own way, also with English words in it. */
export const ownWay = (line: string) => (/^[^\p{L}]*\p{Script=Arabic}/u.test(line) ? `\u2067${line}\u2069` : line);

/** A short form of a number beside its mark. A number that is not zero is never written as zero. */
export function shortNumber(value: number): string {
  if (Math.abs(value) >= 1e15) return value.toExponential(2);
  if (value !== 0 && Math.abs(value) < 0.001) return String(Number(value.toPrecision(2)));
  return String(Number(value.toFixed(3)));
}

/** From the lowest to the highest number, with room at both ends, so that no mark lies on the edge or outside. */
export function rangeOf(values: (number | null)[], usual?: [number, number]): [number, number] {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (known.length === 0) return usual ?? [0, 1];
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const room = (high - low || Math.abs(high) || 1) * 0.15;
  if (!usual) return [low - room, high + room];
  return [low < usual[0] ? low - room : usual[0], high > usual[1] ? high + room : usual[1]];
}

const SYMBOLS = ["circle", "emptyCircle", "diamond", "emptyTriangle", "rect", "emptyDiamond"];
/** Six symbols and four colours, so that no two of the first twelve series look alike. */
const colourOf = (s: number) => CHART_SERIES[(s + Math.floor(s / SYMBOLS.length)) % CHART_SERIES.length];

/**
 * A panel for each measure, each with an axis of its own, and a dot for each number. Measures of different size do not hide each other, and since
 * a dot is read by its place and not by its length, the axis can begin where the numbers are.
 */
export function dotPanels(rows: string[], series: string[], panels: Panel[]): echarts.EChartsOption {
  const top = topOf(series);
  const { all, each } = heights(rows, series.length);
  return {
    animation: false,
    tooltip: { trigger: "item" },
    legend: series.length > 1 ? { top: 4, data: series, textStyle: CHART_TEXT } : undefined,
    title: panels.map((p, i) => ({ text: p.name, left: 12, top: top + i * each, textStyle: { ...CHART_TEXT, fontSize: 13, fontWeight: 600, width: 600, overflow: "truncate" as const } })),
    grid: panels.map((_, i) => ({ left: 220, right: 64, top: top + i * each + HEAD, height: all })),
    xAxis: panels.map((p, i) => {
      const [min, max] = rangeOf(p.values.flat(), p.usual);
      return {
        type: "value",
        gridIndex: i,
        min,
        max,
        splitNumber: 4,
        splitLine: { ...CHART_SPLIT_LINE, showMinLine: false, showMaxLine: false },
        // The two ends say nothing where they are not round numbers.
        axisLabel: { ...CHART_AXIS_LABEL, color: CHART.muted, showMinLabel: min === p.usual?.[0], showMaxLabel: max === p.usual?.[1], formatter: (v: number) => (Math.abs(v) >= 1e15 ? v.toExponential(2) : String(Number(v.toPrecision(12)))) },
      };
    }),
    yAxis: panels.map((_, i) => ({
      type: "category",
      gridIndex: i,
      inverse: true,
      data: rows.map((r) => inLines(r).split("\n").map(ownWay).join("\n")),
      axisTick: { show: false },
      axisLabel: { ...CHART_AXIS_LABEL, interval: 0, lineHeight: LINE },
    })),
    series: panels.flatMap((p, i) =>
      series.map((name, s) => ({
        name,
        type: "scatter" as const,
        xAxisIndex: i,
        yAxisIndex: i,
        symbol: SYMBOLS[s % SYMBOLS.length],
        symbolSize: 10,
        // Two numbers of one row that are nearly equal stand one above the other.
        symbolOffset: [0, series.length > 1 ? (s - (series.length - 1) / 2) * STEP : 0] as [number, number],
        itemStyle: { color: colourOf(s), borderWidth: 2, opacity: 1 },
        label: { ...CHART_TEXT, fontSize: 11, show: true, position: "right" as const, formatter: (d: { value: unknown }) => shortNumber((d.value as number[])[0]) },
        data: p.values[s].flatMap((v, row) => (v === null ? [] : [[v, row]])),
      })),
    ),
  } as echarts.EChartsOption;
}
