import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { Axis, DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices, sessionOf, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER, newLink, type Chapter } from "./chapter";
import { DEFAULT_LOOK, keptLook } from "../look";
import type { AnalysisItem, OutputItem } from "./outputs";
import { repeatStep, type Reopened } from "./repeat";
import { agreed, chapterOf, decisionsOf, lacksOf, otherKinds, prepareAs, proposalsIn, readTemplate, stepsOn, templateOf, wordsIn, type Template } from "./template";

vi.mock("./outputExport", () => ({ titleOf: (item: { id: string }, locale: string) => `${locale} ${item.id}` }));

// An invented study. Everything that must stay at home has PRIVATE in it.
const answers = (...texts: string[]) => texts.map((text, i) => ({ value: i + 1, text, count: 20 }));
const numbers = (low: number, high: number) => Array.from({ length: high - low + 1 }, (_, i) => ({ value: low + i, text: String(low + i), count: 9 }));
const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const words = (...texts: string[]): Partial<DataColumn> => ({ kind: "text", categorical: true, distinct: texts.length, answers: answers(...texts) });
const scale = (low = 1, high = 5): Partial<DataColumn> => ({ categorical: true, distinct: high, answers: numbers(low, high) });
const FIELDS: [string, Partial<DataColumn>][] = [
  ["PRIVATE full name", { kind: "text", distinct: 90 }],
  ["sex", words("female", "male")],
  ["age", { suspectCodes: [99] }],
  ["trust 1", scale()], ["trust 2", scale()], ["trust 3", scale()],
  ["mood", words("bad", "good")],
  ["passed", words("no", "yes")],
  ["PRIVATE opinion", { kind: "text", distinct: 80 }],
];
const TRUST: Axis = { key: "S1", name: "Trust", items: ["V4", "V5", "V6"], reversed: ["V5"], min: 1, max: 5, minAnswered: 0.8 };
const MOOD = { columns: ["V7"], answers: [{ text: "bad", value: 0 }, { text: "good", value: 1 }] };
/** The columns of a file, and those that the preparation adds to them. */
function dataset(fields: [string, Partial<DataColumn>][], sha256: string, p: Preparation = NO_PREPARATION): DatasetSummary {
  const own = fields.map(([name, patch], i) => column(`V${i + 1}`, name, patch));
  const of = (key: string) => own.find((c) => c.key === `V${key.slice(1)}`)!;
  const coded = p.codings.flatMap((c) => c.columns.map((key) => column(`C${key.slice(1)}`, of(key).name, { origin: { type: "coded", from: key, answers: c.answers } })));
  const turned = p.axes.flatMap((a) => a.reversed.map((key) => column(`R${key.slice(1)}`, of(key).name, { origin: { type: "reversed", from: key, min: a.min, max: a.max } })));
  const scores = p.axes.map((a) => column(a.key, a.name, { origin: { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 2, total: false, partial: 0, unscored: 0 } }));
  return { token: `t-${sha256}`, fileName: `${sha256}.csv`, sheet: null, sheets: [], encoding: "UTF-8", sha256, rows: 90, columns: [...own, ...coded, ...turned, ...scores], preview: [] };
}
const PREPARED: Preparation = {
  ...NO_PREPARATION, axes: [TRUST], codings: [MOOD], missing: [{ column: "V4", value: 9 }],
  mends: [{ type: "same", column: "V9", texts: ["PRIVATE a", "PRIVATE b"], to: "PRIVATE c" }],
  excluded: [{ type: "answer", column: "V1", text: "PRIVATE person" }, { type: "rows", rows: [7] }],
  themes: [{ column: "V9", codes: [{ id: 1, name: "PRIVATE idea" }], answers: { x: [1] }, second: {} }],
  design: { rows: "apart", unit: null, chance: { decided: true, groups: ["V2"] } },
  meanings: [{ column: "V3", text: "PRIVATE meaning", unit: "PRIVATE unit" }],
};
const data = dataset(FIELDS, "PRIVATE-sha", PREPARED);
const source = { type: "file", path: "/PRIVATE/place/answers.csv" } as const;
const today: SavedSession = { ...sessionOf(data, source, { ...NO_CHOICES, noAnswer: { "V3:99": true } }, PREPARED, true, true), savedAt: "PRIVATE time" };

