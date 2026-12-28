import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, Details } from "../types/dataAnalysis";
import { NO_CHOICES, isSeedWrong, readDetails, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { intervalDecides, intervalPercent, readSeed, sayLevel } from "./chosenSettings";
import { findingsOf } from "./findings";
import { lostSamples } from "./lostSamples";
import { modelView } from "./modelView";
import { keyNumbers } from "./presentation";
import type { AnalysisItem } from "./outputs";
import { vivaQuestions } from "./viva";
import { withoutReport } from "./withoutReport";
import results from "./testData/sampleResults.json";

/** The settings of a model that a person can change, from the choice to the words of the result. */

const saved = results as unknown as Record<string, DataAnalysisResult>;
const MODELS = ["mediation", "moderation", "pls", "sem", "cfa", "route_contrasts", "around_mean", "route_changed", "route_changed_twice", "route_two_groups"];
const USUAL_TESTS = ["welch", "anova", "correlation", "correlations", "regression", "robust", "reliability", "paired", "repeated", "logistic", "two_way", "ancova"];
const withSettings = (name: string, details: Details): DataAnalysisResult => ({ ...saved[name], details: { ...saved[name].details, ...details } });
const chosen = (kind: string, patch: Partial<Choices>) => ({ ...NO_CHOICES, kind, ...patch }) as Choices;
const words = (result: DataAnalysisResult, locale: "ar" | "en") => {
  const report = buildReport(result, locale);
  return JSON.stringify([report, buildReport(result, locale, true), findingsOf(result, locale), keyNumbers(result, report)]);
};

describe("the start of the random draw", () => {
  it("is a whole number that R can take", () => {
    expect(["", "  ", "42", " 7 ", "٤٢", "2147483647"].map(readSeed)).toEqual([null, null, 42, 7, 42, 2147483647]);
    expect(["0", "-1", "1.5", "abc", "2147483648", "1e3"].map(readSeed)).toEqual(Array(6).fill("wrong"));
  });

  it("stops the run while it is wrong, and only where something is drawn", () => {
    expect(isSeedWrong(chosen("pls", { seed: "x" }))).toBe(true);
    expect(isSeedWrong(chosen("descriptives", { seed: "x" }))).toBe(false);
  });
});

describe("what is asked of the engine", () => {
  const all: Partial<Choices> = { level: 99, corrected: true, seed: "7", oneSided: true, factorScheme: true };

  it("is nothing while nobody changed a setting", () => {
    for (const kind of ["mediation", "moderation", "pls", "sem"]) expect(readDetails(chosen(kind, {}))).toBeNull();
    expect(readDetails(chosen("pls", { seed: "20251225" }))).toBeNull();
  });

  it("holds only what the analysis knows", () => {
    const drawn = { level: 99, corrected: true, seed: 7 };
    expect(readDetails(chosen("pls", all))).toEqual({ ...drawn, oneSided: true, factorScheme: true });
    expect(readDetails(chosen("mediation", all))).toEqual(drawn);
    expect(readDetails(chosen("sem", all))).toEqual(drawn);
    // Answers taken as an order draw nothing again, so nothing of the draw is asked for, and a wrong start stops nothing.
    expect(readDetails(chosen("sem", { ...all, manySamples: true, ordered: true }))).toEqual({ level: 99, ordered: true });
    expect(isSeedWrong(chosen("sem", { seed: "x", ordered: true }))).toBe(false);
    expect(readDetails(chosen("pls", { ordered: true }))).toBeNull();
    expect(readDetails(chosen("moderation", all))).toEqual({ level: 99 });
    for (const kind of ["compare_groups", "correlation", "repeated"]) expect(readDetails(chosen(kind, all))).toEqual({ level: 99, oneSided: true });
    for (const kind of ["regression", "logistic", "factorial", "reliability", "association"]) expect(readDetails(chosen(kind, all))).toEqual({ level: 99 });
    expect(readDetails(chosen("descriptives", all))).toBeNull();
  });
});

describe("the level in the words of a result", () => {
  it("goes with the sides of the test", () => {
    const at = (details: Details) => intervalPercent({ details } as DataAnalysisResult);
    expect([at({}), at({ level: 90 }), at({ level: 99 }), at({ oneSided: true }), at({ level: 99, oneSided: true })]).toEqual([95, 90, 99, 90, 98]);
    expect(intervalDecides({ details: { level: 99 } })).toBe(false);
    expect(intervalDecides({ details: { oneSided: true } })).toBe(true);
    expect(intervalDecides({ details: { ordered: true } })).toBe(false);
  });

  it("changes no other 95%", () => {
    const result = withSettings("pls", { level: 90 });
    expect(sayLevel("95% of the people, 95% CI [1, 2], a 95% confidence interval", result)).toBe("95% of the people, 90% CI [1, 2], a 90% confidence interval");
    expect(sayLevel("95% من الأشخاص، وفترة الثقة 95%", result)).toBe("95% من الأشخاص، وفترة الثقة 90%");
  });

  it("leaves the words of the person alone", () => {
    const result = withSettings("pls", { level: 99 });
    expect(sayLevel("“My 95% interval”: 95% interval [1, 2]", result)).toBe("“My 95% interval”: 99% interval [1, 2]");
    expect(sayLevel("«فترة الثقة 95%»: فترة الثقة 95%", result)).toBe("«فترة الثقة 95%»: فترة الثقة 99%");
    const item = { id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result, why: "I report the 95% interval" } as AnalysisItem;
    expect(JSON.stringify(vivaQuestions([item], null, "en"))).toContain("The reason you wrote: I report the 95% interval");
  });

  it.each([...MODELS, ...USUAL_TESTS])("is the chosen one everywhere: %s", (name) => {
    for (const locale of ["en", "ar"] as const) {
      expect(words(saved[name], locale)).toContain("95%");
      const said = words(withSettings(name, { level: 99 }), locale);
      expect(said).toContain("99%");
      expect(said.match(/.{0,60}95%.{0,30}/g) ?? []).toEqual([]);
    }
  });

  it("is that of one side for PLS, which also says so", () => {
    const said = words(withSettings("pls", { oneSided: true }), "en");
    expect(said).toContain("90% ");
    expect(said).toContain("one side only");
    expect(said).not.toMatch(/95%/);
    expect(words(saved.pls, "en")).not.toContain("one side only");
  });
});

describe("a relationship through other axes", () => {
  /** The one route of the sample with this p, and an interval at this level that says the opposite of p. */
  const routed = (details: Details, p: number, [low, high]: [number, number]): DataAnalysisResult => {
    const pls = withSettings("pls", details);
    const route = pls.tables.find((t) => t.id === "pls_indirect")!;
    const at = (key: string) => route.columns.findIndex((c) => c.key === key);
    const [row] = route.rows;
    const changed = { ...route, rows: [{ ...row, cells: row.cells.map((v, i) => (i === at("boot_low") ? low : i === at("boot_high") ? high : v)) }] };
    const samples = { ...route, id: "pls_indirect_boot", columns: [{ ...route.columns[0], key: "p" }], rows: [{ ...row, cells: [p] }] };
    return { ...pls, tables: [...pls.tables.map((t) => (t === route ? changed : t)), samples] };
  };
  const clear = (result: DataAnalysisResult) => findingsOf(result, "en").find((f) => f.key.startsWith("indirect:"))!.clear;
  const route = (result: DataAnalysisResult) => modelView(result, buildReport(result, "en"))!.routes[0].clear;
  const text = (result: DataAnalysisResult) => buildReport(result, "en").paragraphs.join(" ");

  it("goes by its p in PLS-SEM when the interval has another level", () => {
    const wide = routed({ level: 99 }, 0.03, [-0.01, 0.2]);
    expect([clear(wide), route(wide)]).toEqual([true, true]);
    expect(text(wide)).toContain("Indirect routes with p below .05: ");
    const narrow = routed({ level: 90 }, 0.07, [0.01, 0.2]);
    expect([clear(narrow), route(narrow)]).toEqual([false, false]);
    expect(text(narrow)).not.toMatch(/Indirect routes (with|whose)/);
  });

  it("is defended by what decided it", () => {
    const cover = (name: string, details: Details) => {
      const item = { id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: withSettings(name, details) } as AnalysisItem;
      return vivaQuestions([item], null, "en").find((q) => q.id === "method:indirect")!.cover.join(" ");
    };
    const [interval, p] = [/interval that leaves out zero/, /p below \.05 is the evidence/];
    for (const [name, details] of [["pls", {}], ["mediation", { level: 90 }], ["sem", { level: 90 }]] as const) {
      expect(cover(name, details)).toMatch(interval);
      expect(cover(name, details)).not.toMatch(p);
    }
    expect(cover("pls", { level: 90 })).toMatch(p);
    expect(cover("pls", { level: 90 })).not.toMatch(interval);
  });

  it("goes by its interval as before when nobody chose a level", () => {
    const usual = routed({}, 0.07, [0.01, 0.2]);
    expect([clear(usual), route(usual)]).toEqual([true, undefined]);
    expect(text(usual)).toContain("Indirect routes whose 95% interval does not include zero: ");
  });
});

describe("the same analysis without some people", () => {
  it("names the level of its intervals", () => {
    const said = (details: Details, locale: "ar" | "en") => JSON.stringify(withoutReport(withSettings("mediation", details), withSettings("mediation", details), locale));
    expect(said({}, "en")).toContain("95% interval");
    for (const locale of ["en", "ar"] as const) {
      expect(said({ level: 99 }, locale)).toContain("99%");
      expect(said({ level: 99 }, locale)).not.toContain("95%");
    }
  });
});

describe("samples that could not be calculated", () => {
  it("make an interval unsure from the share that it leaves out at one end", () => {
    const unsure = (lost: number, details: Details) => {
      const count = (code: string, key: number) => ({ code, detail: { key: String(key), names: [] } });
      return lostSamples({ ...withSettings("pls", details), notes: [count("boot_samples", 1000), count("boot_dropped", lost)] })!.unsure;
    };
    expect([unsure(25, {}), unsure(26, {})]).toEqual([false, true]);
    expect([unsure(5, { level: 99 }), unsure(6, { level: 99 })]).toEqual([false, true]);
    expect([unsure(50, { level: 90 }), unsure(51, { level: 90 })]).toEqual([false, true]);
  });
});

describe("a test to one side", () => {
  it.each(["welch", "mann_whitney", "correlation", "paired", "wilcoxon"])("says so in the result: %s", (name) => {
    const report = buildReport(withSettings(name, { oneSided: true }), "en");
    expect(report.footnotes.join(" ")).toContain("one side only");
    expect(report.how?.find(([what]) => what === "Significance level")?.[1]).toBe("0.05, one-sided");
    expect(JSON.stringify(report)).not.toMatch(/95%|2-tailed/);
  });
});

describe("the kind of interval and the weighting", () => {
  it("are named in the result", () => {
    const usual = words(saved.pls, "en");
    expect(usual).toMatch(/percentile bootstrap/i);
    expect(usual).toMatch(/path weighting/i);
    const said = words(withSettings("pls", { corrected: true, factorScheme: true }), "en");
    expect(said).toMatch(/bias-corrected bootstrap/i);
    expect(said).toMatch(/factor weighting/i);
    expect(said).not.toMatch(/percentile bootstrap|path weighting/i);
  });
});
