import { describe, expect, it } from "vitest";
import { sayCause, sayHypothesis } from "../i18n/twoRuns";
import type { Axis, DataAnalysisRequest, DataAnalysisResult, Preparation, ResultTable, VersionChanges } from "../types/dataAnalysis";
import { NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { ENGINE } from "./engineRules";
import type { AnalysisItem, OutputItem } from "./outputs";
import { GROUPS, LINE, ran, request, work } from "./testData/plans";
import sample from "./testData/sampleResults.json";
import { compareRuns, filesToLookAt, gathered, isOther } from "./twoRuns";

/** Made-up numbers that stand in for what R would have given. */
const table = (id: string, rows: [key: string, names: string[], cells: (number | null)[]][], columns = ["mean", "sd"]): ResultTable => ({
  id, subject: null, columns: columns.map((key) => ({ key, names: [] })), rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
const TABLES = [table("group_stats", [["V2=1", ["Female"], [3.443182, 0.8432942]], ["V2=2", ["Male"], [3.476852, 0.8731699]]])];
const times = (n: number) => TABLES.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => c! * n) })) }));

const run = (asked: DataAnalysisRequest, preparation: Partial<Preparation> = {}, result: Partial<DataAnalysisResult> = {}, from: Partial<SavedSession> = {}, patch: Partial<AnalysisItem> = {}): AnalysisItem => {
  const item = ran(asked, "2026-12-27T10:00:00Z", work(from, preparation));
  return { ...item, ...patch, result: { ...item.result, tables: TABLES, rowsUsed: 40, rVersion: "4.3.3", engine: ENGINE, outcome: "score", group: "gender", ...result } };
};
const compare = (before: OutputItem[], after: OutputItem[], changes: VersionChanges[] = []) => compareRuns({ items: before, chapter: null }, { items: after, chapter: null }, changes, "en");
/** What the page says about the only pair. */
const said = (before: AnalysisItem, after: AnalysisItem, changes: VersionChanges[] = []) => {
  const { pairs } = compare([before], [after], changes);
  expect(pairs).toHaveLength(1);
  return [...pairs[0].causes.map((c) => sayCause(c, "en")), ...(pairs[0].isUnexplained ? ["UNEXPLAINED"] : [])];
};
const other = { tables: times(1.1) };
const codings = (never: number, columns = ["V4"]) => ({ codings: [{ columns, answers: [{ text: "Never", value: never }, { text: "Often", value: 4 }] }] });
const TRUST: Axis = { key: "S1", name: "Trust", items: ["V1", "V3", "V4"], reversed: [], min: 1, max: 5, minAnswered: 2 };
const SCORE = request("compare_groups", { outcome: "S1", group: "V2" });

