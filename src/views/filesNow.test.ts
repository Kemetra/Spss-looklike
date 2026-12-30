// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { FileOnDisk } from "../types/dataAnalysis";
import { NO_CHOICES, type SavedSession } from "./analysisChoices";
import { useFilesNow } from "./filesNow";
import { isItemOutOfDate, type AnalysisItem } from "./outputs";

const work = (path: string, sha256: string, contents?: string) => ({ source: { type: "file", path }, sheet: null, encoding: null, sha256, ...(contents && { contents }), choices: NO_CHOICES }) as unknown as SavedSession;
const filesNow = vi.spyOn(api, "filesNow");
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

it("asks once for each place, and says what the file holds now", async () => {
  filesNow.mockReset().mockResolvedValue([{ sha256: "b", table: { contents: "cb", rows: 12 } }]);
  const [one, two] = [work("/a.csv", "a", "ca"), work("/a.csv", "older")];
  const { result: r } = renderHook(() => useFilesNow([one, two, { ...one, source: { type: "sample", locale: "en" } }], () => false));
  expect(r.current.files(one)).toBeNull();
  await settle();
  expect(filesNow.mock.calls).toEqual([[[{ path: "/a.csv", sheet: null, encoding: null, reading: undefined, known: ["a", "older"] }]]]);
  expect(r.current.files(two)).toEqual({ sha256: "b", contents: "cb", rows: 12 });
  expect(r.current.files(work("/other.csv", "a"))).toBeNull();
});

it("looks again when the person comes back to the app and from time to time, and keeps what it knew when a file cannot be read", async () => {
  filesNow.mockReset().mockResolvedValue([{ sha256: "a", table: null }]);
  const one = work("/a.csv", "a", "ca");
  const { result: r, unmount } = renderHook(() => useFilesNow([one], () => false));
  await settle();
  // Known contents are not read again.
  expect(r.current.files(one)).toEqual({ sha256: "a", contents: "ca", rows: null });
  const before = r.current.files;
  await settle(8000);
  expect(filesNow).toHaveBeenCalledTimes(2);
  // Nothing changed, so no page is drawn again.
  expect(r.current.files).toBe(before);
  filesNow.mockResolvedValue([null as FileOnDisk | null]);
  act(() => void window.dispatchEvent(new Event("focus")));
  await settle();
  expect(filesNow).toHaveBeenCalledTimes(3);
  expect(r.current.files(one)).toEqual({ sha256: "a", contents: "ca", rows: null });
  unmount();
  await settle(30000);
  expect(filesNow).toHaveBeenCalledTimes(3);
});

it("looks at once at a file that came while it was still looking at the ones before", async () => {
  let answer: (now: FileOnDisk[]) => void = () => {};
  filesNow.mockReset().mockReturnValueOnce(new Promise((done) => (answer = done))).mockResolvedValue([{ sha256: "b", table: null }]);
  const [old, newer] = [work("/a.csv", "a"), work("/a (1).csv", "a")];
  const { result: r, rerender, unmount } = renderHook(({ works }) => useFilesNow(works, () => false), { initialProps: { works: [old] } });
  rerender({ works: [newer] });
  expect(filesNow).toHaveBeenCalledTimes(1);
  answer([{ sha256: "a", table: null }]);
  await settle();
  // Not only after the seconds between two looks.
  expect(filesNow).toHaveBeenCalledTimes(2);
  expect(r.current.files(newer)?.sha256).toBe("b");
  unmount();
});

it("never looks at a place that the person did not open", async () => {
  filesNow.mockReset().mockResolvedValue([]);
  renderHook(() => useFilesNow([work("//other/share/a.csv", "a")], () => true));
  await settle(9000);
  expect(filesNow).not.toHaveBeenCalled();
});

it("goes by the file on the disk, and by the open data only when the disk says nothing", () => {
  const item = (sha256: string, contents?: string) => ({ result: { fileName: "a.csv", sheet: null, fileSha256: sha256 }, made: { work: work("/a.csv", sha256, contents) } }) as unknown as AnalysisItem;
  const open = { fileName: "a.csv", sheet: null, sha256: "new", contents: "cn" };
  const on = (sha256: string, contents: string | null) => () => ({ sha256, contents, rows: 1 });
  // The app was just started, and no data are open yet.
  expect(isItemOutOfDate(item("old", "co"), null, on("new", "cn"))).toBe(true);
  expect(isItemOutOfDate(item("old", "co"), null, on("other bytes", "co"))).toBe(false);
  // The result was calculated again, and it is the open data that are old.
  expect(isItemOutOfDate(item("new", "cn"), { ...open, sha256: "old", contents: "co" }, on("new", "cn"))).toBe(false);
  expect([isItemOutOfDate(item("old", "co"), open), isItemOutOfDate(item("old", "cn"), open), isItemOutOfDate(item("old"), null)]).toEqual([true, false, false]);
});
