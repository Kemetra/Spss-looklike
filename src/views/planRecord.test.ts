import { describe, expect, it } from "vitest";
import type { Axis, DataAnalysisRequest, DataAnalysisResult, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import type { AnalysisItem, OutputItem, TextItem } from "./outputs";
import { fingerprintOf, hasOldPlan, lock, readPlan, readPlans, standingOf, testsSeen, withoutToken, type LockedPlan, type PlanRecord } from "./planRecord";

const COLUMNS = ["age", "gender", "trust", "score", "stress"];
const work = (patch: Partial<SavedSession> = {}, preparation: Partial<Preparation> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/secret/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", contents: "answers", columns: COLUMNS, rows: 40,
  choices: NO_CHOICES, preparation: { ...NO_PREPARATION, ...preparation }, showResult: true, autoUpdate: true, savedAt: "", ...patch,
});
const request = (analysis: string, patch: Partial<DataAnalysisRequest> = {}): DataAnalysisRequest =>
  ({
    token: "t", analysis, outcome: null, group: null, variables: [], method: "pearson", completeRows: false, robust: false, ranks: false, scheffe: false, paired: false, categories: [], missingCodes: [],
    model: null, structure: null, theories: [], map: null, further: { split: false, times: [], others: [], count: null }, matters: null, ...patch,
  }) as DataAnalysisRequest;
const GROUPS = request("compare_groups", { outcome: "V4", group: "V2" });
const LINE = request("regression", { outcome: "V4", variables: ["V1", "V3"] });

let n = 0;
const ran = (asked: DataAnalysisRequest, at: string, from = work(), patch: Partial<AnalysisItem> = {}): AnalysisItem => ({
  id: `r${(n += 1)}`, kind: "analysis", title: null, addedAt: at, aiDraft: null, made: { work: from, request: { ...asked, token: "" }, followUp: null },
  result: { analysis: asked.analysis, ranAt: at, fileSha256: from.sha256, fileName: from.fileName, sheet: null, rowsTotal: from.rows, tables: [], notes: [] } as unknown as DataAnalysisResult, ...patch,
});
const locked = (requests: DataAnalysisRequest[], patch: Partial<LockedPlan> = {}, from = work()): Promise<PlanRecord> =>
  lock({
    at: "2026-12-27T10:00:00.000Z", from: "map", by: null, request: "", hypotheses: [{ text: "H", kind: "research" }], analyses: requests.map((r) => ({ hypotheses: [0], request: withoutToken(r) })),
    columns: from.columns, preparation: from.preparation!, data: { sha256: from.sha256, contents: from.contents!, rows: from.rows!, sample: from.source.type === "sample" }, seen: 0, ...patch,
  });
const BEFORE = "2026-12-27T09:00:00.000000001+00:00";
const AFTER = "2026-12-27T10:00:00.900000001+00:00";
const LATER = "2026-12-27T12:00:00Z";
const says = (item: OutputItem, ...plans: PlanRecord[]) => {
  const found = standingOf(item, plans, false);
  return found && [found.state, ...found.differences.map((d) => (d.what === "setting" ? `${d.setting}: ${JSON.stringify(d.planned)} -> ${JSON.stringify(d.done)}` : d.what === "columns" ? `+${d.added} -${d.gone}` : d.what === "prepared" ? d.changed.map((c) => `${c.what} ${c.name}`).join() : d.what))];
};

