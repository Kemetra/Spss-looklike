import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { I18nProvider } from "../i18n";
import { sayDamaged } from "../i18n/damaged";
import { moveText } from "../i18n/moveStudy";
import { outputsText } from "../i18n/outputs";
import { thesesText } from "../i18n/theses";
import type { RuntimeSnapshot } from "../types/domain";
import type { FoundFile } from "../types/studyMove";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { NO_SHELF, parked } from "./dataShelf";
import { ENGINE } from "./engineRules";
import type { OutputFile } from "./outputs";
import { useTheses } from "./useTheses";

const session = (patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"],
  choices: NO_CHOICES, preparation: NO_PREPARATION, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});
type Outputs = Parameters<typeof useTheses>[0]["outputs"];
type Analysis = Parameters<typeof useTheses>[0]["analysis"];
const saveTo = vi.fn();
const openFrom = vi.fn();
/** Everything in the file could be read. */
const WHOLE = { unread: 0, damaged: [] };
const continueWith = vi.fn(async () => true);
const pickPlace = vi.spyOn(client, "pickSaveFileDialog");
const find = vi.spyOn(client.api, "findStudyFiles");
const movePlace = vi.fn();
/** The thesis after it was opened. */
let opened: Pick<OutputFile, "work" | "data" | "items">;
/** Another number after another thesis was opened. */
let which = 0;

function theses(outputs: Partial<Outputs>, analysis: { snapshot?: SavedSession | null; offer?: SavedSession | null }) {
  const o = { items: [], chapter: null, comments: [], prior: { questions: [] }, words: { names: [], terms: [] }, screens: [], reported: {}, path: null, unsaved: false, work: null, workId: null, shelf: NO_SHELF, busy: false, saveTo, openFrom, startEmpty: vi.fn(), asFile: () => opened, movePlace, which: () => which, ...outputs } as unknown as Outputs;
  const now = analysis.snapshot ?? null;
  const a = { snapshot: () => now, offer: analysis.offer ?? null, source: now?.source ?? null, busy: null, close: vi.fn(), park: () => (now ? parked(o.shelf, now) : o.shelf), continueWith } as unknown as Analysis;
  return renderHook(() => useTheses({ outputs: o, analysis: a, blocked: false, onSwitched: () => {} }), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider initialLocale="en">{children}</I18nProvider> }).result;
}
beforeEach(() => {
  saveTo.mockReset().mockResolvedValue(true);
  openFrom.mockReset().mockResolvedValue({ work: null, id: null, ...WHOLE });
  pickPlace.mockReset().mockResolvedValue("/new.tsout");
  opened = { work: null, items: [] };
  which = 0;
  continueWith.mockReset().mockResolvedValue(true);
  movePlace.mockReset();
  find.mockReset().mockResolvedValue([]);
});

it("saves the work that still waits on the start page with the results", async () => {
  const offer = session({ preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } });
  const t = theses({ path: "/a.tsout" }, { offer });
  await act(() => t.current.save());
  expect(saveTo).toHaveBeenCalledWith("/a.tsout", offer, null, "changed");
  await act(() => t.current.saveElsewhere());
  expect(pickPlace.mock.lastCall?.[1]).toBe("/a.tsout");
  expect(saveTo).toHaveBeenLastCalledWith("/new.tsout", offer, null, "chosen");
});

it("asks before a thesis goes that holds only a screen for a command of R", async () => {
  const t = theses({ screens: [{ title: "Mine" }] as never }, {});
  expect(t.current.hasWork).toBe(true);
  await act(() => t.current.open("/b.tsout"));
  expect([t.current.asking, openFrom.mock.calls.length]).toEqual([true, 0]);
  expect(theses({}, {}).current.hasWork).toBe(false);
  // Nor what the person said stands in the thesis.
  expect(theses({ reported: { ethics: "2026-12-28T10:00:00.000Z" } }, {}).current.hasWork).toBe(true);
});

