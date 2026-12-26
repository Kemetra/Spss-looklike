import { describe, expect, it } from "vitest";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { answerTask, isOld, questionsFor, type ResultsAnswer } from "./askStudy";
import { NEW_CHAPTER, newLink, type Chapter, type ChapterChange } from "./chapter";
import type { AnalysisItem } from "./outputs";
import { resultsForAi } from "./resultsForAi";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string, over: Partial<AnalysisItem> = {}): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id], ...over });
const column = (key: string, name: string): DataColumn => ({ key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 30, strayText: [{ text: "ROW-MARKER", count: 1 }], strayCells: 1, categorical: false, labelled: false, suspectCodes: [], answers: [{ value: 1, text: "ROW-MARKER", count: 1 }], origin: null });
const data = { token: "t", fileName: "secret.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 40, preview: [["ROW-MARKER"]], columns: [column("V1", "Income"), column("V2", "Age")] } as DatasetSummary;
const { kinds } = dataAnalysisText.en;

const items = [item("welch"), item("correlation"), item("anova")];
const chapter: Chapter = {
  ...NEW_CHAPTER,
  hypotheses: [
    { id: "h1", text: "First", kind: "research", results: [newLink("correlation")], comment: "MY OWN WORDS" },
    { id: "h2", text: "Second", kind: "research", results: [], comment: "" },
    { id: "h3", text: "Third", kind: "question", results: [newLink("anova"), newLink("welch")], comment: "" },
  ],
};
const task = (over: Partial<Chapter> = {}, left: string[] = [], all = items) => answerTask(" Why? ", resultsForAi(all.filter((i) => !left.includes(i.id)), "en"), { ...chapter, ...over }, all, data, kinds, "en");

describe("what is sent for a question", () => {
  it("names the results of each hypothesis by their place in the list that is sent", () => {
    expect(task().hypotheses.map((h) => h.results)).toEqual([[2], [], [3, 1]]);
    expect(task({}, ["welch"]).hypotheses.map((h) => h.results)).toEqual([[1], [], [2]]);
    expect(task().question).toBe("Why?");
  });

  it("holds the decision of the app, and none for a question of the study", () => {
    const [first, second, third] = task().hypotheses.map((h) => h.decision);
    expect(first).toMatch(/hypothesis/);
    expect(second).toBe("No decision yet: no test is linked.");
    expect(third).toBe("");
  });

  it("holds no person's row, no name of the file, and not what the person wrote in the chapter", () => {
    const sent = JSON.stringify(task());
    expect(sent).not.toMatch(/ROW-MARKER|secret|MY OWN WORDS/);
    expect(task().columns).toEqual(["Income", "Age"]);
    expect(task().analyses).toContain(kinds.compare_groups[0]);
  });

  it("offers no columns for a request while no data are open", () => {
    const without = answerTask("Why?", resultsForAi(items, "en"), null, items, null, kinds, "en");
    expect([without.columns, without.analyses, without.hypotheses]).toEqual([[], [], []]);
  });

  it("says what the last change did, and which decision was another one before it", () => {
    const at = "2026-01-02T00:00:00Z";
    const change = { id: "c", at, data: null, request: "", why: "They are new", seen: true, people: { before: 40, after: 30 }, out: [{ column: "Ease", text: "2", side: "below", count: 10 }], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: ["correlation"] } as unknown as ChapterChange;
    // Before the change the first result was another one, without a relationship.
    const flat = structuredClone(results.correlation);
    for (const t of flat.tables) if (t.id === "correlation_pairs") for (const r of t.rows) t.columns.forEach((c, i) => c.key.startsWith("p") && (r.cells[i] = 0.9));
    const now = [items[0], item("correlation", { earlier: [{ result: flat, made: null, aiDraft: null, replacedAt: "2026-01-02T00:00:05Z" } as never] }), items[2]];
    const sent = task({ changes: [change] }, [], now);
    expect(sent.changes[0]).toContain("from 40 to 30");
    expect(sent.changes[1]).toBe("The reason: They are new");
    expect(sent.hypotheses[0].before).not.toBe("");
    expect(sent.hypotheses[0].before).not.toBe(sent.hypotheses[0].decision);
    expect(sent.hypotheses.slice(1).map((h) => h.before)).toEqual(["", ""]);
  });
});

describe("an answer", () => {
  const answer: ResultsAnswer = { id: "a", question: "Why?", sentences: [{ segments: [], results: [2] }], sources: ["welch", "correlation"], suggestion: "", at: "2026-01-02T00:00:00Z" };
  const again = (at: string) => [item("welch"), item("correlation", { earlier: [{ replacedAt: at } as never] })];

  it("is old when a result that it names was calculated again since, or is gone", () => {
    expect(isOld(answer, again("2026-01-03T00:00:00Z"))).toBe(true);
    expect(isOld(answer, again("2026-01-01T00:00:00Z"))).toBe(false);
    expect(isOld(answer, [item("welch")])).toBe(true);
    // The other result was sent too, and nothing of the answer rests on it.
    expect(isOld(answer, [item("correlation")])).toBe(false);
  });
});

describe("the questions that the app offers", () => {
  it("are about this study, and at most three", () => {
    expect(questionsFor(null, [], "en")).toEqual(["What are the most important things that my results say?"]);
    const asked = questionsFor({ ...chapter, hypotheses: [{ ...chapter.hypotheses[0], kind: "null" }, chapter.hypotheses[2]] }, items, "en");
    expect(asked).toContain("Which of my results is the strongest, and which is the weakest?");
    expect(asked.length).toBeLessThanOrEqual(3);
  });
});
