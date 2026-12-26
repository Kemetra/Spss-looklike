import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, type Choices } from "./analysisChoices";
import { NEW_CHAPTER, newLink, readChapter, withDescription, type Chapter, type ChapterChange } from "./chapter";
import { describingFor, describingLeft, sampleColumns, yoursIn } from "./chapterNeeds";
import type { AnalysisItem, OutputItem } from "./outputs";
import type { MethodId } from "./plannedMethods";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 30, strayText: [], strayCells: 0, categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...over,
});
const answers = (...texts: string[]) => texts.map((text, i) => ({ value: i + 1, text, count: 10 }));
const words = (key: string, name: string, ...texts: string[]) => column(key, name, { kind: "text", categorical: true, distinct: texts.length, answers: answers(...texts) });
const AGREE = ["Disagree", "Neutral", "Agree"];
const score = (key: string, name: string, items: string[], total = false) => column(key, name, { distinct: 40, origin: { type: "score", items, min: 1, max: 5, minAnswered: 0.8, total, partial: 0, unscored: 0 } });
const data: DatasetSummary = {
  token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    words("V1", "Gender", "f", "m"),
    words("V2", "Degree", "Bachelor", "Master", "Doctorate"),
    column("V3", "Age"),
    column("V4", "City number", { categorical: true, distinct: 4 }),
    column("V5", "School type", { categorical: true, labelled: true, distinct: 2, answers: answers("State", "Private") }),
    words("V6", "Item 1", ...AGREE), words("V7", "Item 2", ...AGREE), words("V8", "Item 3", ...AGREE), words("V9", "Item 4", ...AGREE), words("V10", "Item 5", ...AGREE),
    score("S1", "Climate", ["V6", "V7"]), score("S2", "Trust", ["V8", "V9"]), score("S3", "Both", ["S1", "S2"], true),
  ],
};
const have = (id: string, choices: Partial<Choices>) => ({ id, choices: { ...NO_CHOICES, ...choices } });
const kinds = (list: { kind: string; names: string[] }[]) => list.map((d) => [d.kind, ...d.names]);

describe("the columns that say who took part", () => {
  it("are facts about people: no item of an axis, no other question of a scale, and no number of which nobody said what it is", () => {
    // Item 5 is in no axis, and its answers are those of the items.
    expect(sampleColumns(data, []).map((c) => c.name)).toEqual(["Gender", "Degree", "School type"]);
  });

  it("are never the names of a few people", () => {
    const few = { ...data, rows: 6, columns: [words("V1", "Name", "Adam", "Basma", "Dina", "Hany", "Mona"), words("V2", "Degree", "Bachelor", "Master")].map((c) => ({ ...c, valid: 6 })) };
    expect(sampleColumns(few, []).map((c) => c.name)).toEqual(["Degree"]);
  });

  it("hold every column that the hypotheses use", () => {
    expect(sampleColumns(data, ["V3", "S1"]).map((c) => c.name)).toEqual(["Gender", "Degree", "Age", "School type"]);
  });
});

