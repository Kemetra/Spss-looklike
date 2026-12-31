import { describe, expect, it } from "vitest";
import type { Axis } from "../types/dataAnalysis";
import type { OutputItem, TextItem } from "./outputs";
import { differencesOf, fingerprintOf, hasOldPlan, readPlan, readPlans, resultsOf, standingOf, testsNear, testsSeen, type PlanRecord } from "./planRecord";
import { AFTER, BEFORE, changed, COLUMNS, GROUPS, LATER, LINE, locked, once, ran, request, work } from "./testData/plans";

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
    // What a newer version keeps beside a plan stays there.
    expect(readPlans([{ ...plan, signed: { by: "x" } }])).toEqual([{ ...plan, signed: { by: "x" } }]);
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

  it("is as planned when the same test is asked the other way round, and only then", async () => {
    const swapped = async (analysis: "association" | "factorial" | "compare_groups", planned: object, done: object) => says(ran(request(analysis, done), AFTER), await locked([request(analysis, planned)]));
    expect(await swapped("association", { outcome: "V2", group: "V5" }, { outcome: "V5", group: "V2" })).toEqual(["planned"]);
    expect(await swapped("factorial", { outcome: "V4", group: "V2", second: "V5" }, { outcome: "V4", group: "V5", second: "V2" })).toEqual(["planned"]);
    // Which column is the result matters everywhere else.
    expect(await swapped("factorial", { outcome: "V4", group: "V2", second: "V5" }, { outcome: "V5", group: "V2", second: "V4" })).not.toEqual(["planned"]);
    expect(await swapped("compare_groups", { outcome: "V4", group: "V2" }, { outcome: "V2", group: "V4" })).not.toEqual(["planned"]);
  });

  it("holds the two people of a pair apart, whichever factor stands first", async () => {
    const asked = (variables: string[]) => request("pair_links", { outcome: "V1", variables, further: { split: false, times: [], others: ["V2"], count: null } });
    const from = work({ columns: ["ya", "yb", "xa", "xb", "za", "zb"] });
    const plan = readPlan(await locked([asked(["V3", "V4", "V5", "V6"])], {}, from))!;
    expect(differencesOf(plan, plan.analyses[0], ran(asked(["V5", "V6", "V3", "V4"]), AFTER, from))).toEqual([]);
    // The answers of the other person in the place of one's own ask something else, with the same columns.
    expect(differencesOf(plan, plan.analyses[0], ran(asked(["V4", "V3", "V6", "V5"]), AFTER, from))).toEqual([{ what: "model" }]);
  });

  it("knows a model whatever the order in which it was drawn, and tells another range of its answers", async () => {
    const [a, b, c] = [{ name: "A", items: ["V1", "V2"], range: [1, 5] }, { name: "B", items: ["V3", "V4"], range: [1, 5] }, { name: "C", items: ["V5"] }];
    const pls = (structure: object) => request("pls", { structure: { moderations: [], errors: [], ...structure } as never });
    const plan = await locked([pls({ constructs: [a, b, c], paths: [[0, 2], [1, 2]] })]);
    const said = (structure: object) => says(ran(pls(structure), AFTER), plan);
    expect(said({ constructs: [a, b, c], paths: [[1, 2], [0, 2]] })).toEqual(["planned"]);
    expect(said({ constructs: [c, b, a], paths: [[2, 0], [1, 0]] })).toEqual(["planned"]);
    expect(said({ constructs: [a, b, c], paths: [[0, 1], [1, 2]] })).toEqual(["changed", "model"]);
    expect(said({ constructs: [a, b, c], paths: [[2, 0], [1, 2]] })).toEqual(["changed", "model"]);
    expect(said({ constructs: [{ ...a, range: [0, 10] }, b, c], paths: [[0, 2], [1, 2]] })).toEqual(["changed", "model"]);
    // Two axes whose unexplained parts go together, in whichever order they were ticked. A plan from before has none.
    const sem = (rests?: [number, number][], constructs = [a, b, c]) => request("sem", { structure: { constructs, paths: [[0, 1], [0, 2]], errors: [], ...(rests && { rests }) } as never });
    const linked = await locked([sem([[1, 2]])]);
    expect(says(ran(sem([[2, 1]]), AFTER), linked)).toEqual(["planned"]);
    expect(says(ran(sem(), AFTER), linked)).toEqual(["changed", "model"]);
    expect(says(ran(sem([]), AFTER), await locked([sem()]))).toEqual(["planned"]);
    const model = (moderates: string[]) => request("moderation", { outcome: "V4", model: { focal: "V1", mediators: ["V3"], moderator: "V5", serial: false, moderates } as never });
    const moderated = await locked([model(["first", "last"])]);
    expect(says(ran(model(["last", "first"]), AFTER), moderated)).toEqual(["planned"]);
    expect(says(ran(model(["first"]), AFTER), moderated)).toEqual(["changed", "model"]);
  });

  it("is as planned when a model has the questions of the plan, whatever happened to an axis that it calls something else", async () => {
    const trust = (items: string[]) => ({ ...work().preparation!, axes: [{ key: "S1", name: "Trust", items, reversed: [], min: 1, max: 5, minAnswered: 1 }] });
    const model = (items: string[]) => request("sem", { structure: { constructs: [{ name: "Belief", items }], paths: [] } as never });
    const plan = await locked([model(["V1", "V3", "V4"])], { preparation: trust(["V1", "V3", "V4"]) });
    const after = work({ preparation: trust(["V1", "V3"]) });
    expect(says(ran(model(["V1", "V3", "V4"]), AFTER, after), plan)).toEqual(["planned"]);
    expect(says(ran(model(["V1", "V3"]), AFTER, after), plan)?.[0]).toBe("changed");
  });

  it("names every setting that was changed after the plan", async () => {
    const plan = await locked([{ ...LINE, details: { samples: 10000 } }]);
    expect(says(ran({ ...LINE, robust: true, details: { level: 99 } }, AFTER), plan)).toEqual(["changed", "robust: false -> true", "details.samples: 10000 -> undefined", "details.level: undefined -> 99"]);
    const places = request("nested", { outcome: "V4", group: "V2", variables: ["V1"] });
    expect(says(ran({ ...places, robust: true }, AFTER), await locked([places]))).toEqual(["changed", "byPlace: false -> true"]);
    expect(says(ran({ ...GROUPS, ranks: true }, AFTER), await locked([GROUPS]))).toEqual(["changed", "ranks: false -> true"]);
    // What only looks different is no other decision.
    const factors = request("find_factors", { variables: ["V1", "V3", "V4"], factoring: { count: null, extraction: "axis", rotation: "promax" } });
    expect(says(ran({ ...factors, factoring: { ...factors.factoring!, hideBelow: 30 } }, AFTER), await locked([factors]))).toEqual(["planned"]);
  });

  it("says nothing about samples where the answers were taken as an order, which draws none", async () => {
    const structure = { constructs: [{ name: "A", items: ["V1", "V3"] }, { name: "B", items: ["V4", "V5"] }], paths: [] };
    const model = (details: Record<string, unknown>) => request("sem", { structure: structure as never, details: details as never });
    const plan = await locked([model({ samples: 10000, seed: 7, corrected: true })]);
    expect(says(ran(model({ ordered: true }), AFTER), plan)).toEqual(["changed", "details.ordered: undefined -> true"]);
    expect(says(ran(model({ seed: 7, corrected: true }), AFTER), plan)).toEqual(["changed", "details.samples: 10000 -> undefined"]);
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

  it("names the columns that were taken out of a table of correlations, because the correction of p goes by the number of pairs", async () => {
    const all = request("correlation", { variables: ["V1", "V3", "V4"] });
    expect(says(ran({ ...all, variables: ["V3", "V1"] }, AFTER), await locked([all]))).toEqual(["changed", "+ -score"]);
    expect(says(ran({ ...all, variables: ["V4", "V3", "V1"] }, AFTER), await locked([all]))).toEqual(["planned"]);
  });

  it("is not the change of a plan that only describes the same columns", async () => {
    const [means, related] = [request("descriptives", { variables: ["V3", "V4"] }), request("correlation", { variables: ["V3", "V4"] })];
    expect(says(ran(related, AFTER), await locked([means, GROUPS]))).toEqual(["exploratory"]);
    // The other way round, the means stand under no planned test.
    const plan = await locked([related]);
    expect(resultsOf(plan, [ran(means, AFTER)], () => null)).toEqual([[]]);
  });

  it("does not hold a choice against the plan that this kind of analysis never uses", async () => {
    // The form remembers Spearman from the correlation before.
    expect(says(ran({ ...GROUPS, method: "spearman" }, AFTER), await locked([GROUPS]))).toEqual(["planned"]);
    const routes = (mediators: string[], serial: boolean) => request("mediation", { outcome: "V4", model: { focal: "V1", mediators, moderator: null, serial } });
    expect(says(ran(routes(["V5", "V3"], false), AFTER), await locked([routes(["V3", "V5"], false)]))).toEqual(["planned"]);
    // One after the other, their order is the question.
    expect(says(ran(routes(["V5", "V3"], true), AFTER), await locked([routes(["V3", "V5"], true)]))).toEqual(["changed", "model"]);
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

  it("is as planned when only the plan came before the answer to how the answers were collected", async () => {
    const collected = (rows?: "apart" | "pairs" | "places") => work({}, rows && { design: { rows, unit: rows === "apart" ? null : "V5" } });
    const before = await locked([GROUPS]);
    for (const rows of ["apart", "pairs", "places"] as const) expect(says(ran(GROUPS, AFTER, collected(rows)), before), rows).toEqual(["planned"]);
    // Another answer than the one in the plan is a change of the plan.
    const pairs = await locked([GROUPS], {}, collected("pairs"));
    expect(says(ran(GROUPS, AFTER, collected("pairs")), pairs)).toEqual(["planned"]);
    for (const rows of ["apart", "places", undefined] as const) expect(says(ran(GROUPS, AFTER, collected(rows)), pairs), rows).toEqual(["changed", "design "]);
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
    const again = ran(GROUPS, LATER, work(), { earlier: [{ result, made, aiDraft: null, replacedAt: LATER }] });
    // Its numbers are those of the plan now, and it was there before.
    expect(says(again, plan)).toEqual(["late"]);
    expect(resultsOf(plan, [again], () => null)[0]).toMatchObject([{ state: "late" }]);
    expect(says(ran(GROUPS, BEFORE), plan)).toEqual(["before"]);
    expect(says({ ...again, result: { ...again.result, ranAt: BEFORE } }, plan)).toEqual(["before"]);
  });

  it("knows the results that an approved change calculated again", async () => {
    const plan = await locked([GROUPS]);
    const fewer = work({}, { excluded: [{ type: "answer", column: "V5", text: "x" }] });
    const change = await changed([GROUPS], "2026-12-27T11:00:00.000Z", fewer);
    const again = once(ran(GROUPS, AFTER), ran(GROUPS, LATER, fewer));
    const standing = (item: OutputItem) => standingOf(item, [plan, change], false);
    expect(standing(again)).toMatchObject({ state: "changed", plan: { id: plan.id }, approved: { id: change.id }, differences: [{ what: "prepared" }] });
    // It is named under both plans, and held only against the first.
    expect(resultsOf(plan, [again], standing)[0]).toMatchObject([{ state: "changed", differences: [{ what: "prepared" }] }]);
    expect(resultsOf(change, [again], standing)[0]).toMatchObject([{ state: null, differences: [] }]);
    // In a thesis without a plan, the change says all there is to say.
    expect(standingOf(again, [change], false)).toBeNull();
  });

  it("stays what it was when a change of the data calculates it again: nobody chose the test there", async () => {
    const plan = await locked([LINE]);
    const fewer = work({}, { excluded: [{ type: "answer", column: "V5", text: "x" }] });
    const weighted = request("weighted", { variables: ["V3"], group: "V2" });
    const at = "2026-12-27T11:00:00.000Z";
    const change = await changed([GROUPS, weighted], at, fewer);
    const of = (item: OutputItem, ...plans: PlanRecord[]) => standingOf(item, plans, false);
    expect(of(once(ran(GROUPS, AFTER), ran(GROUPS, LATER, fewer)), plan, change)).toMatchObject({ state: "exploratory", differences: [], approved: { id: change.id }, study: { id: plan.id } });
    expect(of(once(ran(GROUPS, BEFORE), ran(GROUPS, LATER, fewer)), plan, change)).toMatchObject({ state: "before", approved: { id: change.id } });
    expect(of(once(ran(weighted, AFTER), ran(weighted, LATER, fewer)), plan, change)).toMatchObject({ state: "outside", approved: { id: change.id } });
    // A test that the change itself added was chosen in it.
    const added = await changed([], at, fewer, { analyses: [{ hypotheses: [], request: GROUPS }] });
    expect(of(ran(GROUPS, LATER, fewer), plan, added)).toMatchObject({ state: "late", plan: { id: added.id } });
    expect(of(once(ran(GROUPS, AFTER), ran(GROUPS, LATER, fewer)), plan, added)?.state).toBe("exploratory");
  });

  it("goes by the plan of the hypotheses before one question to the assistant", async () => {
    const question = await locked([GROUPS], { at: "2026-12-27T08:00:00.000Z", from: "request", hypotheses: [] });
    const map = await locked([{ ...GROUPS, ranks: true }, LINE], { seen: 1 });
    expect(standingOf(ran({ ...GROUPS, ranks: true }, AFTER), [question, map], false)).toMatchObject({ state: "late", plan: { id: map.id }, differences: [] });
    // What the question asked for is no plan of the thesis, so the app, the pack and the chapter all say this.
    const [early, late] = [ran(GROUPS, BEFORE), ran(GROUPS, AFTER)];
    const standing = (item: OutputItem) => standingOf(item, [question, map], false);
    expect(standing(early)).toMatchObject({ state: "before", study: { id: map.id } });
    expect(standing(late)).toMatchObject({ state: "changed", plan: { id: map.id }, differences: [{ setting: "ranks" }] });
    expect(standing(ran(request("correlation", { variables: ["V1", "V5"] }), AFTER))?.state).toBe("exploratory");
    // It still stands under its question, without a word that says something else there.
    expect(resultsOf(question, [early, late], standing)[0]).toMatchObject([{ item: early, state: null }, { item: late, state: null }]);
    // Where there is only the question, it is all there is to compare with.
    expect(standingOf(early, [question], false)).toMatchObject({ state: "planned", plan: { id: question.id } });
    expect(resultsOf(question, [early], (item) => standingOf(item, [question], false))[0]).toMatchObject([{ state: "planned" }]);
    // The map has it, and came after it.
    expect(standingOf(ran(LINE, BEFORE), [question, map], false)).toMatchObject({ state: "before", study: { id: map.id } });
  });

  it("is named under the plan that has it, and not as a change of every other one", async () => {
    const [first, second] = [await locked([GROUPS]), await locked([GROUPS], { at: "2026-12-27T11:00:00.000Z", seen: 1 }, work({ sha256: "two", contents: "more answers", rows: 90 }))];
    const item = ran(GROUPS, LATER);
    const standing = (i: OutputItem) => standingOf(i, [first, second], false);
    expect([first, second].map((p) => resultsOf(p, [item], standing)[0].map((r) => r.state))).toEqual([["planned"], []]);
  });

  it("counts the tests of these data, and not what only describes them", () => {
    const other = work({ source: { type: "file", path: "/secret/g.csv" }, fileName: "g.csv", sha256: "two", contents: "other" });
    const items = [ran(GROUPS, BEFORE), ran(request("descriptives", { variables: ["V1"] }), BEFORE), ran(request("reliability", { variables: ["V1"] }), BEFORE), ran(GROUPS, BEFORE, other), ran(LINE, BEFORE, work({ sha256: "three", contents: "older answers" }))];
    expect(testsSeen(items, work())).toBe(2);
  });

  it("knows the older file behind a newer one with another name, and tells apart what only has the same questions", () => {
    const [clean, unlike] = [work({ source: { type: "file", path: "/secret/clean.csv" }, fileName: "clean.csv", sha256: "two", contents: "fewer rows" }), work({ source: { type: "file", path: "/secret/x.csv" }, fileName: "x.csv", sha256: "x", contents: "x", columns: ["a", "b", "c"] })];
    const tests = [ran(GROUPS, BEFORE), ran(LINE, BEFORE), ran(LINE, BEFORE, unlike)];
    expect([testsSeen(tests, clean), testsNear(tests, clean)]).toEqual([0, 2]);
    // "Yes, a newer version": the work behind the results now stands on the new file.
    const moved = tests.map((i) => ({ ...i, made: { ...i.made!, work: i.made!.work.fileName === "f.csv" ? { ...i.made!.work, source: clean.source } : i.made!.work } }));
    expect([testsSeen(moved, clean), testsNear(moved, clean)]).toEqual([2, 0]);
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

  it("is anything that a plan could not be missing: beside a change, or a plan that only describes", async () => {
    const about = request("descriptives", { variables: ["V1"] });
    for (const plan of [await locked([about]), await locked([about], { from: "change" }), await locked([LINE], { from: "change", seen: 1 })])
      for (const at of [BEFORE, LATER]) expect(standingOf(ran(GROUPS, at), [plan], false)).toBeNull();
    // Neither is what the change itself asked for, or a test that is close to it.
    for (const item of [ran(LINE, LATER), ran({ ...LINE, robust: true }, LATER)]) expect(says(item, await locked([LINE], { from: "change", seen: 1 }))).toBeNull();
  });

  it("is not called exploratory for a kind of analysis that no plan of the app can hold", async () => {
    expect(says(ran(request("weighted", { group: "V2", variables: ["V3"] }), AFTER), await locked([GROUPS]))).toEqual(["outside"]);
  });

  it("goes by what a plan could hold when it was locked, not by what a plan can hold today", async () => {
    const manova = ran(request("manova", { group: "V2", variables: ["V3", "V4"] }), AFTER);
    const today = await locked([GROUPS]);
    expect(readPlan(today)!.holds).toEqual(expect.arrayContaining(["compare_groups", "manova", "mixed_design", "nested"]));
    expect(says(manova, today)).toEqual(["exploratory"]);
    // A plan of a version before that has no such list.
    const first = { ...readPlan(today)! };
    delete first.holds;
    const text = JSON.stringify(first);
    const older: PlanRecord = { id: "older", text, fingerprint: await fingerprintOf(text), note: null };
    expect(says(manova, older)).toEqual(["outside"]);
    expect(says(ran(LINE, AFTER), older)).toEqual(["exploratory"]);
    // The one of the two that could hold it decides.
    expect(says(manova, older, today)).toEqual(["exploratory"]);
  });

  it("rests on no plan that was changed outside the app, and on every one that was not", async () => {
    const item = ran(GROUPS, AFTER);
    const [first, second] = [await locked([GROUPS]), await locked([LINE], { at: "2026-12-27T10:00:00.500Z" })];
    const forged = (from: string, to: string) => {
      const text = first.text.replace(from, to);
      expect(text).not.toBe(first.text);
      return { ...first, text };
    };
    const broken = new Set([first.id]);
    expect(standingOf(item, [first, second], false)).toMatchObject({ state: "planned", plan: { id: first.id } });
    // The analysis was taken out of it, its time was moved, or it cannot be read any more. The other plan has never had it.
    for (const plan of [forged('"compare_groups"', '"correlation"'), forged("2026-12-27T10:00", "2026-12-28T10:00"), { ...first, text: "{" }]) {
      expect(standingOf(item, [plan, second], false, broken), plan.text).toMatchObject({ state: "broken", differences: [] });
      expect(standingOf(item, [plan], false, broken), plan.text).toMatchObject({ state: "broken", differences: [] });
      expect(standingOf(item, [plan], true, broken), plan.text).toMatchObject({ state: "broken" });
      // A plan of a newer version cannot be read either, and nobody changed it.
      expect(standingOf(item, [plan, second], false)?.state).not.toBe("broken");
    }
    // What tests nothing is held against no plan.
    expect(standingOf(ran(request("descriptives", { variables: ["V1"] }), AFTER), [first], false, broken)).toBeNull();
    // A plan that is as it was locked, and has the analysis, keeps its word.
    const twin = await locked([GROUPS], { at: "2026-12-27T10:00:00.500Z" });
    expect(standingOf(item, [first, twin], false, broken)).toMatchObject({ state: "planned", plan: { id: twin.id } });
    // That the result differs from this one is only half of the truth: the other may have been nearer until somebody changed it.
    const ranks = ran({ ...GROUPS, ranks: true }, AFTER);
    for (const text of [first.text, "{"]) expect(standingOf(ranks, [{ ...first, text }, twin], false, broken)?.state).toBe("broken");
    // One question to the assistant does not take the place of the plan of the hypotheses, whatever is left of that.
    const question = await locked([GROUPS], { at: "2026-12-27T08:00:00.000Z", from: "request", hypotheses: [] });
    expect(standingOf(item, [question, second], false)?.state).toBe("exploratory");
    const emptied = ["hypotheses", "analyses"].map((part) => JSON.stringify({ ...readPlan(second)!, [part]: [] }));
    for (const text of [second.text, "{", ...emptied, second.text.replace('"from":"map"', '"from":"change"')]) {
      expect(standingOf(item, [question, { ...second, text }], false, new Set([second.id]))?.state, text).toBe("broken");
      expect(standingOf(item, [{ ...second, text }], false, new Set([second.id]))?.state, text).toBe("broken");
    }
  });

  it("calls nothing planned under a question when the plan of the hypotheses was changed", async () => {
    const question = await locked([GROUPS], { at: "2026-12-27T08:00:00.000Z", from: "request", hypotheses: [] });
    const [study, item] = [await locked([LINE]), ran(GROUPS, AFTER)];
    const under = (plans: PlanRecord[], broken: string[]) => resultsOf(question, [item], (i) => standingOf(i, plans, false, new Set(broken)))[0];
    expect(under([question, study], [])).toMatchObject([{ state: null }]);
    expect(under([question], [])).toMatchObject([{ state: "planned" }]);
    for (const text of ["{", study.text, JSON.stringify({ ...readPlan(study)!, hypotheses: [] }), study.text.replace('"from":"map"', '"from":"change"')])
      expect(under([question, { ...study, text }], [study.id]), text).toEqual([{ item, state: null, differences: [] }]);
  });

  it("keeps a result under the plan that is as it was locked when another one was changed", async () => {
    const [kept, changedOne] = [await locked([GROUPS, LINE]), await locked([request("correlation", { variables: ["V3", "V4"] })], { at: "2026-12-27T10:00:00.500Z" })];
    const item = ran({ ...GROUPS, robust: true }, AFTER);
    const plans = [kept, { ...changedOne, text: `${changedOne.text} ` }];
    const standing = (i: OutputItem) => standingOf(i, plans, false, new Set([changedOne.id]));
    expect(standing(item)).toMatchObject({ state: "broken", plan: { id: kept.id }, place: 0, differences: [] });
    // Otherwise the page would say that a planned analysis was never done.
    expect(resultsOf(kept, [item], standing)).toEqual([[{ item, state: null, differences: [] }], []]);
    expect(resultsOf(kept, [item], (i) => standingOf(i, plans, false))[0]).toMatchObject([{ state: "changed" }]);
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