describe("what was planted between two runs is named", () => {
  it("says nothing of the same run", () => {
    const { pairs, gone, added, form, hypotheses } = compare([run(GROUPS), run(LINE)], [run(GROUPS), run(LINE)]);
    expect(pairs.map((p) => [isOther(p), p.numbers])).toEqual([[false, "same"], [false, "same"]]);
    expect([gone, added, form, hypotheses]).toEqual([[], [], [], []]);
  });

  it("names a code, with the number before and now", () => {
    expect(said(run(GROUPS, codings(1)), run(GROUPS, codings(2), other))).toEqual(["the numbers of the answers in “score”: “Never” was 1, now 2"]);
    // An answer that counted, and means no answer now.
    const none = { codings: [{ columns: ["V4"], answers: [{ text: "Never", value: null }, { text: "Often", value: 4 }] }] };
    expect(said(run(GROUPS, codings(1)), run(GROUPS, none, other))).toEqual(["the numbers of the answers in “score”: “Never” was 1, now no answer"]);
    // One decision about several columns is said once.
    expect(said(run(LINE, codings(1, ["V1", "V3", "V4"])), run(LINE, codings(2, ["V1", "V3", "V4"]), other))).toHaveLength(1);
    // The numbers of a column that the result does not use are not its business.
    expect(said(run(GROUPS, codings(1, ["V5"])), run(GROUPS, codings(2, ["V5"])))).toEqual([]);
  });

  it("names a number that means no answer, and is silent about where it was said", () => {
    const missing = { missing: [{ column: "V4", value: 99 }] };
    const asked = { ...GROUPS, missingCodes: [{ column: "V4", value: 99 }] };
    expect(said(run(GROUPS), run(GROUPS, missing, other))).toEqual(["the numbers that mean no answer in “score”: none before, 99 now"]);
    expect(said(run(asked), run(GROUPS, {}, other))).toEqual(["the numbers that mean no answer in “score”: 99 before, none now"]);
    expect(said(run(asked), run(GROUPS, missing))).toEqual([]);
    expect(said(run(asked), run(GROUPS, missing, other))).toEqual(["99 means no answer in “score” in both runs, but was taken out at another step"]);
  });

  it("names the way of calculating", () => {
    expect(said(run(GROUPS), run({ ...GROUPS, ranks: true }, {}, other))[0]).toMatch(/^What is compared: .+ before, .+ now$/);
    expect(said(run(LINE), run({ ...LINE, robust: true }, {}, other))).toEqual(["Robust standard errors (HC3): no before, yes now"]);
    expect(said(run(LINE), run({ ...LINE, variables: ["V1"] }, {}, other))).toEqual(["left out: “trust”"]);
    expect(said(run(LINE), run(request("correlation", { variables: ["V4", "V1", "V3"] }), {}, other))[0]).toMatch(/^another analysis: .+ before, .+ now$/);
    // The same field stands for errors by place where people stand in places.
    const places = request("nested", { outcome: "V4", group: "V2", variables: ["V1"] });
    const [cause] = said(run(places), run({ ...places, robust: true }, {}, other));
    expect(cause).toMatch(/place.*: no before, yes now$/i);
    expect(cause).not.toContain("HC3");
    // A choice that moved no number is still another choice.
    expect(said(run(LINE), run({ ...LINE, robust: true }))).toHaveLength(1);
  });

  it("names what became of an axis", () => {
    const axis = (patch: Partial<Axis>) => ({ axes: [{ ...TRUST, ...patch }] });
    expect(said(run(SCORE, axis({})), run(SCORE, axis({ items: ["V1", "V3", "V5"] }), other))).toEqual(["the axis “Trust”: items added: “stress”; items left out: “score”"]);
    expect(said(run(SCORE, axis({})), run(SCORE, axis({ reversed: ["V3"] }), other))).toEqual(["the axis “Trust”: turned in one run only: “trust”"]);
    expect(said(run(SCORE, axis({})), run(SCORE, axis({ minAnswered: 3 }), other))).toEqual(["the axis “Trust”: fewest answered items 2 before, 3 now"]);
    expect(said(run(SCORE, axis({})), run(SCORE, axis({ max: 7 }), other))).toEqual(["the axis “Trust”: answers from 1-5 before, 1-7 now"]);
  });

  it("does not blame an axis for a model that kept its own items", () => {
    const model = request("sem", { structure: { constructs: [{ name: "Trust", items: ["V1", "V3", "V4"] }, { name: "B", items: ["V5", "V2"] }], paths: [[0, 1]] } as never });
    expect(said(run(model, { axes: [TRUST] }), run(model, { axes: [{ ...TRUST, items: ["V1", "V3"] }] }))).toEqual([]);
  });

  it("names people who were left out", () => {
    expect(said(run(GROUPS), run(GROUPS, { excluded: [{ type: "answer", column: "V2", text: "x" }] }, other))).toEqual(["who is left out"]);
    expect(said(run(GROUPS), run({ ...GROUPS, leaveOut: [3, 4] }, {}, other))).toEqual(["people left out of this analysis alone: 2"]);
  });

  it("sounds the alarm when numbers differ and nothing says why", () => {
    expect(said(run(GROUPS), run(GROUPS, {}, other))).toEqual(["UNEXPLAINED"]);
    expect(said(run(GROUPS), run(GROUPS, {}, { rowsUsed: 39 }))).toEqual(["UNEXPLAINED"]);
    const { pairs } = compare([run(GROUPS)], [run(GROUPS, {}, { ...other, rVersion: "4.5.1" })]);
    expect(pairs[0]).toMatchObject({ isUnexplained: true, r: ["4.3.3", "4.5.1"] });
    // One cell among all others.
    const one = [table("group_stats", [["V2=1", ["Female"], [3.443182, 0.8432942]], ["V2=2", ["Male"], [3.476852, 0.8731799]]])];
    expect(said(run(GROUPS), run(GROUPS, {}, { tables: one }))).toEqual(["UNEXPLAINED"]);
  });

  it("does not take two groups that changed their names for the same numbers", () => {
    const swapped = [table("group_stats", [["V2=1", ["Male"], [3.443182, 0.8432942]], ["V2=2", ["Female"], [3.476852, 0.8731699]]])];
    expect(said(run(GROUPS), run(GROUPS, {}, { tables: swapped }))).toEqual(["UNEXPLAINED"]);
    const renamed = [table("group_stats", [["V2=1", ["Women"], [3.443182, 0.8432942]], ["V2=2", ["Male"], [3.476852, 0.8731699]]])];
    expect(said(run(GROUPS), run(GROUPS, {}, { tables: renamed }))).toEqual(["another name for the same numbers: “Female” is “Women” now"]);
  });

  it("names other rules of the app, and only those between the two", () => {
    const pls = request("pls", { structure: { constructs: [{ name: "A", items: ["V1", "V3"] }, { name: "B", items: ["V4", "V5"] }], paths: [[0, 1]] } as never });
    expect(said(run(pls, {}, { engine: 10 }), run(pls, {}, other))[0]).toMatch(/rules/);
    expect(said(run(pls, {}, { engine: 11 }), run(pls, {}, { ...other, engine: 12 }))).toEqual(["UNEXPLAINED"]);
  });
});