it("counts the preparation and the choices as changes, and looking at the same work as none", () => {
  const own = session();
  const later = session({ savedAt: "later", showResult: false });
  expect(theses({ path: "/a.tsout", work: own }, { snapshot: later }).current.unsaved).toBe(false);
  expect(theses({ path: "/a.tsout", work: own }, { snapshot: session({ preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } }) }).current.unsaved).toBe(true);
  // Another file that was only looked at beside the thesis is no part of it, and neither is the example.
  expect(theses({ path: "/a.tsout", work: own }, { snapshot: session({ sha256: "two", source: { type: "file", path: "/g.csv" } }) }).current.unsaved).toBe(false);
  expect(theses({ path: "/a.tsout" }, { snapshot: session({ sha256: "s", source: { type: "sample", locale: "en" } }) }).current.unsaved).toBe(false);
  expect(theses({ path: "/a.tsout" }, { snapshot: later }).current.unsaved).toBe(true);
});

it("offers another place when the one of the thesis is gone, and goes on only when the work is safe", async () => {
  saveTo.mockResolvedValueOnce(undefined);
  const t = theses({ path: "/stick/a.tsout" }, { snapshot: session() });
  await act(() => t.current.open("/b.tsout"));
  expect([t.current.asking, t.current.elsewhere]).toEqual([true, true]);
  expect(openFrom).not.toHaveBeenCalled();
  pickPlace.mockResolvedValueOnce(null);
  await act(() => t.current.answer("save"));
  expect(openFrom).not.toHaveBeenCalled();
  saveTo.mockResolvedValueOnce(undefined);
  await act(() => t.current.open("/b.tsout"));
  await act(() => t.current.answer("save"));
  expect(saveTo.mock.lastCall?.[0]).toBe("/new.tsout");
  expect(openFrom).toHaveBeenCalledWith("/b.tsout");
});

it("says whether there is anything to save on the way to another thesis, so that a newer file can stay", async () => {
  const own = session();
  const opened = theses({ path: "/a.tsout", work: own }, { snapshot: own });
  await act(() => opened.current.open("/b.tsout"));
  expect(saveTo.mock.lastCall?.[3]).toBe("same");
  const changed = theses({ path: "/a.tsout", work: own, unsaved: true }, { snapshot: own });
  await act(() => changed.current.open("/b.tsout"));
  expect(saveTo.mock.lastCall?.[3]).toBe("changed");
});

it("never gives a thesis the data that was only looked at beside it", async () => {
  const own = session();
  const shelf = parked(NO_SHELF, own);
  const beside = session({ sha256: "two", source: { type: "file", path: "/g.csv" } });
  saveTo.mockResolvedValueOnce(undefined);
  const t = theses({ path: "/stick/a.tsout", work: own, workId: shelf.open, shelf }, { snapshot: beside });
  await act(() => t.current.open("/b.tsout"));
  await act(() => t.current.answer("save"));
  expect(saveTo).toHaveBeenLastCalledWith("/new.tsout", own, shelf.open, "chosen");
  expect(openFrom).toHaveBeenCalledWith("/b.tsout");
});

it("says on opening what of a thesis could not be read, also when its data is there", async () => {
  openFrom.mockResolvedValue({ work: session(), id: null, unread: 2, damaged: ["chapter"] });
  const t = theses({}, {});
  await act(() => t.current.open("/b.tsout"));
  const { notice } = t.current;
  expect(notice?.warn).toBe(true);
  for (const locale of ["en", "ar"] as const) expect(notice!.lines.map((line) => line(thesesText[locale], locale)).slice(-2)).toEqual([outputsText[locale].unread(2), sayDamaged(["chapter"], locale)]);
});

it("goes on in a copy under a new name, and names a first file after its data", async () => {
  const t = theses({ path: "C:\\رسائل\\a.tsout" }, { snapshot: session() });
  await act(() => t.current.saveAs());
  expect(pickPlace.mock.lastCall?.[1]).toBe("C:\\رسائل\\a - copy.tsout");
  expect(saveTo).toHaveBeenLastCalledWith("/new.tsout", session(), expect.any(String), "chosen");
  const first = theses({}, { offer: session() });
  await act(() => first.current.save());
  expect(pickPlace.mock.lastCall?.[1]).toBe("f.tsout");
});

