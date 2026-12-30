import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { intervalBesideP, midSentence, smallness } from "./effectWords";
import { findingsOf } from "./findings";
import sample from "./testData/sampleResults.json";

/** Real results of the app's own sample questionnaire, which holds invented answers, with other numbers put in. */
const results = sample as unknown as Record<string, DataAnalysisResult>;

/** The result with other numbers in a row of a table. */
function withCells(name: string, id: string, row: number, cells: Record<string, number>): DataAnalysisResult {
  const r = structuredClone(results[name]);
  const t = r.tables.find((x) => x.id === id)!;
  for (const [key, v] of Object.entries(cells)) t.rows[row].cells[t.columns.findIndex((c) => c.key === key)] = v;
  return r;
}
const WEAK = "the relationship is very weak";
const SMALL = "the difference is small";
const said = (r: DataAnalysisResult, at = 0) => smallness(r, findingsOf(r, "en")[at])?.[0] ?? null;

describe("the size beside a clear answer", () => {
  it("is said of a relationship below .10, on either side of zero, and of no other pair", () => {
    const [first] = findingsOf(results.correlations, "en");
    const row = results.correlations.tables.find((t) => t.id === "correlation_pairs")!.rows.findIndex((r) => r.label.key === first.key);
    const p = { p: 0.0001, p_holm: 0.0002 };
    for (const [r, words] of [[0.05, WEAK], [-0.0999, WEAK], [0.1, null], [-0.4, null]] as const) expect(said(withCells("correlations", "correlation_pairs", row, { r, ...p })), `${r}`).toBe(words);
    const small = withCells("correlations", "correlation_pairs", row, { r: 0.05, ...p });
    expect(findingsOf(small, "en").filter((f) => smallness(small, f)).map((f) => f.key)).toEqual([first.key]);
    // Without a clear answer there is nothing to make smaller.
    expect(said(withCells("correlations", "correlation_pairs", row, { r: 0.05, p: 0.2, p_holm: 0.4 }))).toBeNull();
  });

  it("measures Kendall's number as the r of the same strength", () => {
    const p = { p: 0.0001, p_holm: 0.0002 };
    const [r] = ["r"];
    expect(said(withCells("kendall", "correlation_pairs", 0, { [r]: 0.063, ...p }))).toBe(WEAK);
    expect(said(withCells("kendall", "correlation_pairs", 0, { [r]: 0.065, ...p }))).toBeNull();
  });

  it("is said of a partial relationship and of several results at once", () => {
    expect(said(withCells("partial", "partial_pairs", 0, { r_partial: -0.06, p: 0.001 }))).toBe(WEAK);
    expect(said(withCells("partial", "partial_pairs", 0, { r_partial: 0.31, p: 0.001 }))).toBeNull();
    expect(said(withCells("outcomes_relation", "outcome_relations", 0, { r: 0.06, p: 0.001, p_holm: 0.003 }))).toBe(WEAK);
  });

  it("is said wherever the report says it, and only there", () => {
    const tests = { welch: "t_test", ranks_two: "mann_whitney", paired: "paired_test", ranks_paired: "wilcoxon", association: "chi_square" };
    const seen = new Set<string>();
    for (const [name, r] of Object.entries(results)) {
      const [id] = Object.values(tests).filter((x) => r.tables.some((t) => t.id === x));
      const size = r.tables.find((t) => t.id === "effect_size");
      if (!id || !size || !["compare_groups", "repeated", "association"].includes(r.analysis)) continue;
      const p = r.tables.find((t) => t.id === id)!.columns.map((c) => c.key).filter((k) => k === "p" || k === "p_exact");
      for (const value of [0.02, 0.12, 0.25]) {
        const other = structuredClone(r);
        other.tables.find((t) => t.id === "effect_size")!.rows[0].cells[0] = value;
        const test = other.tables.find((t) => t.id === id)!;
        test.rows.forEach((row) => p.forEach((k) => (row.cells[test.columns.findIndex((c) => c.key === k)] = 0.001)));
        const words = /The (difference is small|relationship is very weak)/.exec(buildReport(other, "en").paragraphs.join(" "));
        expect(said(other), `${name} ${value}`).toBe(words ? `the ${words[1]}` : null);
        if (words) seen.add(size.rows[0].label.key);
      }
    }
    expect([...seen].sort()).toEqual(["cohen_d", "cohen_dz", "cramer_v"].concat([...seen].filter((k) => k.includes("rank"))).sort());
    expect(SMALL).toBe("the difference is small");
  });

  it("is said of the whole result, and not of a pair of groups in it", () => {
    const r = structuredClone(results.welch);
    r.tables.find((t) => t.id === "effect_size")!.rows[0].cells[0] = 0.05;
    const f = { ...findingsOf(r, "en")[0], clear: true };
    expect(smallness(r, f)?.[0]).toBe(SMALL);
    expect(smallness(r, { ...f, key: "pair:V2=1|V2=2" })).toBeNull();
  });

  it("is not said of measures that have no such words", () => {
    const r = structuredClone(results.welch);
    r.tables.find((t) => t.id === "effect_size")!.rows[0].label.key = "eta_squared";
    r.tables.find((t) => t.id === "effect_size")!.rows[0].cells[0] = 0.01;
    expect(said(r)).toBeNull();
  });
});

