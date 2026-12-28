import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { StopCalculation, StoppedNote } from "../components/StopCalculation";
import { explainError } from "../i18n/dataAnalysis";
import type { DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, PublishedRequest } from "../types/dataAnalysis";
import { NO_CHOICES } from "./analysisChoices";
import { repeatStep, reopen, type Step } from "./repeat";
import { useDataAnalysis } from "./useDataAnalysis";
import { useRepeat } from "./useRepeat";

vi.mock("./repeat", async (original) => ({ ...(await original<typeof import("./repeat")>()), repeatStep: vi.fn(), reopen: vi.fn() }));

const STOPPED = "data_error|stopped|";
const column = (key: string, name: string): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 9, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null,
});
const FILE: DatasetSummary = {
  token: "t1", sha256: "one", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 9, preview: [],
  columns: ["a", "b", "c"].map((n, i) => column(`V${i + 1}`, n)),
};
const answer = (r: DataAnalysisRequest) => ({ ranAt: r.variables.join("+") }) as DataAnalysisResult;

/** The backend: a calculation goes on until the test lets it finish, or until its name is stopped. */
const working = new Map<string, { finish: () => void; fail: (e: unknown) => void }>();
const calculate = <T,>(name: string | undefined, value: T) => new Promise<T>((finish, fail) => working.set(name!, { finish: () => finish(value), fail }));
const run = vi.spyOn(api, "runDataAnalysis");
const stop = vi.spyOn(api, "stopAnalysis");
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const finish = () => act(async () => [...working.values()].at(-1)!.finish());

beforeEach(() => {
  vi.useFakeTimers();
  working.clear();
  run.mockReset().mockImplementation((r, name) => calculate(name, answer(r)));
  stop.mockReset().mockImplementation(async (name) => {
    working.get(name)?.fail(STOPPED);
    return null;
  });
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(FILE);
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...FILE, noticed: { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 } });
});
afterEach(() => vi.useRealTimers());

async function opened() {
  const onResult = vi.fn();
  const { result } = renderHook(() => useDataAnalysis({ onResult, onDraft: vi.fn() }));
  await wait(0);
  await act(() => result.current.lookAt("/f.csv"));
  await act(() => result.current.openLooked());
  act(() => result.current.change({ chosen: ["V1"] }));
  return { s: result, onResult };
}