describe("the data file", () => {
  const second = { sha256: "two", contents: "other answers" };
  const facts = { fileName: "f.csv", sheet: null, sheets: [], rows: 40 };
  const seen = (patch: Partial<VersionChanges>): VersionChanges => ({
    old: { ...facts, sha256: "one" }, new: { ...facts, sha256: "two" }, keys: [], key: null, matched: 40, reordered: false, rowsAdded: [], rowsAddedTotal: 0, rowsRemoved: [], rowsRemovedTotal: 0, columnsAdded: [], columnsRemoved: [], columnsRenamed: [], changed: [], ...patch,
  });
  const cells = (name: string) => ({ changed: [{ name, cells: 1, filled: 0, emptied: 0, examples: [] }] });

  it("names changed answers in the columns of the result, and no others", () => {
    expect(said(run(GROUPS), run(GROUPS, {}, other, second), [seen(cells("score"))])).toEqual(["answers changed in the data file: “score”"]);
    expect(said(run(GROUPS), run(GROUPS, {}, {}, second), [seen(cells("stress"))])).toEqual([]);
    expect(said(run(GROUPS), run(GROUPS, {}, other, second), [seen({ rowsAddedTotal: 2, rowsRemovedTotal: 1 })])).toEqual(["the people in the data file: 2 came, 1 left"]);
  });

  it("takes another order of the rows for form, also where people were left out by their row", () => {
    const { pairs, form } = compare([run(GROUPS)], [run(GROUPS, {}, {}, second)], [seen({ reordered: true })]);
    expect([isOther(pairs[0]), form]).toEqual([false, ["rows"]]);
    // The alarm stays for a test that draws nothing.
    expect(said(run(GROUPS), run(GROUPS, {}, other, second), [seen({ reordered: true })])).toEqual(["UNEXPLAINED"]);
    // It explains the numbers that come from random samples, and no others.
    const road = request("mediation", { outcome: "V4", model: { focal: "V1", mediators: ["V3"], moderator: null, serial: false } });
    const drawn = (b: number, low: number) => ({ tables: [table("indirect", [["V3", ["trust"], [b, low]]], ["b", "boot_low"])] });
    expect(said(run(road, {}, drawn(0.3, 0.1)), run(road, {}, drawn(0.3, 0.11), second), [seen({ reordered: true })])[0]).toMatch(/order of the rows/);
    expect(said(run(road, {}, drawn(0.3, 0.1)), run(road, {}, drawn(0.4, 0.11), second), [seen({ reordered: true })])).toEqual(["UNEXPLAINED"]);
  });

  it("tells people by their numbers where the rows changed places", () => {
    const people = (all: [string, number[]][]) => ({ tables: [table("disputed_rows", all.map(([key, cells]) => [key, [], cells]), ["lowest", "highest", "gap"])] });
    const asked = request("raters", { variables: ["V1", "V3", "V4"] });
    const before = run(asked, {}, people([["row4", [3, 5, 2]], ["row9", [1, 4, 3]]]));
    expect(said(before, run(asked, {}, people([["row1", [1, 4, 3]], ["row7", [3, 5, 2]]]), second), [seen({ reordered: true })])).toEqual([]);
    expect(said(before, run(asked, {}, people([["row1", [1, 5, 4]], ["row7", [3, 5, 2]]]), second), [seen({ reordered: true })])).toEqual(["UNEXPLAINED"]);
    expect(said(before, run(asked, {}, people([["row1", [1, 4, 3]], ["row7", [3, 5, 2]]])))).toEqual(["UNEXPLAINED"]);
  });

  it("says when it could not look at both files", () => {
    expect(said(run(GROUPS), run(GROUPS, {}, other, second))[0]).toMatch(/data files are not the same/);
    const { pairs } = compare([run(GROUPS)], [run(GROUPS, {}, {}, second)]);
    expect(pairs[0]).toMatchObject({ isUnseen: true, causes: [], isUnexplained: false });
  });

  it("follows a column with another name", () => {
    const columns = ["age", "gender", "trust", "marks", "stress"];
    const renamed = seen({ columnsRenamed: [{ from: "score", to: "marks" }] });
    const { pairs, form } = compare([run(GROUPS)], [run(GROUPS, {}, { outcome: "marks" }, { ...second, columns })], [renamed]);
    expect([isOther(pairs[0]), form]).toEqual([false, ["columns"]]);
  });

  it("looks at files of one name, or at the only two", () => {
    const at = (path: string, sha256: string, fileName: string) => run(GROUPS, {}, { fileSha256: sha256, fileName }, { source: { type: "file", path }, sha256, contents: sha256, fileName });
    const files = (b: AnalysisItem[], a: AnalysisItem[]) => filesToLookAt({ items: b, chapter: null }, { items: a, chapter: null }).map((f) => [f.was.path, f.is.path]);
    expect(files([at("/a/x.csv", "1", "x.csv")], [at("/b/y.csv", "2", "y.csv")])).toEqual([["/a/x.csv", "/b/y.csv"]]);
    expect(files([at("/a/x.csv", "1", "x.csv"), at("/a/z.csv", "3", "z.csv")], [at("/b/x.csv", "2", "x.csv")])).toEqual([["/a/x.csv", "/b/x.csv"]]);
    // One place cannot hold both of them any more.
    expect(files([at("/a/x.csv", "1", "x.csv")], [at("/a/x.csv", "2", "x.csv")])).toEqual([]);
    expect(files([at("/a/x.csv", "1", "x.csv")], [at("/b/x.csv", "1", "x.csv")])).toEqual([]);
  });
});

describe("the order of answers in words", () => {
  const read = (answerOrder?: number, sha256 = work().sha256) => ({ sha256, reading: { header: null, decimalComma: false, ...(answerOrder !== undefined && { answerOrder }) } });
  it("is told beside other numbers, and is never their cause: nothing says whether the result uses such a column", () => {
    for (const [a, b] of [[undefined, 2], [2, 0], [1, 2], [0, 1]]) {
      expect(compare([run(GROUPS, {}, {}, read(a))], [run(GROUPS, {}, other, read(b))])).toMatchObject({ pairs: [{ causes: [], isReordered: true, isUnexplained: true }], form: [] });
    }
    // Beside a real cause it does not stand among the causes either.
    const robust = compare([run(LINE, {}, {}, read())], [run({ ...LINE, robust: true }, {}, other, read(2))]).pairs[0];
    expect([robust.causes.map((c) => c.what), robust.isReordered]).toEqual([["setting"], true]);
    expect(compare([run(GROUPS, {}, {}, read())], [run(GROUPS, {}, {}, read(2))])).toMatchObject({ pairs: [{ causes: [], isReordered: false }], form: ["wordOrder"] });
    // Without it is the alphabet, as every earlier version read them.
    const same = compare([run(GROUPS, {}, {}, read())], [run(GROUPS, {}, other, read(0))]);
    expect([same.pairs[0].isReordered, same.form]).toEqual([false, []]);
  });
});

