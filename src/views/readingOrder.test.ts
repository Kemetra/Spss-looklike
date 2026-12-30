import { expect, it } from "vitest";
import { resultForAi } from "../ai";
import { numbersFollow } from "../i18n/direction";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, newLink } from "./chapter";
import { buildChapter } from "./chapterReport";
import { findingsOf } from "./findings";
import sample from "./testData/sampleResults.json";
import { itemOf } from "./testData/sentences";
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

it("keeps the words of single cells away from an assistant, also with marks in them", () => {
  const mended = [{ type: "same" as const, column: "العنوان", texts: ["شارع \u200e12\u200e، \u200e3\u200e"], to: "شارع" }];
  const report = buildReport({ ...results[0][1], preparation: { ...results[0][1].preparation, mended } } as DataAnalysisResult, "ar");
  expect(report.footnotes.filter((f) => f.includes("شارع"))).toHaveLength(1);
  expect(resultForAi(report, "f.csv").notes.filter((n) => n.includes("شارع"))).toEqual([]);
});

it("keeps the numbers of a hypothesis in order in the chapter", () => {
  const looked = new Set<string>();
  for (const [name, result] of results) {
    const results = [{ ...newLink("one"), findings: findingsOf(result, "ar").map((f) => f.key) }];
    const hypotheses = [{ id: "h", text: "توجد علاقة", kind: "research" as const, results, comment: "" }];
    for (const block of buildChapter({ ...NEW_CHAPTER, hypotheses }, [itemOf("one", result)], DEFAULT_LOOK, "ar").blocks ?? []) {
      if (block.type !== "text") continue;
      expect([name, numbersFollow(block.text)]).toEqual([name, block.text]);
      if (/الفرق \u200e[^\u200e]*\u200e\u200f، \u200e95%/.test(block.text)) looked.add(name);
    }
  }
  expect(looked.size).toBeGreaterThan(0);
});
