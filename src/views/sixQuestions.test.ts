import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, ResultTable } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, readMatters, readSession, signItems, questionOf, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { readOutputs } from "./outputs";
import { NO_PUBLISHED, addMeasure, readChecks, readPublished, readTyped, removeMeasure } from "./publishedNumbers";
import { rowsWithSigns } from "./SignsPanel";
import { verdictOf } from "./sixReport";
import { useDataAnalysis } from "./useDataAnalysis";
import { withoutReport } from "./withoutReport";

const word = (key: string) => ({ key, names: [] as string[] });
const named = (key: string, ...names: string[]) => ({ key, names });
const table = (id: string, columns: string[], rows: [string | ReturnType<typeof named>, ...(number | null)[]][]): ResultTable => ({
  id, subject: null, columns: columns.map(word), rows: rows.map(([l, ...cells]) => ({ label: typeof l === "string" ? word(l) : l, cells })),
});
const base: DataAnalysisResult = {
  analysis: "compare_groups", method: "pearson", outcome: "Score", group: "Group", tables: [], notes: [], completeRows: false, robust: false, missingCodes: [],
  preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 80, rowsTotal: 80, fileName: "a.csv", sheet: null, fileSha256: "0123456789abcdef", rVersion: "4.6.2", appVersion: "0.1.0", ranAt: "2026-12-25T00:00:00Z",
};
const note = (code: string, detail = "") => ({ code, detail: word(detail) });
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n");

