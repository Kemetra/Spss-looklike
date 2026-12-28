import { describe, expect, it } from "vitest";
import type { Axis, DataAnalysisRequest, Mend, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Choices, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { checkNow } from "./decisions";
import type { AnalysisItem } from "./outputs";
import { hypothesesOn, touchedBy, whatChanged, wouldTouch } from "./touched";

// An invented study with 15 results: two questions about the person, three axes and their total.
const COLUMNS = ["years", "branch", "t1", "t2", "t3", "s1", "s2", "s3", "w1", "w2", "distance"];
const [YEARS, BRANCH, T1, T2, T3, S1, S2, S3, W1, W2, DISTANCE] = COLUMNS.map((_, i) => `V${i + 1}`);
const axis = (key: string, name: string, items: string[], patch: Partial<Axis> = {}): Axis => ({ key, name, items, reversed: [], min: 1, max: 5, minAnswered: 0.8, ...patch });
const [TRUST, SUPPORT, WORK, ALL] = [axis("S1", "Trust", [T1, T2, T3]), axis("S2", "Support", [S1, S2, S3]), axis("S3", "Work", [W1, W2]), axis("S4", "All", ["S1", "S2"])];
const START: Preparation = { ...NO_PREPARATION, axes: [TRUST, SUPPORT, WORK, ALL] };
const work = (preparation: Preparation = START, choices: Partial<Choices> = {}, patch: Partial<SavedSession> = {}): SavedSession =>
  ({ source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: COLUMNS, choices: { ...NO_CHOICES, ...choices }, preparation, showResult: true, autoUpdate: true, ...patch }) as SavedSession;

type Asked = Partial<DataAnalysisRequest>;
const construct = (name: string, items: string[]) => ({ name, items, mode: "reflective" });
const STUDY: Record<string, Asked> = {
  years: { analysis: "descriptives", variables: [YEARS] },
  branches: { analysis: "descriptives", variables: [BRANCH] },
  itemsTrust: { analysis: "item_table", variables: ["S1"] },
  itemsWork: { analysis: "item_table", variables: ["S3"] },
  alphaTrust: { analysis: "reliability", variables: [T1, T2, T3] },
  alphaSupport: { analysis: "reliability", variables: [S1, S2, S3] },
  trustSupport: { analysis: "correlation", variables: ["S1", "S2"] },
  yearsWork: { analysis: "correlation", variables: [YEARS, "S3"] },
  effect: { analysis: "regression", outcome: "S3", variables: ["S1", "S2"] },
  byBranch: { analysis: "compare_groups", outcome: "S2", group: BRANCH },
  total: { analysis: "compare_groups", outcome: "S4", group: BRANCH },
  through: { analysis: "mediation", outcome: "S3", model: { focal: "S1", mediators: ["S2"], moderator: null, serial: false } },
  model: { analysis: "pls", structure: { constructs: [construct("Trust", [T1, T2, T3]), construct("Work", [W1, W2])], paths: [[0, 1]] } as unknown as DataAnalysisRequest["structure"] },
  theory: { analysis: "theories", outcome: "S3", variables: [BRANCH], theories: [{ name: "x", claims: [{ target: `${BRANCH}=1`, sign: 1, place: null }], tiedEqual: false }] },
  distance: { analysis: "correlation", variables: [DISTANCE, YEARS] },
};
const EMPTY = { outcome: null, group: null, variables: [], categories: [], missingCodes: [], theories: [], model: null, structure: null, map: null };
const result = (id: string, asked: Asked, made: SavedSession = work()): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: {}, made: { work: made, request: { ...EMPTY, ...asked }, followUp: null } }) as unknown as AnalysisItem;
const items = Object.entries(STUDY).map(([id, asked]) => result(id, asked));
const ALL_IDS = Object.keys(STUDY);
const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: ["trustSupport", "effect", "byBranch", "yearsWork"].map((id) => ({ id, text: id, kind: "research", results: [newLink(id)], comment: "" })) };
const ids = (now: SavedSession) => touchedBy(items, () => now).map((t) => t.step.id);

const axes = (...changed: Axis[]): Preparation => ({ ...START, axes: START.axes.map((a) => changed.find((c) => c.key === a.key) ?? a) });
const group: Mend = { type: "same", column: BRANCH, texts: ["north", "east"], to: "others", grouped: true };
// The check of the answers to an axis names only its items, but it speaks for the axis.
const ON_TRUST = ["itemsTrust", "alphaTrust", "trustSupport", "effect", "total", "through"];
const ON_BRANCH = ["branches", "byBranch", "total", "theory"];

