import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../api/client";
import { useNotKept } from "../keep";
import { NO_CHOICES, type SavedSession } from "./analysisChoices";
import { useHistory } from "./useHistory";

it("writes over no steps that could not be read, and the page says that nothing is kept", async () => {
  vi.useFakeTimers();
  vi.spyOn(api, "loadAnalysisHistory").mockRejectedValue("Serialization error: x");
  const save = vi.spyOn(api, "saveAnalysisHistory").mockResolvedValue(undefined);
  const { result } = renderHook(() => ({ ...useHistory(), notKept: useNotKept() }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(result.current.notKept).toBe(true);
  const work: SavedSession = { v: 1, source: { type: "file", path: "/a.csv" }, fileName: "a.csv", sheet: null, encoding: null, sha256: "x", columns: ["a"], choices: NO_CHOICES, savedAt: "x", showResult: false, autoUpdate: true };
  act(() => result.current.add("choices", work));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(save).not.toHaveBeenCalled();
  vi.useRealTimers();
});
