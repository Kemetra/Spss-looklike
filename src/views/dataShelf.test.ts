import { describe, expect, it } from "vitest";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import type { CombinedFrom } from "../types/measurements";
import { NO_SHELF, copyName, entryFor, hasNewWork, isGlance, parked, readShelf, withCombined, withCopy, withOpen, withPlace } from "./dataShelf";

const session = (path = "C:\\T\\f.csv", patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path }, fileName: path.split(/[\\/]/).pop()!, sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"],
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: false, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});
const prepared = { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] };

describe("the data files of a thesis", () => {
  it("keep one entry for a file and a sheet, however its place is written", () => {
    const one = parked(NO_SHELF, session());
    expect(parked(one, session("c:/t/F.csv", { preparation: prepared })).all).toHaveLength(1);
    expect(parked(one, session(undefined, { sheet: "Two" })).all).toHaveLength(2);
    expect(parked(one, session("C:\\T\\g.csv")).all).toHaveLength(2);
  });

  it("are one entry whether an SPSS file shows its questions or its short names", () => {
    const byQuestion = { header: null, decimalComma: false, labelNames: true };
    const one = parked(NO_SHELF, session("C:\\T\\f.sav"));
    const again = parked(one, session("C:\\T\\f.sav", { reading: byQuestion }));
    expect(again.all).toHaveLength(1);
    expect(isGlance(again.all[0])).toBe(true);
    // Other letters make other names and other answers, and a turned table has other rows.
    expect(parked(one, session("C:\\T\\f.sav", { reading: { header: null, decimalComma: false, turned: true } })).all).toHaveLength(2);
    expect(parked(one, session("C:\\T\\f.sav", { reading: { ...byQuestion, arabicLetters: true } })).all).toHaveLength(2);
  });

  it("are two entries when codes such as 007 are words in one and numbers in the other, which is no work of the person", () => {
    const written = { header: null, decimalComma: false, answerOrder: 2, asWritten: true };
    const one = parked(NO_SHELF, session());
    const two = parked(one, session(undefined, { reading: written }));
    expect(two.all).toHaveLength(2);
    expect(two.all.map(isGlance)).toEqual([true, true]);
  });

  it("never hold the fictional sample", () => {
    const sample = session("", { source: { type: "sample", locale: "ar" } });
    expect(withOpen(NO_SHELF, sample)).toBe(NO_SHELF);
    const one = parked(NO_SHELF, session());
    expect(withOpen(one, sample)).toEqual({ ...one, open: null });
    expect(parked(one, sample)).toBe(one);
  });

  it("put what is open in the entry that is open, and not in its original", () => {
    const one = parked(NO_SHELF, session());
    const { shelf, id } = withCopy(one, one.open!, "f - copy", session());
    const left = parked({ ...shelf, open: id }, session(undefined, { preparation: prepared }));
    expect(left.all.map((e) => e.work.preparation)).toEqual([NO_PREPARATION, prepared]);
    // The file itself, opened again from outside, is the original.
    expect(entryFor({ ...left, open: null }, session())?.id).toBe(one.open);
  });

  it("give a copy the first free name, also a copy of a copy", () => {
    let shelf = parked(NO_SHELF, session("C:\\T\\الرضا.xlsx"));
    const first = shelf.all[0];
    expect(copyName(shelf, first, "نسخة")).toBe("الرضا - نسخة");
    shelf = withCopy(shelf, first.id, "الرضا - نسخة", first.work).shelf;
    expect(copyName(shelf, first, "نسخة")).toBe("الرضا - نسخة (2)");
    expect(copyName(shelf, shelf.all[1], "نسخة")).toBe("الرضا - نسخة (2)");
    expect(copyName(shelf, shelf.all[1], "copy")).toBe("الرضا - copy");
  });

  it("know new preparation from a look", () => {
    const one = parked(NO_SHELF, session());
    expect(hasNewWork(one, NO_SHELF)).toBe(false);
    expect(hasNewWork(parked(one, session(undefined, { savedAt: "later" })), one)).toBe(false);
    expect(hasNewWork(parked(one, session(undefined, { preparation: prepared })), one)).toBe(true);
    expect(hasNewWork(withCopy(one, one.open!, "x", session()).shelf, one)).toBe(true);
  });

  it("all move with a file that was found somewhere else", () => {
    const one = parked(NO_SHELF, session());
    const { shelf } = withCopy(one, one.open!, "x", session());
    expect(withPlace(shelf, "c:\\t\\f.csv", "D:\\f.csv").all.map((e) => e.work.source)).toEqual([{ type: "file", path: "D:\\f.csv" }, { type: "file", path: "D:\\f.csv" }]);
  });

  it("remember which files one was put together from", () => {
    const time = (path: string, name: string) => ({ path, name, sheet: null, encoding: null, reading: null, by: "Code" });
    const from: CombinedFrom = { times: [time("C:\\T\\pre.csv", "before"), time("C:\\T\\post.csv", "after")], read: [{ sha256: "a", contents: "a" }, { sha256: "b", contents: "b" }], keepApart: false, repeated: "out", once: {}, sha256: "one" };
    const one = parked(NO_SHELF, session("C:\\T\\both.xlsx"));
    const made = withCombined(one, one.open!, from);
    expect(readShelf(JSON.parse(JSON.stringify(made)), null)).toEqual(made);
    // Opening it again keeps that, and so does another place of one of them.
    expect(parked(made, session("C:\\T\\both.xlsx")).all[0].combined).toEqual(from);
    const moved = withPlace(made, "c:/t/post.csv", "D:\\post.csv").all[0];
    expect([moved.work.source, moved.combined?.times.map((t) => t.path)]).toEqual([{ type: "file", path: "C:\\T\\both.xlsx" }, ["C:\\T\\pre.csv", "D:\\post.csv"]]);
    // A copy is prepared on its own; the file is put together again from the original.
    expect(withCopy(made, one.open!, "x", session("C:\\T\\both.xlsx")).shelf.all[1].combined).toBeUndefined();
    expect(hasNewWork(made, NO_SHELF)).toBe(true);
  });

  it("come back from a file, and work from before there was a list stands in a list of one", () => {
    const one = parked(NO_SHELF, session());
    expect(readShelf(JSON.parse(JSON.stringify(one)), session())).toEqual(one);
    const old = readShelf(undefined, session());
    expect([old.all.length, old.open === old.all[0].id]).toEqual([1, true]);
    expect(readShelf({ open: "1", all: [{ id: "1" }, 3] }, null)).toEqual(NO_SHELF);
  });
});
