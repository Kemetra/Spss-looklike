import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { ParsedTable } from "../../types/domain";
import * as echarts from "echarts";
import { MOST_PANELS, dotPanels, inLines, panelsHeight, rangeOf, shortNumber } from "./panels";

/** What a drawing leaves out or cuts off looks like a number that does not exist. */

type Seen = { option: { xAxis: unknown; yAxis: { data?: string[]; min?: number; max?: number }[] & { min: number; max: number }; series: { name: string; data: unknown[] }[]; title: { text: string }[] }; caveat: string; height: number };
const seen = vi.hoisted(() => ({ last: null as unknown }));
vi.mock("./ChartFrame", () => ({ ChartFrame: (props: unknown) => ((seen.last = props), null) }));

import { DiagnosticOverviewChart } from "./DiagnosticOverviewChart";
import { FitComparisonChart } from "./FitComparisonChart";
import { ReliabilityProfileChart } from "./ReliabilityProfileChart";

const table = (schemaKind: string, headers: string[], rows: string[][]): ParsedTable =>
  ({
    artifactId: "a",
    relativePath: "outputs/made_up.csv",
    sha256: "",
    schemaKind,
    sensitivity: "aggregate_non_sensitive",
    headers,
    rows: rows.map((r) => r.map((raw) => ({ raw, numeric: raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : null, isNa: raw === "NA" }))),
    totalRows: rows.length,
    truncated: false,
    warnings: [],
    malformedRows: 0,
  }) as ParsedTable;
function drawn(chart: React.ReactElement): Seen {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement("div"));
  act(() => root.render(chart));
  act(() => root.unmount());
  return seen.last as Seen;
}
/** The words that ECharts really writes. It leaves out a name for which it finds no room. */
function wordsOf(s: Seen): string {
  const chart = echarts.init(null, undefined, { renderer: "svg", ssr: true, width: 900, height: s.height ?? 320 });
  chart.setOption(s.option as unknown as echarts.EChartsOption);
  const svg = chart.renderToSVGString();
  chart.dispose();
  return [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).join("|");
}
const axes = (s: Seen) => s.option.xAxis as { min: number; max: number }[];

describe("the axis of a panel", () => {
  it("holds every number, with room at both ends", () => {
    for (const values of [[0.41, 0.97], [-0.3, 0.2], [0.0036], [0], [107.283, null], [-2, -2]]) {
      const [low, high] = rangeOf(values);
      for (const v of values) if (v !== null) expect(v > low && v < high, `${v}`).toBe(true);
    }
    expect(rangeOf([null])).toEqual([0, 1]);
  });

  it("keeps the usual range of a measure and goes on only where a number lies outside it", () => {
    expect(rangeOf([0.94, 0.97], [0.8, 1])).toEqual([0.8, 1]);
    const [low, high] = rangeOf([0.41, 0.97], [0.8, 1]);
    expect(low).toBeLessThan(0.41);
    expect(high).toBe(1);
    expect(rangeOf([0.04, 0.23], [0, 0.12])[0]).toBe(0);
    expect(rangeOf([0.04, 0.23], [0, 0.12])[1]).toBeGreaterThan(0.23);
  });

  it("does not write a small number as zero", () => {
    expect(shortNumber(1e20)).toBe("1.00e+20");
    expect([0.00012, -0.00012, 0, 0.0036, 107.283].map(shortNumber)).toEqual(["0.00012", "-0.00012", "0", "0.004", "107.283"]);
  });

  it("leaves a missing number out and does not draw it as zero", () => {
    const { series } = dotPanels(["a", "b"], [""], [{ name: "p", values: [[null, 0.2]] }]) as { series: { data: unknown[] }[] };
    expect(series[0].data).toEqual([[0.2, 1]]);
  });
});

