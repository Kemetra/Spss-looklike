import { expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NO_CHOICES, canFill, detailsAsked, readDetails } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import results from "./testData/sampleResults.json";

/** The mean of a column in the place of its missing answers: only where it was asked for, and always said. */

const regression = (results as unknown as Record<string, DataAnalysisResult>).regression;

it("is kept only for the analyses that can do it", () => {
  for (const kind of ["pls", "regression", "find_factors"] as const) {
    expect(canFill({ kind })).toBe(true);
    expect(readDetails({ ...NO_CHOICES, kind })).toBeNull();
    expect(readDetails({ ...NO_CHOICES, kind, fillMeans: true })).toEqual({ fillMeans: true });
    expect(detailsAsked({ ...NO_CHOICES, kind, fillMeans: true })).toBe(true);
  }
  expect(readDetails({ ...NO_CHOICES, kind: "correlation", fillMeans: true })).toBeNull();
});

it("is said with the number of answers, and warned of when there are many", () => {
  const note = (code: string, name: string) => ({ code, detail: { key: name, names: [name] } });
  const filled = { ...regression, details: { fillMeans: true }, notes: [...regression.notes, note("means_filled", "12"), note("many_filled", "Ease")] } as DataAnalysisResult;
  for (const [locale, count, many] of [["en", "Missing answers that got the mean of their column: 12.", "More than 5% of the answers"], ["ar", "أخذت متوسط عمودها", "أكثر من 5% من إجابات"]] as const) {
    const said = JSON.stringify(buildReport(filled, locale));
    expect(said).toContain(count);
    expect(said).toContain(many);
    expect(said).toContain(locale === "en" ? "The mean of the column" : "متوسط العمود");
    expect(JSON.stringify(buildReport(regression, locale))).not.toContain(count);
  }
});

it("stands in the printed settings of a model, in the other ways and in the method only where it was done", () => {
  const all = results as unknown as Record<string, DataAnalysisResult>;
  const said = (name: string, details: DataAnalysisResult["details"]) => JSON.stringify(buildReport({ ...all[name], details }, "en", true));
  expect(said("pls", { fillMeans: true })).not.toContain("casewise deletion");
  const shake = Object.keys(all).find((k) => all[k].analysis === "shake" && all[k].shake?.base === "regression" && all[k].shake.debated.length > 0)!;
  expect(said(shake, {})).toContain("the people who answered all the factors");
  expect(said(shake, { fillMeans: true })).not.toContain("the people who answered all the factors");
});
