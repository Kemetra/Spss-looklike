import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { explainOutputError, outputsText } from "../i18n/outputs";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { ScriptBlock, ScriptResult } from "../types/scripts";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER } from "./chapter";
import { openEntry, parked, withCopy } from "./dataShelf";
import { isItemOutOfDate, isOutOfDate, readOutputs, type OutputFile } from "./outputs";
import type { SavedScreen } from "./ownMethod";
import { withoutToken } from "./planRecord";
import { useOutputs } from "./useOutputs";

const { api } = client;
const answer = (outcome: string, patch: Partial<DataAnalysisResult> = {}): DataAnalysisResult => ({
  analysis: "descriptives", method: "pearson", outcome, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 9, rowsTotal: 9,
  fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4.3.3", appVersion: "0.1.0", ranAt: "2026-01-01T00:00:00Z",
  tables: [{ id: "descriptives", subject: null, columns: [{ key: "mean", names: [] }], rows: [{ label: { key: "V1", names: ["a"] }, cells: [1.123456789012345] }] }],
  ...patch,
});
const work: SavedSession = {
  v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"],
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z",
};
const made: Made = {
  work, followUp: null,
  request: {
    token: "", analysis: "descriptives", outcome: null, group: null, variables: ["V1"], method: "pearson", completeRows: false, robust: false, ranks: false,
    scheffe: false, paired: false, categories: [], missingCodes: [], model: null, structure: null, theories: [], map: null, matters: null,
    further: { split: false, times: [], others: [], count: null },
  },
};

const saveDraft = vi.spyOn(api, "saveOutputsDraft");
const loadDraft = vi.spyOn(api, "loadOutputsDraft");
const writeFile = vi.spyOn(api, "saveOutputFile");
const readFile = vi.spyOn(api, "openOutputFile");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  saveDraft.mockReset().mockResolvedValue(undefined);
  loadDraft.mockReset().mockResolvedValue(null);
  writeFile.mockReset().mockResolvedValue(undefined);
  readFile.mockReset();
});
afterEach(() => vi.useRealTimers());

async function started() {
  const { result } = renderHook(() => useOutputs());
  await wait(0);
  return result;
}
const outcomes = (o: { items: ReturnType<typeof useOutputs>["items"] }) => o.items.map((i) => (i.kind === "analysis" ? i.result.outcome : i.kind === "script" ? i.code : i.kind === "spss" ? i.output.fileName : i.text));

it("keeps what the person ran, and lets the page's own updates replace only each other", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  act(() => o.current.add(answer("B"), "new", null));
  const id = o.current.items[1].id;
  act(() => o.current.rename(id, "My title"));
  // Another method of the same analysis is still the same result.
  act(() => o.current.add(answer("B", { method: "spearman" }), "update", null));
  expect(o.current.items[1]).toMatchObject({ id, title: "My title", result: { method: "spearman" } });
  // Another column is another analysis. The next one takes the place of this one, because nobody asked for it.
  act(() => o.current.add(answer("C"), "update", null));
  act(() => o.current.add(answer("D"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "B", "D"]);
  // Pressing Run on it keeps it, without a second one.
  act(() => o.current.add(answer("D"), "again", null));
  expect(outcomes(o.current)).toEqual(["A", "B", "D"]);
  act(() => o.current.add(answer("E"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "B", "D", "E"]);
  expect(o.current.selected?.id).toBe(o.current.items[3].id);
});

it("tells other columns from other options by what was asked", async () => {
  const o = await started();
  const asking = (patch: Partial<Made["request"]>): Made => ({ ...made, request: { ...made.request, analysis: "correlation", variables: ["V1", "V2"], ...patch } });
  const correlation = (rows: number, of = ["a", "b"]) => answer("", { analysis: "correlation", outcome: null, rowsUsed: rows, tables: [{ ...answer("").tables[0], rows: [{ label: { key: "V1", names: of }, cells: [1] }] }] });
  act(() => o.current.add(correlation(9), "new", asking({})));
  act(() => o.current.add(correlation(8), "update", asking({ completeRows: true })));
  expect(o.current.items).toHaveLength(1);
  // One more column: every number that was there is still there.
  act(() => o.current.add(correlation(7, ["a", "b", "c"]), "update", asking({ variables: ["V1", "V2", "V3"] })));
  expect(o.current.items.map((i) => i.kind === "analysis" && i.result.rowsUsed)).toEqual([7]);
  act(() => o.current.add(correlation(6, ["a", "c"]), "update", asking({ variables: ["V1", "V3"] })));
  expect(o.current.items.map((i) => i.kind === "analysis" && i.result.rowsUsed)).toEqual([7, 6]);
});

it("keeps numbers that another option of the columns would change without a word", async () => {
  const o = await started();
  const asking = (patch: Partial<Made["request"]>, axes: { key: string; name: string; items: string[] }[] = []): Made => ({
    ...made,
    work: { ...work, preparation: { ...NO_PREPARATION, axes: axes.map((a) => ({ reversed: [], min: 1, max: 5, minAnswered: 1, ...a })) } },
    request: { ...made.request, analysis: "correlation", variables: ["V1", "V2"], ...patch },
  });
  const table = (names: string[]) => ({ analysis: "correlation" as const, outcome: null, tables: [{ ...answer("").tables[0], rows: [{ label: { key: "V1", names }, cells: [1] }] }] });
  // Complete rows only: a third column with gaps takes people away from the first two.
  act(() => o.current.add(answer("", { ...table(["a", "b"]), rowsUsed: 200 }), "new", asking({ completeRows: true })));
  act(() => o.current.add(answer("", { ...table(["a", "b", "c"]), rowsUsed: 120 }), "update", asking({ completeRows: true, variables: ["V1", "V2", "V3"] })));
  expect(o.current.items).toHaveLength(2);
  // An axis that was made again has the key of the one that is gone, and is about something else.
  act(() => o.current.startEmpty());
  act(() => o.current.add(answer("Satisfaction", { analysis: "compare_groups" }), "new", asking({ analysis: "compare_groups", outcome: "S1" }, [{ key: "S1", name: "Satisfaction", items: ["V1", "V2"] }])));
  act(() => o.current.add(answer("Loyalty", { analysis: "compare_groups" }), "update", asking({ analysis: "compare_groups", outcome: "S1" }, [{ key: "S1", name: "Loyalty", items: ["V3", "V4"] }])));
  expect(outcomes(o.current)).toEqual(["Satisfaction", "Loyalty"]);
  // The judges agree, or the experts accept the items: two questions about the same columns.
  const rating = (task: "ordered" | "experts") => ({ analysis: "raters" as const, outcome: null, group: null, rating: { task, accepted: [] } });
  act(() => o.current.startEmpty());
  act(() => o.current.add(answer("one", { analysis: "raters" }), "new", asking(rating("ordered"))));
  act(() => o.current.add(answer("two", { analysis: "raters" }), "update", asking(rating("experts"))));
  expect(outcomes(o.current)).toEqual(["one", "two"]);
});

it("goes back to a result that is there instead of making it twice", async () => {
  const o = await started();
  const by = (group: string): Made => ({ ...made, request: { ...made.request, analysis: "compare_groups", outcome: "V1", group } });
  act(() => o.current.add(answer("gender"), "new", by("V2")));
  const [first] = o.current.items;
  act(() => o.current.add(answer("department"), "update", by("V3")));
  act(() => o.current.add(answer("gender", { ranAt: "2026-02-02T00:00:00Z" }), "update", by("V2")));
  expect([o.current.items.map((i) => i.id), o.current.selected?.id]).toEqual([[first.id], first.id]);
  // What they asked for as well is never taken away, and Run on the first again adds nothing.
  act(() => o.current.add(answer("department"), "update", by("V3")));
  act(() => o.current.add(answer("department"), "again", by("V3")));
  act(() => o.current.add(answer("gender"), "new", by("V2")));
  expect([outcomes(o.current), o.current.selected?.id]).toEqual([["gender", "department"], first.id]);
  act(() => o.current.add(answer("age"), "update", by("V4")));
  expect(outcomes(o.current)).toEqual(["gender", "department", "age"]);
});

it("does not call the file out of date when the same analysis only ran again", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", made));
  act(() => o.current.setDraft("words"));
  await act(() => o.current.saveTo("/x.tsout", work));
  act(() => o.current.add(answer("A", { ranAt: "2026-02-02T00:00:00Z" }), "update", { ...made, work: { ...work, savedAt: "later" } }));
  expect(o.current.unsaved).toBe(false);
  expect(o.current.items).toMatchObject([{ aiDraft: "words" }]);
  // The data file was found in another place, and the next repeat looks for it there.
  const moved = { ...work, source: { type: "file" as const, path: "/new/f.csv" } };
  act(() => o.current.add(answer("A"), "update", { ...made, work: moved }));
  expect(o.current.items).toMatchObject([{ aiDraft: "words", made: { work: moved } }]);
  act(() => o.current.add(answer("A", { rowsUsed: 8 }), "update", made));
  expect(o.current.unsaved).toBe(true);
});