const answerTo = (request: DataAnalysisRequest, patch: Partial<DataAnalysisResult> = {}) =>
  ({ analysis: request.analysis, notes: [], tables: [{ id: "t", rows: [{ label: { key: "PRIVATE", names: ["PRIVATE"] }, cells: [77.123] }] }], fileName: "PRIVATE.csv", fileSha256: "PRIVATE-sha", ...patch }) as unknown as DataAnalysisResult;
function item(id: string, patch: Partial<Choices>, more: Partial<Made> = {}, result: Partial<DataAnalysisResult> = {}): AnalysisItem {
  const choices: Choices = { ...NO_CHOICES, noAnswer: { "V3:99": true }, ...patch };
  const request = readChoices(data, choices).request!;
  expect(request, id).not.toBeNull();
  return {
    id, title: "PRIVATE title", why: "PRIVATE why", addedAt: "PRIVATE time", kind: "analysis", aiDraft: "PRIVATE draft", result: answerTo(request, result),
    made: { work: { ...sessionOf(data, source, choices, PREPARED, true, true), said: undefined }, request: { ...request, token: "" }, followUp: null, ...more },
  };
}
// What an earlier form left behind has nothing to do with these analyses.
const LEFTOVER: Partial<Choices> = { known: "PRIVATE 12", constructs: [{ name: "PRIVATE construct", items: ["V9"], formative: false }], accepted: ["PRIVATE answer"] };
const difference = item("difference", { ...LEFTOVER, kind: "compare_groups", outcome: "S1", group: "V2", paired: false });
const ages = item("ages", { chosen: ["V3"], noAnswer: { "V3:99": true } });
const alpha = item("alpha", { kind: "reliability", chosen: ["V4", "R5", "V6"] });
const mood = item("mood", { kind: "correlation", chosen: ["C7", "S1"], robust: true });
const passing = item("passing", { kind: "logistic", outcome: "V8", chosen: ["S1"] }, {}, { notes: [{ code: "event", detail: { key: "V8=2", names: ["yes"] } }] });
const chapter: Chapter = {
  ...NEW_CHAPTER, title: "PRIVATE title", number: "5", before: [newLink("ages")],
  hypotheses: [
    { id: "h1", text: "Men and women differ in trust", kind: "research", results: [{ ...newLink("difference"), findings: ["PRIVATE"], expected: 0 }], comment: "PRIVATE words", seen: "PRIVATE", source: { file: "PRIVATE.docx", section: "PRIVATE" }, lacks: "PRIVATE" },
    { id: "h2", text: "Trust goes with passing", kind: "null", results: [newLink("passing"), newLink("gone")], comment: "" },
  ],
};
/** The same analysis for the women alone, whose rows are known in the study of the template. */
const only = { column: "V2", text: "female", groups: 2 };
const women = item("women", { chosen: ["V3", "S1"], kind: "correlation" });
women.made = { ...women.made!, leaveOut: [1, 3], request: { ...women.made!.request, only, leaveOut: [1, 3] } };
const make = (items: OutputItem[], now: (made: Made) => SavedSession | null = () => today) => templateOf({ items, chapter, look: keptLook(DEFAULT_LOOK), work: today, data, now });
const ALL = [ages, alpha, difference, mood, passing, women];
const { file } = make(ALL);
const opened = (raw: unknown = JSON.parse(JSON.stringify(file))) => readTemplate(raw) as Template;

const prepare = vi.spyOn(api, "prepareDataset");
const run = vi.spyOn(api, "runDataAnalysis");
beforeEach(() => {
  prepare.mockReset();
  run.mockReset().mockImplementation(async (request) => answerTo(request));
});

