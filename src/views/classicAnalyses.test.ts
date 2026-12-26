import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf, testName } from "./findings";
import sample from "./testData/sampleResults.json";
import { withoutReport } from "./withoutReport";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u00a0/g, " ");
/** The same result with one cell changed. */
function changed(r: DataAnalysisResult, table: string, row: string, column: string, value: number): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  t.rows.find((x) => x.label.key === row)!.cells[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}

const column = (key: string, distinct: number): DataColumn => ({
  key, name: key, description: null, kind: distinct < 5 ? "text" : "numeric", valid: 60, missing: 0, distinct, strayText: [], categorical: distinct < 5, labelled: false, suspectCodes: [], origin: null,
  answers: distinct < 5 ? Array.from({ length: distinct }, (_, i) => ({ value: i + 1, text: `answer ${i + 1}`, count: 10 })) : [],
});
const data = { token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [], columns: [column("V1", 2), column("V2", 3), column("V3", 40), column("V4", 40), column("V5", 40)] } as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("choosing", () => {
  it("offers only columns with two answers for a logistic regression", () => {
    const form = read({ kind: "logistic", outcome: "V1", event: "1", chosen: ["V3"] });
    expect(form.outcomes.map((c) => c.key)).toEqual(["V1"]);
    expect(form.answers).toHaveLength(2);
    expect(form.request).toMatchObject({ analysis: "logistic", outcome: "V1", event: 1, variables: ["V3"] });
  });

  it("asks for a second grouping or a column to hold constant", () => {
    const start: Partial<Choices> = { kind: "factorial", outcome: "V3", group: "V2", paired: false };
    expect(read(start).request).toBeNull();
    expect(read({ ...start, second: "V1" }).request).toMatchObject({ analysis: "factorial", group: "V2", second: "V1", variables: [] });
    expect(read({ ...start, covariates: ["V4"] }).request).toMatchObject({ second: null, variables: ["V4"] });
    // The same column cannot be on both sides.
    expect(read({ ...start, second: "V2" }).request).toBeNull();
  });

  it("takes a whole number of axes, or none", () => {
    const start: Partial<Choices> = { kind: "find_factors", chosen: ["V3", "V4", "V5"] };
    expect(read(start).request).toMatchObject({ analysis: "find_factors", factoring: { count: null, extraction: "axis", rotation: "promax" } });
    expect(read({ ...start, factorCount: "2" }).request?.factoring?.count).toBe(2);
    for (const wrong of ["3", "0", "1.5", "-1"]) expect(read({ ...start, factorCount: wrong }).request).toBeNull();
  });
});

describe("the written result", () => {
  it("names the answer that a logistic regression is about, and never the cause", () => {
    expect(text(results.logistic)).toContain("“Female”");
    expect(text(results.logistic)).not.toContain("This shows a relationship");
    const clear = changed(changed(results.logistic, "omnibus", "model", "p", 0.001), "logit_coefficients", results.logistic.tables.find((t) => t.id === "logit_coefficients")!.rows[0].label.key, "p", 0.001);
    expect(text(clear)).toContain("multiplies the odds of “Female”");
    expect(text(clear)).toContain("not a cause");
    expect(text(clear, "ar")).toContain("أرجحية «Female»");
  });

  it("reads groups one by one only when the difference is not the same everywhere", () => {
    const both = results.two_way.tables.find((t) => t.id === "between_effects")!.rows.find((r) => r.label.names.length === 2)!.label.key;
    expect(text(results.two_way)).toContain("There is no sufficient evidence that the difference");
    expect(text(changed(results.two_way, "between_effects", both, "p", 0.01))).toContain("So read each group on its own");
  });

  it("does not call one person several", () => {
    const row = results.checkup.tables.find((t) => t.id === "without_one")!.rows[0].label.key;
    expect(text(changed(results.checkup, "without_one", row, "turning_people", 1))).toContain("hangs on one person");
    expect(text(changed(results.checkup, "without_one", row, "turning_people", 3))).toContain("any one of 3");
  });

  it("never reads a check that was not made as one that found nothing", () => {
    const without = (rowsUsed: number, ...rows: string[]) => {
      const copy = structuredClone(results.checkup);
      const checks = copy.tables.find((t) => t.id === "assumption_checks")!;
      checks.rows = checks.rows.filter((r) => !rows.includes(r.label.key)).map((r) => ({ ...r, cells: r.cells.map((c, i) => (checks.columns[i].key === "p" ? 0.4 : c)) }));
      return { ...copy, rowsUsed };
    };
    const [clear, passed] = ["found no clear sign that the regression does not suit", "The checks found"];
    expect(text(without(60))).toContain(`The checks ${clear}`);
    const many = text(without(6012, "bell_shape"));
    expect(many).toContain(`The checks that were made ${clear}`);
    expect(many).toContain("up to 5000 people, and here there are 6012");
    expect(text(without(6012, "bell_shape"), "ar")).toContain("لم يُفحص هل تتبع الأخطاء التوزيع الطبيعي");
    expect(text(without(60, "straight_line"))).toContain("only divide the people into groups");
    for (const rows of [["bell_shape"], ["straight_line"], ["even_spread"]]) expect(text(without(6012, ...rows)), rows[0]).not.toContain(passed);
    expect(text(without(6012, "bell_shape", "straight_line", "even_spread"))).not.toContain(clear);
  });

  it("has a word for every column and row, in the sense of its own table", () => {
    for (const locale of ["ar", "en"] as const) {
      for (const name of ["logistic", "two_way", "ancova", "find_factors", "checkup"]) {
        const report = buildReport(results[name], locale);
        for (const t of report.tables) for (const word of [t.title, ...t.headers, ...t.rows.map((r) => r[0])]) expect(word, name).not.toMatch(/^[a-z0-9]+(_[a-z0-9]+)+$|undefined|^V\d+/);
      }
    }
    const heads = buildReport(results.checkup, "en").tables.flatMap((t) => t.headers);
    expect(heads).toContain("Kurtosis");
    expect(heads).toContain("Expected value");
    expect(heads).not.toContain("Average guess");
  });
});

describe("other parts of the app", () => {
  it("know the tests by name", () => {
    expect(testName(results.logistic, "en")).toBe("Binary logistic regression");
    expect(testName(results.two_way, "en")).toMatch(/^Two-way analysis of variance/);
    expect(testName(results.ancova, "en")).toMatch(/^Analysis of covariance \(ANCOVA\), with robust/);
    expect(testName(results.find_factors, "ar")).toBe("التحليل العاملي الاستكشافي");
  });

  it("find what a hypothesis can rest on", () => {
    const [model, ...factors] = findingsOf(results.logistic, "en");
    expect(model.stat).toMatch(/^χ²\(2\) = .*p [=<]/);
    expect(factors).toHaveLength(2);
    expect(factors[0].directions).toEqual(["“Female” is less likely", "“Female” is more likely"]);
    expect(findingsOf(results.two_way, "en").map((f) => f.names.length)).toEqual([2, 2, 3]);
    // The column held constant is not what the comparison is made for.
    expect(findingsOf(results.ancova, "en").map((f) => f.main)).toEqual([false, true]);
  });

  it("compare a result with and without some people by its tests", () => {
    const { tables } = withoutReport(results.two_way, results.two_way, "en");
    expect(tables[0].rows).toHaveLength(3);
    expect(withoutReport(results.logistic, results.logistic, "en").tables[0].rows).toHaveLength(2);
  });
});
