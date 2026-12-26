import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, keepKnown, moveChoices, readChoices, readSession, type Choices, type SavedSession } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { fairSteps } from "./fairReport";
import { findingsOf } from "./findings";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const column = (key: string, name: string, distinct = 5): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 200, missing: 0, distinct, strayText: [], categorical: false, labelled: false, suspectCodes: [], origin: null,
  answers: Array.from({ length: distinct }, (_, i) => ({ value: String(i + 1), count: 40 })),
} as unknown as DataColumn);
const file = (columns: DataColumn[]): DatasetSummary => ({ token: "t", sha256: "one", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 200, preview: [], columns });
const data = file([column("V1", "school", 3), column("V2", "a1"), column("V3", "a2"), column("V4", "a3"), column("V5", "town", 7)]);
const choices = (more: Partial<Choices> = {}): Choices => ({ ...NO_CHOICES, kind: "fairness", constructs: [{ name: "A", items: ["V2", "V3", "V4"], formative: false }], modelGroup: "V1", ...more } as Choices);

/** A copy with other numbers in one table. */
function change(name: string, table: string, row: string, values: Record<string, number | null>): DataAnalysisResult {
  const copy = structuredClone(results[name]);
  const t = copy.tables.find((x) => x.id === table)!;
  for (const [k, v] of Object.entries(values)) t.rows.find((r) => r.label.key === row)!.cells[t.columns.findIndex((c) => c.key === k)] = v;
  return copy;
}
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n");

describe("the choices of a fair comparison", () => {
  it("need groups, two to six of them, and send no arrows", () => {
    const ready = readChoices(data, choices({ paths: [[0, 0]] as Choices["paths"] }));
    expect(ready.request).toMatchObject({ analysis: "fairness", group: "V1", structure: { paths: [], constructs: [{ name: "A", items: ["V2", "V3", "V4"] }] } });
    expect(readChoices(data, choices({ modelGroup: "" })).request).toBeNull();
    expect(readChoices(data, choices({ modelGroup: "V5" })).request).toBeNull();
  });

  it("keep two equal items in every axis", () => {
    expect(readChoices(data, choices({ released: ["V4"] })).request?.structure?.released).toEqual(["V4"]);
    expect(readChoices(data, choices({ released: ["V3", "V4"] })).request).toBeNull();
    // An item that left its axis is no longer free to differ.
    expect(readChoices(data, choices({ released: ["V5"] })).request?.structure?.released).toBeUndefined();
  });

  it("follow the items to a changed file and a new start", () => {
    const saved = {
      v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: data.columns.map((c) => c.name),
      choices: choices({ released: ["V4", "V3"] }), showResult: true, autoUpdate: true, savedAt: "x",
    } as SavedSession;
    expect(moveChoices(saved, file([column("V1", "a3"), column("V2", "school", 3)])).released).toEqual(["V1"]);
    expect(keepKnown(choices({ released: ["V4", "V99"] }), data).released).toEqual(["V4"]);
    expect(readSession(saved)?.choices.released).toEqual(["V4", "V3"]);
    const older = Object.fromEntries(Object.entries(saved.choices).filter(([k]) => k !== "released"));
    expect(readSession({ ...saved, choices: older })?.choices.released).toEqual([]);
    expect(readSession({ ...saved, choices: { ...saved.choices, released: [1] } })).toBeNull();
  });
});

describe("the answer about a fair comparison", () => {
  it("does not compare averages when an item works differently", () => {
    expect(fairSteps(results.unfair)).toMatchObject({ pattern: true, loadings: true, intercepts: false, relationships: true, averages: false });
    expect(text(results.unfair)).toContain("there is no sufficient support for comparing their averages");
    expect(text(results.unfair)).toContain("The items that differ most: “belong3”");
    expect(text(results.unfair)).not.toMatch(/is higher than|is lower than/);
    expect(findingsOf(results.unfair, "en")).toEqual([]);
  });

  it("compares them once that item may differ, and says so", () => {
    expect(fairSteps(results.fair_released).averages).toBe(true);
    expect(text(results.fair_released)).toContain("“belong3”. Report this");
    expect(text(results.fair_released, "ar")).toContain("«South» أعلى من «North»");
    expect(findingsOf(results.fair_released, "en").map((f) => f.clear)).toEqual([true, false]);
  });

  it("follows the guides exactly, and stops at the first step that fails", () => {
    const step = (row: string, values: Record<string, number | null>) => fairSteps(change("fair_released", "fair_changes", row, values));
    expect(step("intercepts", { cfi_change: -0.01, rmsea_change: 0.015 }).averages).toBe(true);
    // Both guides passed: the step fails.
    expect(step("intercepts", { cfi_change: -0.0101, rmsea_change: 0.0151 })).toMatchObject({ intercepts: false, averages: false });
    expect(step("loadings", { cfi_change: -0.02, rmsea_change: 0.02 })).toMatchObject({ loadings: false, relationships: false, averages: false });
    // Equal errors are not needed to compare averages.
    expect(step("errors", { cfi_change: -0.2, rmsea_change: 0.2 })).toMatchObject({ errors: false, averages: true });
    expect(step("intercepts", { cfi_change: null })).toMatchObject({ intercepts: null, averages: false });
    // A first step without an RMSEA leaves one guide, and that one decides.
    expect(step("loadings", { cfi_change: -0.02, rmsea_change: null }).loadings).toBe(false);
  });

  it("calls a step not clear when only one of the two guides is passed", () => {
    const step = (row: string, values: Record<string, number | null>) => change("fair_released", "fair_changes", row, values);
    for (const values of [{ cfi_change: -0.0101, rmsea_change: 0 }, { cfi_change: 0, rmsea_change: 0.0151 }]) {
      expect(fairSteps(step("intercepts", values))).toMatchObject({ intercepts: "open", relationships: true, averages: false });
    }
    const loadings = step("loadings", { cfi_change: -0.02, rmsea_change: 0 });
    expect(fairSteps(loadings)).toMatchObject({ loadings: "open", relationships: false, averages: false });
    expect(text(loadings)).toContain("It is not clear whether the comparison is fair");
    expect(text(loadings)).toContain("Equal loadings: not clear (");
    expect(text(loadings, "ar")).toContain("تساوي التشبعات: غير واضح (");
    // Without a clear answer no average is called higher.
    expect(text(loadings)).not.toMatch(/is higher than|is lower than/);
    expect(findingsOf(loadings, "en")).toEqual([]);
  });

  it("does not trust the steps when the axes do not fit, or a variance is impossible", () => {
    const misfit = change("fair_released", "fair_steps", "pattern", { cfi: 0.8 });
    expect(fairSteps(misfit)).toMatchObject({ outside: ["cfi"], averages: false });
    expect(text(misfit)).toContain("The axes themselves do not fit these groups well enough (");
    const impossible = structuredClone(results.fair_released);
    impossible.notes.push({ code: "negative_variance", detail: { key: "V2", names: ["belong1"] } });
    expect(fairSteps(impossible).averages).toBe(false);
    expect(text(impossible)).toMatch(/^Do not rely on this result yet/);
    expect(text(impossible)).toContain("Do not draw a conclusion from it");
  });
});
