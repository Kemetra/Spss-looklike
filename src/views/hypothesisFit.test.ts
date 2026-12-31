import { describe, expect, it } from "vitest";
import type { ColumnOrigin, DataAnalysisRequest, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { fileColumnNames, type Made } from "./analysisChoices";
import { newLink, type Linked } from "./chapter";
import type { Finding } from "./findings";
import { askedBy, fitOf, isKept, onlyFitting } from "./hypothesisFit";
import type { AnalysisItem } from "./outputs";

/** All names and sentences here are invented. */
const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: [], origin: null, ...over,
});
const score = (key: string, name: string, items: string[] = [], total = false) => column(key, name, { origin: { type: "score", items, min: 1, max: 5, minAnswered: 0.8, total, partial: 0, unscored: 0 } satisfies ColumnOrigin });
const firm: DatasetSummary = {
  token: "t", fileName: "f.xlsx", sheet: "s", sheets: ["s"], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    column("V1", "Gender", { kind: "text", categorical: true, distinct: 2, answers: ["Male", "Female"].map((text, i) => ({ value: i + 1, text, count: 50 })) }),
    column("V2", "q1", { distinct: 5 }), column("V3", "q2", { distinct: 5 }), column("V4", "q3", { distinct: 5 }), column("V5", "q4", { distinct: 5 }),
    score("S1", "Perceived support", ["V2", "V3"]),
    score("S2", "Platform quality", ["V4", "V5"]),
    score("S3", "Job satisfaction"),
    score("S4", "Trust"),
  ],
};
const NAMES: Record<string, string> = { S1: "Perceived support", S2: "Platform quality", S3: "Job satisfaction", S4: "Trust" };
const item = (analysis: DataAnalysisRequest["analysis"], request: Partial<DataAnalysisRequest>, made: Partial<Made> = {}, work: object = {}): AnalysisItem => {
  const id = `${analysis} ${JSON.stringify(request)}`;
  const saved = { sha256: "x", columns: fileColumnNames(firm), preparation: { axes: Object.entries(NAMES).map(([key, name]) => ({ key, name })) }, ...work };
  return { id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: { analysis }, made: { work: saved, request: { analysis, outcome: null, group: null, variables: [], missingCodes: [], structure: null, model: null, ...request }, followUp: null, ...made } } as unknown as AnalysisItem;
};
const linked = (i: AnalysisItem, tests = true): Linked => ({ link: newLink(i.id), item: i, all: [], chosen: tests ? [{} as Finding] : [] });
const fit = (text: string, ...items: AnalysisItem[]) => {
  const found = fitOf(askedBy(firm, { text, kind: "research" }), items.map((i) => linked(i)), firm);
  return found && { open: found.open.map((o) => [o.choices.kind, ...o.without]), strays: found.strays.map((i) => i.result.analysis) };
};

const MEDIATION = "Platform quality mediates the effect of perceived support on job satisfaction";
const mediation = (focal: string, mediator: string, outcome: string) => item("mediation", { outcome, model: { focal, mediators: [mediator], moderator: null, serial: false } });
const correlation = (...variables: string[]) => item("correlation", { variables });
const regression = (outcome: string, ...variables: string[]) => item("regression", { outcome, variables });

describe("a mediation", () => {
  it("is not tested by a regression or a correlation of the same columns", () => {
    expect(fit(MEDIATION, regression("S3", "S1", "S2"))).toEqual({ open: [["mediation"]], strays: ["regression"] });
    expect(fit(MEDIATION, correlation("S1", "S2", "S3"))).toEqual({ open: [["mediation"]], strays: ["correlation"] });
  });
  it("is tested by its own route only", () => {
    expect(fit(MEDIATION, mediation("S1", "S2", "S3"))).toBeNull();
    expect(fit(MEDIATION, mediation("S2", "S1", "S3"))?.strays).toEqual(["mediation"]);
    expect(fit(MEDIATION, mediation("S1", "S4", "S3"))?.strays).toEqual(["mediation"]);
  });
  it("may be tested by a model that holds the items of the axes", () => {
    const one = (items: string[]) => ({ name: "", items, formative: false });
    const data = { ...firm, columns: [...firm.columns.map((c) => (c.key === "S3" ? score("S3", "Job satisfaction", ["V6", "V7"]) : c)), column("V6", "q5"), column("V7", "q6")] };
    const model = (...items: string[][]) => item("pls", { structure: { constructs: items.map(one), paths: [] } }, {}, { columns: fileColumnNames(data) });
    const left = (i: AnalysisItem) => fitOf(askedBy(data, { text: MEDIATION, kind: "research" }), [linked(i)], data);
    expect(left(model(["V2", "V3"], ["V4", "V5"], ["V6", "V7"]))).toBeNull();
    // A weak item that was left out does not make it another axis.
    expect(left(model(["V2", "V3"], ["V4", "V5"], ["V6"]))).toBeNull();
    expect(left(model(["V2", "V3"], ["V6", "V7"]))?.strays).toHaveLength(1);
    // The scores can stand in a model as they are.
    expect(left(model(["S1"], ["S2"], ["S3"]))).toBeNull();
  });
});

