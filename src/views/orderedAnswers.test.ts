import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { asHandedIn } from "./publication";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const withNote = (name: string, code: string, key: string, names: string[] = []): DataAnalysisResult => {
  const copy = structuredClone(results[name]);
  copy.notes = [...copy.notes.filter((n) => n.code !== code), { code, detail: { key, names } }];
  return copy;
};

describe("ordered answers in a model of axes", () => {
  it("says that the answers are taken as numbers, and warns below five of them", () => {
    for (const name of ["cfa", "unfair"]) {
      const five = buildReport(withNote(name, "answers_as_numbers", "5"), "en");
      expect(five.footnotes.join("\n"), name).toContain("taken as numbers with equal steps between them");
      expect(five.paragraphs.join("\n"), name).not.toContain("With fewer than five");
      const three = buildReport(withNote(name, "answers_as_numbers", "3"), "en");
      for (const place of [three.paragraphs, three.cautions ?? []]) expect(place.join("\n"), name).toContain("only 3 different answers");
      expect(buildReport(withNote(name, "answers_as_numbers", "3"), "ar").paragraphs.join("\n"), name).toContain("ومع أقل من خمس إجابات");
      // Which program to use instead is advice for the person, and not a sentence of the thesis.
      const handed = asHandedIn(three).paragraphs.join("\n");
      expect(handed).toContain("suits such items better.");
      expect(handed).not.toContain("This app");
    }
  });

  it("says nothing about answers where no item has steps, or in a result from before", () => {
    const before = structuredClone(results.cfa);
    before.notes = before.notes.filter((n) => n.code !== "answers_as_numbers");
    const all = buildReport(before, "en");
    expect([...all.paragraphs, ...all.footnotes].join("\n")).not.toContain("equal steps");
  });

  it("does not let a fair comparison pass for one of the same people twice", () => {
    const plain = buildReport(results.unfair, "en");
    expect(plain.footnotes.join("\n")).toContain("The groups are taken for different people");
    const pairs = buildReport(withNote("unfair", "matched_rows", "V1", ["Branch"]), "en");
    expect(pairs.paragraphs[0]).toMatch(/“Branch”.*its tests and its measures of fit are not right for them/);
    expect(pairs.cautions).toContain(pairs.paragraphs[0]);
    expect(buildReport(withNote("unfair", "matched_rows", "V1", ["Branch"]), "ar").paragraphs[0]).toContain("يعتبر المجموعات أشخاصًا مختلفين");
  });
});
