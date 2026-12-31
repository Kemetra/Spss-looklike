import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { hasGaps, peopleOf } from "./findings";
import samples from "./testData/sampleResults.json";

/** The descriptions of 120 people, as if so many had answered each of the two columns with averages. */
function described(...answered: number[]): DataAnalysisResult {
  const result = structuredClone(samples.descriptives) as unknown as DataAnalysisResult;
  const averages = result.tables.find((t) => t.id === "descriptives")!;
  averages.rows = answered.map((n) => ({ ...averages.rows[0], cells: [n, 120 - n, ...averages.rows[0].cells.slice(2)] }));
  result.tables = [averages];
  return result;
}

describe("the people behind a description", () => {
  it("are the people of the file when every answer is there", () => {
    expect(hasGaps(described(120))).toBe(false);
    expect(peopleOf(described(120), "en")).toBe("120");
  });

  it("are those who answered the column, although no row was left out", () => {
    expect(described(97).rowsUsed).toBe(120);
    expect(hasGaps(described(97))).toBe(true);
    expect(peopleOf(described(97), "en")).toBe("97");
  });

  it("are written as a range when the columns have other numbers", () => {
    expect(peopleOf(described(97, 120), "en")).toBe("97 to 120");
    expect(peopleOf(described(97, 120), "ar")).toBe("من 97 إلى 120");
  });
});