describe("an interval beside its p-value", () => {
  const notAdjusted = /The intervals are not adjusted for the number of tests/;
  const feet = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => buildReport(r, locale).footnotes.join("\n");
  const apart = { ci_low: 0.02, ci_high: 0.4, p: 0.03, p_holm: 0.09 };

  it("is explained where the adjusted p-value and the interval seem to disagree, and once", () => {
    const r = withCells("partial_many", "partial_pairs", 0, apart);
    expect(feet(r).match(new RegExp(notAdjusted, "g"))).toHaveLength(1);
    expect(feet(r, "ar")).toContain("فترات الثقة غير معدلة حسب عدد الاختبارات");
    expect(feet(withCells("partial_many", "partial_pairs", 0, { ...apart, ci_low: -0.4, ci_high: -0.02 }))).toMatch(notAdjusted);
  });

  it("is explained once, and for the interval of a measure of size too", () => {
    const table = { id: "gone_tests", subject: null, columns: ["p_holm", "effect_low", "effect_high"].map((key) => ({ key, names: [] })), rows: [{ label: { key: "V1", names: ["x"] }, cells: [0.07, 0.01, 0.2] }] };
    const r = (t: unknown) => ({ ...results.partial_many, tables: [t] }) as DataAnalysisResult;
    expect(intervalBesideP(r(table))?.[0]).toMatch(notAdjusted);
    expect(intervalBesideP(r({ ...table, rows: [{ ...table.rows[0], cells: [0.07, 0, 0.2] }] }))).toBeNull();
    expect(intervalBesideP(r({ ...table, rows: [{ ...table.rows[0], cells: [null, 0.01, 0.2] }] }))).toBeNull();
    // The p-value was not below .05 before the adjustment either, so that is not the reason.
    const before = (p: number) => r({ ...table, columns: [{ key: "p", names: [] }, ...table.columns], rows: [{ ...table.rows[0], cells: [p, 0.12, 0.01, 0.2] }] });
    expect([0.06, 0.04].map((p) => intervalBesideP(before(p)) !== null)).toEqual([false, true]);
    // These reports have words of their own for it.
    for (const id of ["adjusted_pairs", "repeated_pairs"]) expect(intervalBesideP(r({ ...table, id }))).toBeNull();
  });

  it("is left alone where they agree", () => {
    for (const cells of [{ ...apart, p_holm: 0.04 }, { ...apart, ci_low: -0.02 }]) expect(feet(withCells("partial_many", "partial_pairs", 0, cells))).not.toMatch(notAdjusted);
    expect(intervalBesideP(results.partial_many)).toBeNull();
  });

  it("is explained for the agreement of many raters, whose two numbers are calculated in different ways", () => {
    const cells = { ci_low: 0.03, ci_high: 0.2, p: 0.07 };
    expect(feet(withCells("raters_many", "fleiss", 0, cells))).toContain("The interval of kappa leaves out zero although its p-value is not below .05");
    expect(feet(withCells("raters_many", "fleiss", 0, { ...cells, p: 0.01 }))).not.toContain("The interval of kappa");
    expect(feet(withCells("raters_many", "fleiss", 0, { ...cells, ci_low: -0.03 }))).not.toContain("The interval of kappa");
  });
});

it("takes the capital of a label away in the middle of a sentence, and leaves the name of a group", () => {
  expect(midSentence({ key: "mean_less_sd", names: [] }, "One standard deviation below the mean")).toBe("one standard deviation below the mean");
  expect(midSentence({ key: "V2=1", names: ["Night shift"] }, "Night shift")).toBe("Night shift");
  expect(midSentence({ key: "p16", names: [] }, "16th percentile")).toBe("16th percentile");
});
