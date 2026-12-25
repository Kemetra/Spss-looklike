import { describe, expect, it } from "vitest";
import { DEFAULT_SAVED, lookOf } from "../look";
import type { SpssOutput, TrialFile, TrialResult } from "../types/spssFiles";
import { explainError } from "../i18n/dataAnalysis";
import { explainOutputError } from "../i18n/outputs";
import { spssFilesText } from "../i18n/spssFiles";
import { reportsOf, titleOf } from "./outputExport";
import { isFromNewerVersion, keptSpss, readOutputs, type OutputItem } from "./outputs";
import { TRIAL, TRIAL_NUMBERS, sideBySide, trialReport, trialSummary } from "./spssTrial";

const table = (patch: object = {}) => ({
  type: "table" as const, title: "Group Statistics", command: "T-Test", subType: "Group Statistics", kind: "table" as const, hidden: false,
  labelColumns: 2, headers: ["", "", "N", "Mean", "Sig."], rows: [["score", "1", "73", "62.05", ".050ᵃ"], ["", "2", "87", "30-Nov-2024", "40.0%"]],
  numbers: [[73, 62.0479452, 0.0498], [87, 13952217600, 40]], footnotes: ["a. A note"], ...patch,
});
const output: SpssOutput = {
  fileName: "Output1.spv", version: "20.0",
  parts: [
    { type: "text", text: "T-TEST GROUPS=x.", log: true }, { type: "heading", text: "T-Test" }, table({ kind: "note", title: "Notes", hidden: true }), table(),
    { type: "missing", what: "chart", title: "Histogram" }, { type: "text", text: "My words", log: false },
  ],
};
const item = (patch: object = {}): OutputItem => ({ id: "1", kind: "spss", title: null, addedAt: "x", output: keptSpss(output), ...patch });
const file = (items: unknown[]) => JSON.parse(JSON.stringify({ items }));

describe("an SPSS output file in the list", () => {
  it("leaves out only the notes that SPSS hides", () => {
    expect(keptSpss(output).parts.map((p) => p.type)).toEqual(["text", "heading", "table", "missing", "text"]);
  });

  it("comes back from a saved file, and a damaged one is refused", () => {
    expect(readOutputs(file([item()]))?.items).toEqual([item()]);
    const bad = [{ parts: [table({ rows: [[1]] })] }, { parts: [table({ numbers: [] })] }, { parts: [{ type: "missing", what: "x", title: "" }] }, { version: 20 }];
    for (const patch of bad) expect(readOutputs(file([item({ output: { ...output, ...patch } })]))?.items).toEqual([]);
    expect(isFromNewerVersion(file([item()]))).toBe(false);
    expect(isFromNewerVersion(file([item({ kind: "later" })]))).toBe(true);
  });

  it("goes to Word and Excel with its tables and texts, and says what is missing", () => {
    expect(titleOf(item(), "en")).toBe("Output1");
    const [doc] = reportsOf([item()], "en", lookOf(DEFAULT_SAVED));
    expect(doc.paragraphs[0]).toMatch(/Output1\.spv, saved by SPSS 20\.0.*not this app/);
    expect(doc.blocks?.map((b) => b.type)).toEqual(["heading", "table", "text", "text", "text"]);
    // Only what Excel can show the same way is a number there: a date stays text.
    expect(doc.blocks?.[1]).toMatchObject({ title: "Group Statistics", numbers: [[null, 73, 62.0479452, 0.0498], [null, 87, null, 40]] });
    expect(doc.blocks?.[3]).toMatchObject({ text: expect.stringContaining("Histogram") });
  });

  it("explains its errors on both pages", () => {
    for (const code of Object.keys(spssFilesText.en.errors)) {
      expect(explainOutputError(`data_error|${code}|`, "ar")).toBe(spssFilesText.ar.errors[code]);
      expect(explainError(`data_error|${code}|`, "ar")).toBe(spssFilesText.ar.errors[code]);
    }
  });
});

describe("the app beside the person's own SPSS", () => {
  const trial: TrialFile = { fileName: "a.spv", spssVersion: "20.0", answered: ["kappa"], unanswered: ["cox"] };
  const result = (...values: TrialResult["values"]): TrialResult => ({ values, rVersion: "4.3.3", appVersion: "0.1.0" });
  const good = { ours: 0.5, spss: 0.5, verdict: "agrees" as const };

  it("has a name in both languages for every question and number", () => {
    expect([TRIAL.length, TRIAL_NUMBERS]).toEqual([43, 321]);
    for (const q of TRIAL) for (const names of [q.title, ...q.values.map((v) => v.label)]) expect(names.en && names.ar).toBeTruthy();
    for (const q of TRIAL) expect(new Set(q.values.map((v) => v.label.ar)).size, q.id).toBe(q.values.length);
  });

  it("never shows two different numbers as the same", () => {
    expect(sideBySide({ ours: 0.0537325666, spss: 0.0537325999, verdict: "differs" }, "en")).toEqual(["0.0537325666", "0.0537325999"]);
    expect(sideBySide({ ours: 0.0537325666, spss: 0.0537470754, verdict: "differs" }, "en")).toEqual(["0.0537326", "0.0537471"]);
    expect(sideBySide({ ours: 1.5, spss: 1.25, verdict: "unclear" }, "en")).toEqual(["1.5", "nearest: 1.25"]);
    expect(sideBySide({ ours: 1.5, spss: null, verdict: "unclear" }, "en")).toEqual(["1.5", "none"]);
  });

  it("says plainly whether all numbers agree, and names what SPSS did not answer", () => {
    expect(trialSummary(trial, { kappa: result(good, good, good) }, "en")).toBe("All 3 numbers agree with SPSS 20.0.");
    const some = { kappa: result(good, { ours: 1, spss: 2, verdict: "differs" }, { ours: 1, spss: null, verdict: "unclear" }) };
    expect(trialSummary(trial, some, "en")).toBe("Compared with SPSS 20.0. Agree: 1. Differ: 1. Not found in the output: 1.");
    const doc = trialReport(trial, some, "today", "en");
    expect(doc.tables).toHaveLength(1);
    expect(doc.tables[0].rows.map((r) => r[3])).toEqual(["Agrees", "Differs", "Not found"]);
    expect(doc.paragraphs.at(-1)).toContain(TRIAL.find((q) => q.id === "cox")!.title.en);
  });
});
