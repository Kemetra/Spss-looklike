import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuestionTray } from "../components/QuestionTray";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import sample from "./testData/sampleResults.json";
import { NO_CHOICES, NO_PREPARATION, sessionOf } from "./analysisChoices";
import { NEW_CHAPTER, newLink, type Chapter, type Hypothesis } from "./chapter";
import { limitsOf } from "./chapterCautions";
import { entriesOf } from "./chapterEntries";
import { NO_FILES } from "./filesNow";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { questionTray } from "./questionTray";

/** Real results of the app's own sample questionnaire, under the names of the columns here. */
const NAMES: Record<string, string> = { "Mean satisfaction": "Satisfaction", "Mean ease": "Ease" };
const results = JSON.parse(JSON.stringify(sample), (_, v) => (typeof v === "string" ? (NAMES[v] ?? v) : v)) as Record<string, DataAnalysisResult>;

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 120, missing: 0, distinct: 30, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const data: DatasetSummary = {
  token: "t", sha256: results.welch.fileSha256, fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 120, preview: [],
  columns: [column("V1", "Gender", { kind: "text", distinct: 2, categorical: true, answers: [{ value: 1, text: "m", count: 60 }, { value: 2, text: "f", count: 60 }] }), column("V2", "Satisfaction"), column("V3", "Ease")],
};
const made = (request: Partial<DataAnalysisRequest>) => ({
  work: sessionOf(data, { type: "file", path: "/f.csv" }, NO_CHOICES, NO_PREPARATION, false, false),
  request: { analysis: "compare_groups" as const, outcome: null, group: null, variables: [], missingCodes: [], structure: null, model: null, ...request } as DataAnalysisRequest,
  followUp: null,
});
const item = (id: string, result: DataAnalysisResult, request: Partial<DataAnalysisRequest>): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "2026-01-01", aiDraft: null, result, made: made(request) });
const welch = item("w", results.welch, { outcome: "V2", group: "V1" });
const ranks = item("m", results.mann_whitney, { outcome: "V2", group: "V1" });
const GROUPS = "Satisfaction differs between women and men";

const chapterOf = (text: string, ids: string[], patch: Partial<Hypothesis> = {}): Chapter => ({ ...NEW_CHAPTER, hypotheses: [{ id: "h", text, kind: "research", results: ids.map(newLink), comment: "", ...patch }] });
const look = (chapter: Chapter, items: AnalysisItem[], open: DatasetSummary | null = data, stale = new Set<string>()) =>
  questionTray({ entry: entriesOf(chapter, items, "en")[0], chapter, items, data: open, locale: "en", stale, files: NO_FILES, unsure: () => false });
const kinds = (tray: ReturnType<typeof look>) => tray.look.map((l) => l.kind);
const show = (chapter: Chapter, items: AnalysisItem[]) =>
  render(createElement(QuestionTray, { entry: entriesOf(chapter, items, "en")[0], chapter, items, data, reason: "Not tested yet.", busy: false, open: true, onOpen: vi.fn(), onShowResult: vi.fn(), onCode: vi.fn(), onChapter: vi.fn(), onRun: vi.fn() }));

afterEach(cleanup);