const column = (key: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name: key, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const data = (columns: DataColumn[]): DatasetSummary => ({ token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: null, rows: 90, preview: [], columns });
const ask = (d: DatasetSummary, choices: Partial<Choices>) => readChoices(d, { ...NO_CHOICES, ...choices }).request;

describe("two people about one thing", () => {
  const result = (curve: number, curveP: number, tilt: number, tiltP: number, topP = 0.5, bothP = 0.001): DataAnalysisResult => ({
    ...base, analysis: "agreement", outcome: "Trust", group: null, model: { focal: "Expected", moderator: "Found", mediators: [], serial: false },
    notes: [note("shared_middle", "3.2")],
    tables: [
      table("agreement_tests", ["r2", "f", "df1", "df2", "p"], [["both_people", 0.3, 9, 5, 70, bothP], ["beyond_lines", 0.1, 5, 3, 70, 0.01], ["top_on_agreement", null, 1, 2, 70, topP]]),
      table("agreement_lines", ["b", "p"], [["first_alone", 0.2, 0.3], ["second_alone", 0.4, 0.01], ["first_minus_second", -0.2, 0.4], ["agree_slope", 0.6, 0.02], ["differ_slope", tilt, tiltP], ["differ_curve", curve, curveP]]),
      table("agreement_groups", ["n", "percent", "mean"], [["first_higher", 20, 25, 3.1], ["about_equal", 40, 50, 4.2], ["second_higher", 20, 25, 3.3]]),
      table("surface", ["first_says", "second_says", "expected"], [["square1_2", 1, 2, null], ["square2_2", 2, 2, 4], ["square1_1", 1, 1, 3], ["square2_1", 2, 1, 3.5]]),
    ],
  });

  it("says that agreement is best only when nothing speaks against it", () => {
    expect(text(result(-0.5, 0.001, 0.1, 0.6))).toContain("fits the idea that agreement is best");
    expect(text(result(-0.5, 0.001, 0.1, 0.6, 0.01))).toContain("agreement is not the whole story");
    expect(text(result(0.5, 0.001, 0.1, 0.6))).toContain("the opposite of the idea");
    expect(text(result(-0.5, 0.2, 0.1, 0.6))).toContain("no sufficient evidence that agreement between them matters");
  });

  it("names the person who is higher in the better direction, and stops when nothing is related", () => {
    expect(text(result(-0.5, 0.2, 0.4, 0.01))).toContain("higher when “Expected” is above “Found”");
    expect(text(result(-0.5, 0.2, -0.4, 0.01))).toContain("higher when “Found” is above “Expected”");
    const none = text(result(-0.5, 0.001, 0.4, 0.01, 0.5, 0.3));
    expect(none).toContain("does not prove that there is none");
    expect(none).not.toContain("Agreement matters");
  });

  it("shows the surface as a grid with the names of the two people, in both languages", () => {
    const report = buildReport(result(-0.5, 0.001, 0.1, 0.6), "ar");
    const grid = report.tables.find((t) => t.title.includes("لكل إجابتين"))!;
    expect(grid.headers).toEqual(["", "1", "2"]);
    expect(grid.rows).toEqual([["2", "", "4.000"], ["1", "3.000", "3.500"]]);
    expect(report.tables.find((t) => t.title.includes("مدى"))!.rows[0][0]).toBe("Expected أعلى");
    const figure = report.figures![0];
    expect(figure.type === "surface" && figure.cells[1].map((c) => c?.value ?? null)).toEqual([null, 4]);
  });

  it("asks for two different amounts and finds them again in the request", () => {
    const d = data([column("V1"), column("V2"), column("V3"), column("V4", { distinct: 2 })]);
    expect(ask(d, { kind: "agreement", outcome: "V3", focal: "V1", moderator: "V4" })).toBeNull();
    expect(ask(d, { kind: "agreement", outcome: "V3", focal: "V1", moderator: "V2", robust: true })).toMatchObject({ robust: true, model: { focal: "V1", moderator: "V2" } });
  });
});

describe("no difference, or not enough information", () => {
  const compared = (low: number, high: number, matters?: number): DataAnalysisResult => ({
    ...base, matters: matters ?? null,
    tables: [
      table("group_stats", ["n", "mean"], [[named("V2=1", "A"), 40, 3], [named("V2=2", "B"), 40, 3]]),
      table("t_test", ["t", "p", "diff", "ci_low", "ci_high"], [["welch", 1, 0.2, (low + high) / 2, low, high], ["equal", 1, 0.2, 0, -9, 9]]),
    ],
  });

  it("reads the interval against the smallest difference that matters", () => {
    expect([verdictOf(0.5, 1, 0.5), verdictOf(-1, -0.5, 0.5), verdictOf(-0.4, 0.4, 0.5), verdictOf(-0.5, 0.4, 0.5), verdictOf(0.2, 0.7, 0.5)]).toEqual(["matters", "matters", "small", "unknown", "unknown"]);
    expect(text(compared(-0.2, 0.3, 0.5))).toContain("There is no difference that matters to you");
    expect(text(compared(0.1, 0.3, 0.5))).toContain("too small to matter to you");
    expect(text(compared(-0.2, 0.9, 0.5))).toContain("not possible to tell yet");
    expect(text(compared(0.6, 0.9, 0.5))).toContain("The difference matters");
  });

  it("without a limit it speaks only when the interval includes zero", () => {
    expect(text(compared(-0.2, 0.9))).toContain("The 95% confidence interval for the difference runs from -0.200 to 0.900.");
    expect(text(compared(0.2, 0.9))).not.toContain("confidence interval");
  });

  it("is asked only of averages and correlations, and must be possible", () => {
    const c = (patch: Partial<Choices>) => readMatters({ ...NO_CHOICES, matters: "0.5", ...patch });
    expect([c({ kind: "compare_groups" }), c({ kind: "compare_groups", ranks: true }), c({ kind: "regression" }), c({ kind: "correlation" })]).toEqual([0.5, null, null, 0.5]);
    expect([c({ kind: "correlation", matters: "1" }), c({ kind: "repeated", matters: "0" }), c({ kind: "repeated", matters: "-1" })]).toEqual(["wrong", "wrong", "wrong"]);
    const d = data([column("V1"), column("V2")]);
    expect(ask(d, { kind: "correlation", chosen: ["V1", "V2"], matters: "2" })).toBeNull();
    expect(ask(d, { kind: "correlation", chosen: ["V1", "V2"], matters: "0.2" })?.matters).toBe(0.2);
  });

  it("opens work that was saved before the question existed", () => {
    const old: Partial<typeof NO_CHOICES> = { ...NO_CHOICES };
    delete old.matters;
    const saved = readSession({ v: 1, source: { type: "sample", locale: "ar" }, fileName: "f", savedAt: "x", columns: [], choices: old });
    expect(saved?.choices.matters).toBe("");
  });
});

describe("who really answered", () => {
  const signs: DataAnalysisResult = {
    ...base, analysis: "answer_signs", outcome: null, group: null, notes: [note("run_limit", "6")],
    tables: [
      table("sign_counts", ["n", "percent"], [["same_answer", 2, 2.5], ["against_itself", 1, 1.25], ["unusual", 1, 1.25], ["any_sign", 3, 3.75], ["two_signs", 1, 1.25]]),
      table("signed_people", ["signs", "longest", "same", "against", "odd"], [["row17", 2, 13, 1, 1, 0], ["row4", 1, 9, 1, 0, null], ["row60", 1, 3, 0, 0, 1]]),
    ],
  };

  it("never calls a sign proof, and names the rows of the file", () => {
    const report = buildReport(signs, "ar");
    expect(report.paragraphs.join()).toContain("وليست دليلًا");
    const people = report.tables.find((t) => t.title.includes("الأشخاص"))!;
    expect(people.rows[0]).toEqual(["الصف 17", "2", "13", "نعم", "نعم", ""]);
    expect([rowsWithSigns(signs, 1), rowsWithSigns(signs, 2)]).toEqual([[17, 4, 60], [17]]);
  });

  it("offers the questions as people answered them, also when two people share a row", () => {
    const single = data([column("V1"), column("V2", { kind: "text" }), column("C2"), column("R2"), column("S1")]);
    expect(signItems(single).map((c) => c.key)).toEqual(["V1", "C2"]);
    expect([questionOf("R2", signItems(single)), questionOf("R1", signItems(single)), questionOf("V1", [])]).toEqual(["C2", "V1", "V1"]);
    const joined = { unit: "u", role: "r", roles: ["One", "Two"] as [string, string], units: 9, leftOut: [], leftOutTotal: 0, otherRows: 0, fileColumns: [] };
    const pairs = { ...data([column("V1a", { name: "Q (One)" }), column("V1b", { name: "Q (Two)" }), column("S1a")]), joined };
    expect(signItems(pairs).map((c) => [c.key, c.name])).toEqual([["V1", "Q"]]);
    expect(questionOf("R1a", signItems(pairs))).toBe("V1");
  });

  it("sends the questions in the order of the file, eight at least", () => {
    const d = data(Array.from({ length: 9 }, (_, i) => column(`V${i + 1}`)));
    const keys = d.columns.map((c) => c.key);
    expect(ask(d, { kind: "answer_signs", chosen: [...keys].reverse() })?.variables).toEqual(keys);
    expect(ask(d, { kind: "answer_signs", chosen: keys.slice(0, 7) })).toBeNull();
  });

  it("shows which conclusions change without them", () => {
    const run = (p1: number, r2: number): DataAnalysisResult => ({
      ...base, analysis: "correlation", outcome: null, group: null,
      tables: [table("correlation_pairs", ["r", "p", "n"], [[named("V1|V2", "A", "B"), 0.2, p1, 80], [named("V1|V3", "A", "C"), r2, 0.01, 80]])],
    });
    const changed = withoutReport(run(0.04, 0.3), { ...run(0.06, 0.28), rowsUsed: 77 }, "en");
    expect(changed.paragraphs[0]).toBe("The conclusion changes without them in: A - B.");
    expect(changed.tables[0].rows[0]).toEqual(["A - B", "0.200", ".040", "Yes", "0.200", ".060", "No"]);
    expect(withoutReport(run(0.04, 0.3), run(0.03, 0.28), "en").paragraphs[0]).toContain("stay the same");
    // A clear relationship that turned round is a change too.
    expect(withoutReport(run(0.04, 0.3), run(0.03, -0.3), "en").paragraphs[0]).toContain("A - C");
  });

  it("repeats the last main analysis without them, and leaves the data alone", async () => {
    const d = data(Array.from({ length: 9 }, (_, i) => column(`V${i + 1}`)));
    vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
    vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
    vi.spyOn(api, "openSampleDataset").mockResolvedValue(d);
    const run = vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r: DataAnalysisRequest) => ({ ...base, analysis: r.analysis, leftOut: r.leaveOut ?? [] }));
    const onResult = vi.fn();
    const { result: s } = renderHook(() => useDataAnalysis({ onResult, onDraft: () => {} }));
    await act(async () => void (await s.current.openSample("en")));
    act(() => s.current.change({ kind: "correlation", chosen: ["V1", "V2"] }));
    await act(async () => s.current.run());
    act(() => s.current.change({ kind: "answer_signs", chosen: d.columns.map((c) => c.key) }));
    await act(async () => s.current.run());
    expect(s.current.main?.request.analysis).toBe("correlation");
    await act(async () => s.current.compareWithout([17, 4]));
    expect(run.mock.lastCall![0]).toMatchObject({ analysis: "correlation", variables: ["V1", "V2"], leaveOut: [17, 4] });
    expect(s.current.without?.leftOut).toEqual([17, 4]);
    expect(onResult.mock.lastCall![1]).toBe("beside");
    // The page still shows the signs, and new choices take the comparison away.
    expect(s.current.result?.analysis).toBe("answer_signs");
    act(() => s.current.change({ chosen: d.columns.slice(1).map((c) => c.key) }));
    expect(s.current.without).toBeNull();
    // A limit belongs to one kind of analysis.
    act(() => s.current.change({ kind: "correlation", matters: "0.1" }));
    act(() => s.current.change({ kind: "repeated" }));
    expect(s.current.choices.matters).toBe("");
  });

  it("says in the title and below which people one result does without", () => {
    const report = buildReport({ ...signs, analysis: "descriptives", tables: [], leftOut: [4, 17] }, "en");
    expect(report.title).toContain("(without 2 people)");
    expect(report.footnotes.join()).toContain("without 2 rows of the file, for comparison: 4, 17");
  });
});