describe("what only looks different is no difference", () => {
  const quiet = (before: AnalysisItem[], after: AnalysisItem[]) => {
    const { pairs, gone, added, form } = compare(before, after);
    expect([pairs.filter(isOther).map((p) => p.causes), gone, added]).toEqual([[], [], []]);
    return form;
  };

  it("the order of the results, their titles, and the last digits", () => {
    const [a, b] = [run(GROUPS), run(LINE)];
    expect(quiet([a, b], [run(LINE), run(GROUPS)])).toEqual(["order"]);
    expect(quiet([a], [run(GROUPS, {}, {}, {}, { title: "Table 4", why: "because" })])).toEqual(["titles", "drafts"]);
    expect(quiet([a], [run(GROUPS, {}, { tables: times(1 + 2e-7), rVersion: "4.5.1" })])).toEqual(["digits", "r"]);
  });

  it("the order of the columns in the question, and of the rows in a table", () => {
    const turned = TABLES.map((t) => ({ ...t, rows: [...t.rows].reverse() }));
    expect(quiet([run(LINE)], [run({ ...LINE, variables: ["V3", "V1"] }, {}, { tables: turned })])).toEqual([]);
    // "A and B" is "B and A", with the difference the other way round.
    const two = (names: string[], cells: number[]) => ({ tables: [table("pairs", [["V1|V3", names, cells]], ["diff", "ci_low", "ci_high"])] });
    const pair = request("correlation", { variables: ["V1", "V3"] });
    expect(quiet([run(pair, {}, two(["age", "trust"], [0.5, 0.1, 0.9]))], [run({ ...pair, variables: ["V3", "V1"] }, {}, two(["trust", "age"], [-0.5, -0.9, -0.1]))])).toEqual([]);
  });

  it("the words that the page adds to a column, and another saving of the file", () => {
    const words = (coded: string) => ({ words: { ...NO_PREPARATION.words, coded } });
    const named = (name: string) => ({ tables: [table("m", [["C4", [name], [1, 2]]])] });
    const asked = request("compare_groups", { outcome: "C4", group: "V2" });
    expect(quiet([run(asked, { ...codings(1), ...words("number") }, named("score (number)"))], [run(asked, { ...codings(1), ...words("رقم") }, named("score (رقم)"))])).toEqual([]);
    expect(quiet([run(GROUPS)], [run(GROUPS, {}, {}, { sha256: "two" })])).toEqual(["saved"]);
    expect(quiet([run(GROUPS)], [run(GROUPS, {}, {}, { source: { type: "file", path: "/else/f.csv" } })])).toEqual(["moved"]);
  });

  it("another name of an axis, and another place of it in the list", () => {
    const named = (name: string) => ({ tables: [table("m", [["S1", [name], [1, 2]]])] });
    const [a, b] = [{ ...TRUST }, { ...TRUST, key: "S2", name: "Stress", items: ["V5", "V1"] }];
    const before = run(SCORE, { axes: [a, b] }, named("Trust"));
    expect(quiet([before], [run(SCORE, { axes: [{ ...a, name: "Confidence" }, b] }, named("Confidence"))])).toEqual(["names"]);
    expect(quiet([before], [run({ ...SCORE, outcome: "S2" }, { axes: [{ ...b, key: "S1" }, { ...a, key: "S2" }] }, named("Trust"))])).toEqual([]);
  });

  it("real tables whose columns were asked for in another order", () => {
    const real = (sample as unknown as Record<string, DataAnalysisResult>).correlations;
    const back = real.tables.map((t) => {
      const order = t.columns.some((c) => c.names.length > 0) ? t.columns.map((_, i) => t.columns.length - 1 - i) : t.columns.map((_, i) => i);
      return { ...t, columns: order.map((i) => t.columns[i]), rows: [...t.rows].reverse().map((r) => ({ label: { key: r.label.key.split("|").reverse().join("|"), names: [...r.label.names].reverse() }, cells: order.map((i) => r.cells[i]) })) };
    });
    const asked = request("correlation", { variables: ["V1", "V3", "V4"] });
    expect(quiet([run(asked, {}, { tables: real.tables })], [run({ ...asked, variables: ["V4", "V3", "V1"] }, {}, { tables: back })])).toEqual([]);
  });
});

const SAMPLE = sample as unknown as Record<string, DataAnalysisResult>;
const copy = <T,>(x: T): T => structuredClone(x);
const cellOf = (r: DataAnalysisResult, id: string, column: string, row = 0) => {
  const t = r.tables.find((x) => x.id === id)!;
  return [t.rows[row].cells, t.columns.findIndex((c) => c.key === column)] as const;
};
const altered = (r: DataAnalysisResult, id: string, column: string, by = 1.2) => {
  const now = copy(r);
  const [cells, at] = cellOf(now, id, column);
  cells[at] = cells[at]! * by;
  return now;
};
/** A real result as an entry, with the question it is taken to answer. */
const held = (r: DataAnalysisResult, asked: Partial<DataAnalysisRequest> = {}, made = true): AnalysisItem => {
  const item = run(request(r.analysis, asked), {}, { ...r, engine: ENGINE, fileSha256: "one" });
  return made ? item : { ...item, made: null };
};
const one = (before: AnalysisItem, after: AnalysisItem) => compare([before], [after]).pairs[0];