it("opens a file whose only result cannot be shown when it holds a chapter as well", async () => {
  const odd = { id: "9", kind: "text", title: null, addedAt: "x", text: 5 };
  const file = { format: "thesis-studio-output", v: 1, savedAt: "x", work: null, items: [odd] };
  const o = await started();
  readFile.mockResolvedValueOnce(file);
  await act(() => o.current.openFrom("/x.tsout"));
  expect(o.current.error).toBe("data_error|output_unreadable|");
  readFile.mockResolvedValueOnce({ ...file, chapter: NEW_CHAPTER });
  await act(() => o.current.openFrom("/x.tsout"));
  expect([o.current.error, o.current.chapter, o.current.unread]).toEqual([null, NEW_CHAPTER, 1]);
});

it("writes back what it cannot show, to the file and to the copy on this computer", async () => {
  const odd = { id: "9", kind: "text", title: null, addedAt: "x", text: 5 };
  const file = { format: "thesis-studio-output", v: 1, savedAt: "x", work: null, items: [odd, { ...odd, id: "1", text: "note" }], later: { a: 1 } };
  readFile.mockResolvedValue(file);
  const o = await started();
  await act(() => o.current.openFrom("/x.tsout"));
  expect([outcomes(o.current), o.current.unread]).toEqual([["note"], 1]);
  await act(() => o.current.saveTo("/x.tsout", null));
  expect(writeFile.mock.lastCall![1]).toMatchObject({ later: { a: 1 }, items: [{ id: "1" }, odd] });
  await wait(1000);
  expect(saveDraft.mock.lastCall![0]).toMatchObject({ later: { a: 1 }, items: [{ id: "1" }, odd] });
  // The next start of the app reads that copy again.
  loadDraft.mockResolvedValue(JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0])));
  const again = await started();
  expect([outcomes(again.current), again.current.unread]).toEqual([["note"], 1]);
});

it("keeps a result that the person wrote about or put in the chapter when the update is another analysis", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  const id = o.current.items[0].id;
  act(() => o.current.setWhy(id, "My reason"));
  // The same question with new numbers: the reason still holds.
  act(() => o.current.add(answer("A", { fileSha256: "two", rowsUsed: 10 }), "update", null));
  expect(o.current.items).toHaveLength(1);
  expect(o.current.items[0]).toMatchObject({ why: "My reason", result: { rowsUsed: 10 } });
  act(() => o.current.add(answer("B"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "B"]);
  // The new entry is the one that automatic updates belong to now.
  act(() => o.current.add(answer("C"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "C"]);

  act(() => o.current.setChapter({ ...NEW_CHAPTER, before: [{ itemId: o.current.items[1].id, findings: null, expected: null, skip: [] }] }));
  act(() => o.current.add(answer("D"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "C", "D"]);
});

it("saves the chapter and the reasons with the list, and an empty list has none", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  act(() => o.current.setWhy(o.current.items[0].id, "My reason"));
  const chapter = { ...NEW_CHAPTER, title: "Results", hypotheses: [{ id: "h", text: "x", kind: "research" as const, results: [], comment: "" }] };
  act(() => o.current.setChapter(chapter));
  expect(o.current.unsaved).toBe(true);
  await act(() => o.current.saveTo("/a.tsout", null));
  expect(o.current.unsaved).toBe(false);
  const file = JSON.parse(JSON.stringify(writeFile.mock.calls[0][1]));
  await wait(1000);
  expect(saveDraft.mock.lastCall?.[0]).toMatchObject({ chapter });
  act(() => o.current.startEmpty());
  expect(o.current.chapter).toBeNull();
  readFile.mockResolvedValue(file);
  await act(() => o.current.openFrom("/a.tsout"));
  expect(o.current.chapter).toEqual(chapter);
  expect(o.current.items[0]).toMatchObject({ why: "My reason" });
  // A chapter that cannot be read never keeps the results from opening.
  expect(readOutputs({ ...file, chapter: "?" })).toMatchObject({ chapter: null, items: [{ why: "My reason" }] });
});

it("adds an automatic update again when its item was deleted", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  act(() => o.current.remove(o.current.items[0].id));
  act(() => o.current.add(answer("B"), "update", null));
  expect(outcomes(o.current)).toEqual(["B"]);
});

it("moves, deletes and brings back an item at its place", async () => {
  const o = await started();
  for (const x of ["A", "B", "C"]) act(() => o.current.add(answer(x), "new", null));
  act(() => o.current.move(o.current.items[2].id, -1));
  expect(outcomes(o.current)).toEqual(["A", "C", "B"]);
  act(() => o.current.move(o.current.items[0].id, -1));
  expect(outcomes(o.current)).toEqual(["A", "C", "B"]);
  act(() => o.current.remove(o.current.items[1].id));
  expect(outcomes(o.current)).toEqual(["A", "B"]);
  expect(o.current.selected).not.toBeNull();
  act(() => o.current.undoRemove());
  expect(outcomes(o.current)).toEqual(["A", "C", "B"]);
  expect(o.current.removed).toBeNull();
});

