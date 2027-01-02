import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, linkTo, resolve } from "./chapter";
import { findingsOf, ownLines } from "./findings";
import type { AnalysisItem } from "./outputs";
import { restFor, withPlanned } from "./planRest";
import { NO_CHOICES } from "./analysisChoices";
import { readPlan } from "./planRecord";
import { AFTER, locked, ran, request, work } from "./testData/plans";
import { canDiffer, canLeaveOpen, numbersCanDiffer } from "./engineRules";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const lines = (name: string, text: string, own?: string[]) => ownLines(findingsOf(results[name], "en"), text, own);

describe("the line of a model that answers a hypothesis", () => {
  it("is that of the factor that the hypothesis is known to be about, whatever its words", () => {
    expect(lines("regression", "Quiet rooms help", ["V17"])).toEqual(["factor:V17"]);
    expect(lines("whole_factor", "Programmes matter", ["V4"])).toEqual(["whole:V4"]);
  });
  it("is found where the words name the factor and not the outcome", () => {
    expect(lines("regression", "Mean ease: each aspect has a positive effect on SAT")).toEqual(["factor:V17"]);
  });
  it("is left to the words where they name both, all factors or none", () => {
    expect(lines("regression", "Mean ease has an effect on mean satisfaction", ["V18"])).toBeNull();
    expect(lines("regression", "The aspects together have an effect")).toBeNull();
    expect(lines("correlation", "Anything", ["V2"])).toBeNull();
  });
  it("goes with the link that a new result gets", () => {
    const item = { id: "r", kind: "analysis", result: results.regression } as unknown as AnalysisItem;
    expect(linkTo("r", [item], "Mean ease: a positive effect on SAT").findings).toEqual(["factor:V17"]);
    expect(linkTo("gone", [item], "x").findings).toBeNull();
  });
  it("goes to each hypothesis of an approved map that shares one model, also when the columns moved", async () => {
    const asked = request("regression", { outcome: "V19", variables: ["V7", "V8", "V9"] });
    const hypotheses = ["First aspect", "Second aspect"].map((text) => ({ text, kind: "research" as const }));
    const plan = readPlan(await locked([asked], { from: "map", hypotheses, analyses: [{ hypotheses: [0, 1], request: asked }] }))!;
    const item = { ...ran(request("regression", { outcome: "V16", variables: ["V17", "V18", "V1"] }), AFTER), result: results.regression } as AnalysisItem;
    const rest = restFor([NO_CHOICES], { inChapter: true, places: [["a"], ["b"]], work: work(), entry: null }, [[["V7"], ["V8"]]]);
    const chapter = { ...NEW_CHAPTER, hypotheses: hypotheses.map((h, i) => ({ id: "ab"[i], ...h, results: [], comment: "" })) };
    expect(withPlanned(chapter, [item], { plan, rest }, 0, item.id).hypotheses.map((h) => h.results[0].findings)).toEqual([["factor:V17"], ["factor:V18"]]);
  });
});

describe("a hypothesis whose factor nobody can tell", () => {
  const item = { id: "r", kind: "analysis", result: results.regression } as unknown as AnalysisItem;
  const judge = (text: string, shared = true) => {
    const link = linkTo("r", [item], text, undefined, shared);
    return decide("research", resolve([link], [item], text, "en", "research"), text);
  };
  it("waits for the person instead of taking the test of all factors", () => {
    expect(judge("H1c applies to this study")).toEqual({ kind: "untested", good: 0, total: 0, open: true });
  });
  it("keeps the test of all factors where its words ask for them all, or where it has the model alone", () => {
    expect(judge("The aspects together have an effect").open).toBeUndefined();
    expect(judge("الأبعاد مجتمعة لها أثر").open).toBeUndefined();
    expect(judge("H1c applies to this study", false).open).toBeUndefined();
  });
});

describe("rows that may go together while nobody has said so", () => {
  const made = (engine: number, design?: object): DataAnalysisResult => ({ ...results.regression, engine, preparation: { ...results.regression.preparation, ...(design && { design }) } as DataAnalysisResult["preparation"], notes: [...results.regression.notes, { code: "rows_may_share", detail: { key: "V1", names: ["Family"] } } as unknown as DataAnalysisResult["notes"][number]] });
  const judge = (result: DataAnalysisResult) => {
    const item = { id: "r", kind: "analysis", result } as unknown as AnalysisItem;
    return decide("research", resolve([{ itemId: "r", findings: ["factor:V17"], expected: null, skip: [] }], [item], "x", "en", "research"), "x");
  };
  it("settle nothing in a new result", () => expect(judge(made(16)).kind).toBe("unsettled"));
  it("leave an older result its decision, and say what today's rules would give", () => {
    for (const engine of [14, 15]) expect(judge(made(engine))).toMatchObject({ kind: judge(results.regression).kind, today: { kind: "unsettled" } });
  });
  it("are no matter any more once the person said it", () => expect(judge(made(16, { rows: "places", unit: "Family", units: 9, shared: 3, same: [] })).kind).not.toBe("unsettled"));
  it("can change what an older result says, and none of its numbers", () => {
    expect([canDiffer(made(15)), numbersCanDiffer(made(15)), canLeaveOpen(made(15)), canDiffer({ ...results.correlation, engine: 15 })]).toEqual([true, false, true, false]);
  });
});
