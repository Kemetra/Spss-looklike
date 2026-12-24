import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, moveChoices, readSession, type SavedSession } from "./analysisChoices";
import { showLike } from "./numberChecks";
import { useDataAnalysis } from "./useDataAnalysis";

const column = (key: string, name: string): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 9, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [],
});
const file = (token: string, names = ["a", "b", "c"], sha256 = "one"): DatasetSummary => ({
  token, sha256, fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 9, preview: [],
  columns: names.map((n, i) => column(`V${i + 1}`, n)),
});
const answer = (r: DataAnalysisRequest) => ({ ranAt: r.variables.join("+") }) as DataAnalysisResult;
const session = (patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a", "b", "c"],
  choices: { ...NO_CHOICES, chosen: ["V2"] }, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});

const run = vi.spyOn(api, "runDataAnalysis");
const save = vi.spyOn(api, "saveAnalysisSession");
const load = vi.spyOn(api, "loadAnalysisSession");
const open = vi.spyOn(api, "openDataset");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  run.mockReset().mockImplementation(async (r) => answer(r));
  save.mockReset().mockResolvedValue(undefined);
  load.mockReset().mockResolvedValue(null);
  open.mockReset().mockResolvedValue(file("t1"));
  vi.spyOn(api, "previewDataset").mockResolvedValue(file("t1"));
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(file("t1"));
});
afterEach(() => vi.useRealTimers());

async function opened() {
  const { result } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => result.current.lookAt("/f.csv"));
  expect(result.current.data).toBeNull();
  await act(() => result.current.openLooked());
  return result;
}

it("updates only after the person has pressed Run, and once for several quick changes", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await wait(2000);
  expect(run).not.toHaveBeenCalled();

  await act(async () => s.current.run());
  expect(s.current.fresh).toBe(true);
  act(() => s.current.change({ chosen: ["V1", "V2"] }));
  expect([s.current.fresh, s.current.updating, s.current.result?.ranAt]).toEqual([false, true, "V1"]);
  await wait(300);
  act(() => s.current.change({ chosen: ["V1", "V2", "V3"] }));
  await wait(700);
  expect(run).toHaveBeenCalledTimes(2);
  expect([s.current.fresh, s.current.result?.ranAt]).toEqual([true, "V1+V2+V3"]);

  // Another kind of analysis starts with the person again.
  act(() => s.current.change({ kind: "correlation" }));
  await wait(2000);
  expect(s.current.result).toBeNull();
  expect(run).toHaveBeenCalledTimes(2);
});

it("hides an old result when automatic updating is off or a choice is missing", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  act(() => s.current.change({ chosen: [] }));
  expect(s.current.result).toBeNull();
  act(() => {
    s.current.setAutoUpdate(false);
    s.current.change({ chosen: ["V2"] });
  });
  await wait(2000);
  expect(s.current.result).toBeNull();
  expect(run).toHaveBeenCalledTimes(1);
});

it("does not repeat a failed update, and drops a result that arrives after a new file", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  run.mockRejectedValueOnce("data_error|r_failed|");
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(5000);
  expect(run).toHaveBeenCalledTimes(2);
  expect([s.current.error, s.current.result]).toEqual(["data_error|r_failed|", null]);

  let finish = (_: DataAnalysisResult) => {};
  run.mockImplementationOnce(() => new Promise((r) => (finish = r)));
  act(() => s.current.change({ chosen: ["V3"] }));
  await wait(700);
  act(() => s.current.change({ kind: "correlation" }));
  await act(async () => finish(answer({ variables: ["late"] } as DataAnalysisRequest)));
  expect(s.current.result).toBeNull();
});