it("keeps an accepted AI draft with its result, and drops it when the numbers change", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  act(() => o.current.setDraft("words"));
  expect(o.current.items[0]).toMatchObject({ aiDraft: "words" });
  act(() => o.current.add(answer("A", { rowsUsed: 8 }), "update", null));
  expect(o.current.items[0]).toMatchObject({ aiDraft: null });
});

it("brings the list back after a restart, and remembers whether the file is up to date", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  await wait(1000);
  const stored = JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0]));
  loadDraft.mockResolvedValue(stored);
  const again = await started();
  expect(again.current.items).toEqual(o.current.items);
  expect(again.current.unsaved).toBe(true);
  // The calculation repeated when work continues belongs to the item that is already there.
  act(() => again.current.add(answer("A"), "update", null));
  expect(again.current.items).toHaveLength(1);
});

it("never writes over a list that could not be loaded, and keeps results that came first", async () => {
  loadDraft.mockRejectedValue("no database");
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  await wait(2000);
  expect(saveDraft).not.toHaveBeenCalled();

  let finish = (_: unknown) => {};
  loadDraft.mockReturnValue(new Promise((r) => (finish = r)));
  const late = await started();
  act(() => late.current.add(answer("new"), "new", null));
  const earlier = { items: [{ ...o.current.items[0], id: "old" }], liveId: null, path: null, unsaved: false };
  await act(async () => finish(earlier));
  expect(outcomes(late.current)).toEqual(["A", "new"]);
});

it("saves to a file with the work it belongs to, and opens it with the same full numbers", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", made));
  act(() => o.current.addText("note"));
  await act(() => o.current.saveTo("/x.tsout", work));
  expect([o.current.unsaved, o.current.path]).toEqual([false, "/x.tsout"]);
  const written = JSON.parse(JSON.stringify(writeFile.mock.lastCall![1])) as OutputFile;
  expect(written).toMatchObject({ format: "thesis-studio-output", v: 1, work: { source: { path: "/f.csv" } } });

  readFile.mockResolvedValue(written);
  const other = await started();
  const opened = await act(() => other.current.openFrom("/x.tsout"));
  expect(opened).toEqual({ work, id: expect.any(String), unread: 0, damaged: [] });
  expect(other.current.items).toEqual(o.current.items);
  expect(other.current.unsaved).toBe(false);
  // Nothing on the analysis page belongs to an item of an opened file.
  act(() => other.current.add(answer("B"), "update", null));
  expect(outcomes(other.current)).toEqual(["A", "note", "B"]);
});

it("shows a result whose origin is missing or cannot be read, without that origin", () => {
  const origin = (made: unknown) => {
    const item = readOutputs({ items: [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: answer("A"), made }] })!.items[0];
    return item.kind === "analysis" ? item.made : undefined;
  };
  const question = { factor: "V1", from: 1, to: 2, matters: null };
  const { request } = made;
  expect(origin({ work, followUp: null })).toBeNull();
  expect(origin(undefined)).toBeNull();
  expect(origin({ work: { ...work, v: 2 }, request, followUp: null })).toBeNull();
  expect(origin({ work, request, followUp: { kind: "ask", question: null } })).toBeNull();
  expect(origin({ work, request, followUp: { kind: "later", question: null } })).toBeNull();
  expect(origin({ work, request, followUp: { kind: "prediction", question: null } })).toEqual({ work, request, followUp: { kind: "prediction", question: null } });
  expect(origin({ work, request, followUp: { kind: "ask", question } })).toEqual({ work, request, followUp: { kind: "ask", question } });
});

it("remembers the data of an opened file when it is saved with no data open", async () => {
  readFile.mockResolvedValue({ format: "thesis-studio-output", v: 1, savedAt: "x", work, items: [] });
  const o = await started();
  await act(() => o.current.openFrom("/x.tsout"));
  await act(() => o.current.saveTo("/x.tsout", null));
  expect(writeFile.mock.lastCall![1]).toMatchObject({ work });
});

it("keeps every data file of the thesis with its own preparation, and never lets a copy change a result of its original", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => parked(s, work)));
  const original = o.current.shelf.open!;
  act(() => o.current.add(answer("A"), "new", made));
  const copied = { ...work, preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } };
  act(() => void o.current.changeShelf((s) => ({ ...withCopy(s, original, "f - copy", copied).shelf, open: null })));
  const copy = o.current.shelf.all[1].id;
  act(() => void o.current.changeShelf((s) => ({ ...s, open: copy })));
  act(() => o.current.add(answer("B", { dataName: "f - copy" }), "update", { ...made, work: copied }));
  const from = () => o.current.items.map((i) => (i.kind === "analysis" ? [i.result.outcome, i.result.dataName, i.made?.entry?.id] : []));
  expect(from()).toEqual([["A", undefined, original], ["B", "f - copy", copy]]);
  act(() => o.current.renameData(copy, "Second try"));
  expect(from()[1][1]).toBe("Second try");

  await act(() => o.current.saveTo("/x.tsout", work, original));
  const written = JSON.parse(JSON.stringify(writeFile.mock.lastCall![1])) as OutputFile;
  expect(written).toMatchObject({ v: 2, data: { open: original, all: [{ id: original }, { id: copy, name: "Second try", from: original, work: { preparation: copied.preparation } }] } });
  readFile.mockResolvedValue(written);
  const other = await started();
  expect(await act(() => other.current.openFrom("/x.tsout"))).toMatchObject({ id: original });
  expect(other.current.shelf.all).toHaveLength(2);
  expect(other.current.unsaved).toBe(false);

  // Taken out by mistake, and back with everything.
  act(() => other.current.removeData(original));
  expect([other.current.shelf.all.length, other.current.work, other.current.unsaved]).toEqual([1, null, true]);
  act(() => other.current.undoRemoveData());
  expect([other.current.shelf.all.map((e) => e.id), other.current.work]).toEqual([[original, copy], work]);
});

it("drops a sheet that was only opened, and keeps one with a decision, a choice, a copy or a result", async () => {
  const o = await started();
  const sheet = (name: string, more: Partial<SavedSession> = {}): SavedSession => ({ ...work, choices: NO_CHOICES, preparation: NO_PREPARATION, sheet: name, ...more });
  const leave = (left: SavedSession) => {
    act(() => void o.current.changeShelf((s) => parked(s, left)));
    const id = o.current.shelf.open!;
    act(() => void o.current.changeShelf((s) => parked(s, sheet("last"))));
    act(() => o.current.forgetGlance(id));
    return o.current.shelf.all.some((e) => e.id === id);
  };
  expect(leave(sheet("looked at"))).toBe(false);
  expect(o.current.unsaved).toBe(false);
  expect(leave(sheet("read another way", { reading: { header: 3, decimalComma: false } }))).toBe(true);
  expect(leave(sheet("chosen", { choices: { ...NO_CHOICES, outcome: "V1" } }))).toBe(true);
  expect(leave(sheet("prepared", { preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } }))).toBe(true);
  // The open one stays, whatever is asked.
  act(() => o.current.forgetGlance(o.current.shelf.open!));
  expect(openEntry(o.current.shelf)?.work.sheet).toBe("last");
});

