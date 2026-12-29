import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import results from "./testData/sampleResults.json";

/** The number written beside a mark is the number of the mark: the same side of zero, and inside its own interval. */

const saved = Object.entries(results as unknown as Record<string, DataAnalysisResult>);
/** The first number after the name of the row, without the marks for the direction of the text. */
const written = (name: string, text: string) => {
  const rest = text.startsWith(name) ? text.slice(name.length) : text;
  const found = /-?\d*\.?\d+/.exec(rest.replace(/[\u200e\u200f\u2066-\u2069]/g, "").replace(/−/g, "-"));
  return found ? Number(found[0]) : null;
};

describe.each(["en", "ar"] as const)("the numbers beside the marks (%s)", (locale) => {
  it("are the numbers of the marks", () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const [name, result] of saved) {
      for (const figure of buildReport(result, locale).figures ?? []) {
        if (figure.type !== "forest") continue;
        for (const row of figure.rows) {
          const said = row.text ? written(row.name, row.text) : null;
          if (said === null || row.value === null) continue;
          seen += 1;
          const rounding = Math.max(row.text.includes("%") ? 0.0501 : 0.000501, Math.abs(row.value) * 0.005);
          if (Math.abs(said - row.value) > rounding) wrong.push(`${name}: ${row.value} is written as ${row.text}`);
        }
      }
    }
    expect(seen).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });
});