describe("the columns", () => {
  it("say nothing when the result has them, by whichever test", () => {
    const text = "Perceived support is related to job satisfaction";
    expect(fit(text, correlation("S1", "S3"))).toBeNull();
    expect(fit(text, correlation("S1", "S2", "S3", "S4"))).toBeNull();
    expect(fit(text, regression("S3", "S1"))).toBeNull();
  });
  it("name the one that is missing, or the result about others", () => {
    expect(fit("Perceived support is related to job satisfaction", correlation("S1", "S4"))).toEqual({ open: [["correlation"]], strays: ["correlation"] });
    const both = "Perceived support and trust affect job satisfaction";
    expect(fit(both, regression("S3", "S1"))).toEqual({ open: [["regression", "Trust"]], strays: [] });
    expect(fit(both, regression("S3", "S1"), regression("S3", "S4"))).toBeNull();
  });
  it("do not make an effect the other way round the same question", () => {
    expect(fit("Perceived support affects job satisfaction", regression("S1", "S3"))?.strays).toEqual(["regression"]);
  });
  it("do not make a description a test", () => {
    expect(fit("Job satisfaction differs by gender", item("descriptives", { variables: ["V1", "S3"] }))?.open).toEqual([["compare_groups"]]);
  });
  it("name the result of a chapter that answers something else, only when it is in the decision", () => {
    const asked = askedBy(firm, { text: "Job satisfaction differs by gender", kind: "research" });
    const right = linked(item("compare_groups", { outcome: "S3", group: "V1" }));
    const beside = item("reliability", { variables: ["V2", "V3"] });
    expect(fitOf(asked, [right], firm)).toBeNull();
    expect(fitOf(asked, [right, linked(beside, false)], firm)).toBeNull();
    expect(fitOf(asked, [right, linked(correlation("S1", "S4"))], firm)?.strays).toHaveLength(1);
  });
});