describe("an order explains only what goes by it", () => {
  it("exchanged numbers are other numbers, also where the question names its columns in another order", () => {
    const now = copy(SAMPLE.regression);
    const t = now.tables.find((x) => x.id === "coefficients")!;
    [t.rows[1].cells, t.rows[2].cells] = [t.rows[2].cells, t.rows[1].cells];
    const [asked, back] = [["V1", "V3"], ["V3", "V1"]].map((variables) => ({ outcome: "V4", variables }));
    expect(one(held(SAMPLE.regression, asked), held(SAMPLE.regression, back)).numbers).toBe("same");
    expect(one(held(SAMPLE.regression, asked), held(now, back))).toMatchObject({ numbers: "other", isUnexplained: true });
  });

  it("takes the two factors of a table in either order", () => {
    const now = copy(SAMPLE.two_way);
    const t = now.tables.find((x) => x.id === "between_effects")!;
    const both = t.rows.find((r) => r.label.names.length === 2)!;
    both.label = { key: both.label.key.split("|").reverse().join("|"), names: [...both.label.names].reverse() };
    expect(one(held(SAMPLE.two_way), held(now)).numbers).toBe("same");
  });

  it("a difference that is turned has the other sign, and an arrow is never turned", () => {
    const turned = (id: string, cells: (at: ResultTable, row: ResultTable["rows"][number]) => (number | null)[]) => {
      const now = copy(id === "pls_paths" ? SAMPLE.pls : SAMPLE.anova);
      const t = now.tables.find((x) => x.id === id)!;
      const [r] = t.rows;
      r.label = { key: r.label.key.split("|").reverse().join("|"), names: [...r.label.names].reverse() };
      r.cells = cells(t, r);
      return held(now);
    };
    const flip = (t: ResultTable, r: ResultTable["rows"][number]) => {
      const of = (key: string) => r.cells[t.columns.findIndex((c) => c.key === key)];
      return t.columns.map(({ key }, i) => (key === "diff" ? -r.cells[i]! : key === "ci_low" ? -of("ci_high")! : key === "ci_high" ? -of("ci_low")! : r.cells[i]));
    };
    expect(one(held(SAMPLE.anova), turned("games_howell", flip)).numbers).toBe("same");
    expect(one(held(SAMPLE.anova), turned("games_howell", (_, r) => r.cells)).isUnexplained).toBe(true);
    expect(one(held(SAMPLE.pls), turned("pls_paths", (_, r) => r.cells)).isUnexplained).toBe(true);
  });

  it("names the order of the columns where the calculation goes by it", () => {
    const [asked, back] = [["V1", "V3", "V4"], ["V4", "V3", "V1"]].map((variables) => ({ variables }));
    const halves = one(held(SAMPLE.steady_once, asked), held(altered(SAMPLE.steady_once, "halves", "r"), back));
    expect([halves.causes, halves.isUnexplained]).toEqual([[{ what: "places" }], false]);
    // The very same change in the same order, and a number that no order moves.
    expect(one(held(SAMPLE.steady_once, asked), held(altered(SAMPLE.steady_once, "halves", "r"), asked)).isUnexplained).toBe(true);
    expect(one(held(SAMPLE.steady_once, asked), held(altered(SAMPLE.steady_once, "omega", "omega"), back)).isUnexplained).toBe(true);
    // The first item of an axis sets the scale of a model. The standardised numbers stay.
    const model = (items: string[]) => ({ structure: { constructs: [{ name: "A", items }, { name: "B", items: ["V4", "V5"] }], paths: [[0, 1]] } as never });
    expect(one(held(SAMPLE.sem, model(["V1", "V3"])), held(altered(SAMPLE.sem, "sem_paths", "b"), model(["V3", "V1"]))).causes).toEqual([{ what: "places" }]);
    expect(one(held(SAMPLE.sem, model(["V1", "V3"])), held(altered(SAMPLE.sem, "sem_paths", "beta"), model(["V3", "V1"]))).isUnexplained).toBe(true);
    expect(one(held(SAMPLE.sem, model(["V1", "V3"])), held(altered(SAMPLE.sem, "sem_test", "p"), model(["V3", "V1"]))).isUnexplained).toBe(true);
    // The same item is still the first one.
    expect(one(held(SAMPLE.sem, model(["V1", "V3", "V2"])), held(altered(SAMPLE.sem, "sem_paths", "b"), model(["V1", "V2", "V3"]))).isUnexplained).toBe(true);
    // The people with complete answers are not filled in.
    const model2 = SAMPLE.missing_answers.tables.find((t) => t.id === "missing_model")!;
    const at = (key: string) => {
      const now = copy(SAMPLE.missing_answers);
      const row = now.tables.find((t) => t.id === "missing_model")!.rows[model2.rows.findIndex((r) => r.label.key === key)];
      row.cells[model2.columns.findIndex((c) => c.key === "r2")]! *= 1.1;
      return one(held(SAMPLE.missing_answers, asked), held(now, back));
    };
    expect([at("filled").causes, at("left_out").isUnexplained]).toEqual([[{ what: "places" }], true]);
  });

  it("tells what goes by a place from what it says", () => {
    const rows = (id: string, columns: string[], all: [string, string[], number[]][]) => ({ tables: [table(id, all, columns)] });
    // Of 45 people 30 took tea before coffee, so 15 took coffee before tea.
    const chosen = (names: string[], n: number, percent: number) => run(request("preferences", { variables: ["V1", "V3"] }), {}, rows("prefer_pairs", ["n", "first_n", "first_percent", "p"], [[names.join("|"), names, [45, n, percent, 0.03]]]));
    expect(one(chosen(["tea", "coffee"], 30, 66.66667), chosen(["coffee", "tea"], 15, 33.33333)).numbers).not.toBe("other");
    expect(one(chosen(["tea", "coffee"], 30, 66.66667), chosen(["coffee", "tea"], 30, 66.66667)).isUnexplained).toBe(true);
    // Two judges who changed places.
    const judges = (variables: string[], cells: number[][]) => {
      const level = (i: number) => ({ key: `${variables[0]}=${i + 1}`, names: [`${i + 1}`] });
      return run(request("raters", { variables }), {}, { tables: [{ id: "judge_table", subject: null, columns: cells[0].map((_, i) => ({ ...level(i), key: `count|${level(i).key}` })), rows: cells.map((c, i) => ({ label: level(i), cells: c })) }] });
    };
    expect(one(judges(["V1", "V3"], [[6, 3], [4, 15]]), judges(["V3", "V1"], [[6, 4], [3, 15]]))).toMatchObject({ numbers: "same", causes: [], isUnexplained: false });
    expect(one(judges(["V1", "V3"], [[6, 3], [4, 15]]), judges(["V3", "V1"], [[6, 3], [4, 15]])).isUnexplained).toBe(true);
    // Routes are numbered by the order of the columns between.
    const routes = (mediators: string[], b: number[], gap: number) =>
      run(request("mediation", { outcome: "V4", model: { focal: "V1", mediators, moderator: null, serial: false } }), {}, { tables: [
        table("indirect", mediators.map((m, i) => [`V1|${m}|V4`, ["age", m, "score"], [b[i]]]), ["b"]), table("route_contrasts", [["route1-route2", [], [gap]]], ["b"]),
      ] });
    expect(one(routes(["V3", "V5"], [0.4, 0.1], 0.3), routes(["V5", "V3"], [0.1, 0.4], -0.3)).numbers).toBe("same");
    expect(one(routes(["V3", "V5"], [0.4, 0.1], 0.3), routes(["V5", "V3"], [0.1, 0.4], 0.3)).isUnexplained).toBe(true);
  });

  it("does not fill a number that is gone from a whole table", () => {
    const now = copy(SAMPLE.correlations);
    now.tables.find((t) => t.id === "correlation_matrix")!.rows[0].cells[1] = null;
    expect(one(held(SAMPLE.correlations), held(now)).isUnexplained).toBe(true);
  });

  it("takes an axis whose items stand in another order for the same axis", () => {
    expect(said(run(SCORE, { axes: [TRUST] }), run(SCORE, { axes: [{ ...TRUST, items: ["V4", "V1", "V3"] }] }))).toEqual([]);
  });

  it("reads a table that counts answers the other way round", () => {
    const counts = (rows: string, columns: string, all: number[][]): ResultTable => {
      const total = (r: number[]) => r.reduce((a, b) => a + b, 0);
      const level = (of: string, i: number) => ({ key: `${of}=${i + 1}`, names: [`${of} ${i + 1}`] });
      const cells = (r: number[]) => [...r.flatMap((n) => [n, (100 * n) / total(r)]), total(r)];
      const sums = all[0].map((_, i) => total(all.map((r) => r[i])));
      return {
        id: "crosstab", subject: null, columns: [...all[0].flatMap((_, i) => ["count", "percent"].map((k) => ({ ...level(columns, i), key: `${k}|${level(columns, i).key}` }))), { key: "n", names: [] }],
        rows: [...all.map((r, i) => ({ label: level(rows, i), cells: cells(r) })), { label: { key: "total", names: [] }, cells: cells(sums) }],
      };
    };
    const asked = (outcome: string, group: string, t: ResultTable) => run(request("association", { outcome, group }), {}, { analysis: "association", outcome, group, tables: [t] });
    const before = asked("V2", "V5", counts("V2", "V5", [[26, 24], [23, 27], [24, 26]]));
    const back = counts("V5", "V2", [[26, 23, 24], [24, 27, 26]]);
    expect(one(before, asked("V5", "V2", back))).toMatchObject({ numbers: "same", causes: [], isUnexplained: false });
    expect(one({ ...before, made: null }, { ...asked("V5", "V2", back), made: null })).toMatchObject({ numbers: "same", isUnexplained: false });
    expect(one(before, asked("V5", "V2", counts("V5", "V2", [[26, 23, 25], [24, 27, 26]]))).isUnexplained).toBe(true);
    // A share that does not follow from its counts.
    back.rows[0].cells[1] = 50;
    expect(one(before, asked("V5", "V2", back)).isUnexplained).toBe(true);
  });

  it("hears every kind of number of every kind of result", () => {
    const silent: string[] = [];
    for (const [name, result] of Object.entries(SAMPLE)) {
      expect(one(held(result), held(copy(result))), name).toMatchObject({ numbers: "same", causes: [], isUnexplained: false });
      for (const [i, t] of result.tables.entries()) {
        if (["group_ranges", "group_dots"].includes(t.id)) continue;
        for (const [k, { key }] of t.columns.entries()) {
          const row = t.rows.findIndex((r) => r.cells[k] !== null && Math.abs(r.cells[k]!) > 1e-6);
          if (row < 0) continue;
          const now = copy(result);
          now.tables[i].rows[row].cells[k]! *= 1.03;
          const pair = one(held(result), held(now));
          const isTyped = result.analysis === "published" && pair?.causes[0]?.what === "typed";
          if (!pair?.isUnexplained && !isTyped) silent.push(`${name} ${t.id}.${key}`);
        }
      }
    }
    expect(silent).toEqual([]);
  });
});