describe("the descriptions of a study", () => {
  it("are the sample, the level of the axes and the reliability of each, once", () => {
    const found = describingFor(data, ["S1", "S2", "V1"]);
    expect(kinds(found)).toEqual([["sample", "Gender", "Degree", "School type"], ["axes", "Climate", "Trust"], ["reliability", "Climate"], ["reliability", "Trust"]]);
    expect(found.map((d) => [d.choices.kind, d.choices.chosen])).toEqual([["descriptives", ["V1", "V2", "V5"]], ["item_table", ["S1", "S2"]], ["reliability", ["V6", "V7"]], ["reliability", ["V8", "V9"]]]);
    // Numbers that stand for words are counted, not averaged.
    expect(found[0].choices.roles).toEqual({ V5: "code" });
    expect(found[0].amounts).toBeUndefined();
  });

  it("know the parts of a total, and what is an amount", () => {
    const found = describingFor(data, ["S3", "V3"]);
    expect(kinds(found).slice(1)).toEqual([["axes", "Climate", "Trust", "Both"], ["reliability", "Climate"], ["reliability", "Trust"]]);
    expect(found[0]).toMatchObject({ amounts: true, names: ["Gender", "Degree", "Age", "School type"] });
  });

  it("take whole numbers only as the person or the comparison said", () => {
    const of = (...more: [string[], Choices["roles"]]) => describingFor(data, ["V4"], [], ...more)[0].choices;
    expect(of([], {}).chosen).not.toContain("V4");
    expect(of(["V4"], {})).toMatchObject({ chosen: expect.arrayContaining(["V4"]), roles: { V4: "code" } });
    expect(of([], { V4: "amount" })).toMatchObject({ chosen: expect.arrayContaining(["V4"]), roles: { V4: "amount" } });
  });

  it("leave out what is there", () => {
    const all = [have("a", { kind: "descriptives", chosen: ["V1"] }), have("b", { kind: "item_table", chosen: ["S1"] }), have("c", { kind: "steadiness", chosen: ["V7", "V6"] })];
    expect(kinds(describingFor(data, ["S1"], all))).toEqual([]);
    expect(kinds(describingFor(data, ["S1", "S2"], all))).toEqual([["axes", "Trust"], ["reliability", "Trust"]]);
  });

  it("hold what the plan names besides, for the axes and the amounts that the hypotheses use", () => {
    const items = ["V6", "V7", "V8", "V9"];
    const numbers = { ...data, columns: data.columns.map((c) => (items.includes(c.key) ? { ...c, kind: "numeric" as const } : c)) };
    const all = new Set(["shape", "omega", "factors", "relations", "ranks"] as const);
    const found = describingFor(numbers, ["S3", "V3"], [], [], {}, new Set(), all);
    expect(kinds(found).slice(1)).toEqual([
      ["axes", "Climate", "Trust", "Both"],
      ["shape", "Climate", "Trust", "Both", "Age"],
      ["reliability", "Climate"], ["reliability", "Trust"],
      ["omega", "Climate"], ["omega", "Trust"],
      ["factors", "Climate", "Trust"],
      // A total and its own parts hold the same answers.
      ["relations", "Climate", "Trust", "Age"], ["ranks", "Climate", "Trust", "Age"],
    ]);
    expect(found.filter((d) => ["shape", "factors", "ranks"].includes(d.kind)).map((d) => d.choices)).toMatchObject([
      { kind: "descriptives", shape: true, chosen: ["S1", "S2", "S3", "V3"] },
      { kind: "find_factors", chosen: items },
      { kind: "correlation", method: "spearman", chosen: ["S1", "S2", "V3"] },
    ]);
    // A correlation needs two columns.
    expect(kinds(describingFor(numbers, ["S1"], [], [], {}, new Set(), new Set(["relations"] as const))).map(([kind]) => kind)).toEqual(["sample", "axes", "reliability"]);
  });

  it("put a new reliability in the place of the one of the same axis before its items changed", () => {
    const old = have("old", { kind: "reliability", chosen: ["V6", "V7", "V10"] });
    const far = have("far", { kind: "reliability", chosen: ["V3", "V4", "V9"] });
    const found = describingFor(data, ["S1", "S2"], [far, old]).filter((d) => d.kind === "reliability");
    expect(found.map((d) => [d.names, d.instead])).toEqual([[["Climate"], "old"], [["Trust"], undefined]]);
  });
});

const names = data.columns.filter((c) => c.origin === null).map((c) => c.name);
/** A result of the open file. */
const made = (id: string, analysis: string, choices: Partial<Choices>, request: Record<string, unknown>): AnalysisItem =>
  ({
    id, kind: "analysis", createdAt: "2026-01-01T00:00:00Z", title: null, aiDraft: null, result: { ...results.correlation, analysis },
    made: { request: { analysis, ...request }, work: { source: { type: "file", path: "/f" }, sha256: "x", sheet: null, columns: names, choices: { ...NO_CHOICES, ...choices } } },
  }) as unknown as AnalysisItem;
const test = made("t1", "correlation", { kind: "correlation", chosen: ["S1", "S2"] }, { variables: ["S1", "S2"] });
const hypothesis = (id: string, text: string, linked: string[], comment = "") => ({ id, text, kind: "research" as const, results: linked.map(newLink), comment });
const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [hypothesis("h1", "There is a positive relationship between climate and trust", ["t1"]), hypothesis("h2", "Trust differs by gender", [])] };

