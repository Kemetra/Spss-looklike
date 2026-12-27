import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClaimMark } from "../components/ClaimMark";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { claimInterval, type Claim } from "./claim";
import sample from "./testData/sampleResults.json";

const RESULTS = sample as unknown as Record<string, DataAnalysisResult>;
const claim = (result: DataAnalysisResult, locale: "ar" | "en" = "en") => claimInterval(result, buildReport(result, locale));
/** The same result with other cells in one column of one table. */
const withCells = (result: DataAnalysisResult, table: string, column: string, to: (v: number | null) => number | null): DataAnalysisResult => ({
  ...result,
  tables: result.tables.map((t) => (t.id !== table ? t : { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((v, i) => (t.columns[i].key === column ? to(v) : v)) })) })),
});

describe("the interval under the first sentence", () => {
  it("is Welch's row for two groups, and says which group is taken from which", () => {
    expect(claim(RESULTS.welch)).toMatchObject({ none: 0, text: "“Female” minus “Male”: -0.034, 95% CI [-0.346, 0.279]" });
  });

  it("is the pair that the sentences name first, in the same direction", () => {
    const found = claim(RESULTS.groups_three)!;
    expect(found.text).toBe("“Third” minus “First”: 0.581, 95% CI [0.172, 0.991]");
    expect([found.low < found.value, found.value < found.high, found.low > 0]).toEqual([true, true, true]);
    expect(buildReport(RESULTS.groups_three, "en").paragraphs[1]).toContain("“Third” is higher than “First” by 0.581");
  });

  it("is there for one correlation, two measurements and one factor", () => {
    expect(claim(RESULTS.correlation)?.text).toBe("Correlation: 0.505, 95% CI [0.358, 0.627]");
    expect(claim(RESULTS.paired)?.text).toBe("“Mean ease” minus “Mean interaction”: 0.003, 95% CI [-0.185, 0.191]");
    const one = { ...RESULTS.regression, tables: RESULTS.regression.tables.map((t) => (t.id === "coefficients" ? { ...t, rows: t.rows.slice(0, 2) } : t)) };
    expect(claim(one)?.text).toMatch(/^Slope \(B\): /);
  });

  it("stays away where no single estimate stands behind the sentence", () => {
    for (const name of ["mann_whitney", "kruskal", "correlations", "regression", "known_mean", "friedman", "descriptives", "sem"]) expect(claim(RESULTS[name]), name).toBeNull();
    // The groups as a whole do not differ, or no pair does.
    expect(claim(withCells(RESULTS.groups_three, "welch_anova", "p", () => 0.2))).toBeNull();
    expect(claim(withCells(RESULTS.groups_three, "games_howell", "p", () => 0.2))).toBeNull();
    // An interval that could not be calculated, and an old result without the table.
    expect(claim(withCells(RESULTS.welch, "t_test", "ci_low", () => null))).toBeNull();
    expect(claim({ ...RESULTS.correlation, tables: [] })).toBeNull();
  });

  it.each(["ar", "en"] as const)("has only digits of the tables (%s)", (locale) => {
    for (const [name, result] of Object.entries(RESULTS)) {
      const report = buildReport(result, locale);
      const found = claimInterval(result, report);
      if (!found) continue;
      const cells = new Set(report.tables.flatMap((t) => t.rows.flat()).map((c) => c.replace(/[-\u200e]/g, "")));
      const said = found.text.slice(found.text.lastIndexOf(": ")).replace(/95%/, "").match(/\d*\.?\d+/g)!;
      expect(said).toHaveLength(3);
      for (const n of said) expect(cells.has(n), `${name}: ${n}`).toBe(true);
    }
  });
});

describe("the mark", () => {
  const drawn = (c: Claim) => render(<I18nProvider initialLocale="en"><ClaimMark claim={c} /></I18nProvider>).container;
  it("is full where the interval leaves out zero, and open where it holds it", () => {
    const sure = drawn({ value: 0.5, low: 0.2, high: 0.8, none: 0, text: "Difference: 0.5" });
    expect(sure.querySelector("circle")?.getAttribute("fill")).toBe("var(--mark)");
    expect(sure.textContent).toContain("Difference: 0.5");
    const unsure = drawn({ value: 0.1, low: -0.2, high: 0.4, none: 0, text: "" });
    expect(unsure.querySelector("circle")?.getAttribute("fill")).toBe("var(--surface-paper)");
    expect(unsure.querySelector(".claim-range")?.getAttribute("stroke-width")).toBe("2");
  });
});