it("saves the newest preparation of the thesis's own data, also when nothing is open", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => parked(s, work)));
  const own = o.current.shelf.open;
  await act(() => o.current.saveTo("/x.tsout", work, own));
  const nine = { ...work, preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } };
  act(() => void o.current.changeShelf((s) => parked(parked(s, nine), { ...work, source: { type: "file", path: "/g.csv" } })));
  expect(o.current.unsaved).toBe(true);
  await act(() => o.current.saveTo("/x.tsout", null));
  expect(writeFile.mock.lastCall![1]).toMatchObject({ work: { preparation: nine.preparation }, data: { open: own } });
});

it("keeps the name of a copy in a repeated result, in its place or beside it", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => ({ ...withCopy(parked(s, work), "none", "Women only", work).shelf })));
  act(() => void o.current.changeShelf((s) => ({ ...s, open: s.all.find((e) => e.name)!.id })));
  act(() => o.current.add(answer("A", { dataName: "Women only" }), "new", made));
  const { id } = o.current.items[0];
  act(() => o.current.addRepeated(id, answer("B"), made, {}, "Again"));
  act(() => o.current.addRepeated(id, answer("C"), made, {}, null));
  act(() => o.current.addRepeated(id, answer("D"), { ...made, work: { ...work, source: { type: "file", path: "/g.csv" } } }, {}, "Elsewhere"));
  expect(o.current.items.map((i) => i.kind === "analysis" && i.result.dataName)).toEqual(["Women only", "Women only", undefined]);
});

it("brings a removed copy back once, also when going back in time was faster", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => withCopy(parked(s, work), "none", "copy", work).shelf));
  const copy = o.current.shelf.all.find((e) => e.name)!;
  act(() => o.current.removeData(copy.id));
  expect(o.current.removedData?.entry.id).toBe(copy.id);
  act(() => void o.current.changeShelf((s) => ({ ...s, all: [...s.all, copy] })));
  expect(o.current.removedData).toBeNull();
  act(() => o.current.undoRemoveData());
  expect(o.current.shelf.all).toHaveLength(2);
});

it("refuses a file whose data wait for an analysis that only a later version knows", async () => {
  readFile.mockResolvedValue({ format: "thesis-studio-output", v: 2, items: [], work, data: { open: null, all: [{ id: "1", name: null, from: null, madeAt: "x", work: { ...work, choices: { ...NO_CHOICES, kind: "later" } } }] } });
  const o = await started();
  await act(() => o.current.openFrom("/odd.tsout"));
  expect(o.current.error).toBe("data_error|output_newer|");
});

it("writes the older form while the thesis has one data file, and says nothing new when another one is only looked at", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => parked(s, work)));
  const first = o.current.shelf.open;
  await act(() => o.current.saveTo("/x.tsout", work, first));
  const written = JSON.parse(JSON.stringify(writeFile.mock.lastCall![1])) as OutputFile;
  expect(written).toMatchObject({ v: 1, data: { open: first } });
  // The entry keeps its id, so its results still know it.
  expect(readOutputs(written)).toMatchObject({ workId: first, shelf: { open: first, all: [{ id: first }] } });
  // An older version changed the data of the thesis: both files are there, each under its own name.
  const other = { ...work, source: { type: "file" as const, path: "/other.csv" } };
  expect(readOutputs({ ...written, work: other })?.shelf.all.map((e) => e.work.source)).toEqual([work.source, other.source]);
  const sample = { ...work, source: { type: "sample" as const, locale: "ar" as const } };
  expect(readOutputs({ ...written, work: sample })).toMatchObject({ shelf: { open: null, all: [{ id: first, work }] } });
  act(() => void o.current.changeShelf((s) => parked(s, { ...work, source: { type: "file", path: "/g.csv" } })));
  expect(o.current.unsaved).toBe(false);
  await act(() => o.current.saveTo("/x.tsout", work, first));
  expect(writeFile.mock.lastCall![1]).toMatchObject({ v: 2, data: { open: first } });
});

it("keeps the list when a save or an open fails", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  writeFile.mockRejectedValue("data_error|save_failed|");
  await act(() => o.current.saveTo("/x.tsout", null));
  expect([o.current.unsaved, o.current.path, o.current.error]).toEqual([true, null, "data_error|save_failed|"]);
  readFile.mockResolvedValue({ format: "thesis-studio-output", v: 1, items: [{ id: "1", kind: "analysis", result: {} }] });
  await act(() => o.current.openFrom("/bad.tsout"));
  expect(o.current.error).toBe("data_error|output_unreadable|");
  expect(outcomes(o.current)).toEqual(["A"]);
});

it("refuses files that would break the page", () => {
  const good = { format: "thesis-studio-output", v: 1, savedAt: "x", work: null, items: [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: answer("A") }] };
  expect(readOutputs(good)?.items).toHaveLength(1);
  const model = { focal: "a", mediators: ["b"], moderator: null, serial: false };
  const mediation = { ...answer("A"), analysis: "mediation", model, robust: true };
  expect(readOutputs({ ...good, items: [{ ...good.items[0], result: mediation }] })?.items[0]).toMatchObject({ result: { model, robust: true } });
  const table = answer("A").tables[0];
  for (const result of [
    { ...answer("A"), analysis: "other" },
    { ...answer("A"), tables: [{ ...table, rows: [{ label: { key: "V1", names: ["a"] }, cells: [] }] }] },
    { ...answer("A"), tables: [{ ...table, rows: [{ label: { key: "V1", names: ["a"] }, cells: ["1"] }] }] },
    { ...answer("A"), fileName: { a: 1 } },
    { ...answer("A"), analysis: "mediation" },
    { ...answer("A"), analysis: "pls" },
    { ...answer("A"), analysis: "pls", structure: { constructs: [{ name: "a", items: ["x"], formative: false }], paths: [[0, 1]] } },
  ]) {
    // One entry that cannot be shown does not take the others with it, and it stays in the file.
    const bad = { ...good.items[0], id: "2", result };
    const read = readOutputs({ ...good, items: [bad, good.items[0]] });
    expect(read?.items.map((i) => i.id)).toEqual(["1"]);
    expect(read?.unread.items).toEqual([bad]);
  }
  const twice = readOutputs({ ...good, items: [good.items[0], good.items[0]] })!.items;
  expect([twice.length, new Set(twice.map((i) => i.id)).size]).toEqual([2, 2]);
  expect(readOutputs({ ...good, items: [{ id: "2", kind: "text", title: null, addedAt: "x", text: 5 }] })?.items).toEqual([]);
  expect([readOutputs({ ...good, items: "?" }), readOutputs(null)]).toEqual([null, null]);
});

