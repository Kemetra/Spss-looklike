import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, Details, ReportFigure } from "../types/dataAnalysis";
import { NO_CHOICES, asksLevel, detailsAsked } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { claimInterval } from "./claim";
import { effectForests } from "./effectForest";
import { figureWords } from "./figureWords";
import { asksForLimit } from "./sixReport";
import type { AnalysisItem } from "./outputs";
import results from "./testData/sampleResults.json";

/** With another level than 95%, no sentence says something else than the p beside it. */

const saved = results as unknown as Record<string, DataAnalysisResult>;

/** The sample with these settings and these numbers in one row of a table. */
function changed(name: string, details: Details, table: string, numbers: Record<string, number>, patch: Partial<DataAnalysisResult> = {}): DataAnalysisResult {
  const result = saved[name];
  return {
    ...result,
    ...patch,
    details: { ...result.details, ...details },
    tables: result.tables.map((t) => (t.id !== table ? t : { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((v, i) => numbers[t.columns[i].key] ?? v) })) })),
  };
}
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join(" ");

describe("the smallest difference that matters", () => {
  const narrow = { p: 0.07, diff: 0.4, ci_low: 0.04, ci_high: 0.76 };
  const wide = { p: 0.03, diff: 0.4, ci_low: -0.08, ci_high: 0.88 };

  it("does not find a difference that p does not find", () => {
    const at = (matters: number, details: Details) => text(changed("welch", details, "t_test", narrow, { matters }));
    expect(at(1, { level: 90 })).toContain("There is no difference that matters to you: the 90% confidence interval");
    expect(at(0.03, { level: 90 })).toContain("is beyond 0.030, but p is not below .05");
    expect(at(0.03, { level: 90 })).not.toContain("The difference matters");
    // Without a chosen level the interval decides, as before.
    expect(at(1, {})).toContain("There is a difference, but it is too small to matter to you: the 95% confidence interval");
    expect(at(0.03, {})).toContain("The difference matters");
  });

  it("does not lose a difference that p finds", () => {
    const result = changed("welch", { level: 99 }, "t_test", wide);
    expect(text(result)).not.toContain("not enough information?");
    expect(asksForLimit(result)).toBe(false);
    expect(text({ ...result, matters: 1 })).toContain("There is a difference, but it is too small to matter to you: the 99% confidence interval");
    const usual = changed("welch", {}, "t_test", wide);
    expect(text(usual)).toContain("No difference, or not enough information? The 95% confidence interval");
    expect(asksForLimit(usual)).toBe(true);
  });
});

it("a question about two values follows its p", () => {
  const wide = { p: 0.03, ci_low: -0.1, ci_high: 1.9 };
  const narrow = { p: 0.07, ci_low: 0.4, ci_high: 1.5 };
  expect(text(changed("ask", { level: 99 }, "answer", wide))).not.toContain("there may be no difference");
  expect(text(changed("ask", {}, "answer", wide))).toContain("The interval includes zero, so there may be no difference");
  const doubtful = text(changed("ask", { level: 90 }, "answer", narrow));
  expect(doubtful).toContain("p is not below .05, so there may be no difference");
  expect(doubtful).not.toContain("The difference matters");
});

describe("the words under a drawing", () => {
  const explained = (figures: ReportFigure[], locale: "ar" | "en") => figures.map((f) => figureWords(f, locale).reading.join(" ")).join(" ");
  it("name the level of its intervals", () => {
    for (const locale of ["en", "ar"] as const) {
      const at = (details: Details) => explained(buildReport({ ...saved.anova, details }, locale).figures ?? [], locale);
      expect(at({})).toContain("95%");
      expect(at({ level: 99 })).toContain("99%");
      expect(at({ level: 99 })).not.toContain("95%");
    }
  });

  it("say that the names tell the level where results of two levels meet", () => {
    const item = (id: string, details: Details) => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: { ...saved.correlation, details } }) as AnalysisItem;
    const words = (...items: AnalysisItem[]) => explained(effectForests(items, "en").figures, "en");
    expect(words(item("a", {}))).toContain("its 95% interval.");
    expect(words(item("a", {}), item("b", { level: 99 }))).toContain("unless its name says another level");
  });
});