describe("shares and turning points", () => {
  const shares = (p: number, low: number): DataAnalysisResult => ({
    ...base, analysis: "importance", group: null, notes: [note("boot_samples", "2000"), note("boot_seed", "1")],
    tables: [
      table("importance", ["share_percent", "ci_low_percent", "ci_high_percent", "of_explained_percent", "leads_percent"], [[named("V1", "Help"), 20, 10, 30, 66.7, 88], [named("V2", "Price"), 10, 2, 20, 33.3, 12], ["together", 30, null, null, 100, null]]),
      table("model_fit", ["r2", "f", "df1", "df2", "p"], [[named("V9", "Score"), 0.3, 9, 2, 77, p]]),
      table("importance_gap", ["difference_percent", "ci_low_percent", "ci_high_percent"], [[named("V1|V2", "Help", "Price"), 10, low, 20]]),
    ],
  });

  it("names the largest share, how sure its lead is, and calls nothing a cause", () => {
    expect(text(shares(0.001, 1))).toContain("Its lead over “Price” is clear");
    expect(text(shares(0.001, -1))).toContain("“Help” came first in 88.0%");
    expect(text(shares(0.2, 1))).toContain("do not rely on their shares");
    expect(text(shares(0.2, 1))).not.toContain("largest");
    expect(text(shares(0.001, 1))).toContain("not a cause");
  });

  it("takes two to ten factors", () => {
    const d = data(Array.from({ length: 12 }, (_, i) => column(`V${i + 1}`)));
    const pick = (n: number) => ask(d, { kind: "importance", outcome: "V12", chosen: d.columns.slice(0, n).map((c) => c.key) });
    expect([pick(1), pick(11)]).toEqual([null, null]);
    expect(pick(10)?.variables).toHaveLength(10);
  });

  const turn = (p: number): DataAnalysisResult => ({
    ...base, analysis: "turning", group: null, outcome: "Marks", model: { focal: "Hours", mediators: [], moderator: null, serial: false }, notes: [note("boot_samples", "2000"), note("boot_seed", "1"), note("small_for_turn", "100")],
    tables: [
      table("turning_point", ["value", "ci_low", "ci_high", "f", "p"], [[named("V1", "Hours"), 4, 3, 5, 20, p]]),
      table("turning_slopes", ["n", "b", "p"], [["whole_line", 80, 0.5, 0.001], ["before_turn", 40, 2, 0.001], ["after_turn", 40, 0.1, 0.6]]),
      table("lines", ["x_low", "y_low", "x_high", "y_high"], [["before_turn", 0, 1, 4, 9], ["after_turn", 4, 9, 8, 9.4]]),
    ],
  });

  it("draws the two lines only when there is evidence of a point", () => {
    expect(text(turn(0.01))).toContain("changes at about 4.000");
    expect(text(turn(0.01))).toContain("After it, there is no sufficient evidence");
    expect(buildReport(turn(0.01), "en").figures).toHaveLength(1);
    expect(text(turn(0.3))).toContain("one straight line is enough");
    expect(buildReport(turn(0.3), "ar").figures).toBeUndefined();
  });

  it("needs one factor with several values, and no robust errors", () => {
    const d = data([column("V1"), column("V2", { distinct: 4 }), column("V3")]);
    expect(ask(d, { kind: "turning", outcome: "V3", focal: "V2" })).toBeNull();
    expect(ask(d, { kind: "turning", outcome: "V3", focal: "V1", robust: true })).toMatchObject({ robust: false, model: { focal: "V1", moderator: null } });
  });
});