it("marks a result whose file has changed since", () => {
  const open = { fileName: "f.csv", sheet: null, sha256: "two" };
  expect(isOutOfDate(answer("A"), open)).toBe(true);
  expect(isOutOfDate(answer("A"), { ...open, sha256: "one" })).toBe(false);
  expect(isOutOfDate(answer("A"), { ...open, fileName: "g.csv" })).toBe(false);
  expect(isOutOfDate(answer("A"), null)).toBe(false);
  // Repeated on newer answers while the older file is still open: the entry is not the old one.
  const before = { result: { ...answer("A"), fileSha256: "two" }, made: null, aiDraft: null, replacedAt: "x" };
  expect(isItemOutOfDate({ result: answer("A"), earlier: [before] }, open)).toBe(false);
  expect(isItemOutOfDate({ result: answer("A"), earlier: [before] }, { ...open, sha256: "three" })).toBe(true);
  expect(isItemOutOfDate({ result: answer("A") }, open)).toBe(true);
});

it("loads the list once when React starts the page twice", async () => {
  const item = { id: "1", kind: "text", title: null, addedAt: "x", text: "note" };
  loadDraft.mockResolvedValue({ items: [item], liveId: null, path: null, unsaved: false });
  const { result } = renderHook(() => useOutputs(), { wrapper: StrictMode });
  await wait(0);
  expect(result.current.items).toHaveLength(1);
});

it("has each data file once when the kept list is read a second time", async () => {
  const o = await started();
  act(() => void o.current.changeShelf((s) => parked(s, work)));
  await wait(1000);
  const stored = JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0]));
  let finish = (_: unknown) => {};
  loadDraft.mockReturnValue(new Promise((r) => (finish = r)));
  const again = await started();
  act(() => void again.current.changeShelf(() => o.current.shelf));
  await act(async () => finish(stored));
  expect(again.current.shelf.all.map((e) => e.id)).toEqual([o.current.shelf.open]);
});

describe("results of a kind that this version does not know", () => {
  const newer = {
    format: "thesis-studio-output", v: 1, savedAt: "x", work: null,
    items: [{ id: "1", kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: { ...answer("A"), analysis: "not_built_yet" } }],
  };

  it("says that a newer version saved the file", async () => {
    const o = await started();
    readFile.mockResolvedValue(newer);
    await act(() => o.current.openFrom("/new.tsout"));
    expect(o.current.error).toBe("data_error|output_newer|");
  });

  it("does not write over a kept list that it cannot read, and says so", async () => {
    loadDraft.mockResolvedValue({ items: 5, chapter: "damaged" });
    const o = await started();
    expect(o.current.error).toBe("data_error|draft_unreadable|");
    act(() => o.current.add(answer("B"), "new", null));
    saveDraft.mockClear();
    await wait(1000);
    expect(saveDraft).not.toHaveBeenCalled();
    for (const locale of ["ar", "en"] as const) expect(explainOutputError(o.current.error, locale)).toBe(outputsText[locale].errors.draft_unreadable);
  });

  it("does not write over a kept list from a newer version", async () => {
    loadDraft.mockResolvedValue(newer);
    const o = await started();
    act(() => o.current.add(answer("B"), "new", null));
    saveDraft.mockClear();
    await wait(1000);
    expect(saveDraft).not.toHaveBeenCalled();
    expect(o.current.error).toBe("data_error|output_newer|");
  });
});

it("reads results from before the preparation existed, and refuses a damaged one", () => {
  const { preparation, ...older } = answer("A");
  const file = (result: unknown) => ({ items: [{ id: "1", title: null, addedAt: "2026-01-01T00:00:00Z", kind: "analysis", aiDraft: null, result }], work: null });
  expect(readOutputs(file(older))?.items[0]).toMatchObject({ result: { preparation } });
  expect(readOutputs(file({ ...older, preparation: { ...preparation, scores: [{ name: "x" }] } }))?.items).toEqual([]);
});

describe("results of the person's own scripts", () => {
  const script = (blocks: ScriptBlock[], patch: Partial<ScriptResult> = {}): ScriptResult => ({
    status: "finished", blocks, shortened: false, files: ["model.rds"], scriptSha256: "s", fileName: "f.csv", sheet: null, fileSha256: "one",
    rVersion: "4.3.3", libraries: ["psych 2.4"], ranAt: "2026-01-01T00:00:00Z", ...patch,
  });
  const printed: ScriptBlock = { type: "text", text: "[1] 2", leftOut: 0 };
  const plot = (size: number): ScriptBlock => ({ type: "plot", file: "plot-001-001.png", image: "A".repeat(size) });

  it("joins the list with its code, and comes back from the file as it was", async () => {
    const o = await started();
    act(() => o.current.add(answer("A"), "new", null));
    act(() => o.current.addScript("1 + 1", script([printed, { type: "table", headers: ["", "x"], rows: [["1", "2"]], totalRows: 1, totalColumns: 1 }, plot(8), { type: "error", line: 2, missingLibrary: null, text: "stop" }])));
    expect(o.current.selected).toMatchObject({ kind: "script", code: "1 + 1" });
    // The files are kept only until the next run, so the list does not promise them.
    expect(o.current.items[1]).not.toHaveProperty("result.files");
    act(() => o.current.add(answer("A", { rowsUsed: 8 }), "update", null));
    expect(outcomes(o.current)).toEqual(["A", "1 + 1"]);
    expect(readOutputs(JSON.parse(JSON.stringify({ items: o.current.items, work: null })))?.items).toEqual(o.current.items);
  });

  it("leaves out a run that showed nothing but an error, or nothing at all", async () => {
    const o = await started();
    act(() => o.current.addScript("x", script([], {})));
    act(() => o.current.addScript("x", script([{ type: "error", line: 1, missingLibrary: null, text: "no x" }], { status: "error" })));
    expect(o.current.items).toEqual([]);
  });

  it("keeps the first plots only when all of them would make the list too heavy", async () => {
    const o = await started();
    act(() => o.current.addScript("x", script([printed, plot(6_000_000), plot(6_000_000), printed])));
    const [item] = o.current.items;
    expect(item.kind === "script" && [item.result.blocks.map((b) => b.type), item.result.shortened]).toEqual([["text", "plot", "text"], true]);
  });

  it("refuses a damaged one", () => {
    const item = (result: unknown) => ({ items: [{ id: "1", title: null, addedAt: "x", kind: "script", code: null, result }], work: null });
    const good = { ...script([printed]), files: undefined };
    expect(readOutputs(item(good))?.items).toHaveLength(1);
    expect(readOutputs(item({ ...good, status: "odd" }))?.items).toEqual([]);
    expect(readOutputs(item({ ...good, blocks: [{ type: "table", headers: ["a"], rows: [[1]], totalRows: 1, totalColumns: 1 }] }))?.items).toEqual([]);
  });
});