describe("the other ways of an analysis", () => {
  it("name the level and the side that they have", () => {
    for (const locale of ["en", "ar"] as const) {
      const said = JSON.stringify(buildReport({ ...saved.shakeGroups, details: { oneSided: true } }, locale));
      expect(said).toContain("90%");
      expect(said).not.toContain("95%");
      expect(said).toContain(locale === "en" ? "asks about the same side" : "تختبر الاتجاه نفسه");
    }
    expect(JSON.stringify(buildReport(saved.shakeGroups, "en"))).not.toContain("the same side as the main analysis");
  });
});

it("asks for a level only where there is an interval", () => {
  expect(asksLevel({ ...NO_CHOICES, kind: "raters", rating: "experts" })).toBe(false);
  expect(asksLevel({ ...NO_CHOICES, kind: "raters", rating: "names" })).toBe(true);
  expect(detailsAsked({ ...NO_CHOICES, kind: "raters", rating: "experts", level: 99 })).toBe(false);
});

describe("the circles of a drawing", () => {
  const wide = { p: 0.03, ci_low: -0.08, ci_high: 0.88, odds_low: 0.92, odds_high: 4.1 };
  const narrow = { p: 0.07, ci_low: 0.04, ci_high: 0.76, odds_low: 1.1, odds_high: 3.2 };
  const circles = (name: string, details: Details, table: string, numbers: Record<string, number>) =>
    (buildReport(changed(name, details, table, numbers), "en").figures ?? []).flatMap((f) => (f.type === "forest" && f.none !== null ? f.rows.map((r) => r.clear) : []));

  it("follow the p beside them where a level was chosen", () => {
    for (const [name, table] of [["regression", "coefficients"], ["logistic", "logit_coefficients"]]) {
      expect(circles(name, { level: 99 }, table, wide).length, name).toBeGreaterThan(0);
      expect(circles(name, { level: 99 }, table, wide).every(Boolean), name).toBe(true);
      expect(circles(name, { level: 90 }, table, narrow).some(Boolean), name).toBe(false);
      // Without a chosen level the interval decides, as before.
      expect(circles(name, {}, table, wide).some(Boolean), name).toBe(false);
    }
  });

  it("follow the p of the test where the effect size has none of its own", () => {
    for (const [name, test, row] of [["welch", "t_test", "cohen_d"], ["paired", "paired_test", "cohen_dz"], ["anova", "welch_anova", "eta_squared"]]) {
      const circle = (details: Details, p: number, ends: [number, number]) => {
        const sized = changed(name, details, "effect_size", { ci_low: ends[0], ci_high: ends[1] });
        const result = { ...sized, tables: sized.tables.map((t) => (t.id === test ? changed(name, details, test, { p }).tables.find((x) => x.id === test)! : t)) };
        const rows = effectForests([{ id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result } as AnalysisItem], "en").figures.flatMap((f) => f.rows);
        expect(rows.length, `${name} ${row}`).toBe(1);
        return rows[0].clear;
      };
      expect(circle({ level: 99 }, 0.03, [-0.1, 0.9]), name).toBe(true);
      expect(circle({ level: 90 }, 0.07, [0.1, 0.9]), name).toBe(false);
      expect(circle({}, 0.03, [-0.1, 0.9]), name).toBe(false);
    }
  });

  it("the mark under the first sentence too", () => {
    const mark = (details: Details, numbers: Record<string, number>) => {
      const result = changed("welch", details, "t_test", numbers);
      return claimInterval(result, buildReport(result, "en"))?.clear;
    };
    expect(mark({ level: 99 }, wide)).toBe(true);
    expect(mark({ level: 90 }, narrow)).toBe(false);
    expect(mark({}, wide)).toBe(false);
  });
});