describe("a result that may be right", () => {
  const more: DatasetSummary = {
    ...firm,
    columns: [
      ...firm.columns.map((c) => (c.key === "S3" ? score("S3", "Job satisfaction", ["V6", "V7"]) : c)),
      column("V6", "q5", { distinct: 5 }), column("V7", "q6", { distinct: 5 }),
      column("V8", "Smoking", { kind: "text", categorical: true, distinct: 2, answers: ["No", "Yes"].map((text, i) => ({ value: i + 1, text, count: 50 })) }),
      column("V9", "Age"),
      column("V10", "Age group", { kind: "text", categorical: true, distinct: 3, answers: ["20s", "30s", "40s"].map((text, i) => ({ value: i + 1, text, count: 33 })) }),
      column("C8", "Smoking as numbers", { distinct: 2, origin: { type: "coded", from: "V8", answers: [] } }),
      score("S5", "Work climate", ["V2", "V3", "V4", "V5"]),
    ],
  };
  const of = (data: DatasetSummary, text: string, i: AnalysisItem) => {
    const asked = askedBy(data, { text, kind: "research" });
    expect(asked, text).not.toBeNull();
    const here = { ...i, made: { ...i.made!, work: { ...i.made!.work, columns: fileColumnNames(data) } } } as AnalysisItem;
    expect(onlyFitting([here], asked, data), text).toHaveLength(fitOf(asked, [linked(here)], data)?.strays.length ? 0 : 1);
    return fitOf(asked, [linked(here)], data)?.strays.length ?? 0;
  };
  it("gets no remark when the words name a relationship without a direction", () => {
    const smoking = item("logistic", { outcome: "V8", variables: ["S3"] });
    expect(of(more, "There is a relationship between job satisfaction and smoking", smoking)).toBe(0);
    expect(of(more, "There is a relationship between smoking and job satisfaction", smoking)).toBe(0);
    expect(of(more, "There is a relationship between gender and smoking", item("logistic", { outcome: "V8", variables: ["V1"] }))).toBe(0);
    expect(of(more, "Platform quality mediates the relationship between job satisfaction and perceived support", mediation("S1", "S2", "S3"))).toBe(0);
    for (const between of ["There is an effect between gender and smoking", "توجد علاقة تأثير بين Gender و Smoking", "يوجد أثر بين Gender و Smoking"]) expect(of(more, between, item("logistic", { outcome: "V1", variables: ["V8"] }))).toBe(0);
    expect(of(more, "Trust moderates the relationship between job satisfaction and perceived support", item("moderation", { outcome: "S3", model: { focal: "S1", mediators: [], moderator: "S4", serial: false } }))).toBe(0);
    // Another column in the middle is another question all the same.
    expect(of(more, "Platform quality mediates the relationship between job satisfaction and perceived support", mediation("S1", "S4", "S3"))).toBe(1);
  });
  it("gets no remark when it holds the axis in parts, as a whole, by its items or in groups", () => {
    expect(of(more, "Work climate affects job satisfaction", regression("S3", "S1", "S2"))).toBe(0);
    expect(of(more, "Perceived support affects job satisfaction", regression("S3", "S5"))).toBe(0);
    expect(of(more, "Job satisfaction differs by gender", item("manova", { group: "V1", variables: ["V6", "V7"] }))).toBe(0);
    expect(of(more, "What is the level of job satisfaction?", item("descriptives", { variables: ["V6", "V7"] }))).toBe(0);
    expect(of(more, "Job satisfaction differs by age", item("compare_groups", { outcome: "S3", group: "V10" }))).toBe(0);
  });
  it("gets no remark when it was made for each group, or tests the first path of a route", () => {
    expect(of(more, "Gender moderates the effect of perceived support on job satisfaction", { ...regression("S3", "S1"), made: { ...regression("S3", "S1").made!, request: { ...regression("S3", "S1").made!.request, only: { column: "V1", text: "Male", groups: 2 } } } })).toBe(0);
    expect(of(more, "Perceived support affects platform quality", mediation("S1", "S2", "S3"))).toBe(0);
  });
  it("gets no remark when a column of it is not there any more", () => {
    const text = "There is a relationship between smoking and job satisfaction";
    const coded = item("correlation", { variables: ["C8", "S3"] });
    expect(of(more, text, coded)).toBe(0);
    expect(of({ ...more, columns: more.columns.filter((c) => c.key !== "C8") }, text, coded)).toBe(0);
  });
  it("still gets one when it is about another column", () => {
    expect(of(more, "Job satisfaction differs by smoking", item("compare_groups", { outcome: "S3", group: "V1" }))).toBe(1);
    expect(of(more, "Trust affects job satisfaction", regression("S3", "S1"))).toBe(1);
  });
});

describe("silence", () => {
  const wrong = "Perceived support is related to job satisfaction";
  it("is kept where a part was not understood", () => {
    expect(askedBy(firm, { text: "Perceived support is related to sleep", kind: "research" })).toBeNull();
    expect(askedBy(firm, { text: "A sentence about nothing", kind: "research" })).toBeNull();
  });
  it("is kept about results of other data, without their choices, or of an axis that is another one now", () => {
    expect(fit(wrong, item("correlation", { variables: ["S1", "S4"] }, {}, { sha256: "y" }))).toBeNull();
    expect(fit(wrong, { ...correlation("S1", "S4"), made: null })).toBeNull();
    expect(fit(wrong, item("correlation", { variables: ["S1", "S4"] }, {}, { preparation: { axes: [{ key: "S4", name: "Old name" }] } }))).toBeNull();
    expect(fitOf(askedBy(firm, { text: wrong, kind: "research" }), [], null)).toBeNull();
  });
  it("is kept when the person keeps these very results", () => {
    expect(isKept({ kept: ["a"], results: [newLink("a")] })).toBe(true);
    expect(isKept({ kept: ["a"], results: [newLink("a"), newLink("b")] })).toBe(false);
    expect(isKept({ results: [] })).toBe(false);
  });
});

it("offers no saved result that certainly answers another question", () => {
  const [right, wrong, unknown] = [mediation("S1", "S2", "S3"), regression("S3", "S1", "S2"), { ...regression("S3", "S1"), made: null }];
  const asked = askedBy(firm, { text: MEDIATION, kind: "research" });
  expect(onlyFitting([wrong, right, unknown], asked, firm)).toEqual([right, unknown]);
  expect(onlyFitting([wrong], null, firm)).toEqual([wrong]);
});