describe("the fit of models", () => {
  const headers = ["model_id", "fit_type", "cfi", "rmsea", "admissible"];

  it("shows a poor fit beside a good one", () => {
    const s = drawn(<FitComparisonChart table={table("cfa_fit", headers, [["bad", "Scaled", "0.41", "0.23", "TRUE"], ["good", "Scaled", "0.97", "0.04", "TRUE"]])} />);
    const [cfi, rmsea] = axes(s);
    expect(cfi.min).toBeLessThan(0.41);
    expect(rmsea.max).toBeGreaterThan(0.23);
    expect(s.option.series.map((x) => x.data)).toEqual([[[0.41, 0], [0.97, 1]], [[0.23, 0], [0.04, 1]]]);
  });

  it("shows every type of fit in the file, and marks a model that is not acceptable in any of its rows", () => {
    const s = drawn(<FitComparisonChart table={table("cfa_fit", headers, [["m", "Standard", "0.9", "0.05", "TRUE"], ["m", "Robust", "0.88", "NA", "FALSE"]])} />);
    expect(s.option.series.map((x) => x.name)).toEqual(["Standard", "Robust", "Standard", "Robust"]);
    expect(s.option.series[3].data).toEqual([]);
    expect(s.option.yAxis[0].data?.[0]).toMatch(/^m\n\(/);
  });
});

describe("names and rows", () => {
  const headers = ["model_id", "fit_type", "cfi", "rmsea", "admissible"];
  const fit = (rows: string[][], heads = headers) => drawn(<FitComparisonChart table={table("cfa_fit", heads, rows)} />);

  it("writes every long name and every warning", () => {
    const names = ["Eight factor model, original items kept", "Five factor model, weak items removed", "One factor", "نموذج من خمسة محاور بعد حذف الفقرات الضعيفة من كل محور"];
    const words = wordsOf(fit(names.map((n) => [n, "Scaled", "0.95", "0.05", "FALSE"])));
    for (const n of names) for (const line of inLines(n).split("\n")) expect(words.split(line).length - 1, line).toBeGreaterThanOrEqual(2);
    expect(words.match(/\(not acceptable\)|\(غير مقبول\)/g)).toHaveLength(2 * names.length);
  });

  it("gives a model that is there twice a row of its own each time", () => {
    const s = fit(
      [["a", "Scaled", "ML", "0.95", "0.05", "TRUE"], ["a", "Scaled", "WLSMV", "0.62", "0.21", "FALSE"], ["a", "Robust", "WLSMV", "0.61", "0.22", "FALSE"], ["b", "Scaled", "ML", "0.9", "0.1", "TRUE"]],
      ["model_id", "fit_type", "estimator", "cfi", "rmsea", "admissible"],
    );
    expect(s.option.series.slice(0, 2).map((x) => x.data)).toEqual([[[0.95, 0], [0.62, 1], [0.9, 3]], [[0.61, 2]]]);
    const names = s.option.yAxis[0].data ?? [];
    expect(names[0]).toBe("a, ML");
    expect(names[1]).toMatch(/^a, WLSMV\n\(/);
    expect(names[2]).toMatch(/^a, WLSMV \(2\)\n\(/);
    expect(names[3]).toBe("b");
    // Without a column of models the first column names the rows.
    expect(fit([["x", "0.95", "0.05"], ["y", "0.62", "0.21"]], ["model", "cfi", "rmsea"]).option.yAxis[0].data).toEqual(["x", "y"]);
  });

  it("does not take a model for the row of another one", () => {
    const s = fit([["a", "Scaled", "ML", "0.95", "0.05"], ["a", "Scaled", "ML", "0.62", "0.2"], ["a, ML", "Scaled", "ML", "0.8", "0.1"]], ["model_id", "fit_type", "estimator", "cfi", "rmsea"]);
    expect(s.option.series[0].data).toEqual([[0.95, 0], [0.62, 1], [0.8, 2]]);
  });

  it("names a type that the file leaves empty, and gives six types six marks", () => {
    expect(fit([["a", "", "0.9", "0.1", "TRUE"], ["a", "Scaled", "0.9", "0.1", "TRUE"]]).option.series[0].name).not.toBe("");
    const { series } = dotPanels(["m"], ["1", "2", "3", "4", "5", "6", "7"], [{ name: "p", values: Array(7).fill([1]) }]) as { series: { symbol: string; itemStyle: { color: string } }[] };
    expect(new Set(series.map((x) => x.symbol + x.itemStyle.color)).size).toBe(7);
  });

  it("breaks a word that is longer than the line, and counts the lines", () => {
    expect(inLines("a".repeat(60)).split("\n").map((l) => l.length)).toEqual([26, 26, 8]);
    expect(panelsHeight(1, ["a ".repeat(80)])).toBeGreaterThan(panelsHeight(1, ["a"]));
  });
});

it("keeps the order of an Arabic name with English words in it, and gives long names of types their lines", () => {
  const { yAxis } = dotPanels(["نموذج CFA معدل", "CFA معدل"], [""], [{ name: "p", values: [[1, 2]] }]) as { yAxis: { data: string[] }[] };
  const near = (dotPanels(["a", "b"], [""], [{ name: "p", values: [[12345.2, 12347.9]] }]) as { xAxis: { axisLabel: { formatter: (v: number) => string } }[] }).xAxis[0].axisLabel.formatter;
  expect([12346, 12347, 0.1 + 0.2].map(near)).toEqual(["12346", "12347", "0.3"]);
  expect(yAxis[0].data).toEqual(["\u2067نموذج CFA معدل\u2069", "CFA معدل"]);
  const long = Array.from({ length: 6 }, (_, i) => `Satorra-Bentler scaled and shifted ${i}`);
  expect(panelsHeight(1, ["a"], long) - panelsHeight(1, ["a"], long.map((_, i) => String(i)))).toBeGreaterThan(40);
});

it("agreement below zero stays in the drawing", () => {
  const s = drawn(<ReliabilityProfileChart table={table("icc", ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"], [["x", "ICC", "-0.31", "-0.52", "-0.12"], ["y", "ICC", "0.8", "0.7", "0.9"]])} />);
  expect(s.option.yAxis.min).toBeLessThanOrEqual(-0.52);
  expect(s.option.yAxis.max).toBe(1);
  const names = drawn(<ReliabilityProfileChart nameOf={() => "الموثوقية التشغيلية"} table={table("icc", ["construct", "statistic_type", "estimate"], [["x", "ICC", "0.5"]])} />);
  expect(wordsOf(names)).toContain("\u2067الموثوقية\u2069|\u2067التشغيلية\u2069|ICC");
  // A whole question as the name of a scale takes no room from the bars.
  const long = drawn(<ReliabilityProfileChart nameOf={() => "word ".repeat(60)} table={table("icc", ["construct", "statistic_type", "estimate"], [["x", "ICC", "0.5"]])} />);
  expect(long.height - (long.option as unknown as { grid: { bottom: number } }).grid.bottom).toBeGreaterThan(200);
  const usual = drawn(<ReliabilityProfileChart table={table("icc", ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"], [["y", "ICC", "0.8", "0.7", "0.9"]])} />);
  expect([usual.option.yAxis.min, usual.option.yAxis.max]).toEqual([0, 1]);
});

describe("many scales", () => {
  const headers = ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"];
  const scale = (i: number, low = 0.7) => [`Satisfaction with the services of the school number ${i}`, "alpha", "0.8", String(low), "0.9"];
  const many = (n: number, low?: number) => drawn(<ReliabilityProfileChart table={table("reliability", headers, Array.from({ length: n }, (_, i) => scale(i + 1, low)))} />);
  const placed = (s: Seen) => {
    const chart = echarts.init(null, undefined, { renderer: "svg", ssr: true, width: 700, height: s.height });
    chart.setOption(s.option as unknown as echarts.EChartsOption);
    const svg = chart.renderToSVGString();
    chart.dispose();
    return svg;
  };

  it("have their names beside the bars, each with room of its own", () => {
    const s = many(20);
    const { grid, yAxis } = s.option as unknown as { grid: { height: number }; yAxis: { data: string[]; inverse: boolean; axisLabel: { lineHeight: number } } };
    expect(yAxis.data).toHaveLength(20);
    expect(yAxis.data[0]).toMatch(/number 1\n/);
    expect(yAxis.inverse).toBe(true);
    for (const name of yAxis.data) expect(name.split("\n").length * yAxis.axisLabel.lineHeight).toBeLessThan(grid.height / 20);
    expect(s.height).toBeGreaterThan(grid.height);
    const svg = placed(s);
    expect(svg.match(/number \d+</g)).toHaveLength(20);
    expect(svg).not.toContain("NaN");
  });

  it("are not all as high as the longest name, and few of them keep it whole", () => {
    const named = (n: number) => drawn(<ReliabilityProfileChart nameOf={(code) => (code === "s1" ? "word ".repeat(60).trim() : code)} table={table("reliability", headers, Array.from({ length: n }, (_, i) => [`s${i}`, "alpha", "0.8", "0.7", "0.9"]))} />);
    const s = named(20);
    expect(s.height).toBeLessThan(1500);
    expect((s.option.yAxis as unknown as { data: string[] }).data[1]).toMatch(/word…\nword[ word]*\nalpha$/);
    expect((named(6).option.xAxis as { data: string[] }).data[1].match(/word/g)).toHaveLength(60);
  });

  it("can be told apart although their names are long, and give the whole name on request", () => {
    const start = "Satisfaction with the services that the administration of the school gives to the teachers";
    const of = (ends: string[]) => {
      const names = ends.map((e) => `${start} ${e} at every age <b>`);
      return { names, s: drawn(<ReliabilityProfileChart nameOf={(code) => names[Number(code)] ?? code} table={table("reliability", headers, Array.from({ length: 20 }, (_, i) => [String(i), "alpha", "0.8", i ? "0.7" : "", "0.9"]))} />) };
    };
    // These two differ only in the part that would be left out.
    const { names, s } = of(["in the first branch and in all of its smaller offices", "in the second branch and in all of its smaller offices"]);
    const [first, second] = (s.option.yAxis as unknown as { data: string[] }).data;
    expect(first).not.toBe(second);
    const { formatter } = (s.option as unknown as { tooltip: { formatter: (p: unknown) => string } }).tooltip;
    const told = formatter([{ dataIndex: 0 }]).split("<br/>");
    expect(told.join(" ")).toContain(names[0].replace("<b>", "&#60;b&#62;"));
    for (const line of told.slice(0, -2)) expect(line.replace(/&#\d+;/g, "x").length).toBeLessThanOrEqual(48);
    expect(formatter([{ dataIndex: 0 }])).toContain("[NA, 0.9000]");
  });

  it("show an interval from its lower to its upper end, across the page", () => {
    const { series } = many(20).option as unknown as { series: { renderItem: (p: unknown, api: unknown) => { children: { shape: Record<string, number> }[] } }[] };
    const [line, low, high] = series[1].renderItem(null, { value: (k: number) => [3, 0.7, 0.9, 0.8][k], coord: ([x, y]: number[]) => [x * 100, y * 10] }).children.map((c) => c.shape);
    expect([line.x1, line.x2, line.y1, line.y2]).toEqual([70, 90, 30, 30]);
    expect([low.x1, low.x2, low.y1, low.y2]).toEqual([70, 70, 25, 35]);
    expect([high.x1, high.x2]).toEqual([90, 90]);
  });

  it("keep a value below zero, and few scales keep their names below", () => {
    const s = many(20, -0.3).option as unknown as { xAxis: { min: number; type: string }; series: { markLine?: { data: unknown[] } }[] };
    expect([s.xAxis.type, s.xAxis.min]).toEqual(["value", -0.4]);
    expect(s.series[0].markLine?.data).toEqual([{ xAxis: 0 }]);
    expect((many(6).option.xAxis as { type: string }).type).toBe("category");
  });
});

describe("a table of several numbers", () => {
  it("gives each number its own axis, so that a small one is not hidden by a large one", () => {
    const s = drawn(<DiagnosticOverviewChart table={table("nested_steps", ["step_id", "delta_chisq", "p_value"], [["s1", "107.3", "0.0036"], ["s2", "20", "NA"]])} />);
    expect(axes(s)).toHaveLength(2);
    expect(axes(s)[1].max).toBeLessThan(0.01);
    expect(s.option.series[1].data).toEqual([[0.0036, 0]]);
  });

  it("names the counts that it does not draw", () => {
    const s = drawn(<DiagnosticOverviewChart table={table("diagnostics", ["scale", "n_missing", "df", "share"], [["a", "45", "12", "0.2"]])} />);
    expect(s.option.title.map((t) => t.text)).toEqual(["share"]);
    expect(s.caveat).toMatch(/n_missing(, |، )df/);
  });

  it("names what is only in the table", () => {
    const headers = ["scale", ...Array.from({ length: MOST_PANELS + 2 }, (_, i) => `measure${i}`), "mean_age"];
    const s = drawn(<DiagnosticOverviewChart table={table("diagnostics", headers, [headers.map((_, i) => (i ? String(i) : "a"))])} />);
    expect(s.option.title.map((t) => t.text)).toEqual(headers.slice(1, MOST_PANELS + 1));
    for (const name of headers.slice(MOST_PANELS + 1)) expect(s.caveat).toContain(name);
  });
});

it("draws the end of an interval that the file has when it lacks the other", () => {
  const s = drawn(<ReliabilityProfileChart table={table("icc", ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"], [["x", "ICC", "0.5", "0.2", "NA"], ["y", "ICC", "0.8", "NA", "NA"]])} />);
  const { renderItem } = s.option.series[1] as unknown as { renderItem: (p: unknown, api: unknown) => { children: { shape: object }[] } | null };
  const at = (row: unknown) => renderItem(null, { value: (k: number) => (row as number[])[k], coord: ([x, y]: number[]) => [x, y] });
  expect(at(s.option.series[1].data[0])?.children.map((c) => c.shape)).toEqual([{ x1: 0, y1: 0.2, x2: 0, y2: 0.5 }, { x1: -6, y1: 0.2, x2: 6, y2: 0.2 }]);
  expect(at(s.option.series[1].data[1])).toBeNull();
});