describe("numbers of a published study", () => {
  it("reads printed results in both languages and lists what it cannot read", () => {
    const { checks, unread } = readChecks(
      ["t(48) = 2.10, p = .04", "F(2, 87) = 4.50, d = 0.3, p < .05", "χ²(3, N = 120) = 9.20, p = .027", "ت(٤٨) = ٢٫١٠، الدلالة = ٠٫٠٤", "M = 3.45, SD = 0.9, n = 20", "z = −2.5; p = .012", "t = 2.1, p = .04", "hello", ""].join("\n"),
    );
    expect(checks.map((c) => (c.type === "test" ? [c.statistic, c.value.value, c.df1, c.df2, c.p.value, c.relation] : [c.type, c.value.value, c.people, c.items]))).toEqual([
      ["t", 2.1, 48, null, 0.04, 0],
      ["f", 4.5, 2, 87, 0.05, -1],
      ["chi_square", 9.2, 3, null, 0.027, 0],
      ["t", 2.1, 48, null, 0.04, 0],
      ["mean", 3.45, 20, 1],
      ["z", -2.5, null, null, 0.012, 0],
    ]);
    expect(checks[0].value.half).toBeCloseTo(0.005, 12);
    expect(unread).toEqual(["t = 2.1, p = .04", "hello"]);
  });

  it("does not take the p-value of another test, and shows a line that was read in part", () => {
    const { checks, unread } = readChecks("t(48) = 2.10, F(1, 20) = 3.00, p = .099");
    expect(checks.map((c) => c.type === "test" && c.statistic)).toEqual(["f"]);
    expect(unread).toHaveLength(1);
  });

  it("reads typed numbers and says what is missing", () => {
    expect([readTyped("٣٫٥"), readTyped("3,5"), readTyped(" .5 "), readTyped("a"), readTyped("")]).toEqual([3.5, 3.5, 0.5, null, null]);
    const g = (people: string) => ({ ...NO_PUBLISHED, measure: "x", groups: [{ name: "a", mean: "3", sd: "1", people }, { name: "b", mean: "4", sd: "1", people: "30" }] });
    expect(readPublished(NO_PUBLISHED)).toEqual({ problem: "measure" });
    expect(readPublished(g("2.5"))).toEqual({ problem: "people" });
    expect(readPublished(g("20"))).toMatchObject({ request: { numbers: { type: "groups", groups: [{ people: 20 }, { people: 30 }] } } });
  });

  it("keeps each correlation with its measures when one is removed", () => {
    const m = { ...NO_PUBLISHED, mode: "matrix" as const, measures: ["a", "b", "c"], r: [[], [".1"], [".2", ".3"]], people: "90" };
    expect(readPublished(m)).toMatchObject({ request: { numbers: { correlations: [[0.1], [0.2, 0.3]], sds: [] } } });
    expect(removeMeasure(m, 1)).toMatchObject({ measures: ["a", "c"], r: [[], [".2"]] });
    expect(addMeasure(m).r).toEqual([[], [".1"], [".2", ".3"], ["", "", ""]]);
    expect(readPublished({ ...m, sds: ["1", "", ""] })).toEqual({ problem: "sds" });
    expect(readPublished({ ...m, r: [[], ["1"], [".2", ".3"]] })).toEqual({ problem: "r" });
  });

  const checked: DataAnalysisResult = {
    ...base, analysis: "published", outcome: null, group: null, fileName: "Smith 2020", fileSha256: "",
    tables: [
      table("published_tests", ["reported_p", "relation", "p", "p_low", "p_high", "verdict", "changes"], [
        [named("check1", "t(48) = 2.10"), 0.04, 0, 0.041, 0.0406, 0.0415, 1, 0],
        [named("check2", "t(20) = 1.00"), 0.05, -1, 0.329, 0.32, 0.33, 0, 1],
        [named("check3", "r(9) = .50"), 0.06, 0, 0.12, 0.11, 0.13, 3, 0],
      ]),
    ],
  };

  it("says which printed results do not fit, without accusing anyone", () => {
    const report = buildReport(checked, "en");
    const said = report.paragraphs.join("\n");
    expect(said).toContain("These do not fit: “t(20) = 1.00”");
    expect(said).toContain("often a typing error");
    expect(said).toContain("only a one-sided test");
    expect(report.tables[0].rows[1]).toEqual(["t(20) = 1.00", "< .05", ".329", ".320", ".330", "No"]);
    expect(report.footnotes.join()).toContain("Source: Smith 2020");
    expect(report.footnotes.join()).not.toContain("fingerprint");
  });

  it("keeps such a result in the outputs file", () => {
    const item = { id: "1", title: null, addedAt: "x", kind: "analysis", aiDraft: null };
    expect(readOutputs({ items: [{ ...item, result: checked }] })?.items).toHaveLength(1);
    expect(readOutputs({ items: [{ ...item, result: { ...base, analysis: "turning" } }] })?.items).toEqual([]);
  });
});