it("saves the choices but no rows, and never before it knows about earlier work", async () => {
  const s = await opened();
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(500);
  expect(s.current.autosaved).toBe(true);
  const last = save.mock.lastCall![0]!;
  expect(last).toMatchObject({ source: { type: "file", path: "/f.csv" }, columns: ["a", "b", "c"], choices: { chosen: ["V2"] }, showResult: false });
  expect(last).not.toHaveProperty("preview");

  load.mockResolvedValue(session());
  const next = renderHook(() => useDataAnalysis());
  await wait(1000);
  expect(next.result.current.offer?.fileName).toBe("f.csv");
  save.mockClear();
  await wait(1000);
  expect(save).not.toHaveBeenCalled();
});

it("continues the saved work with its result", async () => {
  load.mockResolvedValue(session());
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  expect([s.current.offer, s.current.fileChanged, s.current.result?.ranAt]).toEqual([null, false, "V2"]);
});

it("follows columns by name in a file that changed, and lets the person run it", async () => {
  load.mockResolvedValue(session());
  open.mockResolvedValue(file("t2", ["new", "a", "b"], "two"));
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  await wait(2000);
  expect([s.current.fileChanged, s.current.choices.chosen]).toEqual([true, ["V3"]]);
  expect(run).not.toHaveBeenCalled();
});

it("keeps the offer when the file is missing", async () => {
  load.mockResolvedValue(session());
  open.mockRejectedValue("data_error|file_not_found|");
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.restore());
  expect(s.current.offer).not.toBeNull();
  expect(s.current.error).toBe("data_error|file_not_found|");
  await act(async () => s.current.forget());
  expect(save).toHaveBeenLastCalledWith(null);
});

it("moves answers with their columns and ignores unreadable saved work", () => {
  const saved = session({
    choices: { ...NO_CHOICES, outcome: "V1", group: "V3", roles: { V1: "code", V3: "amount" }, noAnswer: { "V1:99": true, "V3:-1": true } },
  });
  expect(moveChoices(saved, file("t", ["x", "a"], "two"))).toMatchObject({ outcome: "V2", group: "", roles: { V2: "code" }, noAnswer: { "V2:99": true } });
  expect(moveChoices(saved, file("t", ["x", "a"], "two")).noAnswer).toEqual({ "V2:99": true });
  expect(readSession({ ...session(), v: 2 })).toBeNull();
  expect(readSession({ ...session(), choices: { kind: "other" } })).toBeNull();
  expect(readSession("text")).toBeNull();
  expect(readSession(JSON.parse(JSON.stringify(session())))).toEqual(session());
});

it("shows calculated numbers with the digits of the known answer", () => {
  expect(showLike("2.072", 2.07167)).toBe("2.072");
  expect(showLike("-3482258.63459582", -3482258.6345958)).toBe("-3482258.63459580");
  expect(showLike("0.000429796848199937", 0.00042979684819993)).toBe("0.000429796848199930");
});

it("tells the output list which results are new and which are updates", async () => {
  const seen: string[] = [];
  const { result: s } = renderHook(() => useDataAnalysis({ onResult: (r, how) => seen.push(`${how} ${r.ranAt}`), onDraft: () => {} }));
  await wait(0);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  act(() => s.current.change({ chosen: ["V1"] }));
  await act(async () => s.current.run());
  act(() => s.current.change({ chosen: ["V2"] }));
  await wait(700);
  // Pressing Run again without a change gives the same numbers, so it is not a second result.
  await act(async () => s.current.run());
  act(() => s.current.setAutoUpdate(false));
  act(() => s.current.change({ chosen: ["V3"] }));
  await act(async () => s.current.run());
  expect(seen).toEqual(["new V1", "update V2", "update V2", "new V3"]);
});

it("opens the data of an output file without running anything", async () => {
  const { result: s } = renderHook(() => useDataAnalysis());
  await wait(0);
  await act(() => s.current.continueWith(session()));
  await wait(2000);
  expect([s.current.data?.token, s.current.choices.chosen]).toEqual(["t1", ["V2"]]);
  expect(run).not.toHaveBeenCalled();
});