it("puts a repeated result in its place with the old numbers, or beside it", async () => {
  const o = await started();
  const other = (n: number) => answer("A", { rowsUsed: n });
  act(() => o.current.add(other(9), "new", made));
  act(() => o.current.setDraft("words"));
  const { id } = o.current.items[0];
  act(() => o.current.rename(id, "Mine"));
  // The same numbers again leave nothing to keep, and the text written about them still fits.
  act(() => o.current.addRepeated(id, other(9), made, {}, null));
  expect(o.current.items[0]).toMatchObject({ id, title: "Mine", aiDraft: "words" });
  expect(o.current.items[0]).not.toHaveProperty("earlier");
  act(() => o.current.addRepeated(id, other(8), made, { a: "b" }, null));
  expect(o.current.items[0]).toMatchObject({ id, title: "Mine", aiDraft: null, result: { rowsUsed: 8 }, earlier: [{ result: { rowsUsed: 9 }, made, aiDraft: "words", names: { a: "b" } }] });
  act(() => o.current.addRepeated(id, other(7), made, {}, "Mine (g.csv)"));
  expect(o.current.items.map((i) => i.title)).toEqual(["Mine", "Mine (g.csv)"]);
  // The analysis page still shows the first data, so its update does not touch the repeated result.
  act(() => o.current.add(other(5), "update", null));
  expect(o.current.items).toHaveLength(3);
  // It comes back from a file; an earlier result that cannot be read is left out alone.
  const [item] = JSON.parse(JSON.stringify(o.current.items));
  item.earlier.push({ result: {}, replacedAt: "x" });
  const back = readOutputs({ items: [item] })!.items[0];
  expect(back).toEqual(o.current.items[0]);
});

it("saves comments and earlier studies, reads them back, and keeps the result they are about", async () => {
  const o = await started();
  act(() => o.current.add(answer("A"), "new", null));
  const id = o.current.items[0].id;
  const card = { id: "c", file: null, author: "", date: null, text: "Why?", quote: "", passage: "", heading: "", replies: [], answered: false, state: "todo" as const, reply: "", page: "", links: [id], byNumbers: null };
  act(() => o.current.setComments((desk) => [...desk, card]));
  const prior = { studies: [], questions: [{ id: "q", itemId: id, finding: "f", subject: "", entries: [] }] };
  act(() => o.current.setPrior(() => prior));
  act(() => o.current.add(answer("B"), "update", null));
  expect(outcomes(o.current)).toEqual(["A", "B"]);
  await act(() => o.current.saveTo("/x.tsout", null));
  expect(o.current.unsaved).toBe(false);
  const file = writeFile.mock.calls[0][1] as OutputFile;
  expect(file).toMatchObject({ comments: [card], prior });
  act(() => o.current.startEmpty());
  expect([o.current.comments, o.current.prior.questions]).toEqual([[], []]);
  readFile.mockResolvedValue(JSON.parse(JSON.stringify(file)));
  await act(() => o.current.openFrom("/x.tsout"));
  expect([o.current.comments, o.current.prior]).toEqual([[card], prior]);
});

it("offers to take practice results out once the thesis has data of its own, and brings them all back", async () => {
  const o = await started();
  const sample = { ...made, work: { ...work, source: { type: "sample" as const, locale: "ar" as const } } };
  act(() => void o.current.add(answer("P1"), "beside", sample));
  act(() => void o.current.add(answer("P2"), "beside", sample));
  expect(o.current.practice).toEqual([]);
  act(() => void o.current.changeShelf((s) => parked(s, work)));
  act(() => void o.current.add(answer("A"), "beside", made));
  act(() => void o.current.add(answer("P3"), "beside", sample));
  const before = o.current.items.map((i) => i.id);
  expect(o.current.practice).toEqual([before[0], before[1], before[3]]);
  act(() => o.current.removeAll(o.current.practice));
  expect([o.current.items.map((i) => i.id), o.current.selected?.id, o.current.practice]).toEqual([[before[2]], before[2], []]);
  act(() => o.current.undoRemove());
  expect(o.current.items.map((i) => i.id)).toEqual(before);
  act(() => o.current.keepPractice());
  expect(o.current.practice).toEqual([]);
});

it("moves a file with all its data and results, whatever they were read with, and leaves the others", async () => {
  const o = await started();
  const other = { ...work, source: { type: "file", path: "/other.csv" } } as SavedSession;
  act(() => void o.current.changeShelf((s) => parked(parked(s, work), other), true));
  act(() => void o.current.add(answer("A"), "beside", made));
  act(() => void o.current.add(answer("B"), "beside", { ...made, work: { ...work, sha256: "older" } }));
  act(() => void o.current.add(answer("C"), "beside", { ...made, work: other }));
  // The numbers from before stay with the result, and their data moved too.
  const id = o.current.items[0].id;
  act(() => o.current.addRepeated(id, answer("A2", { tables: [] }), { ...made, work: { ...work, sha256: "newer" } }, {}, null));
  act(() => o.current.movePlace("/f.csv", "/new/f.csv"));
  expect(o.current.items[0]).toMatchObject({ result: { outcome: "A2" }, earlier: [{ result: { outcome: "A" }, made: { work: { source: { path: "/new/f.csv" }, sha256: "one" } } }] });
  const places = (works: (SavedSession | undefined)[]) => works.map((w) => w?.source.type === "file" && w.source.path);
  expect(places(o.current.items.map((i) => (i.kind === "analysis" ? i.made?.work : undefined)))).toEqual(["/new/f.csv", "/new/f.csv", "/other.csv"]);
  expect(places(o.current.shelf.all.map((e) => e.work))).toEqual(["/new/f.csv", "/other.csv"]);
  // The file for another computer holds the same.
  expect(places(o.current.asFile().data!.all.map((e) => e.work))).toEqual(["/new/f.csv", "/other.csv"]);
});

it("gives results the place of a newer file, with the numbers and contents that they had", async () => {
  const o = await started();
  act(() => void o.current.add(answer("A"), "beside", made));
  act(() => void o.current.add(answer("B"), "beside", { ...made, work: { ...work, source: { type: "file", path: "/other.csv" } } }));
  const before = o.current.items;
  act(() => o.current.moveWork((w) => (w.source.type === "file" && w.source.path === "/f.csv" ? { ...w, source: { type: "file", path: "/f (1).csv" } } : w)));
  expect(o.current.items.map((i) => i.kind === "analysis" && i.made?.work.source)).toEqual([{ type: "file", path: "/f (1).csv" }, { type: "file", path: "/other.csv" }]);
  expect(o.current.items.map((i) => i.kind === "analysis" && [i.result, i.made?.work.sha256])).toEqual(before.map((i) => i.kind === "analysis" && [i.result, "one"]));
});

