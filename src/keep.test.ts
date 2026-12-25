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