describe("stopping what is open", () => {
  it("keeps nothing of a stopped analysis, and says so without an error", async () => {
    const { s, onResult } = await opened();
    act(() => void s.current.run());
    expect(s.current.busy).toBe("run");
    await act(() => s.current.stop());
    expect([s.current.busy, s.current.stopped, s.current.error, s.current.result]).toEqual([null, "run", null, null]);
    expect(onResult).not.toHaveBeenCalled();

    // Each press has a name of its own, so an old stop does not reach a new run.
    act(() => void s.current.run());
    expect(s.current.stopped).toBeNull();
    await finish();
    expect(s.current.result?.ranAt).toBe("V1");
    expect(new Set(run.mock.calls.map(([, name]) => name)).size).toBe(2);
  });

  it("does not start a stopped update again by itself", async () => {
    const { s } = await opened();
    act(() => void s.current.run());
    await finish();
    act(() => s.current.change({ chosen: ["V1", "V2"] }));
    await wait(700);
    expect(run).toHaveBeenCalledTimes(2);
    await act(() => s.current.stop());
    await wait(5000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(s.current.stopped).toBe("run");

    act(() => s.current.change({ chosen: ["V1", "V3"] }));
    expect(s.current.stopped).toBeNull();
    await wait(700);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("leaves the result alone when a question about it is stopped", async () => {
    const { s, onResult } = await opened();
    act(() => void s.current.run());
    await finish();
    act(() => void s.current.checkUp());
    await act(() => s.current.stop());
    expect([s.current.stopped, s.current.checkUpError, s.current.checkedUp, s.current.fresh]).toEqual(["checkup", null, null, true]);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("ends the groups that were to follow, and keeps those that were finished", async () => {
    const { s, onResult } = await opened();
    const done = vi.fn();
    act(() => void s.current.runGroups("V3", ["x", "y", "z"], done));
    await finish();
    expect(run).toHaveBeenCalledTimes(2);
    await act(() => s.current.stop());
    expect(run).toHaveBeenCalledTimes(2);
    expect(done.mock.calls).toEqual([["x", null]]);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect([s.current.busy, s.current.stopped]).toEqual([null, "groups"]);
  });

  it("ends the steps of a plan that were to follow", async () => {
    const { s } = await opened();
    const end = vi.fn();
    const steps = [["V1"], ["V2"], ["V3"]].map((chosen) => ({ ...NO_CHOICES, chosen }));
    act(() => void s.current.runSteps(steps, { start: vi.fn(), end, stopped: () => false }));
    await finish();
    await act(() => s.current.stop());
    expect(run).toHaveBeenCalledTimes(2);
    expect(end.mock.calls).toEqual([[0, { itemId: null }], [1, { error: STOPPED }]]);
    expect(explainError(STOPPED, "en")).toBe("You stopped this calculation.");
  });

  it("stops numbers from a published study", async () => {
    const { s } = await opened();
    vi.spyOn(api, "analysePublished").mockImplementation((_, name) => calculate(name, {} as DataAnalysisResult));
    act(() => void s.current.analysePublished({} as PublishedRequest));
    await act(() => s.current.stop());
    expect([s.current.busy, s.current.stopped, s.current.publishedError, s.current.publishedResult]).toEqual([null, "published", null, null]);
  });
});

it("stops a repeat at once, and goes on later with the same result", async () => {
  vi.mocked(reopen).mockResolvedValue({ summary: FILE, source: { type: "file", path: "/new.csv" }, token: "t2" });
  vi.mocked(repeatStep).mockReset().mockImplementation((_step, _file, _names, options) => calculate(options?.run, { result: {}, made: {}, notices: [] } as never));
  const step = (id: string) => ({ step: { id, made: { work: { source: { type: "file", path: "/old.csv" }, sheet: null } }, result: {} } as unknown as Step, title: id });
  const onRepeated = vi.fn();
  const { result: r } = renderHook(() => useRepeat(onRepeated));
  await act(async () => void (await r.current.open({ type: "file", path: "/new.csv" }, {})));
  act(() => void r.current.start({ steps: [step("one"), step("two"), step("three")], renames: {}, inPlace: false }));
  await finish();
  await act(async () => r.current.stop());
  expect([r.current.state, r.current.at, r.current.error, r.current.done.map((d) => d.id)]).toEqual(["stopped", 1, null, ["one"]]);
  expect(repeatStep).toHaveBeenCalledTimes(2);

  act(() => void r.current.goOn(false));
  await finish();
  await finish();
  expect([r.current.state, r.current.done.map((d) => d.id)]).toEqual(["finished", ["one", "two", "three"]]);
  expect(onRepeated).toHaveBeenCalledTimes(3);
});

describe("the Stop button", () => {
  it("appears once the calculation takes longer than a moment", async () => {
    const onStop = vi.fn().mockResolvedValue(null);
    render(<StopCalculation onStop={onStop} />);
    expect(screen.queryByRole("button")).toBeNull();
    await wait(2100);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(button).toHaveProperty("disabled", true);
  });

  it("says how many samples are done, for a calculation that counts them", async () => {
    const progress = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("x")).mockResolvedValue([1200, 5000]);
    render(<StopCalculation onStop={vi.fn()} progress={progress} />);
    await wait(1100);
    expect(document.querySelector("progress")).toBeNull();
    await wait(600);
    expect(screen.getByText("1,200 of 5,000 samples")).toBeTruthy();
    expect(document.querySelector("progress")?.value).toBe(1200);
  });

  it("can be pressed again when the stop did not arrive", async () => {
    render(<StopCalculation onStop={() => Promise.reject(new Error("x"))} />);
    await wait(1500);
    await act(async () => void fireEvent.click(screen.getByRole("button")));
    expect(screen.getByRole("button")).toHaveProperty("disabled", false);
  });

  it("gives the keyboard to the message that takes its place", () => {
    render(<StoppedNote />);
    expect(document.activeElement).toBe(screen.getByRole("status"));
  });
});