describe("what an answer rests on", () => {
  it("is from the data as they are now where nothing says otherwise", () => {
    const tray = look(chapterOf(GROUPS, ["w"]), [welch]);
    expect(tray).toMatchObject({ results: [{ id: "w", data: "now" }], together: null, gone: 0, notJudged: null });
    expect(kinds(tray)).not.toContain("fit");
    expect(kinds(tray)).not.toContain("gone");
  });

  it("counts the linked results that were deleted", () => {
    const tray = look(chapterOf(GROUPS, ["w", "x", "y"]), [welch]);
    expect(tray.gone).toBe(2);
    expect(tray.look[0]).toEqual({ kind: "gone", count: 2 });
  });

  it("says once that the result answers another question, with what the words ask for", () => {
    const tray = look(chapterOf("There is a relationship between ease and satisfaction", ["w"]), [welch]);
    const [fit] = tray.look;
    expect(fit).toMatchObject({ kind: "fit", strays: [welch], run: [{ kind: "correlation" }] });
    expect(kinds(tray).filter((k) => k === "fit")).toHaveLength(1);
  });

  it("remembers that the person keeps such a result", () => {
    const tray = look(chapterOf("There is a relationship between ease and satisfaction", ["w"], { kept: ["w"] }), [welch]);
    expect(kinds(tray)).toContain("kept");
    expect(kinds(tray)).not.toContain("fit");
  });

  it("says what it could not judge", () => {
    const none = look(chapterOf(GROUPS, ["w"]), [welch], null);
    expect([none.notJudged, none.results[0].data]).toEqual(["noData", "unknown"]);
    expect(look(chapterOf("Satisfaction depends on income", ["w"]), [welch]).notJudged).toBe("words");
    expect(look(chapterOf(GROUPS, ["w"]), [{ ...welch, made: null }]).notJudged).toBe("results");
  });

  it("marks a result with old numbers", () => {
    const tray = look(chapterOf(GROUPS, ["w"]), [welch], data, new Set(["w"]));
    expect(tray.results[0].data).toBe("old");
    expect(kinds(tray)).toContain("old");
  });

  it("tells whether two results are from the same data", () => {
    const chapter = chapterOf(GROUPS, ["w", "m"]);
    expect(look(chapter, [welch, ranks]).together).toBe("same");
    const other = (contents?: string) => ({ ...ranks, result: { ...ranks.result, fileSha256: "other" }, made: { ...ranks.made!, work: { ...ranks.made!.work, contents } } });
    const known = { ...welch, made: { ...welch.made!, work: { ...welch.made!.work, contents: "a" } } };
    expect(look(chapter, [known, other("b")]).together).toBe("different");
    expect(look(chapter, [welch, other()]).together).toBe("unsure");
  });

  it("does not call results about different people of one file the same answers", () => {
    const chapter = chapterOf(GROUPS, ["w", "m"]);
    const women = { ...ranks, result: { ...ranks.result, only: { column: "Gender", text: "f", groups: 2 } } };
    expect(look(chapter, [welch, women]).together).toBe("unsure");
    const fewer = { ...ranks, made: { ...ranks.made!, request: { ...ranks.made!.request, leaveOut: [3] } } };
    expect(look(chapter, [welch, fewer]).together).toBe("unsure");
  });

  it("shows a test that is no evidence as that", () => {
    const paired = { ...welch, result: { ...welch.result, notes: [{ code: "rows_not_apart", detail: { key: "", names: [] } }] as unknown as DataAnalysisResult["notes"] } };
    show(chapterOf(GROUPS, ["w"]), [paired]);
    expect(screen.getByText("No evidence, because the test does not suit the way the answers were collected")).toBeInTheDocument();
  });

  it("says who a repeated analysis counted", () => {
    const repeated = item("r", { ...results.paired, rowsUsed: 100 }, { analysis: "repeated", variables: ["V2", "V3"] });
    show(chapterOf("There is a difference between ease and satisfaction", ["r"]), [repeated]);
    expect(screen.getByText("100 of the 120 rows of the file, those with every measurement")).toBeInTheDocument();
  });

  const note = (code: string) => ({ code, detail: { key: "", names: ["f"] } });
  const limited = { ...welch, result: { ...welch.result, rowsUsed: 9, notes: [note("tiny_groups"), note("rows_repeat")] as unknown as DataAnalysisResult["notes"] } };
  const limitsIn = (tray: ReturnType<typeof look>) => tray.look.flatMap((l) => (l.kind === "limits" ? l.said : []));

  it("says what limits a result also where there is no decision", () => {
    const all = limitsOf(limited.result, "en");
    expect(all.length).toBeGreaterThan(1);
    expect(limitsIn(look(chapterOf("Does satisfaction differ between women and men?", ["w"], { kind: "question" }), [limited]))).toEqual(all);
    const related = item("c", { ...results.correlation, notes: limited.result.notes }, { analysis: "correlation", variables: ["V2", "V3"] });
    const undecided = chapterOf("There is a positive relationship between ease and satisfaction", ["c"]);
    expect(entriesOf(undecided, [related], "en")[0].decision.kind).toBe("undecided");
    expect(limitsIn(look(undecided, [related]))).toEqual(limitsOf(related.result, "en"));
    // The short reasons of a decision do not name the people who were left out.
    const decided = look(chapterOf(GROUPS, ["w"]), [limited]);
    expect(limitsIn(decided)).toEqual(all);
    expect(kinds(decided)).not.toContain("reason");
  });

  it("names all limits when the short words leave some out", () => {
    const four = { ...limited, result: { ...limited.result, notes: ["tiny_groups", "rows_repeat", "matched_rows", "file_weight"].map(note) as unknown as DataAnalysisResult["notes"] } };
    const tray = look(chapterOf(GROUPS, ["w"]), [four]);
    expect(limitsIn(tray)).toEqual(limitsOf(four.result, "en"));
    expect(kinds(tray)).not.toContain("reason");
  });

  it("tells of a saved result that answers the other way", () => {
    const tables = welch.result.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "p" ? 0.001 : c)) })) }));
    const other = { ...welch, id: "o", result: { ...welch.result, tables } };
    expect([welch, other].map((i) => findingsOf(i.result, "en")[0].clear)).toEqual([false, true]);
    const chapter = chapterOf(GROUPS, ["w"]);
    expect(look(chapter, [welch, other]).look).toContainEqual({ kind: "others", others: [other] });
    expect(kinds(look(chapter, [welch]))).not.toContain("others");
  });

  it("asks whether a hypothesis that expects nothing is a null hypothesis", () => {
    expect(kinds(look(chapterOf("There is no difference in satisfaction between women and men", ["w"]), [welch]))).toContain("asksForNull");
  });

  it("does not call results after different people were left out the same", () => {
    const without = (i: AnalysisItem, text: string): AnalysisItem => ({ ...i, result: { ...i.result, preparation: { ...i.result.preparation, excluded: { total: 60, rows: [], answers: [{ column: "Gender", text, count: 60 }] } } } });
    const chapter = chapterOf(GROUPS, ["w", "m"]);
    expect(look(chapter, [without(welch, "m"), without(ranks, "f")]).together).toBe("unsure");
    show(chapter, [without(welch, "m"), without(ranks, "f")]);
    expect(screen.getByText("The app cannot tell whether they come from the same people.")).toBeInTheDocument();
    expect(screen.getAllByText(/ that stay \(left out before: 60\)$/)).toHaveLength(2);
  });

  it("says that some of three results are about the same people", () => {
    const from = (i: AnalysisItem, sha: string): AnalysisItem => ({ ...i, result: { ...i.result, fileSha256: sha }, made: { ...i.made!, work: { ...i.made!.work, contents: sha } } });
    expect(look(chapterOf(GROUPS, ["w", "m", "z"]), [from(welch, "a"), from(ranks, "a"), from({ ...welch, id: "z" }, "b")]).together).toBe("some");
  });

  it("counts no rows of a file for published studies", () => {
    show(chapterOf(GROUPS, ["p"]), [{ ...item("p", results.studies_means, {}), made: null }]);
    expect(screen.queryByText(/rows of the file/)).toBeNull();
    expect(screen.getByText("It is not compared with a plan made before.")).toBeInTheDocument();
  });
});