it("counts what was prepared in another data file of the thesis, and not a look at it", () => {
  const own = session();
  const other = session({ sha256: "two", source: { type: "file", path: "/g.csv" } });
  const shelf = parked(parked(NO_SHELF, own), other);
  const outputs = { path: "/a.tsout", work: own, workId: shelf.all[0].id, shelf };
  expect(theses(outputs, { snapshot: other }).current.unsaved).toBe(false);
  expect(theses(outputs, { snapshot: { ...other, preparation: { ...NO_PREPARATION, missing: [{ column: "V1", value: 9 }] } } }).current.unsaved).toBe(true);
});

it("copies a thesis that is not open, and never over the open one", async () => {
  const read = vi.spyOn(client.api, "openOutputFile").mockResolvedValue({ v: 1, items: ["x"] });
  const write = vi.spyOn(client.api, "saveOutputFile").mockResolvedValue(undefined);
  const t = theses({ path: "/open.tsout" }, {});
  pickPlace.mockResolvedValueOnce("/open.tsout");
  await act(() => t.current.duplicate("/b.tsout"));
  expect(write).not.toHaveBeenCalled();
  expect(t.current.notice?.warn).toBe(true);
  await act(() => t.current.duplicate("/b.tsout"));
  expect(pickPlace.mock.lastCall?.[1]).toBe("/b - copy.tsout");
  expect(write).toHaveBeenCalledWith("/new.tsout", { v: 1, items: ["x"] });
  expect(saveTo).not.toHaveBeenCalled();
  read.mockRejectedValueOnce(new Error("file_not_found"));
  await act(() => t.current.duplicate("/gone.tsout"));
  expect(t.current.notice?.wrong).toBe(true);
});

it("begins a thesis from a template only after the open one is settled, and leaves it alone when the person stays", async () => {
  const startEmpty = vi.fn();
  const then = vi.fn();
  continueWith.mockClear();
  const t = theses({ items: [{ id: "r" }] as unknown as Outputs["items"], startEmpty }, { snapshot: session() });
  const work = session({ source: { type: "file", path: "/new.csv" } });
  await act(() => t.current.begin(work, "study", then));
  expect([t.current.asking, startEmpty.mock.calls.length, then.mock.calls.length]).toEqual([true, 0, 0]);
  await act(() => t.current.answer("stay"));
  expect([startEmpty.mock.calls.length, continueWith.mock.calls.length, then.mock.calls.length]).toEqual([0, 0, 0]);
  await act(() => t.current.begin(work, "study", then));
  await act(() => t.current.answer("leave"));
  expect(startEmpty.mock.invocationCallOrder[0]).toBeLessThan(continueWith.mock.invocationCallOrder[0]);
  expect(continueWith).toHaveBeenCalledWith(work);
  expect(then).toHaveBeenCalledTimes(1);
});

const t = moveText.en;
const from = (path: string) => session({ source: { type: "file", path }, sha256: path });
const RESULT = {
  analysis: "correlation", method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 9, rowsTotal: 9,
  fileName: "f.csv", sheet: null, fileSha256: "one", appVersion: "0.1.0", ranAt: "2026-01-01T00:00:00Z", tables: [],
};
const seen = (state: FoundFile["state"], path: string | null = null): FoundFile => ({ state, path, sha256: null, size: null });
/** One result from each place, calculated with `r` and the rules of `engine`. */
const results = (paths: string[], r = "4.3.3", engine = ENGINE) =>
  paths.map((path, i) => ({ id: `r${i}`, kind: "analysis", title: null, addedAt: "x", aiDraft: null, result: { ...RESULT, rVersion: r, engine }, made: { work: from(path), request: {}, followUp: null } })) as unknown as OutputFile["items"];
const gone = (...names: string[]) => names.map((name) => ({ name, people: null, other: false }));
const said = (of: ReturnType<typeof theses>) => of.current.notice?.lines.map((line) => line(thesesText.en, "en"));

