import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;

/** The chapter with one hypothesis about this result, as lines, with the row of its decision. */
function chapterOf(name: string, text: string, key: string, names: string[], locale: "en" | "ar"): { lines: string[]; decision: string } {
  const result = structuredClone(results[name]);
  if (key) result.notes = [{ code: "part_of_whole", detail: { key, names } }, ...result.notes];
  const item: AnalysisItem = { id: "a", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result };
  const chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text, kind: "research" as const, results: [{ itemId: "a", findings: null, expected: null, skip: [] }], comment: "" }] };
  const blocks = buildChapter(chapter, [item], DEFAULT_LOOK, locale).blocks!;
  const lines = blocks.flatMap((b) => (b.type === "text" ? [b.text.replace(/\u00a0/g, " ")] : []));
  const rows = blocks.flatMap((b) => (b.type === "table" ? b.rows.map((r) => r.map(String)) : []));
  return { lines, decision: rows.find((r) => r[0].includes(text))!.at(-1)! };
}

const CASES = [
  { name: "correlation", key: "V17|V19", names: ["Mean ease", "Mean satisfaction"], en: "There is a relationship between Mean ease and Mean satisfaction", ar: "توجد علاقة بين Mean ease و Mean satisfaction" },
  { name: "pls", key: "L1|L3", names: ["Ease", "Satisfaction"], en: "There is a relationship between Ease and Satisfaction", ar: "توجد علاقة بين Ease و Satisfaction" },
];

describe("a score that holds the answers of the other side", () => {
  for (const { name, key, names, ...texts } of CASES)
    for (const locale of ["en", "ar"] as const)
      it(`is told in the chapter before its decision, and the decision has a star (${name}, ${locale})`, () => {
        const { lines, decision } = chapterOf(name, texts[locale], key, names, locale);
        const told = lines.findIndex((l) => l.includes(locale === "en" ? `“${names[0]}” with “${names[1]}”` : `«${names[0]}» مع «${names[1]}»`));
        expect(lines[told]).toContain(locale === "en" ? "it would appear with random answers too" : "وكان سيظهر حتى مع إجابات عشوائية");
        expect(lines.findIndex((l) => l.startsWith(locale === "en" ? "Decision:" : "القرار:"))).toBeGreaterThan(told);
        expect(decision).toMatch(/\*$/);
      });

  it("adds nothing where no answers are shared", () => {
    const { lines, decision } = chapterOf("correlation", CASES[0].en, "", [], "en");
    expect(lines.join("\n")).not.toContain("random answers");
    expect(decision).not.toContain("*");
  });
});
