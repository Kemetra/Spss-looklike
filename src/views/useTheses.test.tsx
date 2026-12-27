import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { I18nProvider } from "../i18n";
import { moveText } from "../i18n/moveStudy";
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
const continueWith = vi.fn(async () => true);
const pickPlace = vi.spyOn(client, "pickSaveFileDialog");
const find = vi.spyOn(client.api, "findStudyFiles");
const movePlace = vi.fn();
/** The thesis after it was opened. */
let opened: Pick<OutputFile, "work" | "data" | "items">;

function theses(outputs: Partial<Outputs>, analysis: { snapshot?: SavedSession | null; offer?: SavedSession | null }) {
  const o = { items: [], chapter: null, comments: [], prior: { questions: [] }, words: { names: [], terms: [] }, path: null, unsaved: false, work: null, workId: null, shelf: NO_SHELF, busy: false, saveTo, openFrom, startEmpty: vi.fn(), asFile: () => opened, movePlace, ...outputs } as unknown as Outputs;
  const now = analysis.snapshot ?? null;
  const a = { snapshot: () => now, offer: analysis.offer ?? null, source: now?.source ?? null, busy: null, close: vi.fn(), park: () => (now ? parked(o.shelf, now) : o.shelf), continueWith } as unknown as Analysis;
  return renderHook(() => useTheses({ outputs: o, analysis: a, blocked: false, onSwitched: () => {} }), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider initialLocale="en">{children}</I18nProvider> }).result;
}
beforeEach(() => {
  saveTo.mockReset().mockResolvedValue(true);
  openFrom.mockReset().mockResolvedValue({ work: null, id: null });
  pickPlace.mockReset().mockResolvedValue("/new.tsout");
  opened = { work: null, items: [] };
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

const t = moveText.en;
const from = (path: string) => session({ source: { type: "file", path }, sha256: path });
const seen = (state: FoundFile["state"], path: string | null = null): FoundFile => ({ state, path, sha256: null, size: null });
/** One result from each place, calculated with `r` and the rules of `engine`. */
const results = (paths: string[], r = "4.3.3", engine = ENGINE) =>
  paths.map((path, i) => ({ id: `r${i}`, kind: "analysis", result: { rVersion: r, engine, notes: [] }, made: { work: from(path), request: {}, followUp: null } })) as unknown as OutputFile["items"];
const said = (of: ReturnType<typeof theses>) => of.current.notice?.lines.map((line) => line(thesesText.en, "en"));

describe("the data files of a thesis that was opened", () => {
  it("names every file that is gone, and brings the ones that lie beside the thesis back", async () => {
    opened = { work: null, items: results(["C:\\old\\a.csv", "C:\\old\\b.csv", "C:\\old\\c.csv", "\\\\server\\d.csv"]) };
    find.mockResolvedValue([seen("beside", "E:\\study\\a.csv"), seen("gone"), seen("gone")]);
    const o = theses({}, {});
    await act(() => o.current.open("E:\\study\\mine.tsout"));
    expect(find.mock.lastCall).toEqual([["a", "b", "c"].map((n) => ({ path: `C:\\old\\${n}.csv`, known: [`C:\\old\\${n}.csv`] })), "E:\\study\\"]);
    expect(movePlace.mock.calls).toEqual([["C:\\old\\a.csv", "E:\\study\\a.csv"]]);
    expect([said(o)?.at(-1), o.current.notice?.missing, o.current.notice?.check]).toEqual([t.beside(["a.csv"]), ["b.csv", "c.csv"], undefined]);
  });

  it("keeps the shorter words where the open file is the only one that is gone", async () => {
    openFrom.mockResolvedValue({ work: from("/a.csv"), id: null });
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

  it("finds the others where the person showed one, and says nothing when there are none", async () => {
    opened = { work: null, items: results(["/old/a.csv"]) };
    find.mockResolvedValueOnce([seen("gone")]);
    const o = theses({}, {});
    await act(() => o.current.foundAt("/new/b.csv"));
    expect(o.current.notice).toBeNull();
    find.mockResolvedValueOnce([seen("beside", "/new/a.csv")]);
    await act(() => o.current.foundAt("/new/b.csv"));
    expect([find.mock.lastCall?.[1], movePlace.mock.calls, said(o)]).toEqual(["/new/", [["/old/a.csv", "/new/a.csv"]], [t.beside(["a.csv"])]]);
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
    expect([said(o), o.current.notice?.check, o.current.notice?.missing]).toEqual([[t.arrived("mine", "/here/mine"), t.sameR("4.3.3")], ["r0"], ["gone.csv"]]);
  });

  it("says when this computer has another R, none, or older rules, and offers only what can be done", async () => {
    runtime.mockResolvedValue(r("R version 4.5.1 (2025-06-13)"));
    let o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.otherR("4.3.3", "4.5.1"), ["r0"]]);
    runtime.mockResolvedValue(r("", false));
    o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.noR, undefined]);
    opened = { ...opened, items: results(["/here/mine/a.csv"], "4.3.3", ENGINE + 1) };
    o = await arrived();
    expect([said(o)?.[1], o.current.notice?.check]).toEqual([t.newer, undefined]);
  });

  it("speaks of no calculating where none of the data came along", async () => {
    find.mockResolvedValue([seen("gone"), seen("gone")]);
    const o = await arrived();
    expect([said(o), o.current.notice?.check, o.current.notice?.missing]).toEqual([[t.arrived("mine", "/here/mine")], undefined, ["a.csv", "gone.csv"]]);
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

  it("asks about the open work first", async () => {
    const o = theses({}, { snapshot: session() });
    await act(() => o.current.arrive("/stick/mine.tsmove"));
    expect([o.current.asking, into.mock.calls]).toEqual([true, []]);
    await act(() => o.current.answer("leave"));
    expect([unpack.mock.calls.length, saveTo.mock.calls.length]).toEqual([1, 0]);
  });
});
