import { expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import sample from "./testData/sampleResults.json";
import { inThesisVoice } from "./thesisVoice";

const results = Object.entries(sample as unknown as Record<string, DataAnalysisResult>);
const textsOf = (value: unknown): string[] =>
  typeof value === "string" ? [value] : typeof value === "object" && value !== null ? Object.values(value).flatMap(textsOf) : [];

/** An interval, with its level before it and another number behind it. */
const BESIDE_ANOTHER = /95%:? (?:من )?\u200e[^\u200e\p{L}]*\u200e%?(?:\u200f? إلى \u200e[^\u200e\p{L}]*\u200e%?)?(\u200f?)[،؛:] \u200e/gu;

it("keeps each interval beside its level in every Arabic report, and in the words of a thesis", () => {
  const found = new Map<string, number>();
  for (const [name, result] of results) {
    const texts = textsOf(buildReport(result, "ar", true));
    for (const text of [...texts, ...texts.map((t) => inThesisVoice(t, "ar"))]) {
      for (const [said, mark] of text.matchAll(BESIDE_ANOTHER)) {
        expect(mark, `${name}: ${said}`).toBe("\u200f");
        found.set(name, (found.get(name) ?? 0) + 1);
      }
    }
  }
  // Else a change of the wording would leave nothing to look at.
  expect([...found.keys()]).toEqual(expect.arrayContaining(["anova", "raters_amounts", "raters_ordered", "who_left", "pair_links", "growth", "cause_map", "ordered", "waiting_groups"]));
});

it("adds no mark to an English report", () => {
  for (const [name, result] of results) expect([name, textsOf(buildReport(result, "en").paragraphs).some((t) => t.includes("\u200e\u200f"))]).toEqual([name, false]);
});