describe("results that hold other results, and published ones", () => {
  const joined = (id: string, ...sources: [id: string, result: DataAnalysisResult][]): AnalysisItem => {
    const item = held({ ...SAMPLE.regression, analysis: "joined", tables: [], joined: { sources: sources.map(([i, result]) => ({ id: i, name: null, result })), picked: {} as never, digits: null, title: "", note: "" } }, {}, false);
    return { ...item, id };
  };
  const [A, B] = [SAMPLE.regression, SAMPLE.welch];
  const table = (before: OutputItem[], after: OutputItem[]) => compare(before, after).pairs.find((p) => p.before.id === "j")!;

  it("sounds the alarm for a number that differs only inside the table", () => {
    const now = altered(A, "coefficients", "b");
    expect(table([joined("j", ["a", A], ["b", B])], [joined("j", ["b", B], ["a", A])])).toMatchObject({ numbers: "same", causes: [], isUnexplained: false });
    expect(table([joined("j", ["a", A])], [joined("j", ["a", now])]).isUnexplained).toBe(true);
    // The result itself is as it was, so it says nothing about the number in the table.
    const own = (r: DataAnalysisResult, robust = false) => ({ ...held(r, { outcome: "V4", variables: ["V1"], robust }), id: "a" });
    expect(table([own(A), joined("j", ["a", A])], [own(A), joined("j", ["a", now])]).isUnexplained).toBe(true);
    expect(table([own(A), joined("j", ["a", A])], [own(now, true), joined("j", ["a", now])])).toMatchObject({ causes: [{ what: "sources" }], isUnexplained: false });
    // Another number than the one of the result.
    expect(table([own(A), joined("j", ["a", A])], [own(now, true), joined("j", ["a", altered(A, "coefficients", "b", 3)])]).isUnexplained).toBe(true);
  });

  it("names a source that was calculated in another way, and other results in the table", () => {
    expect(table([joined("j", ["a", A])], [joined("j", ["a", { ...A, robust: true }])]).causes).toMatchObject([{ what: "setting", setting: "robust" }]);
    expect(table([joined("j", ["a", A], ["b", B])], [joined("j", ["a", A])]).causes).toEqual([{ what: "inside" }]);
    expect(compare([joined("j", ["a", A])], [joined("j", ["b", B])])).toMatchObject({ pairs: [], gone: [{}], added: [{}] });
  });

  it("does not blame the typing for a number that the app calculated", () => {
    const studies = SAMPLE.studies_means;
    expect(one(held(studies), held(altered(studies, "meta_without", "effect")))).toMatchObject({ causes: [], isUnexplained: true });
    expect(one(held(studies), held(altered(altered(studies, "meta_studies", "effect"), "meta_model", "effect")))).toMatchObject({ causes: [{ what: "typed" }], isUnexplained: false });
    // A typed number moves what is calculated from it.
    expect(one(held(studies), held(altered(studies, "meta_studies", "effect")))).toMatchObject({ causes: [], isUnexplained: true });
    expect(one(held(SAMPLE.joint_model), held(altered(SAMPLE.joint_model, "joint_pooled", "r"))).isUnexplained).toBe(true);
    const named = JSON.parse(JSON.stringify(studies).replaceAll("A 2019", "Z 1999"));
    expect(one(held(studies), held(named)).causes).toEqual([{ what: "names", pairs: [["A 2019", "Z 1999"]] }]);
  });
});