describe("the data files of a thesis that was opened", () => {
  it("names every file that is gone, and brings the ones that lie beside the thesis back", async () => {
    opened = { work: null, items: results(["C:\\old\\a.csv", "C:\\old\\b.csv", "C:\\old\\c.csv", "\\\\server\\d.csv"]) };
    find.mockResolvedValue([seen("beside", "E:\\study\\a.csv"), seen("gone"), seen("gone")]);
    const o = theses({}, {});
    await act(() => o.current.open("E:\\study\\mine.tsout"));
    expect(find.mock.lastCall).toEqual([["a", "b", "c"].map((n) => ({ path: `C:\\old\\${n}.csv`, known: [`C:\\old\\${n}.csv`], tables: [] })), "E:\\study\\"]);
    expect(movePlace.mock.calls).toEqual([["C:\\old\\a.csv", "E:\\study\\a.csv"]]);
    expect([said(o)?.at(-1), o.current.notice?.missing, o.current.notice?.check]).toEqual([t.beside(["a.csv"]), gone("b.csv", "c.csv"), undefined]);
  });

  it("keeps the shorter words where the open file is the only one that is gone", async () => {
    openFrom.mockResolvedValue({ work: from("/a.csv"), id: null, ...WHOLE });
    opened = { work: from("/a.csv"), items: [] };
    continueWith.mockResolvedValueOnce(false);
    find.mockResolvedValue([seen("gone")]);
    const o = theses({}, {});
    await act(() => o.current.open("/x/mine.tsout"));
    expect([o.current.notice?.dataMissing, o.current.notice?.missing]).toEqual([true, undefined]);
  });

  it("opens the thesis also when the files could not be looked for", async () => {
    opened = { work: null, items: results(["/a.csv"]) };
    find.mockRejectedValue(new Error("no"));
    const o = theses({}, {});
    await act(() => o.current.open("/x/mine.tsout"));
    expect([said(o)?.length, o.current.notice?.missing]).toEqual([1, undefined]);
  });

  it("opens newer answers that lie beside the thesis, where the open data are older than its results", async () => {
    openFrom.mockResolvedValue({ work: from("/old/a.csv"), id: "d1", ...WHOLE });
    opened = { work: from("/old/a.csv"), items: [] };
    continueWith.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    find.mockResolvedValue([seen("beside", "/x/a.csv")]);
    const o = theses({ path: "/open.tsout" }, { offer: from("/old/a.csv") });
    await act(() => o.current.open("/x/mine.tsout"));
    expect(continueWith.mock.calls).toEqual([[from("/old/a.csv"), "d1", false, "/x/mine.tsout"], [{ ...from("/old/a.csv"), source: { type: "file", path: "/x/a.csv" } }, "d1", false, "/x/mine.tsout"]]);
    expect([said(o)?.at(-1), o.current.notice?.dataMissing, o.current.notice?.missing]).toEqual([t.beside(["a.csv"]), false, undefined]);
  });

  it("leaves the data alone that the person turned to while the files were looked for", async () => {
    openFrom.mockResolvedValue({ work: from("/old/a.csv"), id: "d1", ...WHOLE });
    opened = { work: from("/old/a.csv"), items: [] };
    find.mockResolvedValue([seen("beside", "/x/a.csv")]);
    // Other data wait there now, or none.
    for (const offer of [from("/other.csv"), null]) {
      continueWith.mockClear().mockResolvedValueOnce(false);
      const o = theses({ path: "/open.tsout" }, { offer });
      await act(() => o.current.open("/x/mine.tsout"));
      expect(continueWith).toHaveBeenCalledTimes(1);
    }
  });

  it("does not ask for the open data after the person opened them beside the thesis", async () => {
    openFrom.mockResolvedValue({ work: from("/old/a.csv"), id: "d1", ...WHOLE });
    opened = { work: from("/old/a.csv"), items: [] };
    find.mockResolvedValue([seen("beside", "/x/a.csv")]);
    continueWith.mockResolvedValueOnce(false);
    const o = theses({ path: "/open.tsout" }, { snapshot: from("/x/a.csv") });
    await act(() => o.current.open("/x/mine.tsout"));
    expect([o.current.notice?.dataMissing, continueWith.mock.calls.length]).toEqual([false, 1]);
  });

  it("does not name a file as gone that the person showed while the app was looking", async () => {
    openFrom.mockResolvedValue({ work: from("/old/a.csv"), id: "d1", ...WHOLE });
    opened = { work: from("/old/a.csv"), items: results(["/old/a.csv", "/old/b.csv"]) };
    continueWith.mockResolvedValueOnce(false);
    let answer = (_: FoundFile[]) => {};
    find.mockImplementationOnce(() => new Promise((yes) => (answer = yes)));
    const o = theses({ path: "/open.tsout" }, { offer: from("/old/a.csv") });
    let whole = Promise.resolve();
    await act(async () => void (whole = o.current.open("/x/mine.tsout")));
    opened = { work: from("/new/a.csv"), items: results(["/new/a.csv", "/old/b.csv"]) };
    await act(() => o.current.foundAt("/new/a.csv"));
    // The search that is going on covers all files, so no second one begins.
    expect(find).toHaveBeenCalledTimes(1);
    await act(async () => (answer([seen("gone"), seen("gone")]), whole));
    expect([o.current.notice?.missing, o.current.notice?.dataMissing, continueWith.mock.calls.length]).toEqual([gone("b.csv"), false, 1]);
  });

  it("says nothing in a thesis that was opened while the data or R were waited for", async () => {
    openFrom.mockResolvedValue({ work: from("/old/a.csv"), id: "d1", ...WHOLE });
    opened = { work: from("/old/a.csv"), items: [] };
    find.mockResolvedValue([seen("beside", "/x/a.csv")]);
    continueWith.mockResolvedValueOnce(false).mockImplementationOnce(async () => (which++, true));
    const o = theses({ path: "/open.tsout" }, { offer: from("/old/a.csv") });
    await act(() => o.current.open("/x/mine.tsout"));
    expect(said(o)).toBeUndefined();
  });

  it("asks for no file that was found, also when it is the only one", async () => {
    openFrom.mockResolvedValue({ work: from("/a.csv"), id: null, ...WHOLE });
    opened = { work: from("/a.csv"), items: [] };
    continueWith.mockResolvedValueOnce(false);
    find.mockResolvedValueOnce([seen("gone")]).mockResolvedValueOnce([seen("here")]);
    const o = theses({}, {});
    await act(() => o.current.open("/x/mine.tsout"));
    await act(() => o.current.foundAt("/new/a.csv"));
    expect([o.current.notice?.dataMissing, o.current.notice?.missing]).toEqual([false, undefined]);
  });

  it("names the only file too where one of its name lies there with other contents", async () => {
    openFrom.mockResolvedValue({ work: from("/a.csv"), id: null, ...WHOLE });
    opened = { work: from("/a.csv"), items: [] };
    continueWith.mockResolvedValueOnce(false);
    find.mockResolvedValue([seen("other")]);
    const o = theses({}, {});
    await act(() => o.current.open("/x/mine.tsout"));
    expect([o.current.notice?.dataMissing, o.current.notice?.missing, movePlace.mock.calls]).toEqual([true, [{ name: "a.csv", people: null, other: true }], []]);
  });

  it("does not bring files of one thesis into another that was opened meanwhile", async () => {
    let answer = (_: FoundFile[]) => {};
    find.mockImplementationOnce(() => new Promise((yes) => (answer = yes)));
    openFrom.mockImplementation(async () => (which++, { work: null, id: null, ...WHOLE }));
    opened = { work: null, items: results(["/old/a.csv"]) };
    const o = theses({}, {});
    let first = Promise.resolve();
    await act(async () => void (first = o.current.open("/x/first.tsout")));
    // While the files are looked for, the page says what was opened already.
    expect(said(o)).toEqual([thesesText.en.opened("first")]);
    await act(() => o.current.open("/y/second.tsout"));
    await act(async () => (answer([seen("beside", "/x/a.csv")]), first));
    expect([movePlace.mock.calls, said(o)]).toEqual([[], [thesesText.en.opened("second")]]);
  });

  it("opens a thesis with entries that this version cannot show", async () => {
    opened = { work: null, items: [...results(["/a.csv"]), null, { id: "x", kind: "analysis", made: {} }, { id: "y", kind: "analysis", result: null, made: null }] as unknown as OutputFile["items"] };
    find.mockResolvedValue([seen("gone")]);
    const o = theses({}, {});
    await act(() => o.current.open("/x/mine.tsout"));
    expect([find.mock.lastCall?.[0].length, o.current.notice?.missing]).toEqual([1, gone("a.csv")]);
  });

  it("finds the others where the person showed one, and brings the list of the missing ones up to date", async () => {
    opened = { work: null, items: results(["/old/a.csv", "/old/b.csv", "/old/c.csv"]) };
    const o = theses({}, {});
    find.mockResolvedValueOnce([seen("gone"), seen("gone"), seen("gone")]);
    await act(() => o.current.foundAt("/new/d.csv"));
    expect(o.current.notice).toBeNull();
    find.mockResolvedValueOnce([seen("gone"), seen("gone"), seen("gone")]);
    await act(() => o.current.open("/x/mine.tsout"));
    expect(o.current.notice?.missing).toEqual(gone("a.csv", "b.csv", "c.csv"));
    find.mockResolvedValueOnce([seen("here"), seen("gone"), seen("gone")]);
    await act(() => o.current.foundAt("/new/a.csv"));
    expect(o.current.notice?.missing).toEqual(gone("b.csv", "c.csv"));
    find.mockResolvedValueOnce([seen("here"), seen("beside", "/new/b.csv"), seen("gone")]);
    await act(() => o.current.foundAt("/new/a.csv"));
    expect([find.mock.lastCall?.[1], movePlace.mock.calls, said(o), o.current.notice?.missing]).toEqual(["/new/", [["/old/b.csv", "/new/b.csv"]], [t.there(["b.csv"])], gone("c.csv")]);
  });
});

