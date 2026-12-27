import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { Axis, DatasetSummary, Design, Preparation } from "../types/dataAnalysis";
import { useDataAnalysis } from "./useDataAnalysis";

const column = (key: string, name: string) => ({ key, name, description: null, kind: "numeric", valid: 9, missing: 0, distinct: 9, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null });
const FILE = { token: "t", sha256: "one", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 9, preview: [], columns: ["a", "b", "c"].map((n, i) => column(`V${i + 1}`, n)) } as unknown as DatasetSummary;
/** The saves that the core has not answered yet. */
let waiting: (() => void)[] = [];
const prepare = vi.spyOn(api, "prepareDataset");

beforeEach(() => {
  waiting = [];
  prepare.mockReset().mockImplementation((token) => new Promise((done) => waiting.push(() => done({ ...FILE, token: `${token}+` }))));
  vi.spyOn(api, "saveAnalysisSession").mockResolvedValue(undefined);
  vi.spyOn(api, "loadAnalysisSession").mockResolvedValue(null);
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(FILE);
  vi.spyOn(api, "previewDataset").mockResolvedValue({ ...FILE, noticed: { top: [], namesRow: null, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0 } });
});

it("keeps what was decided while a slower save was on its way", async () => {
  const { result: s } = renderHook(() => useDataAnalysis({ onResult: vi.fn(), onDraft: vi.fn() }));
  await act(async () => undefined);
  await act(() => s.current.lookAt("/f.csv"));
  await act(() => s.current.openLooked());
  const axis: Axis = { key: "S1", name: "Calm", items: ["V1", "V2"], reversed: ["V2"], min: 1, max: 5, minAnswered: 0.8 };
  const design: Design = { rows: "pairs", unit: "V3" };
  // The page of the axis holds the save from before R looked at the answers. Meanwhile the person answers a question.
  const { prepareWith: late } = s.current;
  let saves: Promise<unknown>[] = [];
  act(() => {
    saves = [s.current.prepareWith(() => ({ design }))];
  });
  await act(async () => undefined);
  act(() => void saves.push(late((now: Preparation) => ({ axes: [...now.axes, axis] }))));
  await act(async () => undefined);
  // One after another: the second waits for what the first one says.
  expect(waiting).toHaveLength(1);
  await act(async () => waiting[0]());
  await act(async () => waiting[1]());
  expect(await Promise.all(saves)).toEqual([null, null]);
  expect(prepare.mock.calls.map(([token]) => token)).toEqual(["t", "t+"]);
  expect(s.current.preparation).toMatchObject({ design, axes: [axis] });
});