describe("a thesis file that was saved elsewhere while it was open here", () => {
  /** A disk with one file, which refuses like the app does. */
  const disk = (path: string, first: OutputFile) => {
    const files: Record<string, OutputFile> = { [path]: first };
    readFile.mockImplementation(async (p) => structuredClone(files[p]));
    writeFile.mockImplementation(async (p, doc, replaces) => {
      if (replaces && files[p] && files[p].savedAt !== replaces) throw "data_error|output_changed|";
      files[p] = structuredClone(doc);
    });
    return files;
  };
  const file = (savedAt: string, text: string): OutputFile => ({ format: "thesis-studio-output", v: 1, savedAt, work: null, items: [{ id: text, kind: "text", title: null, addedAt: "x", text }] });

  it("is not replaced until the person chooses that place", async () => {
    const files = disk("/a.tsout", file("monday", "one"));
    const o = await started();
    await act(() => o.current.openFrom("/a.tsout"));
    act(() => o.current.rename("one", "Mine"));
    // Saving again and again is always over the own file, also when two savings follow each other at once.
    await act(() => o.current.saveTo("/a.tsout", null));
    await act(() => Promise.all([o.current.saveTo("/a.tsout", null), o.current.saveTo("/a.tsout", null)]));
    expect(files["/a.tsout"].items[0].title).toBe("Mine");
    expect([o.current.error, o.current.unsaved]).toEqual([null, false]);

    files["/a.tsout"] = file("tuesday", "two");
    act(() => o.current.rename("one", "Mine again"));
    expect(await act(() => o.current.saveTo("/a.tsout", null))).toBeUndefined();
    expect(files["/a.tsout"]).toEqual(file("tuesday", "two"));
    expect([o.current.error, o.current.unsaved]).toEqual(["data_error|output_changed|", true]);

    await act(() => o.current.saveTo("/a.tsout", null, null, "chosen"));
    expect(files["/a.tsout"].items[0].title).toBe("Mine again");
  });

  it("is known after the app was closed too, and stays as it is when nothing changed here", async () => {
    const files = disk("/a.tsout", file("monday", "one"));
    const first = await started();
    await act(() => first.current.openFrom("/a.tsout"));
    await wait(3000);
    loadDraft.mockResolvedValue(JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0])));
    files["/a.tsout"] = file("tuesday", "two");
    const again = await started();
    expect(await act(() => again.current.saveTo("/a.tsout", null))).toBeUndefined();
    expect(await act(() => again.current.saveTo("/a.tsout", null, null, "same"))).toBe(true);
    expect(files["/a.tsout"]).toEqual(file("tuesday", "two"));
    // Going on here afterwards still does not replace it.
    expect(await act(() => again.current.saveTo("/a.tsout", null))).toBeUndefined();
  });
});

describe("screens for commands of R in the saved work", () => {
  const screen: SavedScreen = {
    title: "Mine", command: { library: "stats", name: "quade.test", title: "Quade Test" }, forms: [{ id: "only", options: [{ name: "y", kind: "none", usual: "", about: "", choices: [] }] }], formId: "only",
    values: { y: { mode: "columns", columns: ["a"] } }, show: { table: true, result: true, summary: true, plot: false },
    own: { does: "x", reference: "A book", limits: "", test: null },
  };
  const later = { title: "Of a later version", v: 2 };
  const written = () => JSON.parse(JSON.stringify(writeFile.mock.lastCall![1])) as OutputFile;

  it("go with the file and with the copy on this computer", async () => {
    const o = await started();
    act(() => o.current.setScreens((all) => [...all, screen]));
    expect(o.current.unsaved).toBe(true);
    await act(() => o.current.saveTo("/x.tsout", null));
    expect(o.current.unsaved).toBe(false);
    expect([written().screens, o.current.asFile().screens]).toEqual([[screen], [screen]]);
    // Without a result, the file still has something to open.
    readFile.mockResolvedValue({ ...written(), screens: [screen, later] });
    const other = await started();
    await act(() => other.current.openFrom("/x.tsout"));
    expect([other.current.screens, other.current.unsaved]).toEqual([[screen], false]);
    // One that this version cannot read goes back into the file as it was.
    act(() => other.current.setScreens(() => []));
    await act(() => other.current.saveTo("/x.tsout", null));
    expect(written().screens).toEqual([later]);
    act(() => other.current.setScreens(() => [screen]));
    await wait(1000);
    loadDraft.mockResolvedValue(JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0])));
    const again = await started();
    expect(again.current.screens).toEqual([screen]);
    act(() => again.current.startEmpty());
    expect(again.current.screens).toEqual([]);
  });

  it("add nothing to a file without them, and no change where nothing changed", async () => {
    const o = await started();
    act(() => o.current.setScreens((all) => all));
    expect(o.current.unsaved).toBe(false);
    act(() => o.current.add(answer("A"), "new", null));
    await act(() => o.current.saveTo("/x.tsout", null));
    expect(writeFile.mock.lastCall![1]).not.toHaveProperty("screens");
  });

  it("of a file that was opened before the saved list was read take nothing away from it", async () => {
    const mine = { ...screen, own: { ...screen.own!, reference: "Another book" } };
    let read: (list: unknown) => void = () => {};
    loadDraft.mockReturnValue(new Promise((done) => (read = done)) as never);
    const o = await started();
    readFile.mockResolvedValue({ format: "thesis-studio-output", v: 1, savedAt: "x", work: null, items: [], screens: [mine, later] });
    await act(() => o.current.openFrom("/x.tsout"));
    const other = { title: "Of another version", v: 3 };
    await act(async () => read({ items: [], work: null, screens: [screen, other] }));
    expect(o.current.screens.map((s) => [s.title, s.own!.reference])).toEqual([["Mine", "A book"], ["Mine 2", "Another book"]]);
    expect(o.current.unsaved).toBe(true);
    await act(() => o.current.saveTo("/y.tsout", null));
    expect(written().screens?.slice(2)).toEqual([other, later]);
  });

  it("that change while the file is being written are still to be saved", async () => {
    const o = await started();
    act(() => o.current.setScreens(() => [screen]));
    writeFile.mockImplementationOnce(async () => o.current.setScreens(() => [{ ...screen, title: "Two" }]));
    await act(() => o.current.saveTo("/x.tsout", null));
    expect([written().screens?.[0].title, o.current.unsaved]).toEqual(["Mine", true]);
  });
});