describe("what happens while the data files are looked for", () => {
  /** Opens a thesis whose files are looked for until `answer` is called. */
  const looking = async (o: ReturnType<typeof theses>) => {
    let answer = (_: FoundFile[]) => {};
    find.mockImplementationOnce(() => new Promise((yes) => (answer = yes)));
    let whole = Promise.resolve();
    await act(async () => void (whole = o.current.open("/x/mine.tsout")));
    return (found: FoundFile[]) => act(async () => (answer(found), whole));
  };

  it("keeps the word about a thesis that could not be saved, and says below it what was found", async () => {
    opened = { work: null, items: results(["/old/a.csv", "/old/b.csv"]) };
    const o = theses({}, {});
    const answer = await looking(o);
    act(() => o.current.setNotice({ lines: [], failed: "save" }));
    await answer([seen("beside", "/x/a.csv"), seen("gone")]);
    expect([o.current.notice?.failed, said(o)?.at(-1), o.current.notice?.missing]).toEqual(["save", t.beside(["a.csv"]), gone("b.csv")]);
    find.mockResolvedValueOnce([seen("here"), seen("beside", "/new/b.csv")]);
    await act(() => o.current.foundAt("/new/a.csv"));
    expect([o.current.notice?.failed, said(o)?.at(-1), o.current.notice?.missing]).toEqual(["save", t.there(["b.csv"]), undefined]);
  });

  it("does not carry a failure of the thesis before into the one that was opened", async () => {
    openFrom.mockResolvedValue({ work: from("/a.csv"), id: null, ...WHOLE });
    opened = { work: from("/a.csv"), items: [] };
    continueWith.mockResolvedValueOnce(false);
    find.mockResolvedValue([seen("gone")]);
    saveTo.mockResolvedValue(false);
    const o = theses({ path: "/open.tsout", unsaved: true }, {});
    await act(() => o.current.open("/x/mine.tsout"));
    act(() => o.current.setNotice({ lines: [], failed: "save" }));
    await act(() => o.current.answer("leave"));
    expect([o.current.notice?.failed, o.current.notice?.dataMissing]).toEqual([undefined, true]);
  });

  it("takes the new places into the choice for another computer that was begun meanwhile", async () => {
    opened = { work: null, items: results(["/old/a.csv"]) };
    const o = theses({ path: "/x/mine.tsout" }, {});
    const answer = await looking(o);
    act(() => o.current.startMoving());
    const before = o.current.moving;
    movePlace.mockImplementation(() => (opened = { work: null, items: results(["/x/a.csv"]) }));
    await answer([seen("beside", "/x/a.csv")]);
    expect([before?.study, o.current.moving]).toEqual([{ work: null, items: results(["/old/a.csv"]) }, { ...before, study: opened }]);
    // Nothing is in a new place, so what the person chooses from stays as it is.
    const now = o.current.moving;
    find.mockResolvedValue([seen("here")]);
    await act(() => o.current.foundAt("/x/a.csv"));
    expect(o.current.moving).toBe(now);
  });
});