describe("what a template holds", () => {
  it("holds the questions, the columns and the decisions, and nothing of the people, the results or the person", () => {
    const bytes = JSON.stringify(file);
    expect(bytes).not.toMatch(/PRIVATE|77\.123|answers\.csv|reason|leaveOut/);
    expect(Object.keys(file).sort()).toEqual(["about", "chapter", "columns", "format", "look", "noAnswer", "preparation", "reading", "steps", "v"]);
    expect(file.columns.map((c) => c.name)).toEqual(["", "sex", "age", "trust 1", "trust 2", "trust 3", "mood", "passed", ""]);
    expect(file.preparation).toEqual({ mends: [], orders: [], missing: [{ column: "V4", value: 9 }], codings: [MOOD], axes: [TRUST], words: { coded: "number", reversed: "reversed" } });
    expect(file.noAnswer).toEqual({ "V3:99": true });
    expect(file.steps.map((s) => [s.title.en, s.request.analysis])).toEqual([["en ages", "descriptives"], ["en alpha", "reliability"], ["en difference", "compare_groups"], ["en mood", "correlation"], ["en passing", "logistic"], ["en women", "correlation"]]);
    expect(file.chapter).toEqual({
      number: "5", feminine: false, before: [{ step: "1", expected: null }],
      hypotheses: [
        { text: "Men and women differ in trust", kind: "research", results: [{ step: "3", expected: 0 }] },
        { text: "Trust goes with passing", kind: "null", results: [{ step: "5", expected: null }] },
      ],
    });
  });

  it("names the answer that the app chose by itself, and leaves out what another analysis left in the form", () => {
    expect(file.steps[4]).toMatchObject({ choices: { event: "2" }, said: { "V8=2": "yes" } });
    expect(Object.keys(file.steps[2].choices).sort()).toEqual(["group", "kind", "outcome", "paired"]);
    // An option that changes nothing here can matter in other data.
    expect(file.steps[3].choices.robust).toBe(true);
    expect(wordsIn(file)).toEqual(["bad", "good", "yes", "female"]);
    expect(decisionsOf(file, data).map((d) => d.what)).toEqual(["missing", "missing", "numbers", "axis"]);
  });

  it("says of each result why it stays behind, and keeps one step for the same question asked twice", () => {
    const script = { id: "script", title: null, addedAt: "x", kind: "script" } as unknown as OutputItem;
    const without = { ...difference, id: "without", made: { ...difference.made!, leaveOut: [3] } };
    const old = { ...ages, id: "old", made: null };
    const table = { ...old, id: "table", result: { ...ages.result, analysis: "joined", joined: { sources: [] } } } as unknown as OutputItem;
    const gone = item("gone", { kind: "correlation", chosen: ["S1", "V3"], roles: { V3: "amount" } });
    gone.made!.work.preparation = { ...PREPARED, axes: [{ ...TRUST, key: "S1", name: "Something else", items: ["V6", "V3"] }] };
    const twin = { ...difference, id: "twin" };
    const other = { ...ages, id: "other", made: { ...ages.made!, entry: { id: "other data" } } };
    const { file, left, behind } = make([script, without, old, table, gone, difference, twin, other], (made) => (made.entry ? null : today));
    expect(left.map(({ item, why }) => [item.id, why])).toEqual([["script", "no_choices"], ["without", "rows"], ["old", "no_choices"], ["table", "joined"], ["gone", "old_axis"], ["other", "other_data"]]);
    expect(file.steps.map((s) => s.title.en)).toEqual(["en difference"]);
    expect(file.chapter?.hypotheses[0].results).toEqual([{ step: "1", expected: 0 }]);
    expect(behind).toEqual(["people", "words", "written", "collected", "meanings"]);
  });
});

