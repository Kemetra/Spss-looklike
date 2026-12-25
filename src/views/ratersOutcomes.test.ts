import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf, testName } from "./findings";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u200e/g, "");
/** The same result with one cell changed. */
function changed(r: DataAnalysisResult, table: string, row: string, column: string, value: number): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  t.rows.find((x) => x.label.key === row)!.cells[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}

const column = (key: string, words: string[]): DataColumn => ({
  key, name: key, description: null, kind: words.length > 0 ? "text" : "numeric", valid: 60, missing: 0, distinct: words.length || 40, strayText: [], categorical: words.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: words.map((w, i) => ({ value: i + 1, text: w, count: 10 })),
});
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", ["fits", "no"]), column("V2", ["no", "fits", "nearly"]), column("V3", []), column("V4", []), column("V5", [])],
} as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("choosing", () => {
  it("offers words for names and experts, and numbers for the rest", () => {
    const options = (rating: Choices["rating"]) => read({ kind: "raters", rating }).options.map((c) => c.key);
    expect(options("names")).toEqual(["V1", "V2"]);
    expect(options("experts")).toEqual(["V1", "V2"]);
    expect(options("amounts")).toEqual(["V3", "V4", "V5"]);
    expect(read({ kind: "raters", chosen: ["V1"] }).request).toBeNull();
    expect(read({ kind: "raters", chosen: ["V1", "V2"] }).request).toMatchObject({ analysis: "raters", variables: ["V1", "V2"], rating: { task: "names", accepted: [] } });
  });

  it("asks which answers mean approval, once for all the items", () => {
    const start: Partial<Choices> = { kind: "raters", rating: "experts", chosen: ["V1", "V2"] };
    expect(read(start).opinions).toEqual(["fits", "no", "nearly"]);
    expect(read(start).request).toBeNull();
    // An answer that no chosen item has is left out.
    expect(read({ ...start, accepted: ["fits", "gone"] }).request?.rating).toEqual({ task: "experts", accepted: ["fits"] });
  });

  it("repeats a question for two results or more, never for the column itself", () => {
    const start: Partial<Choices> = { kind: "outcomes", group: "V3", chosen: ["V3", "V4"] };
    expect(read(start).request).toBeNull();
    expect(read({ ...start, chosen: ["V3", "V4", "V5"] }).request).toMatchObject({ analysis: "outcomes", group: "V3", variables: ["V4", "V5"], outcome: null });
  });
});

describe("the written result", () => {
  it("reads the interval of an intraclass correlation, and says who is stricter", () => {
    expect(text(results.raters_amounts)).toContain("poor to good");
    expect(text(results.raters_amounts)).toContain("some are stricter: the average of “Rater 2” is 2.500");
    expect(text(changed(results.raters_amounts, "icc", "alike_single", "icc", 0.3))).not.toContain("stricter");
  });

  it("explains a low kappa beside many equal answers", () => {
    expect(text(results.raters_two)).not.toContain("both numbers belong");
    expect(text(changed(results.raters_two, "kappa", "plain", "kappa", 0.1))).toContain("both numbers belong");
  });

  it("names the items that too few experts approved", () => {
    expect(text(results.raters_experts)).toContain("approved these items: “clear”");
    expect(text(results.raters_experts, "ar")).toContain("«clear»");
  });

  it("counts only the results that stay clear after the correction", () => {
    expect(text(results.outcomes_two)).toContain("differ in 1 of the 3 results");
    expect(text(results.outcomes_two)).toContain("the average of “new” is higher by 8.635");
    const near = changed(results.outcomes_two, "outcome_tests", "V4", "p", 0.03);
    expect(text(near)).toContain("not after the correction: “writing”");
    const none = changed(results.outcomes_two, "outcome_tests", "V3", "p_holm", 0.2);
    expect(text(none)).toContain("no sufficient evidence");
    expect(text(none)).not.toContain("not a cause");
    expect(findingsOf(near, "en").map((f) => f.clear)).toEqual([true, false, false]);
    expect(findingsOf(results.outcomes_two, "en")[0].stat).toContain("(Holm)");
  });

  it("draws one line for each result", () => {
    const [figure] = buildReport(results.outcomes_relation, "en").figures ?? [];
    expect(figure).toMatchObject({ type: "forest", none: 0 });
    expect(figure.type === "forest" && figure.rows.map((r) => r.clear)).toEqual([false, true, false]);
  });

  it("has a word for every column and row, and a name for every test", () => {
    for (const locale of ["ar", "en"] as const) {
      for (const [name, r] of Object.entries(results).filter(([k]) => /^(raters|outcomes)_/.test(k))) {
        expect(testName(r, locale), name).toBeTruthy();
        for (const t of buildReport(r, locale).tables) for (const word of [t.title, ...t.headers, ...t.rows.map((x) => x[0])]) expect(word, name).not.toMatch(/^[a-z0-9]+(_[a-z0-9]+)+$|undefined|^V\d+/);
      }
    }
  });
});
