import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf, testName } from "./findings";
import { suggestOrder } from "./questionnaire";
import { withKeys } from "./repeat";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u200e/g, "");
/** The same result with one cell changed. */
function changed(r: DataAnalysisResult, table: string, row: string, column: string, value: number | null): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  t.rows.find((x) => x.label.key === row)!.cells[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}
const noted = (r: DataAnalysisResult, code: string, key = "") => ({ ...r, notes: [...r.notes, { code, detail: { key, names: [] } }] }) as DataAnalysisResult;

const column = (key: string, answers: string[], counts: number[] = [], extra: Partial<DataColumn> = {}): DataColumn => ({
  key, name: key, description: null, kind: answers.length > 0 ? "text" : "numeric", valid: 60, missing: 0, distinct: answers.length || 40, strayText: [], categorical: answers.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: answers.map((text, i) => ({ value: i + 1, text, count: counts[i] ?? 10 })), ...extra,
}) as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [
    column("V1", ["high", "low", "middle"], [10, 20, 30]),
    column("V2", ["Agree", "Disagree", "Neutral"]),
    column("V3", ["1", "2", "3", "9"], [], { kind: "numeric", suspectCodes: [4] }),
    column("V4", []),
    column("V5", []),
    column("V6", ["no", "yes"], [45, 15]),
    column("V7", ["new", "old"]),
  ],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("answers with an order", () => {
  it("are known for the usual words and for numbered answers, and never guessed", () => {
    expect(suggestOrder(["Agree", "Disagree", "Neutral"])).toEqual(["Disagree", "Neutral", "Agree"]);
    expect(suggestOrder(["3 - always", "1 - never", "2 - sometimes"])).toEqual(["1 - never", "2 - sometimes", "3 - always"]);
    expect(suggestOrder(["red", "blue", "green"])).toBeNull();
  });

  it("go as the app knows them, without a question", () => {
    expect(read({ kind: "many_answers", outcome: "V2", chosen: ["V4"] }).request).toMatchObject({ outcome: "V2", variables: ["V4"], more: { task: "ordered", order: [2, 3, 1] } });
  });

  it("wait for the person when the words are unknown", () => {
    const start: Partial<Choices> = { kind: "many_answers", outcome: "V1", chosen: ["V4"] };
    const known = suggestOrder(["high", "low", "middle"]) !== null;
    expect(read(start).request === null).toBe(!known);
    expect(read({ ...start, order: ["low", "middle", "high"], orderSure: true }).request).toMatchObject({ more: { order: [2, 3, 1] } });
    // An order that belongs to another file says nothing here.
    expect(read({ ...start, order: ["low", "high"], orderSure: true }).more?.ranked).toHaveLength(3);
  });

  it("keep a number that looks like no answer until the person says so", () => {
    const start: Partial<Choices> = { kind: "many_answers", outcome: "V3", chosen: ["V4"] };
    expect(read(start).more?.ranked.map((a) => a.text)).toEqual(["1", "2", "3", "9"]);
    expect(read({ ...start, noAnswer: { "V3:4": true } }).more?.ranked.map((a) => a.text)).toEqual(["1", "2", "3"]);
  });
});

describe("choosing", () => {
  it("compares with the most common answer unless another one is chosen", () => {
    const start: Partial<Choices> = { kind: "many_answers", task: "unordered", outcome: "V1", chosen: ["V4"] };
    expect(read(start).request).toMatchObject({ more: { task: "unordered", order: [3, 1, 2] } });
    expect(read({ ...start, against: "low" }).request).toMatchObject({ more: { order: [2, 1, 3] } });
  });

  it("offers no result with two answers", () => {
    expect(read({ kind: "many_answers", outcome: "V6", chosen: ["V4"] }).outcome).toBe("");
  });

  it("counts with or without the time in which things were counted", () => {
    const start: Partial<Choices> = { kind: "counts", outcome: "V4", chosen: ["V7"] };
    expect(read(start).request).toMatchObject({ outcome: "V4", further: { others: [] } });
    expect(read({ ...start, others: ["V5"] }).request).toMatchObject({ further: { others: ["V5"] } });
  });

  it("needs to know which answer means that it happened", () => {
    const start: Partial<Choices> = { kind: "waiting", outcome: "V4", others: ["V6"] };
    expect(read(start).request).toBeNull();
    expect(read({ ...start, event: "2" }).request).toMatchObject({ outcome: "V4", group: null, event: 2, variables: [], further: { others: ["V6"] } });
  });

  it("takes shares of the population only when they add up", () => {
    const start = (yes: string): Partial<Choices> => ({ kind: "weighted", chosen: ["V5", "V6"], others: ["V6"], shares: { "V6:no": "60", "V6:yes": yes } });
    expect(read(start("")).request).toBeNull();
    expect(read(start("30")).request).toBeNull();
    expect(read(start("30")).more?.raked[0]).toMatchObject({ sum: 90, filled: true, right: false });
    expect(read(start("40")).request).toMatchObject({ variables: ["V5", "V6"], more: { task: "shares", shares: [{ column: "V6", value: 1, percent: 60 }, { column: "V6", value: 2, percent: 40 }] } });
    expect(read({ kind: "weighted", task: "column", chosen: ["V5"], others: ["V4"] }).request).toMatchObject({ more: { task: "column" }, further: { others: ["V4"] } });
  });

  it("moves the shares when the columns of a repeated analysis move", () => {
    const request = read({ kind: "weighted", chosen: ["V5"], others: ["V6"], shares: { "V6:no": "60", "V6:yes": "40" } }).request!;
    expect(withKeys(request, (k) => (k === "V6" ? "V9" : k)).more?.shares?.map((s) => s.column)).toEqual(["V9", "V9"]);
  });
});

