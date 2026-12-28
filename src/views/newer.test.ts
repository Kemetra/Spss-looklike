import { describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DatasetSummary, VersionChanges } from "../types/dataAnalysis";
import type { Combined } from "../types/measurements";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { NO_SHELF, parked, withCopy, type DataEntry, type DataShelf } from "./dataShelf";
import { lookForOlder, movedTo, olderOf, readingOf, seemsNewer } from "./newer";

const NAMES = ["Age", "Gender", "q1", "q2", "q3"];
const session = (path: string, patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path }, fileName: path.slice(1), sheet: null, encoding: "UTF-8", sha256: "one", columns: NAMES,
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: false, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});
const seen = (names: string[], question?: string) => ({ columns: names.map((name, i) => ({ key: `V${i + 1}`, name, origin: null, ...(question && i > 1 && { question }) })), sheets: [] }) as unknown as DatasetSummary;
const shelfOf = (...works: SavedSession[]): DataShelf => works.reduce((shelf, w) => parked(shelf, w), NO_SHELF);
const older = (shelf: DataShelf, path: string, summary: DatasetSummary) => {
  const { source } = olderOf(shelf, path, summary)?.work ?? {};
  return source?.type === "file" ? source.path : null;
};

describe("a file under another name", () => {
  it("could be a newer version of the data with the same columns, also with a question more", () => {
    const shelf = shelfOf(session("/other.csv", { columns: ["Age", "Gender", "x", "y", "z"] }), session("/answers.csv"));
    expect(older(shelf, "/answers (1).csv", seen(NAMES))).toBe("/answers.csv");
    expect(older(shelf, "/answers (1).csv", seen([...NAMES, "q4"]))).toBe("/answers.csv");
    // Age and gender are asked in every study.
    expect(older(shelf, "/third.csv", seen(["Age", "Gender", "a", "b", "c"]))).toBeNull();
    expect(older(shelf, "/big.csv", seen([...NAMES, "a", "b", "c", "d"]))).toBeNull();
  });

  it("is no question for a file that the thesis knows, or for a copy inside the thesis", () => {
    const one = shelfOf(session("/answers.csv"), session("/new.csv", { columns: ["a", "b"] }));
    expect(older(one, "/new.csv", seen(NAMES))).toBeNull();
    const { shelf } = withCopy(one, one.all[0].id, "Women only", one.all[0].work);
    expect(olderOf(shelf, "/answers (1).csv", seen(NAMES))?.id).toBe(one.all[0].id);
  });

  it("is recognised when the older one was read with the whole names of a form", () => {
    const whole = [...NAMES.slice(0, 2), ...NAMES.slice(2).map((n) => `How far do you agree? [${n}]`)];
    const summary = { ...seen(NAMES, "How far do you agree?"), reading: { header: null, decimalComma: false, shortNames: true } } as DatasetSummary;
    const shelf = shelfOf(session("/answers.csv", { columns: whole }));
    expect(older(shelf, "/answers (1).csv", summary)).toBe("/answers.csv");
    // The decisions go by the whole names, so the newer file is read with them too.
    expect(readingOf(shelf.all[0].work, summary)).toMatchObject({ shortNames: false });
    expect(readingOf(session("/a.csv"), seen(NAMES))).toBeUndefined();
    // The results go by the order of the answers too: the alphabet, or the one that the app gave them.
    const ordered = { header: null, decimalComma: false, answerOrder: 1 };
    expect(readingOf(session("/a.csv"), { ...seen(NAMES), reading: ordered })?.answerOrder).toBeUndefined();
    expect(readingOf(session("/a.csv", { reading: ordered }), seen(NAMES))?.answerOrder).toBe(1);
    // And by whether a code such as 007 was a word or the number 7.
    const written = { header: null, decimalComma: false, asWritten: true, namesApart: true };
    expect(readingOf(session("/a.csv"), { ...seen(NAMES), reading: written })?.asWritten).toBeUndefined();
    expect(readingOf(session("/a.csv", { reading: written }), seen(NAMES))?.asWritten).toBe(true);
    // The decisions about the older file name its answers as they were read then.
    expect(readingOf(session("/a.sav"), { ...seen(NAMES), reading: written })?.namesApart).toBeUndefined();
    expect(readingOf(session("/a.sav", { reading: written }), seen(NAMES))?.namesApart).toBe(true);
  });

  it("is recognised by the names in an SPSS file, whatever its columns are called on the page", () => {
    const summary = seen(["How old are you?", "Your gender", "I like my work", "I am paid well", "I am proud"]);
    summary.columns.forEach((c, i) => (c.code = NAMES[i]));
    const plain = session("/old.sav");
    expect(older(shelfOf(plain), "/new.sav", summary)).toBe("/old.sav");
    // The results that are there have the short names, so the newer file keeps them.
    const byQuestion = { header: null, decimalComma: false, labelNames: true };
    expect(readingOf(plain, { ...summary, reading: byQuestion })).toMatchObject({ labelNames: false });
    expect(readingOf({ reading: byQuestion }, summary)).toMatchObject({ labelNames: true });
  });
});

