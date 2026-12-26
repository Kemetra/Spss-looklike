import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import * as client from "../api/client";
import { I18nProvider } from "../i18n";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "./analysisChoices";
import { NO_SHELF, parked } from "./dataShelf";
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

function theses(outputs: Partial<Outputs>, analysis: { snapshot?: SavedSession | null; offer?: SavedSession | null }) {
  const o = { items: [], chapter: null, comments: [], prior: { questions: [] }, words: { names: [], terms: [] }, path: null, unsaved: false, work: null, workId: null, shelf: NO_SHELF, busy: false, saveTo, openFrom, startEmpty: vi.fn(), ...outputs } as unknown as Outputs;
  const now = analysis.snapshot ?? null;
  const a = { snapshot: () => now, offer: analysis.offer ?? null, source: now?.source ?? null, busy: null, close: vi.fn(), park: () => (now ? parked(o.shelf, now) : o.shelf), continueWith } as unknown as Analysis;
  return renderHook(() => useTheses({ outputs: o, analysis: a, blocked: false, onSwitched: () => {} }), { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider initialLocale="en">{children}</I18nProvider> }).result;
}
beforeEach(() => {
  saveTo.mockReset().mockResolvedValue(true);
  openFrom.mockReset().mockResolvedValue({ work: null, id: null });
  pickPlace.mockReset().mockResolvedValue("/new.tsout");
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