describe("a locked plan in the saved work", () => {
  const toLock = { from: "request" as const, by: { service: "claude" as const, model: "claude-opus-5-6", at: "2026-12-27T10:00:00Z" }, request: "Compare them", hypotheses: [], analyses: [{ hypotheses: [], request: withoutToken(made.request) }], work };
  const lockOne = async (o: Awaited<ReturnType<typeof started>>) => act(() => o.current.lockPlan(toLock, (print) => `The plan ${print}`, "Plan"));

  it("goes on with its data where they are now", async () => {
    const o = await started();
    await act(() => o.current.lockPlan({ ...toLock, toRun: { choices: [NO_CHOICES], inChapter: false } }, (print) => print, "Plan"));
    const [{ text }] = o.current.plans;
    act(() => o.current.movePlace("/f.csv", "/new/f.csv"));
    expect(o.current.plans).toMatchObject([{ text, rest: { work: { source: { path: "/new/f.csv" } } } }]);
    const { plans } = o.current;
    act(() => o.current.movePlace("/other.csv", "/new/other.csv"));
    expect(o.current.plans).toBe(plans);
  });

  it("goes with the file and with the copy on this computer, letter by letter", async () => {
    const o = await started();
    await lockOne(o);
    const [plan] = o.current.plans;
    expect(o.current.items).toMatchObject([{ kind: "text", title: "Plan", id: plan.note, text: `The plan ${plan.fingerprint}` }]);
    expect(o.current.unsaved).toBe(true);
    await act(() => o.current.saveTo("/x.tsout", null));
    expect(o.current.unsaved).toBe(false);
    const file = JSON.parse(JSON.stringify(writeFile.mock.lastCall![1])) as OutputFile;
    expect(file.plans).toEqual([plan]);
    readFile.mockResolvedValue(file);
    const other = await started();
    await act(() => other.current.openFrom("/x.tsout"));
    expect(other.current.plans).toEqual([plan]);
    await wait(1000);
    loadDraft.mockResolvedValue(JSON.parse(JSON.stringify(saveDraft.mock.lastCall![0])));
    expect((await started()).current.plans).toEqual([plan]);
  });

  it("stays when its note or its results are deleted, and leaves with the thesis", async () => {
    const o = await started();
    await lockOne(o);
    act(() => o.current.setText(o.current.plans[0].note!, "Something else"));
    act(() => o.current.remove(o.current.items[0].id));
    expect([o.current.items.length, o.current.plans.length]).toEqual([0, 1]);
    act(() => o.current.startEmpty());
    expect(o.current.plans).toEqual([]);
  });

  it("does not go into another thesis that was opened while it was being locked", async () => {
    const o = await started();
    let plan: string | null | undefined;
    await act(async () => {
      const locking = o.current.lockPlan(toLock, (print) => print, "Plan");
      o.current.startEmpty();
      plan = await locking;
    });
    expect(plan).toBeNull();
    expect([o.current.items, o.current.plans]).toEqual([[], []]);
  });

  it("adds nothing to a file without a plan, so an older version reads it as before", async () => {
    const o = await started();
    act(() => o.current.add(answer("A"), "new", null));
    await act(() => o.current.saveTo("/x.tsout", null));
    expect(writeFile.mock.lastCall![1]).not.toHaveProperty("plans");
  });

  it("keeps who wrote a draft, until the words are gone", async () => {
    const o = await started();
    act(() => o.current.add(answer("A"), "new", null));
    const by = { service: "openai" as const, model: "gpt-6.3-astra", at: "2026-12-27T10:00:00Z" };
    act(() => o.current.setDraft("Words", by));
    const read = readOutputs({ format: "thesis-studio-output", v: 1, savedAt: "x", work: null, items: JSON.parse(JSON.stringify(o.current.items)) })!;
    expect(read.items[0]).toMatchObject({ aiDraft: "Words", draftBy: by });
    act(() => o.current.setDraft(null));
    expect(o.current.items[0]).not.toHaveProperty("draftBy", by);
  });
});

describe("what the person said stands in the thesis", () => {
  const [at, next] = ["2026-12-28T10:00:00.000Z", "2026-12-28T11:00:00.000Z"];

  it("goes into the file only once there is an answer, and comes back from it with the points of a later version", async () => {
    const o = await started();
    expect(o.current.asFile()).not.toHaveProperty("reported");
    act(() => o.current.setReported("ethics", at));
    act(() => o.current.setReported("when", at));
    act(() => o.current.setReported("when", null));
    expect([o.current.unsaved, o.current.reported]).toEqual([true, { ethics: at }]);
    await act(async () => void (await o.current.saveTo("/thesis.tsout", null, null, "chosen")));
    const written = writeFile.mock.lastCall![1];
    expect([o.current.unsaved, written.reported]).toEqual([false, { ethics: at }]);

    readFile.mockResolvedValue({ ...written, reported: { ...written.reported, later_point: at, when: 5 } });
    const other = await started();
    await act(async () => void (await other.current.openFrom("/thesis.tsout")));
    expect(other.current.reported).toEqual({ ethics: at, later_point: at });
    act(() => other.current.setReported("ethics", null));
    act(() => other.current.setReported("later_point", null));
    // An answer in the form of a later version stays, until the person gives one here.
    expect(other.current.asFile()).toMatchObject({ reported: { when: 5 } });
    act(() => other.current.setReported("when", next));
    expect(other.current.asFile().reported).toEqual({ when: next });
  });

  it("is there again after a restart, and an answer from before the list was read wins", async () => {
    const o = await started();
    act(() => o.current.setReported("ethics", at));
    act(() => o.current.setReported("when", at));
    await wait(1000);
    const kept = structuredClone(saveDraft.mock.lastCall![0]) as { reported: Record<string, unknown> };
    // A later version can have saved an answer in another form.
    loadDraft.mockResolvedValue({ ...kept, reported: { ...kept.reported, later_point: { at } } });
    const { result } = renderHook(() => useOutputs());
    act(() => result.current.setReported("when", next));
    await wait(0);
    expect(result.current.reported).toEqual({ ethics: at, when: next });
    await wait(1000);
    expect(saveDraft.mock.lastCall![0]).toMatchObject({ reported: { ethics: at, when: next, later_point: { at } } });
  });

  it("opens a file that has nothing else to show", async () => {
    readFile.mockResolvedValue({ format: "thesis-studio-output", v: 1, savedAt: at, work: null, items: [{ id: "9", kind: "text", title: null, addedAt: "x", text: 5 }], reported: { ethics: at } });
    const o = await started();
    await act(async () => void (await o.current.openFrom("/odd.tsout")));
    expect([o.current.reported, o.current.unread]).toEqual([{ ethics: at }, 1]);
  });

  it("belongs to one thesis", async () => {
    const o = await started();
    act(() => o.current.setReported("ethics", at));
    readFile.mockResolvedValue({ format: "thesis-studio-output", v: 1, savedAt: at, work: null, items: [] });
    await act(async () => void (await o.current.openFrom("/other.tsout")));
    expect(o.current.reported).toEqual({});
    act(() => o.current.setReported("ethics", at));
    act(() => o.current.startEmpty());
    expect(o.current.reported).toEqual({});
  });
});

it("teaches an entry of an older version which people stand alone in it, and changes nothing else", async () => {
  const o = await started();
  const old = answer("A", { saidByOne: [{ key: "V1", names: ["Imam"] }] });
  const looked = [{ key: "V1", names: ["Imam"] }, { key: "|", names: [] }, { key: "V1|V2", names: [] }];
  const first = () => o.current.items[0] as Extract<(typeof o.current.items)[number], { kind: "analysis" }>;
  act(() => o.current.add(old, "new", made));
  act(() => o.current.add(answer("A", { saidByOne: looked, ranAt: "2026-02-02T00:00:00Z" }), "new", made));
  expect(o.current.items).toHaveLength(1);
  expect(first().result).toEqual({ ...old, saidByOne: looked });
  // One that did not look for them takes nothing away.
  act(() => o.current.add(old, "new", made));
  expect(first().result.saidByOne).toEqual(looked);
});