it("tells results without their choices apart by what they say of themselves", () => {
  const old = (r: DataAnalysisResult) => held(r, {}, false);
  const { correlations } = SAMPLE;
  const elsewhere = JSON.parse(JSON.stringify(correlations).replace(/"names":\["([^"]+)"/g, '"names":["x $1"').replace(/, ?"([^"]+)"\]/g, ',"x $1"]'));
  expect(compare([old(correlations)], [old(elsewhere)]).pairs).toEqual([]);
  expect(one(old(correlations), old({ ...altered(correlations, "correlation_pairs", "r"), method: "kendall" }))).toMatchObject({ causes: [{ setting: "method" }], isUnexplained: false });
  expect(one(old(SAMPLE.regression), old({ ...altered(SAMPLE.regression, "coefficients", "se"), robust: true }))).toMatchObject({ causes: [{ setting: "robust" }], isUnexplained: false });
});

it("says one decision about several columns once, also where a result uses only some of them", () => {
  const all = ["V1", "V3", "V4"];
  const { pairs } = compare([run(GROUPS, codings(1, all)), run(LINE, codings(1, all))], [run(GROUPS, codings(2, all), other), run(LINE, { ...codings(2, all) }, other)]);
  expect(gathered(pairs).map((g) => [g.pairs.length, (g.cause as { names: string[] }).names])).toEqual([[2, ["score", "age", "trust"]]]);
  // What a result says of itself stays as it is.
  expect(pairs[0].causes).toMatchObject([{ names: ["score"] }]);
});

describe("which results belong together", () => {
  it("takes the nearest one, and says what only one run has", () => {
    const [plain, ranks] = [run(GROUPS), run({ ...GROUPS, ranks: true })];
    const { pairs, gone, added } = compare([plain, ranks], [run({ ...GROUPS, ranks: true }), run(GROUPS), run({ ...GROUPS, outcome: "V5" })]);
    expect(pairs.filter(isOther)).toEqual([]);
    expect([pairs.length, gone.length, added.length]).toEqual([2, 0, 1]);
    expect(compare([plain], []).gone).toHaveLength(1);
  });

  it("compares the numbers of a result without the choices behind it, and says so", () => {
    const old = { ...run(GROUPS), made: null };
    expect(compare([old], [run(GROUPS)]).pairs[0]).toMatchObject({ isUnknown: true, numbers: "same", isUnexplained: false });
    expect(compare([old], [run(GROUPS, {}, other)]).pairs[0]).toMatchObject({ isUnknown: true, numbers: "other" });
  });

  it("compares scripts by their code and what they gave, and leaves notes to the form", () => {
    const script = (code: string, out: string): OutputItem => ({ id: "s", kind: "script", title: null, addedAt: "", code, result: { status: "finished", blocks: [{ type: "text", text: out }], rVersion: "4" } }) as never;
    const pair = (a: OutputItem, b: OutputItem) => compare([a], [b]).pairs.map((p) => [p.causes.map((c) => c.what), p.isUnexplained]);
    expect(pair(script("1", "1"), script("1", "1"))).toEqual([[[], false]]);
    expect(pair(script("1", "1"), script("2", "2"))).toEqual([[["code"], false]]);
    expect(pair(script("1", "1"), script("1", "2"))).toEqual([[[], true]]);
    const on = (item: OutputItem, fileSha256: string) => ({ ...item, result: { ...(item as { result: object }).result, fileSha256 } }) as OutputItem;
    expect(pair(on(script("1", "1"), "one"), on(script("1", "2"), "two"))).toEqual([[["read"], false]]);
    expect(compare([on(script("1", "1"), "one")], [on(script("1", "1"), "two")]).pairs[0]).toMatchObject({ causes: [], isUnseen: true });
    const note = (text: string): OutputItem => ({ id: "n", kind: "text", title: null, addedAt: "", text });
    expect(compare([note("a")], [note("b")])).toMatchObject({ pairs: [], gone: [], added: [], form: ["notes"] });
  });
});

