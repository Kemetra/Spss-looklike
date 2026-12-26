import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { changesOf, readHistory, sameState, withStep, type HistoryStep } from "./history";
import { NO_CHOICES, NO_PREPARATION, type Choices, type SavedSession } from "./analysisChoices";
import { useDataAnalysis } from "./useDataAnalysis";
import { useHistory } from "./useHistory";

const PLAIN = { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 };

const column = (key: string, name: string): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null,
});
const data: DatasetSummary = { token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", sha256: "one", rows: 90, columns: [column("V1", "a"), column("V2", "b"), column("V3", "c")], preview: [] };
const answerTo = (request: DataAnalysisRequest): DataAnalysisResult => ({
  analysis: request.analysis, method: "pearson", outcome: null, group: null, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] },
  rowsUsed: 9, rowsTotal: 9, fileName: "f.csv", sheet: null, fileSha256: "one", rVersion: "4", appVersion: "0", ranAt: "2026-01-01T00:00:00Z", tables: [],
});

const save = vi.spyOn(api, "saveAnalysisHistory");
const load = vi.spyOn(api, "loadAnalysisHistory");
const open = vi.spyOn(api, "openDataset");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
beforeEach(() => {
  vi.useFakeTimers();
  save.mockReset().mockResolvedValue(undefined);
  load.mockReset().mockResolvedValue(null);
  open.mockReset().mockResolvedValue(data);
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...data, noticed: PLAIN });
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(data);
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "prepareDataset").mockResolvedValue(data);
  vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r) => answerTo(r));
});
afterEach(() => vi.useRealTimers());

async function started() {
  const onResult = vi.fn();
  const { result } = renderHook(() => {
    const history = useHistory();
    return { history, session: useDataAnalysis({ onResult, onDraft: () => {}, onStep: history.add }) };
  });
  await wait(0);
  await act(() => result.current.session.lookAt("/f.csv"));
  await act(() => result.current.session.openLooked());
  act(() => result.current.session.change({ kind: "correlation", chosen: ["V1", "V2"] }));
  await act(async () => result.current.session.run());
  return { r: result, onResult };
}
const whats = (steps: HistoryStep[]) => steps.map((s) => s.what);

it("keeps every step, also those that an automatic update replaces on the page", async () => {
  const { r } = await started();
  act(() => r.current.session.change({ chosen: ["V1", "V2", "V3"] }));
  await wait(700);
  // The same choices again are not a new step.
  await act(async () => r.current.session.run());
  const { steps } = r.current.history;
  expect(whats(steps)).toEqual(["open", "run", "run"]);
  expect(changesOf(steps[2], steps[1])).toEqual({ added: ["c"], removed: [], parts: [], columns: [] });
  expect(changesOf(steps[1], steps[0]).columns).toEqual(["a", "b"]);
  expect(sameState(steps[2].work, { ...steps[2].work, choices: Object.fromEntries(Object.entries(steps[2].work.choices).reverse()) as unknown as Choices })).toBe(true);
  await wait(500);
  expect(save.mock.lastCall![0]).toEqual(steps);
});

it("returns to a step without losing the later ones or what was not run yet", async () => {
  const { r, onResult } = await started();
  act(() => r.current.session.change({ chosen: ["V1", "V2", "V3"] }));
  await wait(700);
  act(() => r.current.session.setAutoUpdate(false));
  act(() => r.current.session.change({ chosen: ["V2", "V3"] }));
  const first = r.current.history.steps[1];
  expect(await act(() => r.current.session.goBackTo(first))).toBe(true);
  expect(r.current.session.choices.chosen).toEqual(["V1", "V2"]);
  expect(r.current.session.result).not.toBeNull();
  // The result in the output list that was on the page stays as it is.
  expect(onResult.mock.lastCall![1]).toBe("new");
  const { steps } = r.current.history;
  expect(whats(steps)).toEqual(["open", "run", "run", "choices", "back"]);
  expect(steps[4].title).toEqual(first.title);
  expect(steps[3].work.choices.chosen).toEqual(["V2", "V3"]);
  await act(() => r.current.session.goBackTo(steps[3]));
  expect(r.current.session.choices.chosen).toEqual(["V2", "V3"]);
});

it("leaves the page as it was when the file of a step is gone", async () => {
  const { r } = await started();
  open.mockRejectedValue("data_error|file_not_found|");
  expect(await act(() => r.current.session.goBackTo(r.current.history.steps[0]))).toBe(false);
  expect(r.current.session.choices.chosen).toEqual(["V1", "V2"]);
  expect(whats(r.current.history.steps)).toEqual(["open", "run"]);
});

it("reads the steps and the reasons back, leaves out a broken one, and saves nothing over steps it could not load", async () => {
  const { r } = await started();
  act(() => r.current.history.setReason(r.current.history.steps[1].id, " my supervisor asked "));
  const { steps } = r.current.history;
  expect(steps[1].reason).toBe("my supervisor asked");
  const stored = JSON.parse(JSON.stringify(steps));
  expect(readHistory([stored[0], { id: "x" }, stored[1]])).toEqual(steps);
  await wait(500);
  save.mockClear();
  load.mockRejectedValue("locked");
  await started();
  await wait(1000);
  expect(save).not.toHaveBeenCalled();
});

it("keeps the reading of written answers as one step", () => {
  const work = (ideas: number, choices: Partial<Choices> = {}): SavedSession => ({
    v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: "UTF-8", sha256: "one", columns: ["a"], choices: { ...NO_CHOICES, ...choices }, showResult: false, autoUpdate: false, savedAt: "",
    preparation: { ...NO_PREPARATION, themes: ideas ? [{ column: "V1", codes: Array.from({ length: ideas }, (_, i) => ({ id: i + 1, name: `idea ${i}` })), answers: {}, second: {} }] : [] },
  });
  let steps = withStep([], "open", work(0));
  for (let i = 1; i <= 5; i++) steps = withStep(steps, "prepare", work(i));
  expect(steps.map((s) => s.what)).toEqual(["open", "prepare"]);
  expect(steps[1].work.preparation?.themes?.[0].codes).toHaveLength(5);
  expect(changesOf(steps[1], steps[0]).parts).toEqual(["themes"]);
  // A step with the person's own words stays as it is.
  steps = withStep([steps[0], { ...steps[1], reason: "first round" }], "prepare", work(6));
  expect(steps).toHaveLength(3);
});

it("takes another way of reading the file for a change", () => {
  const work: SavedSession = { v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: ["a"], choices: NO_CHOICES, showResult: false, autoUpdate: true, savedAt: "" };
  expect(sameState(work, { ...work, savedAt: "later" })).toBe(true);
  expect(sameState(work, { ...work, reading: { header: null, decimalComma: true } })).toBe(false);
});