describe("a template that is opened", () => {
  it("is refused when it is something else, and tells of analyses that a newer version made", () => {
    expect(readTemplate({ format: "thesis-studio-output", v: 1, items: [] })).toBeNull();
    expect(readTemplate({ ...file, columns: "x" })).toBeNull();
    const newer = opened({ ...file, steps: [...file.steps, { ...file.steps[0], choices: { kind: "of_tomorrow" } }] });
    expect([newer.steps.length, newer.unread]).toEqual([6, 1]);
    // A step that lost a part would stop the page where its columns are looked for.
    for (const damage of [{ categories: undefined }, { missingCodes: undefined }, { theories: undefined }, { variables: [5] }, { categories: [5] }, { outcome: 5 }, { only: { text: "x" } }]) {
      const damaged = opened({ ...file, steps: [...file.steps, { ...file.steps[0], request: { ...file.steps[0].request, ...damage } }] });
      expect([damage, damaged.steps.length, damaged.unread]).toEqual([damage, 6, 1]);
    }
  });

  const other = (patch: Record<string, [string, Partial<DataColumn>] | null>) => FIELDS.slice(1, 8).flatMap(([name, p]) => (patch[name] === null ? [] : [patch[name] ?? ([name, p] as [string, Partial<DataColumn>])]));
  const isOn = (p: { lacks: string[] }) => p.lacks.length === 0;

  it("proposes each decision under the new names, and no axis that would silently be another one", () => {
    const t = opened();
    const here = dataset(other({ "trust 2": ["Trust B", scale()], "trust 3": null, age: ["age", {}] }), "new");
    const renames = { "trust 2": "Trust B" };
    const all = proposalsIn(t, here, renames);
    // Nobody wrote 99 in these data, so there is nothing to decide about it.
    expect(all.map((p) => [p.decided.what, p.decided.names, p.lacks, p.turned])).toEqual([["missing", ["trust 1"], [], undefined], ["numbers", ["mood"], [], undefined], ["axis", ["Trust"], ["trust 3"], ["Trust B"]]]);
    const lacks = (on: (p: (typeof all)[number]) => boolean) => t.steps.map((s) => lacksOf(s, t, agreed(t, all, on), here, renames));
    expect(lacks(isOn)).toEqual([[], ["Trust B", "trust 3"], ["Trust"], ["Trust"], ["Trust"], ["Trust"]]);
    // The person says that two questions are enough. The check of three questions still cannot run.
    expect(lacks(() => true)).toEqual([[], ["trust 3"], [], [], [], []]);
    expect(agreed(t, all, () => true).preparation.axes).toEqual([{ ...TRUST, items: ["V4", "V5"] }]);
    // Without its numbers a question in words is no amount.
    expect(lacks((p) => (p as (typeof all)[number]).decided.what !== "numbers")[3]).toEqual(["mood"]);
    // Two questions that are gone leave no axis at all.
    const [, , axis] = proposalsIn(t, dataset(other({ "trust 2": null, "trust 3": null }), "new"), {}).slice(-3);
    expect([axis.isGone, agreed(t, [axis], () => true).preparation.axes]).toEqual([true, []]);
  });

  it("points at another scale before a reversed question is turned round the wrong middle", () => {
    const t = opened();
    const seen = (...ends: [number, number][]) => proposalsIn(t, dataset(other(Object.fromEntries(["trust 1", "trust 2", "trust 3"].map((n, i) => [n, [n, scale(...(ends[i] ?? ends[0]))]]))), "new"), {}).at(-1)!.seen;
    expect(seen([1, 7])).toEqual([1, 7]);
    expect(seen([0, 4])).toEqual([0, 4]);
    expect(seen([1, 3])).toEqual([1, 3]);
    expect(seen([1, 4], [2, 5])).toBeUndefined();
    // 9 means no answer in the first question.
    const nine = { ...scale(), answers: [...numbers(1, 5), ...numbers(9, 9)] };
    expect(proposalsIn(t, dataset(other({ "trust 1": ["trust 1", nine] }), "new"), {}).at(-1)!.seen).toBeUndefined();
    expect(proposalsIn(t, dataset(other({ "trust 2": ["trust 2", nine] }), "new"), {}).at(-1)!.seen).toEqual([1, 9]);
    const corrected = proposalsIn(t, dataset(other({}), "new"), {}, { S1: [1, 7] });
    expect(agreed(t, corrected, isOn).preparation.axes[0]).toMatchObject({ min: 1, max: 7 });
  });

  it("names columns that hold another kind of answers", () => {
    expect(otherKinds(opened(), dataset(other({ mood: ["mood", scale(0, 1)] }), "new"), {})).toEqual([{ name: "mood", kind: "numeric" }]);
  });

  /** Goes through the start of a new thesis on other data, as the page does. */
  async function begin(fields: [string, Partial<DataColumn>][], renames = {}, t = opened()) {
    const raw = dataset(fields, "new");
    prepare.mockImplementation(async (_, p) => ({ ...dataset(fields, "new", p), token: `p${prepare.mock.calls.length}` }));
    const place: Reopened = { summary: raw, source: { type: "file", path: "/new.csv" }, token: raw.token };
    const agreedTo = agreed(t, proposalsIn(t, raw, renames), isOn);
    const { work, lost } = await prepareAs(t, agreedTo, place, renames);
    const steps = stepsOn(t.steps.filter((s) => lacksOf(s, t, agreedTo, raw, renames).length === 0), agreedTo, work);
    return { t, place, work, lost, steps, renames };
  }

  it("asks the same questions of other data, whose columns have other places and names and whose answers have other numbers", async () => {
    // One answer more in front gives "yes" the number 3, and 99 is in these data too.
    const { t, place, work, lost, steps, renames } = await begin([...other({ "trust 2": ["Trust B", scale()], passed: ["passed", words("later", "no", "yes")] })].reverse(), { "trust 2": "Trust B" });
    expect(lost).toEqual([]);
    expect(work).toMatchObject({ source: { path: "/new.csv" }, choices: { noAnswer: { "V6:99": true } }, preparation: { axes: [{ ...TRUST, items: ["V5", "V4", "V3"], reversed: ["V4"] }], missing: [{ column: "V5", value: 9 }], codings: [{ ...MOOD, columns: ["V2"] }] } });
    const asked: DataAnalysisRequest[] = [];
    for (const step of steps.slice(0, 4)) {
      const { made } = await repeatStep(step, place, renames, { today: { work, whole: true } });
      asked.push(run.mock.lastCall![0]);
      expect(made.work.source).toEqual(place.source);
    }
    expect(asked.map((r) => [r.analysis, r.outcome, r.group, r.variables, r.missingCodes])).toEqual([
      ["descriptives", null, null, ["V6"], [{ column: "V6", value: 99 }]],
      ["reliability", null, null, ["V5", "R4", "V3"], []],
      ["compare_groups", "S1", "V7", [], []],
      ["correlation", null, null, ["C2", "S1"], []],
    ]);
    // With three answers it is no question of yes or no any more, so the app does not ask something else in its place.
    await expect(repeatStep(steps[4], place, renames, { today: { work, whole: true } })).rejects.toMatchObject({ code: "other_question" });
    const next = chapterOf(t, steps)!;
    expect(next.hypotheses.map((h) => [h.text, h.kind, h.comment, h.results.map((r) => [r.itemId, r.expected, r.findings])])).toEqual([
      ["Men and women differ in trust", "research", "", [[steps[2].id, 0, null]]],
      ["Trust goes with passing", "null", "", [[steps[4].id, null, null]]],
    ]);
  });

  it("compares groups in other data also when only the answer about the whole file said that they are other people", async () => {
    // The form does not ask about two groups once the file has an answer, so nothing about them stands in the choices.
    const of = (rows: "apart" | "pairs") => {
      const design = { rows, unit: rows === "apart" ? null : "V1" };
      const prepared = { ...PREPARED, design };
      const told: DatasetSummary = { ...data, design: { rows, unit: null, units: 0, shared: 0 } };
      const choices: Choices = { ...NO_CHOICES, kind: "compare_groups", outcome: "S1", group: "V2" };
      const request = readChoices(told, choices).request!;
      expect(request.analysis).toBe("compare_groups");
      const work = sessionOf(told, source, choices, prepared, true, true);
      const one: AnalysisItem = { ...difference, made: { work, request: { ...request, token: "" }, followUp: null } };
      return readTemplate(JSON.parse(JSON.stringify(templateOf({ items: [one], chapter: null, look: keptLook(DEFAULT_LOOK), work, data: told, now: () => work }).file)))!;
    };
    const { place, work, steps, renames } = await begin(other({}), {}, of("apart"));
    await repeatStep(steps[0], place, renames, { today: { work, whole: true } });
    expect(run.mock.lastCall![0]).toMatchObject({ analysis: "compare_groups", outcome: "S1" });
    // Pairs are not other people, so nothing is said of their groups.
    expect(of("pairs").steps[0].made.work.choices.paired).toBeNull();
  });

  it("follows an answer by its words, and never takes the one that has its number now", async () => {
    const { place, work, steps } = await begin(other({ passed: ["passed", words("PASS", "yes")] }));
    await repeatStep(steps[4], place, {}, { today: { work, whole: true } });
    expect(run.mock.lastCall![0].event).toBe(2);
    const gone = await begin(other({ passed: ["passed", words("failed", "succeeded")] }));
    run.mockClear();
    await expect(repeatStep(gone.steps[4], gone.place, {}, { today: { work: gone.work, whole: true } })).rejects.toMatchObject({ code: "answers_gone" });
    expect(run).not.toHaveBeenCalled();
  });

  it("asks about the same group again by its answer, never by the rows of the first study, and names a group that is not there", async () => {
    const there = await begin([...other({ sex: ["gender", words("male", "other", "female")] })].reverse(), { sex: "gender" });
    await repeatStep(there.steps[5], there.place, there.renames, { today: { work: there.work, whole: true } });
    expect(run.mock.lastCall![0]).toMatchObject({ only: { column: "V7", text: "female", groups: 2 } });
    expect(run.mock.lastCall![0].leaveOut).toBeUndefined();
    const t = opened();
    const raw = dataset(other({ sex: ["sex", words("male", "other")] }), "new");
    const lacks = t.steps.map((s) => lacksOf(s, t, agreed(t, proposalsIn(t, raw, {}), isOn), raw, {}));
    expect(lacks).toEqual([[], [], [], [], [], ["sex: female"]]);
  });

  it("keeps an axis that is made of axes, and finds the items of these in their new places", async () => {
    const axis = (name: string, items: string[], parts?: number[]) => ({ name, items, formative: false, ...(parts && { parts }) });
    const model = item("model", { kind: "sem", constructs: [axis("Trust", ["V4", "R5", "V6"]), axis("Years", ["V3"]), axis("Person", [], [0, 1]), axis("Mood", ["C7"])], paths: [[2, 3]] });
    const t = opened(JSON.parse(JSON.stringify(make([model]).file)));
    const { place, work, steps } = await begin([...other({})].reverse(), {}, t);
    const { made } = await repeatStep(steps[0], place, {}, { today: { work, whole: true } });
    expect(run.mock.lastCall![0].structure).toMatchObject({ constructs: [axis("Trust", ["V5", "R4", "V3"]), axis("Years", ["V6"]), axis("Person", [], [0, 1]), axis("Mood", ["C2"])], paths: [[2, 3]] });
    expect(made.work.choices.constructs[2]).toEqual(axis("Person", [], [0, 1]));
    const raw = dataset(other({ age: null }), "new");
    expect(lacksOf(t.steps[0], t, agreed(t, proposalsIn(t, raw, {}), isOn), raw, {})).toEqual(["age"]);
  });

  it("calculates nothing on decisions that do not fit, and says which and why", async () => {
    const refuses = "data_error|outside_scale|Trust: 7";
    const t = opened();
    const raw = dataset(other({}), "new");
    prepare.mockImplementation(async (_, p) => {
      if (p.axes.length > 0) throw refuses;
      return { ...dataset(other({}), "new", p), token: "after" };
    });
    const place: Reopened = { summary: raw, source: { type: "file", path: "/new.csv" }, token: "before" };
    const { lost } = await prepareAs(t, agreed(t, proposalsIn(t, raw, {}), isOn), place, {});
    expect(lost.map((d) => [d.what, d.names, d.why])).toEqual([["axis", ["Trust"], refuses]]);
    expect([place.token, run.mock.calls.length]).toEqual(["after", 0]);
  });
});
