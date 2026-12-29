import { expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { limitsOf } from "./chapterCautions";
import sample from "./testData/sampleResults.json";
import { inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
const noted = (name: string, code: string, key: string, names: string[] = []) => ({ ...results[name], notes: [...results[name].notes, { code, detail: { key, names } }] });

it("tells how many rows repeat an earlier one before the numbers, and where they are", () => {
  const copied = noted("correlation", "rows_repeat", "90");
  const [en, ar] = (["en", "ar"] as const).map((locale) => plain(buildReport(copied, locale).paragraphs[0]));
  expect(en).toBe("Rows that repeat an earlier row in every column that could tell people apart: 90. If the same people were entered more than once, this result looks surer than it is. The page “My data” shows these rows under “Repeated answers”.");
  expect(ar).toContain("التي تميز شخصًا عن آخر: 90. ");
  // The way to a page of the app is nothing for a thesis.
  expect(plain(inThesisVoice(en, "en"))).toMatch(/looks surer than it is\.$/);
  expect(plain(inThesisVoice(buildReport(copied, "ar").paragraphs[0], "ar"))).toMatch(/تبدو مؤكدة أكثر من حقيقتها\.$/);
  for (const locale of ["en", "ar"] as const) expect(limitsOf(copied, locale)).toHaveLength(limitsOf(results.correlation, locale).length + 1);
});

it("does not say of a very late time that it can change the whole result, also in an older result", () => {
  const { outcome } = results.waiting_groups;
  const late = noted("waiting_groups", "far_value", "V5|V5=9000", [outcome!, "9000"]);
  const age = noted("waiting_groups", "far_value", "V9|V9=900", ["Age", "900"]);
  for (const locale of ["en", "ar"] as const) {
    expect(buildReport(late, locale).paragraphs).toEqual(buildReport(results.waiting_groups, locale).paragraphs);
    expect(buildReport(age, locale).paragraphs.join()).toContain("900");
  }
});
