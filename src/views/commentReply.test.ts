import { describe, expect, it } from "vitest";
import type { AiChanges } from "../types/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink, type Chapter, type ChapterChange } from "./chapter";
import { after, changesNow, readReading, readingOf, toRead, withReadings, type Reading } from "./commentReading";
import { answered, reopened, replyTo } from "./commentReply";
import { readDesk, typedCards, type CommentCard } from "./comments";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

const changes = (patch: Partial<AiChanges> = {}): AiChanges => ({ leaveOut: [], bringBack: [], join: [], scales: [], steps: [], cannot: [], dropped: 0, note: "", ...patch });
const step = (hypothesis: number): AiChanges["steps"][number] => ({ hypothesis, analysis: "correlation", outcome: null, group: null, variables: ["V1", "V2"], reason: "" });
const hypothesis = (id: string, ...results: string[]) => ({ id, text: `About ${id}`, kind: "research" as const, results: results.map(newLink), comment: "" });
const chapter = (patch: Partial<Chapter>): Chapter => ({ ...NEW_CHAPTER, ...patch });
const cards = (...texts: string[]): CommentCard[] => texts.flatMap((t) => typedCards(t, "Dr. A", () => t));

describe("the reading of comments", () => {
  const desk = cards("a", "b", "c");
  const study = chapter({ hypotheses: [hypothesis("h1"), hypothesis("h2")] });

  it("goes to the comments that were sent, by their order, and leaves the others as they are", () => {
    const next = withReadings(desk, ["c", "a"], [{ ...changes({ note: "for c" }), number: 1 }, { ...changes(), number: 7 }], "f1", study);
    expect(next.map((c) => c.read?.changes.note)).toEqual([undefined, undefined, "for c"]);
    expect(next[2].read).toMatchObject({ file: "f1", hypotheses: ["h1", "h2"] });
    // Another file has other columns, so all are read again there.
    expect(toRead(next, "f1").map((c) => c.id)).toEqual(["a", "b"]);
    expect(toRead(next, "f2").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(readingOf(next[2], "f2")).toBeNull();
  });

  it("leaves out comments that are closed or empty", () => {
    expect(toRead([{ ...desk[0], state: "done" }, { ...desk[1], text: " " }, { ...desk[2], state: "ask" }], "f1").map((c) => c.id)).toEqual(["c"]);
  });

  it("goes on after a comment and comes round to the first", () => {
    const names = (id: string | null) => after(desk, id, () => true).map((c) => c.id);
    expect([names(null), names("b"), names("c"), names("gone")]).toEqual([["a", "b", "c"], ["c", "a"], ["a", "b"], ["a", "b", "c"]]);
    expect(after([{ ...desk[0], state: "kept" }, ...desk.slice(1)], "c", (c) => c.id !== "z").map((c) => c.id)).toEqual(["b"]);
  });

  it("finds its hypotheses again after the chapter changed, and counts an analysis for one that is gone", () => {
    const reading: Reading = { file: "f1", hypotheses: ["h1", "h2"], changes: changes({ steps: [step(0), step(1), step(2)], dropped: 1 }) };
    const later = chapter({ hypotheses: [hypothesis("new"), hypothesis("h2")] });
    expect(changesNow(reading, later)).toMatchObject({ steps: [{ hypothesis: 0 }, { hypothesis: 2 }], dropped: 2 });
  });

  it("is saved with the card, and one that is not whole is left out alone", () => {
    const [card] = withReadings(desk, ["a"], [{ ...changes({ leaveOut: [{ column: "V1", answers: [], below: 2, above: null, quote: "q" }], steps: [step(1)] }), number: 1 }], "f1", study);
    const kept = { ...card, answers: [{ id: "c1", text: "Done", links: ["r1"] }] };
    expect(readDesk(JSON.parse(JSON.stringify([kept])))).toEqual([kept]);
    for (const bad of [{ steps: [{ hypothesis: "1" }] }, { note: 5 }, { leaveOut: [{ column: "V1", answers: "x" }] }, { dropped: null }]) {
      const raw = JSON.parse(JSON.stringify({ ...card, read: { ...card.read, changes: { ...card.read!.changes, ...bad } } }));
      expect(readReading(raw.read)).toBeNull();
      expect(readDesk([raw])).toEqual([desk[0]]);
    }
  });
});

describe("the reply after a change", () => {
  const byName = (name: string) => (sample as unknown as Record<string, DataAnalysisResult>)[name];
  const item = (id: string, name: string): AnalysisItem => ({ kind: "analysis", id, title: null, addedAt: "2026-01-01T00:00:00Z", result: byName(name), aiDraft: null, made: null });
  const items = [item("old", "correlation"), item("new", "welch"), item("told", "correlation")];
  const none = { data: null, why: "", seen: true, people: { before: 40, after: 40 }, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: [], before: {}, after: {} };
  const change = (patch: Partial<ChapterChange>) => ({ ...none, id: "c1", at: "2026-01-02T00:00:00Z", request: "Add the differences", ...patch }) as unknown as ChapterChange;

  it("says what was changed in the words of the chapter, and gives the numbers of what is new", () => {
    const said = change({ people: { before: 40, after: 30 }, out: [{ column: "Ease", text: "2", side: "below", count: 10 }], replaced: [{ hypothesis: "h1", results: [newLink("old")] }], again: ["x", "y"] });
    const { text, links } = replyTo(said, chapter({ hypotheses: [hypothesis("h1", "old", "new")] }), items, 2, "en");
    expect(links).toEqual(["new"]);
    const lines = text.split("\n");
    expect(lines[0]).toMatch(/Ease.*40 to 30/);
    expect(lines[1]).toMatch(/^New result: .+\. .*p/);
    expect(lines[2]).toBe("2 analyses were calculated again, and the chapter has their new numbers.");
    expect(lines).toHaveLength(3);
  });

  it("names nothing that did not work", () => {
    const said = change({ replaced: [{ hypothesis: "h1", results: [newLink("old")] }], again: ["x"] });
    expect(replyTo(said, chapter({ hypotheses: [hypothesis("h1", "old")] }), items, 0, "ar")).toEqual({ text: "", links: [] });
  });

  it("goes under the person's own words, and is taken away again alone", () => {
    const [card] = cards("Add the differences");
    const mine = { ...card, reply: "Thank you.\n", links: ["old"] };
    const done = answered(mine, "c1", { text: "New result: A.", links: ["old", "new"] }, true);
    expect(done).toMatchObject({ reply: "Thank you.\nNew result: A.", links: ["old", "new"], state: "done", answers: [{ id: "c1", links: ["new"] }] });
    expect(reopened(done, "c1")).toEqual({ ...mine, reply: "Thank you." });
    // Words that the person changed since are theirs.
    expect(reopened({ ...done, reply: `${done.reply} See page 40.` }, "c1").reply).toBe("Thank you.\nNew result: A. See page 40.");
    expect(reopened(done, "other")).toBe(done);
  });

  it("leaves the comment open when a part is left, and keeps a second change apart from the first", () => {
    const [card] = cards("Two things");
    const first = answered(card, "c1", { text: "One.", links: ["old"] }, false);
    expect(first.state).toBe("todo");
    const second = answered(first, "c2", { text: "Two.", links: ["new"] }, true);
    expect(second).toMatchObject({ reply: "One.\nTwo.", links: ["old", "new"], state: "done" });
    expect(reopened(second, "c2")).toEqual(first);
    expect(reopened(reopened(second, "c2"), "c1")).toEqual(card);
  });
});
