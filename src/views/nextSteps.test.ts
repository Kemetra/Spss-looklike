import { describe, expect, it } from "vitest";
import { nextStepsText, type StepId } from "../i18n/nextSteps";
import type { AnalysisKind, DataAnalysisResult } from "../types/dataAnalysis";
import { KINDS } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { MOST_STEPS, RULES, nextSteps, type Around } from "./nextSteps";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const ALL_TABS = new Set(["ask", "checkup", "shake", "axes", "without"]);
const around = (patch: Partial<Around> = {}): Around => ({ inChapter: false, done: new Set(), tabs: ALL_TABS, ...patch });
const ids = (id: string, patch?: Partial<Around>) => nextSteps(results[id], around(patch)).map((s) => s.id);
/** The same result with every main p far from .05. */
const without = (id: string, p = 0.6) => {
  const copy = structuredClone(results[id]);
  for (const t of copy.tables) t.rows.forEach((r) => t.columns.forEach((c, i) => c.key === "p" && (r.cells[i] = p)));
  return copy;
};

describe("next steps", () => {
  it("are one to three for every result, and always end in writing", () => {
    for (const [id, result] of Object.entries(results)) {
      const steps = nextSteps(result, around());
      expect(steps.length, id).toBeGreaterThan(0);
      expect(steps.length, id).toBeLessThanOrEqual(MOST_STEPS);
      expect(new Set(steps.map((s) => s.id)).size, id).toBe(steps.length);
      expect(steps.at(-1)?.go, id).toHaveProperty("page");
    }
  });

  it("have something of their own for every kind that has a sample", () => {
    for (const [id, result] of Object.entries(results)) if ((KINDS as AnalysisKind[]).includes(result.analysis)) expect(ids(id).length, id).toBeGreaterThan(1);
  });

  it("say first that an unclear result stays, and offer no other analysis", () => {
    for (const id of ["welch", "anova", "kruskal", "correlation", "partial", "paired", "association"]) {
      const result = without(id);
      expect(findingsOf(result, "en").some((f) => f.main && f.clear), id).toBe(false);
      const steps = nextSteps(result, around());
      expect(steps[0].id, id).toBe("unclear");
      expect(steps.some((s) => s.go && "kind" in s.go), id).toBe(false);
      expect(steps.map((s) => s.id), id).not.toContain("size");
      expect(steps.map((s) => s.id), id).not.toContain("pairs");
    }
  });

  it("send to the table of pairs only when it is there and something differs", () => {
    const clear = without("anova", 0.001);
    expect(nextSteps(clear, around()).map((s) => s.id)).toContain("pairs");
    expect(nextSteps(without("welch", 0.001), around()).map((s) => s.id)).not.toContain("pairs");
  });

  it("know what is done already", () => {
    expect(ids("descriptives")).toEqual(["reliability", "chapter"]);
    expect(ids("descriptives", { done: new Set(["reliability"]) })).toEqual(["chapter"]);
    expect(ids("descriptives", { inChapter: true }).at(-1)).toBe("prior");
    expect(ids("reliability", { inChapter: true }).at(-1)).toBe("method");
  });

  it("ask for the smallest value that matters only where it would settle something", () => {
    // The interval for the difference runs from below 0 to above it.
    expect(ids("welch")).toContain("limit");
    expect(nextSteps({ ...results.welch, matters: 0.5 }, around()).map((s) => s.id)).not.toContain("limit");
    expect(ids("correlation")).not.toContain("limit");
    expect(nextStepsText.en.steps.limit[1]).toMatch(/not from this result/);
    for (const locale of ["ar", "en"] as const) expect(JSON.stringify(buildReport(results.welch, locale))).not.toMatch(/More choices|اختيارات إضافية/);
  });

  it("leave out what a page cannot open", () => {
    for (const id of Object.keys(results)) for (const { go } of nextSteps(results[id], around({ tabs: null }))) expect(go === undefined || "page" in go, id).toBe(true);
    expect(ids("regression", { tabs: new Set() })).not.toContain("checkup");
  });

  it("compare averages only after a fair comparison", () => {
    for (const id of ["unfair", "fair_released"]) {
      const steps = ids(id);
      expect(steps.filter((s) => s === "fairYes" || s === "fairNo"), id).toHaveLength(1);
    }
    expect(ids("unfair")).toContain("fairNo");
  });

  it("begin with a doubt about the model, and still end in writing", () => {
    const doubted = (id: string, code: string) => ({ ...results[id], notes: [...results[id].notes, { code, detail: { key: "V1", names: ["Trust"] } }] });
    const steps = (r: DataAnalysisResult) => nextSteps(r, around()).map((s) => s.id);
    expect(ids("regression")).not.toContain("doubt");
    for (const code of ["one_person_turns", "uneven_spread", "bent_relation"]) expect(steps(doubted("regression", code)), code).toEqual(["doubt", ids("regression")[0], "chapter"]);
    expect(steps(doubted("mediation", "uneven_arrow"))[0]).toBe("doubt");
    // Nothing is unusual about a check that was made.
    expect(steps(doubted("regression", "looked_at"))).toEqual(ids("regression"));
  });

  it("have a text for every step, and use every text", () => {
    const used = new Set<StepId>(["doubt", "unsettled", "unclear", "limit", "chapter", "prior", "method", "sample", "rows", ...Object.values(RULES).flatMap((r) => r.steps)]);
    expect(Object.keys(nextStepsText.en.steps).sort()).toEqual([...used].sort());
    expect(Object.keys(nextStepsText.ar.steps).sort()).toEqual([...used].sort());
  });
});
