import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { ParsedTable } from "../../types/domain";
import { MOST_PANELS, dotPanels, rangeOf, shortNumber } from "./panels";

/** What a drawing leaves out or cuts off looks like a number that does not exist. */

type Seen = { option: { xAxis: unknown; yAxis: { data?: string[]; min?: number; max?: number }[] & { min: number; max: number }; series: { name: string; data: unknown[] }[]; title: { text: string }[] }; caveat: string };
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

it("agreement below zero stays in the drawing", () => {
  const s = drawn(<ReliabilityProfileChart table={table("icc", ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"], [["x", "ICC", "-0.31", "-0.52", "-0.12"], ["y", "ICC", "0.8", "0.7", "0.9"]])} />);
  expect(s.option.yAxis.min).toBeLessThanOrEqual(-0.52);
  expect(s.option.yAxis.max).toBe(1);
  const usual = drawn(<ReliabilityProfileChart table={table("icc", ["construct", "statistic_type", "estimate", "ci_lower", "ci_upper"], [["y", "ICC", "0.8", "0.7", "0.9"]])} />);
  expect([usual.option.yAxis.min, usual.option.yAxis.max]).toEqual([0, 1]);
});

describe("a table of several numbers", () => {
  it("gives each number its own axis, so that a small one is not hidden by a large one", () => {
    const s = drawn(<DiagnosticOverviewChart table={table("nested_steps", ["step_id", "delta_chisq", "p_value"], [["s1", "107.3", "0.0036"], ["s2", "20", "NA"]])} />);
    expect(axes(s)).toHaveLength(2);
    expect(axes(s)[1].max).toBeLessThan(0.01);
    expect(s.option.series[1].data).toEqual([[0.0036, 0]]);
  });

  it("names what is only in the table", () => {
    const headers = ["scale", ...Array.from({ length: MOST_PANELS + 2 }, (_, i) => `measure${i}`), "mean_age"];
    const s = drawn(<DiagnosticOverviewChart table={table("diagnostics", headers, [headers.map((_, i) => (i ? String(i) : "a"))])} />);
    expect(s.option.title.map((t) => t.text)).toEqual(headers.slice(1, MOST_PANELS + 1));
    for (const name of headers.slice(MOST_PANELS + 1)) expect(s.caveat).toContain(name);
  });
});