describe("the written result", () => {
  it("speaks of odds, and gives chances that can be read beside them", () => {
    expect(text(results.ordered)).toContain("each step of 1 multiplies the odds of a higher answer by 2.501");
    expect(text(results.ordered)).toContain("The expected chance of “High” is 8.6% on average when it is 3.400, and 65.9% when it is 6.800.");
    expect(text(results.unordered)).toContain("the odds of “Study” rather than “Work” by 0.690");
  });

  it("warns when one slope does not fit every limit, or nobody could check it", () => {
    expect(text(results.ordered)).not.toContain("Brant");
    expect(text(changed(results.ordered, "same_slopes", "total", "p", 0.01))).toContain("not the same at every limit");
    expect(text(changed(results.ordered, "same_slopes", "total", "p", null))).toContain("could not be checked");
  });

  it("does not turn a missing relationship into proof", () => {
    for (const [name, table] of [["ordered", "answer_model"], ["unordered", "answer_model"], ["counts_wide", "count_model"], ["waiting_groups", "logrank"]] as const) {
      const none = changed(results[name], table, table === "logrank" ? "logrank" : "model", "p", 0.4);
      expect(text(none), name).toContain("no sufficient evidence");
      expect(text(none), name).toContain("does not prove");
      expect(text(none, "ar"), name).toContain("لا يثبت");
    }
  });

  it("names the model that the counts asked for", () => {
    expect(testName(results.counts_wide, "en")).toBe("Negative binomial regression");
    expect(testName(results.counts_poisson, "en")).toBe("Poisson regression");
    expect(text(results.counts_wide)).toContain("spread more than the Poisson model allows");
    expect(text(changed(results.counts_wide, "count_spread", "spread", "p", 0.3))).toContain("may spread a little more");
    expect(text(noted(results.counts_wide, "many_zeros"))).toContain("There are more zeros (18.1%) than the model expects (18.8%)");
  });

  it("says who was still waiting, and draws a line for each group", () => {
    expect(text(results.waiting_groups)).toContain("In “New”, it had happened to half by 20.000");
    expect(text(changed(results.waiting_groups, "waiting_people", "V4=1", "median", null))).toContain("In “New”, it happened to fewer than half in the time they were followed");
    const [figure] = buildReport(results.waiting_groups, "en").figures!;
    expect(figure.type === "waiting" && figure.lines.map((l) => l.name)).toEqual(["New", "Usual"]);
    expect(buildReport(results.waiting_alone, "ar").figures).toHaveLength(1);
    // The steps of the lines are in the drawing, not in a table of their own.
    expect(buildReport(results.waiting_groups, "en").tables.some((t) => t.title.includes("curve"))).toBe(false);
  });

  it("says when a ratio is only an average over time, and when there is none", () => {
    expect(text(changed(results.waiting_groups, "same_hazards", "V4", "p", 0.01))).toContain("changes as time passes (Grambsch-Therneau, p = .010), for “Way”");
    expect(text(noted(results.waiting_alone, "no_cox"))).toContain("Cox regression could not be calculated");
  });

  it("gives the averages with weights and without, and the price of the weights", () => {
    expect(text(results.weighted_groups)).toContain("The average of “Score” is 61.735 with weights (95% interval [59.957, 63.513]), and 61.203 without them.");
    expect(text(results.weighted_groups)).toContain("as much as about 150 people");
    expect(text(changed(results.weighted_groups, "weighted_tests", "V9", "p", 0.01))).not.toContain("no sufficient evidence");
    expect(findingsOf(results.weighted_groups, "en")[0].stat).toContain("F(1, 158) = 0.140");
  });
});