describe("the hypotheses", () => {
  const chapter = (...all: { id: string; text: string }[]) => ({ title: "", number: "", feminine: true, before: [], hypotheses: all.map((h) => ({ ...h, kind: "research", results: [], comment: "" })) }) as never;
  const of = (a: never, b: never) => compareRuns({ items: [], chapter: a }, { items: [], chapter: b }, [], "en").hypotheses.map((h) => [h.what, h.text]);
  it("are paired by their words, then by their place in the file", () => {
    expect(of(chapter({ id: "1", text: "A  leads to B" }), chapter({ id: "9", text: "A leads to B" }))).toEqual([]);
    expect(of(chapter({ id: "1", text: "A" }, { id: "2", text: "C" }), chapter({ id: "1", text: "B" }, { id: "3", text: "D" }))).toEqual([["words", "B"], ["added", "D"], ["gone", "C"]]);
  });

  it("says that a decision changed although the numbers are the same, because only the newer rules noticed an impossible model", () => {
    const sem = sample.sem as unknown as DataAnalysisResult;
    const text = "Ease raises satisfaction";
    const link = (itemId: string) => ({ itemId, findings: null, expected: 1, skip: [] });
    const asked = request("sem", { structure: sem.structure as never });
    const model = (engine: number, notes: string[] = [], tables = sem.tables, id = "m") => {
      const item = run(asked, {}, {}, {}, { id });
      return { ...item, result: { ...sem, engine, tables, notes: [...sem.notes, ...notes.map((code) => ({ code, detail: { key: "", names: ["Ease"] } }))] } } as AnalysisItem;
    };
    const said = (before: AnalysisItem[], after: AnalysisItem[], expected = 1) => {
      const chapter = (all: AnalysisItem[], way: number) => ({ title: "", number: "", feminine: false, before: [], hypotheses: [{ id: "h", text, kind: "research", results: all.map((i) => ({ ...link(i.id), expected: way })), comment: "" }] }) as never;
      const { pairs, hypotheses, form } = compareRuns({ items: before, chapter: chapter(before, 1) }, { items: after, chapter: chapter(after, expected) }, [], "en");
      return { causes: pairs.map((p) => p.causes.map((c) => c.what)), numbers: pairs.map((p) => p.numbers), found: hypotheses, form };
    };
    const BAD = ["axes_impossible_together"];
    // In whichever order the two are laid beside each other.
    for (const [b, a] of [[model(13), model(14, BAD)], [model(14, BAD), model(13)]]) {
      const { causes, numbers, found, form } = said([b], [a]);
      expect([causes, numbers, form]).toEqual([[["check"]], ["same"], []]);
      expect(found).toMatchObject([{ what: "decision", byCheck: "same" }]);
      expect(sayHypothesis(found[0], "en", false)).toMatch(/Cannot be judged from this result.*The numbers of the model are the same in both runs\. Only the newer version/);
      expect(sayHypothesis(found[0], "ar", false)).toContain("أرقام النموذج واحدة في التشغيلين");
    }
    // The older rules saw it too, or the newer ones see nothing.
    expect(said([model(13, BAD)], [model(14, BAD)])).toMatchObject({ causes: [[]], found: [], form: ["rules"] });
    expect(said([model(13)], [model(14)])).toMatchObject({ causes: [[]], found: [], form: ["rules"] });
    // Other numbers can be the reason themselves.
    const others = sem.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c === null ? c : c * 1.1)) })) }));
    const moved = said([model(13)], [model(14, BAD, others)]);
    expect([moved.causes[0].includes("check"), moved.found[0].byCheck]).toEqual([false, undefined]);
    // Only the last digits.
    const digits = said([model(13)], [model(14, BAD, sem.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c === null ? c : c * (1 + 1e-10))) })) })))]);
    expect([digits.numbers, digits.found.map((h) => h.byCheck)]).toEqual([["digits"], ["digits"]]);
    expect(sayHypothesis(digits.found[0], "en", false)).toContain("the same in both runs, apart from their last digits.");
    // Each hypothesis goes by its own result.
    const near = sem.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c) => (c === null ? c : c * (1 + 1e-10))) })) }));
    const chapter = { title: "", number: "", feminine: false, before: [], hypotheses: ["m", "n"].map((id) => ({ id, text: `${text} (${id})`, kind: "research", results: [link(id)], comment: "" })) } as never;
    const two = compareRuns({ items: [model(13), model(13, [], sem.tables, "n")], chapter }, { items: [model(14, BAD), model(14, BAD, near, "n")], chapter }, [], "en");
    expect(two.hypotheses.map((h) => h.byCheck)).toEqual(["same", "digits"]);
    // What the person said of the rows since then is another reason, in whichever run and order.
    const ROWS = "rows_not_apart";
    for (const [b, a] of [[model(13), model(14, [...BAD, ROWS])], [model(14, [...BAD, ROWS]), model(13)], [model(13, [ROWS]), model(14, BAD)], [model(14, BAD), model(13, [ROWS])]]) {
      const { causes, found } = said([b], [a]);
      expect(causes[0]).toContain("check");
      expect(found.map((h) => h.byCheck).filter(Boolean)).toEqual([]);
    }
    // A copy that the check never reached does not take the place of the result itself.
    const copied = said([model(13)], [model(13, [], sem.tables, "n"), model(14, BAD)]);
    expect(copied.causes).toEqual([["check"]]);
    // Another direction was chosen beside the result as well, and a second result decides: the check alone is not why.
    const both = said([model(13), model(14, [], sem.tables, "n")], [model(14, BAD), model(14, [], sem.tables, "n")], -1);
    expect(both.found.map((h) => h.byCheck)).toEqual([undefined]);
  });

  it("names a part of a model that only the newer rules found impossible, and blames no decision on it", () => {
    const [sem, fair] = [sample.sem, sample.unfair] as unknown as DataAnalysisResult[];
    const model = (from: DataAnalysisResult, engine: number, notes: [string, string][] = []) => {
      const structure = { ...from.structure!, constructs: [...from.structure!.constructs, ...from.structure!.constructs].slice(0, 3) };
      const item = run(request(from.analysis, { structure: from.structure as never }), {}, {}, {}, { id: "m" });
      return { ...item, result: { ...from, structure, engine, notes: [...from.notes, ...notes.map(([code, key]) => ({ code, detail: { key, names: [] } }))] } } as AnalysisItem;
    };
    const cases = [["measures", sem, ["measures_impossible", ""]], ["errors", fair, ["impossible_step", "strict"]]] as [string, DataAnalysisResult, [string, string]][];
    for (const [part, from, bad] of cases) {
      for (const [b, a] of [[model(from, 13), model(from, 14, [bad])], [model(from, 14, [bad]), model(from, 13)]]) {
        const { pairs, form } = compare([b], [a]);
        expect([pairs[0].causes, pairs[0].numbers, form], part).toEqual([[{ what: "check", part }], "same", []]);
        expect(sayCause(pairs[0].causes[0], "en")).toContain("The other numbers do not come from it");
        expect(sayCause(pairs[0].causes[0], "ar")).toContain(part === "measures" ? "نموذج القياس وحده" : "تساوي أخطاء الفقرات");
      }
      expect(compare([model(from, 13, [bad])], [model(from, 14, [bad])]).pairs[0].causes, part).toEqual([]);
      expect(compare([model(from, 13)], [model(from, 14)]).pairs[0].causes, part).toEqual([]);
    }
  });
});