describe("the two files side by side", () => {
  const entry = { work: session("/answers.csv") } as DataEntry;
  const changes = (rows: number, matched: number, cells: number) => ({ old: { rows }, matched, changed: cells ? [{ cells }] : [], columnsRemoved: [] }) as unknown as VersionChanges;
  it("say that it is newer when most people are there with their answers", () => {
    expect(seemsNewer({ entry, changes: changes(40, 40, 0) })).toBe(true);
    // Some were taken out, and some answers were corrected.
    expect(seemsNewer({ entry, changes: changes(40, 34, 12) })).toBe(true);
  });
  it("say that it is another one when the people, or their answers, are others", () => {
    expect(seemsNewer({ entry, changes: changes(40, 5, 5) })).toBe(false);
    // The same people asked again.
    expect(seemsNewer({ entry, changes: changes(40, 40, 70) })).toBe(false);
    expect(seemsNewer({ entry, changes: changes(0, 0, 0) })).toBe(false);
    expect(seemsNewer({ entry, changes: null })).toBe(false);
  });

  it("say that the same people were measured again, by a column that names them", async () => {
    const shelf = shelfOf(session("/before.csv"));
    vi.spyOn(api, "compareVersions").mockResolvedValue(changes(40, 40, 70));
    const people = (matched: number, by: string | null) => ({ matched, times: [{ rows: 40, by }, { rows: 44, by }] }) as unknown as Combined;
    const look = vi.spyOn(api, "previewMeasurements").mockResolvedValue(people(36, "Code"));
    const again = async (mayRead = true) => (await lookForOlder(shelf, "/after.csv", seen(NAMES), () => mayRead))?.again;
    expect(await again()).toEqual({ people: 36, by: "Code" });
    look.mockResolvedValue(people(12, "Code"));
    expect(await again()).toBeNull();
    // The engine proposes no column when there is only one that counts the rows.
    look.mockResolvedValue(people(0, null));
    expect(await again()).toBeNull();
    look.mockRejectedValue("measure_nobody");
    expect(await again()).toBeNull();
    look.mockClear();
    expect(await again(false)).toBeNull();
    vi.mocked(api.compareVersions).mockResolvedValue(changes(40, 40, 0));
    expect(await again()).toBeNull();
    expect(look).not.toHaveBeenCalled();
  });
});

it("moves the same table, another table of the file that is there too, and nothing else", () => {
  const [from, now] = [session("/a.xlsx", { sheet: "Form" }), session("/b.xlsx", { sheet: "Answers", encoding: null, sha256: "two" })];
  const move = movedTo(from, now, ["Answers", "Teachers"]);
  const place = ({ source, sheet, sha256 }: SavedSession) => [source.type === "file" && source.path, sheet, sha256];
  expect(place(move(session("/a.xlsx", { sheet: "Form", sha256: "older" })))).toEqual(["/b.xlsx", "Answers", "older"]);
  expect(place(move(session("/a.xlsx", { sheet: "Teachers" })))).toEqual(["/b.xlsx", "Teachers", "one"]);
  for (const other of [session("/a.xlsx", { sheet: "Gone" }), session("/c.xlsx", { sheet: "Form" })]) expect(move(other)).toBe(other);
});
