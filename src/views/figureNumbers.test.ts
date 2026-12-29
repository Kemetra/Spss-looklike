import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import results from "./testData/sampleResults.json";

/** The number written beside a mark is the number of the mark, and so are the two ends of its interval, each with its sign. */

const saved = Object.entries(results as unknown as Record<string, DataAnalysisResult>);
/** The numbers after the name of the row, without the marks for the direction of the text. */
const written = (name: string, text: string) =>
  (text.startsWith(name) ? text.slice(name.length) : text)
    .replace(/[\u200e\u200f\u2066-\u2069]/g, "")
    .replace(/−/g, "-")
    .match(/-?\d*\.?\d+(?:e[-+]?\d+)?/g)
    ?.map(Number) ?? [];
const same = (said: number, is: number, percent: boolean) =>
  Math.abs(said - is) <= Math.max(percent ? 0.0501 : 0.000501, Math.abs(is) * 0.005) && (said === 0 || Math.sign(said) === Math.sign(is));

describe.each(["en", "ar"] as const)("the numbers beside the marks (%s)", (locale) => {
  it("are the numbers of the marks", () => {
    const wrong: string[] = [];
    let [seen, ends] = [0, 0];
    for (const [name, result] of saved) {
      for (const figure of buildReport(result, locale).figures ?? []) {
        if (figure.type !== "forest") continue;
        for (const row of figure.rows) {
          const said = written(row.name, row.text);
          const percent = row.text.includes("%");
          if (said.length === 0) {
            wrong.push(`${name}: no number in ${row.text}`);
            continue;
          }
          seen += 1;
          if (!same(said[0], row.value, percent)) wrong.push(`${name}: ${row.value} is written as ${row.text}`);
          const interval = /\[(.*)\]/.exec(row.text);
          if (!interval || row.low === null || row.high === null) continue;
          const [low, high] = written("", interval[1]);
          ends += 1;
          if (!same(low, row.low, percent) || !same(high, row.high, percent)) wrong.push(`${name}: ${row.low} to ${row.high} is written as ${row.text}`);
        }
      }
    }
    expect(seen).toBeGreaterThan(50);
    expect(ends).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });
});
