import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepNow, useKeeper, useNotKept } from "./keep";

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("writes the last value after a short pause, and also while changes keep coming", async () => {
  const write = vi.fn((_: number) => Promise.resolve());
  const { result } = renderHook(() => useKeeper(write));
  result.current.keep(1);
  result.current.keep(2);
  await wait(500);
  expect(write.mock.calls).toEqual([[2]]);
  // A person who types for five seconds without a pause.
  for (let i = 0; i < 25; i += 1) {
    result.current.keep(10 + i);
    await wait(200);
  }
  expect(write.mock.calls.length).toBeGreaterThanOrEqual(3);
});

it("writes at once what still waits when the window closes", async () => {
  const write = vi.fn((_: string) => Promise.resolve());
  const { result, unmount } = renderHook(() => useKeeper(write));
  result.current.keep("last words");
  await act(() => keepNow());
  expect(write.mock.calls).toEqual([["last words"]]);
  await wait(3000);
  expect(write).toHaveBeenCalledTimes(1);
  result.current.keep("gone");
  unmount();
  await act(() => keepNow());
  expect(write).toHaveBeenCalledTimes(1);
});

it("writes one after another, and says when a write fails and when it works again", async () => {
  const landed: number[] = [];
  let fail = false;
  const write = (n: number) => new Promise<void>((done, no) => setTimeout(() => (fail ? no(new Error("full")) : (landed.push(n), done())), n === 1 ? 900 : 10));
  const { result } = renderHook(() => ({ ...useKeeper(write), failed: useNotKept() }));
  const heard = vi.fn();
  result.current.keep(1);
  await wait(450);
  result.current.keep(2, heard);
  await wait(3000);
  expect(landed).toEqual([1, 2]);
  expect(heard).toHaveBeenLastCalledWith(true);
  expect(result.current.failed).toBe(false);
  fail = true;
  result.current.keep(3, heard);
  await wait(1000);
  expect([result.current.failed, heard.mock.lastCall]).toEqual([true, [false]]);
  fail = false;
  result.current.keep(4);
  await wait(1000);
  expect([result.current.failed, landed]).toEqual([false, [1, 2, 4]]);
});

it("tells a full disk apart from another trouble", async () => {
  let why = "data_error|disk_full|";
  const { result } = renderHook(() => ({ ...useKeeper(() => Promise.reject(why)), failed: useNotKept() }));
  result.current.keep("a note");
  await wait(500);
  expect(result.current.failed).toBe("full");
  why = "Database error: database is locked";
  await wait(5000);
  expect(result.current.failed).toBe(true);
});

it("tries a failed write again, by itself and once more when the window closes", async () => {
  let locked = true;
  const landed: string[] = [];
  const write = vi.fn(async (word: string) => {
    if (locked) throw new Error("locked");
    landed.push(word);
  });
  const { result } = renderHook(() => ({ ...useKeeper(write), failed: useNotKept() }));
  result.current.keep("a note");
  await wait(500);
  expect(result.current.failed).toBe(true);
  locked = false;
  await wait(5000);
  expect([landed, result.current.failed]).toEqual([["a note"], false]);
  locked = true;
  result.current.keep("last words");
  await wait(500);
  expect(await act(() => keepNow())).toBe(false);
  locked = false;
  expect(await act(() => keepNow())).toBe(true);
  expect(landed).toEqual(["a note", "last words"]);
});

it("does not say that the newest value is kept when an older one lands", async () => {
  let land = () => {};
  const write = vi.fn((_: string) => new Promise<void>((done) => (land = done)));
  const { result } = renderHook(() => useKeeper(write));
  const heard = vi.fn();
  result.current.keep("choices", heard);
  await wait(500);
  result.current.keep("choices and their result", heard);
  await act(async () => land());
  expect(heard).not.toHaveBeenCalled();
  await wait(500);
  expect(heard).not.toHaveBeenCalled();
  await act(async () => land());
  expect(write.mock.lastCall).toEqual(["choices and their result"]);
  expect(heard).toHaveBeenLastCalledWith(true);
});
