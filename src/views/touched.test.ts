import { describe, expect, it } from "vitest";
import type { Axis, DataAnalysisRequest, Mend, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Choices, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { axesToday, requestToday, unsureAxes } from "./decisions";
import type { AnalysisItem } from "./outputs";
import { hypothesesOn, touchedBy, unsureOf, whatChanged, wouldBeUnsure, wouldTouch } from "./touched";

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
// The check of the answers to an axis, and a model with it, name only its items, but they speak for the axis.
const BY_ITEMS = ["alphaTrust", "model"];
const ON_TRUST = ["itemsTrust", "trustSupport", "effect", "total", "through", ...BY_ITEMS];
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
    expect(ids(now).sort()).toEqual(ON_TRUST.filter((id) => !BY_ITEMS.includes(id)).sort());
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
    expect(axesToday(both[1].made!, now).map((a) => a.items)).toEqual([[`${T1}b`, `R${T2.slice(1)}b`]]);
    expect(touchedBy(both, () => together(START))).toEqual([]);
    // A model names the axis of one person as the column is named: with the role behind it. Another role is another name for the same questions.
    const on = (axis: Axis, side: string) => axis.items.map((k) => k + side);
    const models = [construct("Trust (manager)", on(TRUST, "b")), construct("Trust (deputy)", on(TRUST, "b")), construct("Trust", on(TRUST, ""))].map((c, i) => result(`m${i}`, { analysis: "pls", structure: { constructs: [c, construct("Support (deputy)", on(SUPPORT, "a"))], paths: [[0, 1]] } as unknown as DataAnalysisRequest["structure"] }, together(START)));
    expect(touchedBy(models, () => now).map((t) => t.step.id)).toEqual(["m0", "m1", "m2"]);
    expect(touchedBy(models, () => now)[1].changed).toEqual([{ what: "axis", name: "Trust", as: "Trust (deputy)" }]);
    const { request } = models[0].made!;
    expect(requestToday(request, axesToday(models[0].made!, now)).structure!.constructs.map((c) => [c.name, c.items])).toEqual([["Trust (manager)", [`${T1}b`, `R${T2.slice(1)}b`]], ["Support (deputy)", on(SUPPORT, "a")]]);
    const pair = result("pair", { analysis: "pls", structure: { constructs: [construct("Trust (deputy)", on(TRUST, "a")), construct("Trust (manager)", on(TRUST, "b"))], paths: [[0, 1]] } as unknown as DataAnalysisRequest["structure"] }, together(START));
    expect(touchedBy([pair], () => now)[0].changed).toEqual([{ what: "axis", name: "Trust" }]);
    expect(axesToday(pair.made!, now).map((a) => a.items)).toEqual(["a", "b"].map((side) => [T1 + side, `R${T2.slice(1)}${side}`]));
  });

  it("does not call a model old that has other items than the axis, or no place for the item", () => {
    const less = work(axes(axis("S1", "Trust", [T1, T2])));
    const reached = (now: SavedSession, ...constructs: ReturnType<typeof construct>[]) => touchedBy([result("own", { analysis: "sem", structure: { constructs, paths: [] } as unknown as DataAnalysisRequest["structure"] })], () => now).length;
    expect(reached(less, construct("Trust", [T3, T1, T2]))).toBe(1);
    expect(reached(less, construct("Trust", [T1, T3]))).toBe(0);
    const more = work(axes(axis("S1", "Trust", [T1, T2, T3, S1])));
    expect([reached(more, construct("Trust", [T1, T2, T3])), reached(more, construct("Trust", [T1, T2, T3]), construct("Help", [S1, S2]))]).toEqual([1, 0]);
  });

  it("follows the axes that an axis of a model is made of, each by its own items", () => {
    const whole = { ...construct("Trust and support", []), parts: [0, 1] };
    const model = (first = "Trust") => result("whole", { analysis: "sem", structure: { constructs: [construct(first, [T1, T2, T3]), construct("Support", [S1, S2, S3]), whole, construct("Way", [DISTANCE])], paths: [[2, 3]] } as unknown as DataAnalysisRequest["structure"] });
    const less = work(axes(axis("S1", "Trust", [T1, T2])));
    const { request } = model().made!;
    const today = axesToday({ request, work: work() }, less);
    expect(today.map((a) => [a.at, a.items])).toEqual([[0, [T1, T2]]]);
    expect(requestToday(request, today).structure!.constructs.map((c) => [c.name, c.items, c.parts])).toEqual([["Trust", [T1, T2], undefined], ["Support", [S1, S2, S3], undefined], ["Trust and support", [], [0, 1]], ["Way", [DISTANCE], undefined]]);
    expect([touchedBy([model()], () => less).length, touchedBy([model("Belief")], () => less).length]).toEqual([1, 1]);
  });

  it("gives a model the answers that its axis allows today, unless the model had others", () => {
    const wide = { ...TRUST, max: 7 };
    const then = work(axes(wide));
    const model = (range: [number, number] | null, axisThen: Axis) => result("ranged", { analysis: "pls", structure: { constructs: [{ ...construct("Trust", axisThen.items.map((k) => (axisThen.reversed.includes(k) ? `R${k.slice(1)}` : k))), range }, construct("Work", [W1, W2])], paths: [[0, 1]] } as unknown as DataAnalysisRequest["structure"] }, work(axes(axisThen)));
    const ranges = (item: AnalysisItem, now: SavedSession) => requestToday(item.made!.request, axesToday(item.made!, now)).structure!.constructs[0].range;
    const now = work(axes({ ...TRUST, max: 5 }));
    expect(touchedBy([model([wide.min, 7], wide), model(null, wide), model([0, 10], wide)], () => now)).toHaveLength(1);
    expect(ranges(model([wide.min, 7], wide), now)).toEqual([TRUST.min, 5]);
    expect(touchedBy([model([wide.min, 7], wide)], () => then)).toEqual([]);
    // Another axis that took an item of this one cannot come into the model, and the new answers still count.
    const shared = work(axes({ ...TRUST, max: 5 }, { ...WORK, items: [W1, W2, T1] }));
    expect(axesToday(model([wide.min, 7], wide).made!, shared).map((a) => [a.axis.name, a.range])).toEqual([["Trust", [TRUST.min, 5]]]);
    const turned = { ...wide, reversed: [T3] };
    const turnedNow = work(axes({ ...TRUST, reversed: [T3], max: 5 }));
    expect([ranges(model([wide.min, 7], turned), turnedNow), ranges(model([0, 10], turned), turnedNow)]).toEqual([[TRUST.min, 5], [0, 10]]);
  });

  describe("a model whose axis has another name or other questions", () => {
    const model = (constructs: ReturnType<typeof construct>[], then = START, id = "own") => result(id, { analysis: "sem", structure: { constructs, paths: [] } as unknown as DataAnalysisRequest["structure"] }, work(then));
    const less = work(axes(axis("S1", "Trust", [T1, T2])));
    const of = (item: AnalysisItem, now: SavedSession) => [touchedBy([item], () => now).flatMap((t) => t.changed), unsureAxes(item.made!, now)];
    const support = construct("Help", [S1, S2, S3]);
    const trust = [{ what: "axis", name: "Trust", as: "Belief" }];

    it("is reached under the name that the person gave it, and asks for the questions of today", () => {
      const renamed = model([construct("Belief", [T3, T1, T2]), support]);
      expect(of(renamed, less)).toEqual([trust, []]);
      const { constructs } = requestToday(renamed.made!.request, axesToday(renamed.made!, less)).structure!;
      expect(constructs.map((c) => [c.name, c.items])).toEqual([["Belief", [T1, T2]], ["Help", [S1, S2, S3]]]);
      expect(of(renamed, work(axes({ ...TRUST, reversed: [T3] })))).toEqual([trust, []]);
    });

    it("stays unmarked when nothing of it changed", () => {
      for (const constructs of [[construct("Belief", [T1, T2, T3]), support], [construct("Belief", [T1, T3])], [construct("Way", [DISTANCE, YEARS])]]) {
        for (const now of [work(), work(axes({ ...WORK, items: [W1] })), work(axes({ ...TRUST, name: "Trust in the team" })), work(axes({ ...TRUST, minAnswered: 1 }))]) expect(of(model(constructs), now)).toEqual([[], []]);
      }
      // The change is about another axis than the one that this model holds.
      expect(of(model([support, construct("Way", [DISTANCE])]), less)).toEqual([[], []]);
    });

    it("is named as not known when the person put it together otherwise, and is not called old", () => {
      const own = [{ name: "Trust", as: "Belief" }];
      const fewer = work(axes(axis("S1", "Trust", [T2, T3])));
      expect(of(model([construct("Belief", [T1, T3]), support]), fewer)).toEqual([[], own]);
      expect(of(model([construct("Trust", [T1, T3])]), fewer)).toEqual([[], [{ name: "Trust", as: "Trust" }]]);
      expect(of(model([construct("Belief", [T1, S1, S2])]), fewer)).toEqual([[], own]);
      // The person chose these questions before, and the axis has them now.
      expect(of(model([construct("Belief", [T1, T2])]), less)).toEqual([[], []]);
      // The check of a part of the axis.
      const check = result("part", { analysis: "reliability", variables: [T1, T3] });
      expect(unsureAxes(check.made!, fewer)).toEqual([{ name: "Trust", as: null }]);
      expect(unsureAxes(result("items", { analysis: "descriptives", variables: [T1, T3] }).made!, fewer)).toEqual([]);
    });

    it("is named as not known when its axis is gone, unless another axis has the same questions", () => {
      const without = work({ ...START, axes: [SUPPORT, WORK] });
      expect(of(model([construct("Belief", [T1, T2, T3])]), without)).toEqual([[], [{ name: "Trust", as: "Belief" }]]);
      expect(of(model([construct("Trust", [T1, T2, T3])]), without)).toEqual([[], [{ name: "Trust", as: "Trust" }]]);
      const anew = work({ ...START, axes: [SUPPORT, WORK, axis("S7", "Faith", [T1, T2, T3])] });
      expect(of(model([construct("Belief", [T1, T2, T3])]), anew)).toEqual([[], []]);
    });

    it("is named as not known when the new question stands in another axis of the model already", () => {
      const more = work(axes(axis("S1", "Trust", [T1, T2, T3, S1])));
      expect(of(model([construct("Trust", [T1, T2, T3]), construct("Help", [S1, S2])]), more)).toEqual([[], [{ name: "Trust", as: "Trust" }]]);
      // The axis with the name of today follows, and the renamed one that would take its question does not.
      const both = work(axes(axis("S1", "Trust", [T1, T2, T3, S1]), axis("S2", "Support", [S1, S2])));
      expect(of(model([construct("Belief", [T1, T2, T3]), construct("Support", [S1, S2, S3])]), both)).toEqual([[{ what: "axis", name: "Support" }], [{ name: "Trust", as: "Belief" }]]);
    });

    it("does not guess between two axes with the same questions", () => {
      const twice = { ...START, axes: [TRUST, axis("S5", "Copy", [T1, T2, T3])] };
      const now = work({ ...twice, axes: [axis("S1", "Trust", [T1, T2]), axis("S5", "Copy", [T2, T3])] });
      expect(of(model([construct("Belief", [T1, T2, T3])], twice), now)).toEqual([[], [{ name: "Trust", as: "Belief" }, { name: "Copy", as: "Belief" }]]);
      expect(of(model([construct("Copy", [T1, T2, T3])], twice), now)).toEqual([[{ what: "axis", name: "Copy" }], []]);
    });

    it("counts other answers of the axis only where the model took them from it", () => {
      const now = work(axes({ ...TRUST, max: 7 }));
      const ranged = (range: [number, number] | null, items = [T1, T2, T3]) => model([{ ...construct("Belief", items), range } as ReturnType<typeof construct>]);
      expect([ranged([1, 5]), ranged([0, 10]), ranged(null)].map((m) => of(m, now))).toEqual([[trust, []], [[], []], [[], []]]);
      expect(of(ranged([1, 5], [T1, T3]), now)).toEqual([[], [{ name: "Trust", as: "Belief" }]]);
    });

    it("is told before the change and after it, and only once", () => {
      const [renamed, own, control] = [model([construct("Belief", [T1, T2, T3])], START, "renamed"), model([construct("Belief", [T1, S1])], START, "own"), model([support], START, "control")];
      const all = [renamed, own, control];
      const next = axes(axis("S1", "Trust", [T1, T2]));
      expect(wouldTouch(all, () => work(), next).map((t) => t.step.id)).toEqual(["renamed"]);
      expect(wouldBeUnsure(all, () => work(), next).map((u) => u.step.id)).toEqual(["own"]);
      expect(unsureOf(all, () => work(next)).map((u) => u.step.id)).toEqual(["own"]);
      expect(wouldBeUnsure(all, () => work(next), next)).toEqual([]);
      // Calculated again with its own questions, it stands on the axes of today.
      expect(unsureOf([model([construct("Belief", [T1, S1])], next)], () => work(next))).toEqual([]);
      expect(whatChanged(touchedBy(all, () => work(next)))).toEqual([{ what: "axis", name: "Trust" }]);
    });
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
    expect(counted.reduce((a, b) => a + b, 0)).toBe(70);
    expect(counted.length * items.length).toBe(210);
  });
});