describe("a file that the person showed", () => {
  it("says where to look, and nothing about where the thesis is", async () => {
    opened = { work: null, items: results(["\\\\server\\share\\a.csv", "\\\\other\\share\\b.csv"]) };
    const o = theses({ path: "\\\\server\\mine\\study.tsout" }, {});
    await act(() => o.current.foundAt("\\\\other\\new\\c.csv"));
    expect([find.mock.lastCall?.[0].map((f) => f.path), find.mock.lastCall?.[1]]).toEqual([["\\\\server\\share\\a.csv"], "\\\\other\\new\\"]);
  });

  it("does not speak of another file beside the thesis when it lies in the folder that was shown", async () => {
    opened = { work: null, items: results(["/old/a.csv", "/old/b.csv", "/old/c.csv"]) };
    const o = theses({ path: "/x/mine.tsout" }, {});
    find.mockResolvedValueOnce([seen("gone"), seen("other"), seen("gone")]);
    await act(() => o.current.open("/x/mine.tsout"));
    find.mockResolvedValueOnce([seen("here"), seen("gone"), seen("other")]);
    await act(() => o.current.foundAt("/new/a.csv"));
    // What was seen beside the thesis when it was opened is still there.
    expect(o.current.notice?.missing?.map((f) => [f.name, f.other])).toEqual([["b.csv", true], ["c.csv", false]]);
  });
});

