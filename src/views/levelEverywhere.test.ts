import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NO_CHOICES, asksLevel, readDetails, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { isClear } from "./chosenSettings";
import { findingsOf } from "./findings";
import { keyNumbers } from "./presentation";
import results from "./testData/sampleResults.json";

/** The level of the intervals, in every analysis that has them. */

const saved = results as unknown as Record<string, DataAnalysisResult>;
const at99 = (name: string): DataAnalysisResult => ({ ...saved[name], details: { ...saved[name].details, level: 99 } });
const words = (result: DataAnalysisResult, locale: "ar" | "en") => {
  const report = buildReport(result, locale);
  return JSON.stringify([report, buildReport(result, locale, true), findingsOf(result, locale), keyNumbers(result, report)]);
};
/** Limits of agreement hold 95% of the differences, whatever the level of the intervals. */
const withoutLimits = (text: string) => text.replace(/95% (?:of the differences|من الفروق)/g, "");
const other95 = (text: string) => withoutLimits(text).match(/.{0,60}95%.{0,30}/g) ?? [];

const withIntervals = Object.keys(saved).filter((name) => asksLevel({ kind: saved[name].analysis }) && /95%/.test(withoutLimits(words(saved[name], "en"))));

describe("the level of the intervals", () => {
  it("is asked for in most analyses", () => {
    expect(new Set(withIntervals.map((name) => saved[name].analysis)).size).toBeGreaterThan(25);
  });

  it.each(withIntervals)("is the chosen one in every word: %s", (name) => {
    for (const locale of ["en", "ar"] as const) {
      const said = words(at99(name), locale);
      expect(said).toContain("99%");
      expect(other95(said)).toEqual([]);
    }
  });

  it("is not asked for where no interval would follow it", () => {
    for (const kind of ["descriptives", "find_factors", "clusters", "prediction", "cause_map"]) {
      expect(readDetails({ ...NO_CHOICES, kind, level: 99 } as Choices)?.level).toBeUndefined();
    }
    expect(readDetails({ ...NO_CHOICES, kind: "waiting", level: 99 } as Choices)).toEqual({ level: 99 });
  });

  it("leaves the verdict to p < .05 when it is not 95%", () => {
    expect(isClear({}, 0.1, 0.9, 0.2)).toBe(true);
    expect(isClear({ details: { level: 99 } }, -0.1, 0.9, 0.03)).toBe(true);
    expect(isClear({ details: { level: 90 } }, 0.1, 0.9, 0.08)).toBe(false);
    expect(isClear({ details: { level: 90 } }, 0.1, 0.9, null)).toBe(true);
  });
});
