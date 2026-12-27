import { describe, expect, it } from "vitest";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { AnalysisKind, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { LEAST, stillToDo } from "./stillToDo";

const column = (key: string, answers = 0): DataColumn => ({
  key, name: key, description: null, kind: answers ? "text" : "numeric", valid: 60, missing: 0, distinct: answers || 40, strayText: [], categorical: answers > 0, labelled: false, suspectCodes: [], origin: null,
  answers: Array.from({ length: answers }, (_, i) => ({ value: i + 1, text: `answer ${i + 1}`, count: 10 })),
});
const scores = ["V3", "V4", "V5", "V6"];
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", 2), column("V2", 3), ...scores.map((k) => column(k)), ...["S1", "S2"].map((k) => ({ ...column(k), origin: { type: "score", items: ["V3", "V4"], min: 1, max: 5, minAnswered: 0.8, total: false, partial: 0, unscored: 0 } }))],
} as unknown as DatasetSummary;
const t = dataAnalysisText.en;
const read = (choices: Partial<Choices>) => {
  const all = { ...NO_CHOICES, ...choices };
  const form = readChoices(data, all);
  return { form, still: stillToDo(form, all, { outcome: "the result", group: "the groups" }, t) };
};

describe("what the form still waits for", () => {
  it.each(Object.entries(LEAST) as [AnalysisKind, number][])("counts the columns of %s as the form does", (kind, least) => {
    const outcome = kind === "logistic" ? "V1" : ["regression", "importance", "missing_answers"].includes(kind) ? "V6" : "";
    const group = kind === "outcomes" ? "V2" : "";
    const from = kind === "item_table" ? ["S1", "S2"] : scores;
    const few = read({ kind, outcome, group, chosen: from.slice(0, least - 1) });
    expect(few.form.request).toBeNull();
    expect(few.still).toBe(t.still.columns(least));
    const enough = read({ kind, outcome, group, chosen: from.slice(0, least) });
    expect(enough.still).toBeNull();
    expect(enough.form.request).not.toBeNull();
  });

  it("names what a model of axes lacks, one thing after the other", () => {
    const axis = (name: string, items: string[]) => ({ name, items }) as Choices["constructs"][number];
    const two = [axis("A", ["V3", "V4"]), axis("B", ["V5", "V6"])];
    expect(read({ kind: "pls" }).still).toBe(t.still.axes(2));
    expect(read({ kind: "pls", constructs: [two[0]] }).still).toBe(t.still.axes(2));
    expect(read({ kind: "pls", constructs: [two[0], axis("B", [])] }).still).toBe(t.still.axes(2));
    expect(read({ kind: "pls", constructs: two }).still).toBe(t.still.arrows);
    expect(read({ kind: "pls", constructs: two, paths: [[0, 1]] }).still).toBeNull();
    expect(read({ kind: "sem" }).still).toBe(t.still.axes(1));
  });
});