describe("a study from another computer", () => {
  const into = vi.spyOn(client, "pickDirectoryDialog");
  const unpack = vi.spyOn(client.api, "openStudyPack");
  const runtime = vi.spyOn(client.api, "getRuntimeSnapshot");
  const r = (rVersion: string, rAvailable = true) => ({ rAvailable, rVersion }) as RuntimeSnapshot;
  beforeEach(() => {
    into.mockReset().mockResolvedValue("/here");
    unpack.mockReset().mockResolvedValue({ thesis: "/here/mine/mine.tsout", folder: "/here/mine", files: 1 });
    runtime.mockReset().mockResolvedValue(r("R version 4.3.3 (2024-02-29)"));
    opened = { work: null, items: results(["/here/mine/a.csv", "gone.csv"]) };
    find.mockResolvedValue([seen("here"), seen("gone")]);
  });
  const arrived = async () => {
    const o = theses({}, {});
    await act(() => o.current.arrive("/stick/mine.tsmove"));
    return o;
  };

  it("is put where the person says, opened from there, and offers to calculate what has its data", async () => {
    const o = await arrived();
    expect([unpack.mock.calls, openFrom.mock.calls]).toEqual([[["/stick/mine.tsmove", "/here"]], [["/here/mine/mine.tsout"]]]);
    expect([said(o), o.current.notice?.check, o.current.notice?.missing]).toEqual([[t.arrived("mine", "/here/mine"), t.sameR("4.3.3")], ["r0"], gone("gone.csv")]);
  });

  it("says when this computer has another R, none, or older rules, and offers only what can be done", async () => {
    runtime.mockResolvedValue(r("R version 4.5.1 (2025-06-13)"));
    let o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.otherR("4.3.3", "4.5.1"), ["r0"]]);
    runtime.mockResolvedValue(r("", false));
    o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.noR, undefined]);
    opened = { ...opened, items: results(["/here/mine/a.csv"], "4.3.3", ENGINE + 1) };
    find.mockResolvedValue([seen("here")]);
    o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.newer, undefined]);
  });

  it("speaks of no calculating where none of the data came along", async () => {
    find.mockResolvedValue([seen("gone"), seen("gone")]);
    const o = await arrived();
    expect([said(o), o.current.notice?.check, o.current.notice?.missing]).toEqual([[t.arrived("mine", "/here/mine")], undefined, gone("a.csv", "gone.csv")]);
    expect(runtime).not.toHaveBeenCalled();
  });

  it("changes nothing when the person closes the window for the folder, or the file is damaged", async () => {
    into.mockResolvedValueOnce(null);
    let o = await arrived();
    expect([unpack.mock.calls, o.current.notice]).toEqual([[], null]);
    unpack.mockRejectedValueOnce("data_error|study_damaged|");
    o = await arrived();
    expect([openFrom.mock.calls, said(o), o.current.notice?.wrong]).toEqual([[], [t.errors.study_damaged], true]);
  });

  it("asks about the open work before it is left, and says where the study is when the person stays", async () => {
    const o = theses({}, { snapshot: session() });
    await act(() => o.current.arrive("/stick/mine.tsmove"));
    expect([o.current.asking, unpack.mock.calls.length, openFrom.mock.calls]).toEqual([true, 1, []]);
    await act(() => o.current.answer("stay"));
    expect([openFrom.mock.calls, said(o)]).toEqual([[], [t.arrived("mine", "/here/mine")]]);
    await act(() => o.current.arrive("/stick/mine.tsmove"));
    await act(() => o.current.answer("leave"));
    expect([openFrom.mock.calls, saveTo.mock.calls]).toEqual([[["/here/mine/mine.tsout"]], []]);
  });

  it("says nothing about R in a thesis that was opened meanwhile", async () => {
    runtime.mockImplementationOnce(async () => (which++, r("R version 4.3.3 (2024-02-29)")));
    expect(said(await arrived())).toEqual([t.arrived("mine", "/here/mine")]);
  });

  it("still says where the study is when the open thesis could not be saved and the person stays", async () => {
    saveTo.mockResolvedValueOnce(undefined);
    const o = theses({ path: "/stick/a.tsout", unsaved: true }, {});
    await act(() => o.current.arrive("/stick/mine.tsmove"));
    expect([o.current.asking, o.current.elsewhere, o.current.arriving]).toEqual([true, true, false]);
    await act(() => o.current.answer("stay"));
    expect([said(o), o.current.notice?.failed, openFrom.mock.calls]).toEqual([[t.arrived("mine", "/here/mine")], "save", []]);
  });

  it("holds the page while the study is unpacked, and saves what was still being typed", async () => {
    let arrive = (_: Awaited<ReturnType<typeof client.api.openStudyPack>>) => {};
    unpack.mockImplementationOnce(() => new Promise((yes) => (arrive = yes)));
    const { result, rerender } = renderHook(
      ({ unsaved }) => useTheses({ outputs: { items: [], shelf: NO_SHELF, path: "/a.tsout", unsaved, work: null, busy: false, saveTo, openFrom, asFile: () => opened, movePlace, which: () => 0 } as unknown as Outputs, analysis: { snapshot: () => null, offer: null, source: null, busy: null, close: vi.fn(), park: () => NO_SHELF, continueWith } as unknown as Analysis, blocked: false, onSwitched: () => {} }),
      { initialProps: { unsaved: false }, wrapper: ({ children }: { children: ReactNode }) => <I18nProvider initialLocale="en">{children}</I18nProvider> },
    );
    let whole = Promise.resolve();
    await act(async () => void (whole = result.current.arrive("/stick/mine.tsmove")));
    expect([result.current.arriving, result.current.inDialog, unpack.mock.calls, saveTo.mock.calls]).toEqual([true, true, [], []]);
    // The field that was open is left now.
    rerender({ unsaved: true });
    await act(() => vi.waitFor(() => expect(unpack).toHaveBeenCalled()));
    await act(async () => (arrive({ thesis: "/here/mine/mine.tsout", folder: "/here/mine", files: 1 }), whole));
    expect(saveTo.mock.calls.map((c) => [c[0], c[3]])).toEqual([["/a.tsout", "changed"]]);
    expect(saveTo.mock.invocationCallOrder[0]).toBeLessThan(openFrom.mock.invocationCallOrder[0]);
    expect([result.current.arriving, result.current.inDialog]).toEqual([false, false]);
  });
});

it("takes one thesis to another computer under its own name, and forgets the choice when another one is opened", async () => {
  opened = { work: null, items: results(["/a.csv"]) };
  const o = theses({ path: "C:\\x\\first.tsout" }, {});
  act(() => o.current.startMoving());
  expect([o.current.moving, o.current.inDialog]).toEqual([{ study: opened, thesis: "C:\\x\\first.tsout", first: "C:\\x\\first.tsmove" }, true]);
  await act(() => o.current.open("/x/second.tsout"));
  expect([o.current.moving, o.current.inDialog]).toEqual([null, false]);
  act(() => o.current.startMoving());
  await act(() => o.current.start());
  expect(o.current.moving).toBeNull();
});
