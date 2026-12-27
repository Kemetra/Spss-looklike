import { describe, expect, it } from "vitest";
import type { DataAnalysisRequest, DataAnalysisResult, Design } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { findingsOf } from "./findings";
import type { OutputItem } from "./outputs";
import { allToday, readToday } from "./readToday";
import type { Step } from "./repeat";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const work = (design?: Design, together?: SavedSession["together"], patch: Partial<SavedSession> = {}): SavedSession =>
  ({ v: 1, columns: ["Gender", "Branch", "Satisfaction"], choices: NO_CHOICES, preparation: { ...NO_PREPARATION, design }, rows: 120, ...(together && { together }), ...patch }) as SavedSession;
const step = (name: string, request: Partial<DataAnalysisRequest>, before = work(), notes: string[] = []): Step => {
  const result = { ...results[name], notes: [...notes.map((code) => ({ code, detail: { key: "V2", names: ["Branch"] } })), ...results[name].notes] };
  return { id: name, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result, made: { work: before, request: { analysis: result.analysis, variables: [], categories: [], missingCodes: [], theories: [], ...request } as unknown as DataAnalysisRequest, followUp: null } as Made } as Step;
};
const welch = (before?: SavedSession, notes?: string[], patch: Partial<DataAnalysisRequest> = {}) => step("welch", { outcome: "V3", group: "V1", ...patch }, before, notes);
const PAIRS: Design = { rows: "pairs", unit: "V2" };
const ALL = { units: 60, shared: 120 };
const codes = (s: Step) => s.result.notes.map((n) => n.code).filter((c) => /^(rows|places|same_for|matched|one_and)_/.test(c));

describe("a result from before the person said how the answers were collected", () => {
  it("is no evidence once the rows are said to be pairs, and keeps its numbers", () => {
    const before = welch();
    const read = readToday(before, work(PAIRS, ALL));
    expect(codes(read)).toEqual(["rows_not_apart"]);
    expect(findingsOf(read.result, "en").every((f) => f.withheld)).toBe(true);
    expect(read.result.tables).toBe(before.result.tables);
    expect(read.result.preparation.design).toEqual({ rows: "pairs", unit: "Branch", units: 60, shared: 120 });
    // The list keeps what was calculated, and so does the way to calculate it again.
    expect(codes(before)).toEqual([]);
    expect(read.made).toBe(before.made);
    expect(readToday(before, work(PAIRS, ALL)).result).toBe(read.result);
  });

  it("follows the answer: a warning for places or a few rows, and nothing where every row is another person", () => {
    const guessed = () => welch(undefined, ["matched_rows"]);
    expect(codes(readToday(guessed(), work({ rows: "apart", unit: null })))).toEqual([]);
    expect(codes(readToday(guessed(), work({ rows: "places", unit: "V2" }, ALL)))).toEqual(["places_ignored"]);
    expect(codes(readToday(guessed(), work(PAIRS, { units: 118, shared: 4 })))).toEqual(["rows_may_share"]);
    expect(codes(readToday(guessed(), work(PAIRS, { units: 120, shared: 0 })))).toEqual([]);
    expect(codes(readToday(step("descriptives", { variables: ["V3"] }), work(PAIRS, ALL)))).toEqual(["rows_counted"]);
    expect(codes(readToday(step("descriptives", { variables: ["V3"] }), work({ rows: "places", unit: "V2" }, ALL)))).toEqual([]);
    expect(codes(readToday(step("reliability", { variables: ["V3"] }), work({ rows: "places", unit: "V2" }, ALL)))).toEqual(["places_ignored"]);
  });

  it("stays as it is where only a new calculation can tell, or where nobody has said anything new", () => {
    const joined = { ...NO_PREPARATION, design: PAIRS, joined: { unit: "V2", role: "V1", first: "a", second: "b" } };
    const kept: [Step, SavedSession | null][] = [
      [welch(), null],
      [welch(), work()],
      [welch(work(PAIRS)), work(PAIRS, ALL)],
      [welch(undefined, undefined, { only: { column: "V1", text: "Male", groups: 2 } } as Partial<DataAnalysisRequest>), work(PAIRS, ALL)],
      [welch(undefined, undefined, { group: "V2" }), work(PAIRS, ALL)],
      [welch(), work(undefined, undefined, { preparation: joined })],
    ];
    for (const [s, now] of kept) expect(readToday(s, now)).toBe(s);
    const note = { id: "n", kind: "text", title: null, addedAt: "x", text: "" } as OutputItem;
    const items = [welch(), note];
    expect(allToday(items, () => work())).toBe(items);
    expect(allToday(items, () => work(PAIRS, ALL)).map((i) => i.id)).toEqual(["welch", "n"]);
  });
});