describe("what a change of the data reaches in a study with 15 results", () => {
  const cases: [string, SavedSession, string[], number[]][] = [
    ["an item less in an axis", work(axes(axis("S1", "Trust", [T1, T2]))), ON_TRUST, [1, 2]],
    ["an item turned round", work(axes({ ...TRUST, reversed: [T3] })), ON_TRUST, [1, 2]],
    ["another rule for people who left items out", work(axes({ ...WORK, minAnswered: 1 })), ["itemsWork", "yearsWork", "effect", "through", "theory"], [2, 4]],
    ["another name of an axis, which changes no number", work(axes({ ...TRUST, name: "Trust in the team" })), [], []],
    ["another axis for the total", work(axes({ ...ALL, items: ["S1", "S3"] })), ["total"], []],
    ["a number that means no answer, in a question about the person", work({ ...START, missing: [{ column: YEARS, value: 99 }] }), ["years", "yearsWork", "distance"], [4]],
    ["a number that means no answer, in one item", work({ ...START, missing: [{ column: S2, value: 9 }] }), ["alphaSupport", "trustSupport", "effect", "byBranch", "total", "through"], [1, 2, 3]],
    ["the same said on the form", work(START, { noAnswer: { [`${YEARS}:99`]: true } }), ["years", "yearsWork", "distance"], [4]],
    ["answers put together in one group", work({ ...START, mends: [group] }), ON_BRANCH, [3]],
    ["another order of the answers", work({ ...START, orders: [{ column: BRANCH, answers: ["east", "north"] }] }), ON_BRANCH, [3]],
    ["a person left out", work({ ...START, excluded: [{ type: "rows", rows: [7] }] }), ALL_IDS, [1, 2, 3, 4]],
    ["people left out by an answer", work({ ...START, excluded: [{ type: "answer", column: BRANCH, text: "north" }] }), ALL_IDS, [1, 2, 3, 4]],
    ["a new axis that no result uses", work({ ...START, axes: [...START.axes, axis("S5", "Way", [DISTANCE, YEARS])] }), [], []],
    ["nothing", work(), [], []],
  ];
  it.each(cases)("%s", (_, now, reached, hypotheses) => {
    const touched = touchedBy(items, () => now);
    expect(touched.map((t) => t.step.id).sort()).toEqual([...reached].sort());
    expect(hypothesesOn(touched, chapter)).toEqual(hypotheses);
  });

  it("finds the results of an axis that is gone, which keep the axis that they had", () => {
    const now = work({ ...START, axes: START.axes.filter((a) => a.key !== "S1" && a.key !== "S4") });
    expect(ids(now).sort()).toEqual(ON_TRUST.filter((id) => id !== "alphaTrust").sort());
    expect(whatChanged(touchedBy(items, () => now))).toEqual([{ what: "axis_gone", name: "Trust" }, { what: "axis_gone", name: "All" }]);
  });

  it("goes by the names of the columns when they stand in other places", () => {
    const at = (key: string) => (key.startsWith("V") ? `V${COLUMNS.length + 1 - Number(key.slice(1))}` : key);
    const turned = { ...START, axes: START.axes.map((a) => ({ ...a, items: a.items.map(at) })) };
    expect(ids(work(turned, {}, { columns: [...COLUMNS].reverse(), sha256: "two" }))).toEqual([]);
  });

  it("leaves every other result alone when the arrows of a model are drawn in another way", () => {
    // A model belongs to its own result: the next one stands beside it, with its own arrows.
    const other = result("model2", { ...STUDY.model, structure: { ...STUDY.model.structure!, paths: [[1, 0]] } });
    expect(touchedBy([...items, other], () => work())).toEqual([]);
  });

  it("reaches the check of an axis for each of two people in one row", () => {
    const joined = { unit: YEARS, role: BRANCH, first: "deputy", second: "manager" };
    const together = (preparation: Preparation): SavedSession => work({ ...preparation, joined });
    const check = (id: string, axis: Axis, side: string) => result(id, { analysis: "reliability", variables: axis.items.map((k) => `${axis.reversed.includes(k) ? `R${k.slice(1)}` : k}${side}`) }, together(START));
    const both = [check("deputy", TRUST, "a"), check("manager", TRUST, "b"), check("mean", TRUST, ""), check("other", SUPPORT, "b")];
    const now = together(axes({ ...TRUST, items: [T1, T2], reversed: [T2] }));
    expect(touchedBy(both, () => now).map((t) => t.step.id)).toEqual(["deputy", "manager", "mean"]);
    expect(checkNow(both[1].made!, now)?.items).toEqual([`${T1}b`, `R${T2.slice(1)}b`]);
    expect(touchedBy(both, () => together(START))).toEqual([]);
  });

  it("reaches no result of other data", () => {
    const now = work(axes({ ...TRUST, reversed: [T3] }));
    expect(touchedBy(items, (made) => (made === items[7].made ? now : null))).toEqual([]);
  });

  it("says before a change what it would reach, without what is old already", () => {
    const now = work({ ...START, mends: [group] });
    const next = { ...axes({ ...TRUST, reversed: [T3] }), mends: [group] };
    expect(wouldTouch(items, () => now, next).map((t) => t.step.id).sort()).toEqual(ON_TRUST.filter((id) => !ON_BRANCH.includes(id)).sort());
    expect(wouldTouch(items, () => null, next)).toEqual([]);
    expect(wouldTouch(items, () => now, now.preparation!)).toEqual([]);
  });

  it("saves most of the calculations", () => {
    const counted = cases.map(([, now]) => ids(now).length);
    // Without this every one of these 14 changes would ask for all 15 results again.
    expect(counted.reduce((a, b) => a + b, 0)).toBe(68);
    expect(counted.length * items.length).toBe(210);
  });
});