describe("a locked plan", () => {
  it("has the fingerprint that any other program gives its text, and says nothing about where the file is", async () => {
    const plan = await locked([GROUPS]);
    expect(plan.fingerprint).toBe(await fingerprintOf(plan.text));
    // What every other program says of these letters.
    expect(await fingerprintOf("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(plan.text).not.toMatch(/secret|f\.csv/);
    expect(readPlan(plan)).toMatchObject({ from: "map", analyses: [{ request: { analysis: "compare_groups", outcome: "V4" } }], columns: COLUMNS });
  });

  it("stays in the file also when it cannot be read", async () => {
    const plan = await locked([GROUPS]);
    expect(readPlans(JSON.parse(JSON.stringify([plan])))).toEqual([plan]);
    const [newer, broken] = readPlans([{ ...plan, text: '{"v":2}' }, { something: "else" }]);
    expect([newer.text, broken.text]).toEqual(['{"v":2}', '{"something":"else"}']);
    expect([newer, broken].map(readPlan)).toEqual([null, null]);
    expect(readPlans(undefined)).toEqual([]);
    // Nothing is held against a plan that nobody can read.
    expect(standingOf(ran(GROUPS, AFTER), [newer, broken], false)).toBeNull();
  });
});

describe("a result beside the plan", () => {
  it("is as planned when nothing differs, whichever way a version writes that something was left alone", async () => {
    const plan = await locked([GROUPS, LINE]);
    expect(says(ran(GROUPS, AFTER), plan)).toEqual(["planned"]);
    expect(says(ran({ ...GROUPS, details: {}, event: null, second: null, more: undefined }, AFTER), plan)).toEqual(["planned"]);
    // The order of the factors is no part of a regression.
    expect(says(ran({ ...LINE, variables: ["V3", "V1"] }, AFTER), plan)).toEqual(["planned"]);
    // The columns stand in another order in another saving of the same file.
    const moved = work({ columns: ["score", "gender", "age", "trust", "stress"], sha256: "two" });
    expect(says(ran(request("compare_groups", { outcome: "V1", group: "V2" }), AFTER, moved), plan)).toEqual(["planned"]);
  });

  it("names every setting that was changed after the plan", async () => {
    const plan = await locked([{ ...LINE, details: { samples: 10000 } }]);
    expect(says(ran({ ...LINE, robust: true, details: { level: 99 } }, AFTER), plan)).toEqual(["changed", "robust: false -> true", "details.samples: 10000 -> undefined", "details.level: undefined -> 99"]);
    expect(says(ran({ ...GROUPS, ranks: true }, AFTER), await locked([GROUPS]))).toEqual(["changed", "ranks: false -> true"]);
    // What only looks different is no other decision.
    const factors = request("find_factors", { variables: ["V1", "V3", "V4"], factoring: { count: null, extraction: "axis", rotation: "promax" } });
    expect(says(ran({ ...factors, factoring: { ...factors.factoring!, hideBelow: 30 } }, AFTER), await locked([factors]))).toEqual(["planned"]);
  });

  it("names a column more or less, another analysis of the same columns, and turned roles", async () => {
    const plan = await locked([LINE]);
    expect(says(ran({ ...LINE, variables: ["V1", "V3", "V5"] }, AFTER), plan)).toEqual(["changed", "+stress -"]);
    expect(says(ran({ ...LINE, variables: ["V1"] }, AFTER), plan)).toEqual(["changed", "+ -trust"]);
    expect(says(ran(request("correlation", { variables: ["V4", "V1", "V3"] }), AFTER), plan)).toEqual(["changed", "analysis"]);
    const road = request("mediation", { outcome: "V4", model: { focal: "V1", mediators: ["V3"], moderator: null, serial: false } });
    expect(says(ran({ ...road, model: { ...road.model!, focal: "V3", mediators: ["V1"] } }, AFTER), await locked([road]))).toEqual(["changed", "model"]);
  });

  it("is exploratory when the plan asks nothing like it", async () => {
    const plan = await locked([GROUPS]);
    expect(says(ran({ ...GROUPS, outcome: "V5" }, AFTER), plan)).toEqual(["exploratory"]);
    expect(says(ran({ ...GROUPS, group: "V1" }, AFTER), plan)).toEqual(["exploratory"]);
    expect(says(ran(request("correlation", { variables: ["V1", "V5"] }), AFTER), plan)).toEqual(["exploratory"]);
    const pair = await locked([request("correlation", { variables: ["V1", "V3"] })]);
    expect(says(ran(request("correlation", { variables: ["V1", "V5"] }), AFTER), pair)).toEqual(["exploratory"]);
  });

  it("takes each correlation of a table as planned on its own, unless only whole rows count", async () => {
    const all = request("correlation", { variables: ["V1", "V3", "V4"] });
    const two = { ...all, variables: ["V3", "V1"] };
    expect(says(ran(two, AFTER), await locked([all]))).toEqual(["planned"]);
    expect(says(ran({ ...two, completeRows: true }, AFTER), await locked([{ ...all, completeRows: true }]))).toEqual(["changed", "+ -score"]);
  });

  it("names people who were left out, one group alone, new answers and a scale of other items", async () => {
    const axis = (items: string[]): Axis => ({ key: "S1", name: "Trust", items, reversed: [], min: 1, max: 5, minAnswered: 1 }) as Axis;
    const before = work({}, { axes: [axis(["V1", "V3", "V4"])] });
    const asked = request("compare_groups", { outcome: "S1", group: "V2" });
    const plan = await locked([asked], {}, before);
    expect(says(ran(asked, AFTER, before), plan)).toEqual(["planned"]);
    expect(says(ran(asked, AFTER, work({}, { axes: [axis(["V1", "V3"])] })), plan)).toEqual(["changed", "axis Trust"]);
    expect(says(ran(asked, AFTER, work({}, { axes: [axis(["V1", "V3", "V4"])], excluded: [{ type: "answer", column: "V2", text: "x" }] })), plan)).toEqual(["changed", "people "]);
    expect(says(ran(asked, AFTER, { ...before, sha256: "two", contents: "more answers", rows: 60 }), plan)).toEqual(["changed", "answers"]);
    expect(says(ran({ ...asked, leaveOut: [3, 4] }, AFTER, before), plan)).toEqual(["changed", "without"]);
    expect(says(ran({ ...asked, leaveOut: [3, 4], only: { column: "V5", text: "high", groups: 2 } }, AFTER, before), plan)).toEqual(["changed", "group"]);
    // Something that was decided about another column says nothing here.
    expect(says(ran(asked, AFTER, work({}, { axes: [axis(["V1", "V3", "V4"])], missing: [{ column: "V5", value: 99 }] })), plan)).toEqual(["planned"]);
  });

  it("knows a scale that was made again, and one of another kind under the same key", async () => {
    const axis = (key: string, name: string, items: string[]): Axis => ({ key, name, items, reversed: [], min: 1, max: 5, minAnswered: 1 }) as Axis;
    const asked = (key: string) => request("correlation", { variables: [key, "V1"] });
    const plan = await locked([asked("S1")], {}, work({}, { axes: [axis("S1", "Trust", ["V3", "V4"])] }));
    expect(says(ran(asked("S2"), AFTER, work({}, { axes: [axis("S2", "Trust", ["V3", "V4"])] })), plan)).toEqual(["planned"]);
    expect(says(ran(asked("S1"), AFTER, work({}, { axes: [axis("S1", "Calm", ["V5", "V2"])] })), plan)).toEqual(["exploratory"]);
  });

  it("follows a column that has another name in a newer file", async () => {
    const plan = await locked([GROUPS]);
    const file = work({ columns: ["age", "sex", "trust", "score", "stress"], sha256: "two" });
    expect(says(ran(GROUPS, AFTER, file), plan)).toEqual(["planned"]);
    // In another place only the person knows it.
    const moved = work({ columns: ["sex", "age", "trust", "score", "stress"], sha256: "two" });
    const again = ran({ ...GROUPS, group: "V1" }, LATER, moved);
    expect(says(again, plan)).toEqual(["exploratory"]);
    const { result, made } = ran(GROUPS, AFTER);
    expect(says({ ...again, earlier: [{ result, made, aiDraft: null, replacedAt: LATER, names: { gender: "sex" } }] }, plan)).toEqual(["planned"]);
  });
});

describe("the time of a plan", () => {
  it("tells a plan from one that was made after results were seen", async () => {
    const late = await locked([GROUPS], { seen: 3 });
    expect(says(ran(GROUPS, AFTER), late)).toEqual(["late"]);
    expect(says(ran({ ...GROUPS, ranks: true }, AFTER), late)).toEqual(["changed", "ranks: false -> true"]);
    // Calculated before any plan, whatever a plan says about it afterwards.
    expect(says(ran(GROUPS, BEFORE), await locked([GROUPS]))).toEqual(["before"]);
  });

  it("holds a change that was approved later against the first plan", async () => {
    const first = await locked([GROUPS]);
    const second = await locked([{ ...GROUPS, ranks: true }], { at: "2026-12-27T11:00:00.000Z", from: "change", seen: 1 });
    const standing = standingOf(ran({ ...GROUPS, ranks: true }, LATER), [second, first], false);
    expect(standing).toMatchObject({ state: "changed", plan: { id: first.id }, approved: { id: second.id }, differences: [{ setting: "ranks" }] });
    expect(standingOf(ran(GROUPS, LATER), [first, second], false)).toMatchObject({ state: "planned", plan: { id: first.id } });
  });

  it("goes by the first time that a result was there", async () => {
    const plan = await locked([GROUPS]);
    const { result, made } = ran(GROUPS, BEFORE);
    expect(says(ran(GROUPS, LATER, work(), { earlier: [{ result, made, aiDraft: null, replacedAt: LATER }] }), plan)).toEqual(["before"]);
  });

  it("counts the tests of these data, and not what only describes them", () => {
    const other = work({ fileName: "g.csv", sha256: "two", contents: "other" });
    const items = [ran(GROUPS, BEFORE), ran(request("descriptives", { variables: ["V1"] }), BEFORE), ran(request("reliability", { variables: ["V1"] }), BEFORE), ran(GROUPS, BEFORE, other), ran(LINE, BEFORE, work({ sha256: "three", contents: "older answers" }))];
    expect(testsSeen(items, work())).toBe(2);
  });
});

describe("what has no place beside a plan", () => {
  it("is a description, a check of another result, or anything in a thesis that never had a plan", async () => {
    const plan = await locked([GROUPS]);
    expect(says(ran(request("descriptives", { variables: ["V1"] }), AFTER), plan)).toBeNull();
    expect(says(ran(request("shake"), AFTER), plan)).toBeNull();
    expect(says(ran(GROUPS, AFTER))).toBeNull();
    expect(says(ran(GROUPS, AFTER, work(), { made: null }), plan)).toBeNull();
    // The made-up answers of the app are no data of the thesis.
    expect(says(ran(GROUPS, AFTER, work({ source: { type: "sample", locale: "en" } })), plan)).toBeNull();
  });

  it("is said to be unknown where an older version kept the plan as a note", async () => {
    const note: TextItem = { id: "n", kind: "text", title: "خطة التحليل", text: "x", addedAt: BEFORE };
    expect(hasOldPlan([], [note], null)).toBe(true);
    expect(standingOf(ran(GROUPS, AFTER), [], true)).toEqual({ state: "unknown", differences: [] });
    const plan = await locked([GROUPS]);
    expect(hasOldPlan([{ ...plan, note: "n" }], [note], null)).toBe(false);
    expect(hasOldPlan([], [], null)).toBe(false);
    // A plan of today says nothing about the time of the older one.
    expect(standingOf(ran(GROUPS, BEFORE), [plan], true)).toMatchObject({ state: "unknown" });
    expect(standingOf(ran(GROUPS, AFTER), [plan], true)).toMatchObject({ state: "planned" });
  });
});