describe("what a chapter lacks", () => {
  it("follows the results that it has", () => {
    const left = (ch: Chapter, items: OutputItem[]) => kinds(describingLeft(ch, items, data, null) ?? []).map(([kind]) => kind);
    expect(left(chapter, [test])).toEqual(["sample", "axes", "reliability", "reliability"]);
    const level = made("d1", "item_table", { kind: "item_table", chosen: ["S1", "S2"] }, { variables: ["S1", "S2"] });
    expect(left({ ...chapter, before: [newLink("d1")] }, [test, level])).toEqual(["sample", "reliability", "reliability"]);
    // In Output only, so not in the chapter.
    expect(left(chapter, [test, level])).toContain("axes");
  });

  it("is not known when its results come from other data", () => {
    expect(describingLeft(chapter, [test], { ...data, sha256: "y" }, null)).toBeNull();
    expect(describingLeft(NEW_CHAPTER, [], data, null)).toBeNull();
  });

  it("does not doubt a description of other data", () => {
    const bare = { ...made("d1", "descriptives", {}, {}), made: null };
    expect(kinds(describingLeft({ ...chapter, before: [newLink("d1")] }, [test, bare], data, null)!).map(([kind]) => kind)).not.toContain("sample");
  });

  it("holds the plan to its word", () => {
    const named = (id: MethodId, off = false) => ({ id, text: id, section: "Method", off });
    const promised: Chapter = { ...chapter, named: [named("alpha"), named("shape"), named("spearman", true), named("pearson"), named("anova"), named("mann_whitney"), named("chi_square", true)] };
    // The hypothesis is tested with a Pearson correlation already.
    expect(kinds(describingLeft(promised, [test], data, null)!).map(([kind]) => kind)).toEqual(["sample", "axes", "shape", "reliability", "reliability"]);
    expect(yoursIn(promised, [test], "en").methods.map((m) => m.id)).toEqual(["anova", "mann_whitney"]);
    expect(yoursIn(chapter, [test], "en").methods).toEqual([]);
    expect(readChapter(JSON.parse(JSON.stringify(promised)))?.named).toEqual(promised.named);
  });

  it("asks the person for a result, a direction, a reason and an interpretation", () => {
    const change = { id: "c", seen: true, why: " ", out: [{ column: "Age", text: "1", count: 2 }], back: [], scales: [], joined: [] } as unknown as ChapterChange;
    const found = yoursIn({ ...chapter, changes: [change, { ...change, id: "told", why: "They are new" }, { ...change, id: "unseen", seen: false }] }, [test], "en");
    expect(found.untested.map((h) => h.id)).toEqual(["h2"]);
    expect(found.reasons.map((c) => c.id)).toEqual(["c"]);
    expect(found.words.map((h) => h.id)).toEqual(["h1"]);
    expect(yoursIn({ ...chapter, hypotheses: [{ ...chapter.hypotheses[0], comment: "It agrees with others" }] }, [test], "en")).toMatchObject({ untested: [], words: [] });
  });
});

describe("a description in the chapter", () => {
  const items = [test, made("s", "descriptives", {}, {}), made("l", "item_table", {}, {}), made("r1", "reliability", {}, {}), made("r2", "reliability", {}, {})];
  it("stands in the order in which a chapter tells it", () => {
    const whole = ["r1", "t1", "l", "r2", "s"].reduce((ch, id) => withDescription(ch, id, items), chapter);
    expect(whole.before.map((l) => l.itemId).filter((id) => id !== "t1")).toEqual(["s", "l", "r1", "r2"]);
  });

  it("remembers what gave way to it, also in a saved file", () => {
    const change = { id: "c", at: "2026-01-01", data: null, request: "", why: "", seen: true, people: { before: 1, after: 1 }, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: ["r2"], again: [], before: null, after: null, gone: [{ link: newLink("r1"), at: 2 }, { link: 5, at: "x" }] };
    const read = readChapter(JSON.parse(JSON.stringify({ ...chapter, changes: [change] })))!;
    expect(read.changes?.[0]?.gone).toEqual([{ link: newLink("r1"), at: 2 }]);
  });
});
