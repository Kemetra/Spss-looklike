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

/** A file with one column of words. Joining two ways of writing takes a word away, so the words after it get other numbers, as in the core. */
const words = (name: string, texts: string[]) =>
  ({ ...FILE, token: name, sha256: name, fileName: name, columns: [{ ...column("V1", name), kind: "text", distinct: texts.length, categorical: true, answers: texts.map((text, i) => ({ value: i + 1, text, count: 3 })) }, column("V2", "n")] }) as unknown as DatasetSummary;
const open = async (first: DatasetSummary) => {
  const { result: s } = renderHook(() => useDataAnalysis({ onResult: vi.fn(), onDraft: vi.fn() }));
  await act(async () => undefined);
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(first);
  await act(() => s.current.lookAt(`/${first.fileName}`));
  await act(() => s.current.openLooked());
  return s;
};

it("keeps the answer that was chosen when a late save follows one that gave the answers new numbers", async () => {
  const s = await open(words("a.csv", ["a", "b", "c", "d"]));
  prepare.mockImplementation((_, wanted) => new Promise((done) => waiting.push(() => done(words("a.csv", wanted.mends ? ["a", "c", "d"] : ["a", "b", "c", "d"])))));
  await act(async () => s.current.change({ kind: "logistic", outcome: "V1", event: "3" }));
  const { prepareWith: late } = s.current;
  act(() => void s.current.prepareWith(() => ({ mends: [{ type: "same", column: "V1", texts: ["a", "b"], to: "a" }] })));
  act(() => void late(() => ({ design: { rows: "apart", unit: null } })));
  await act(async () => undefined);
  await act(async () => waiting[0]());
  await act(async () => waiting[1]());
  // The person chose "c", which is the second word now.
  expect(s.current.choices.event).toBe("2");
});

it("does not put a save of one file into another that was opened meanwhile", async () => {
  const s = await open(words("a.csv", ["a", "b"]));
  act(() => void s.current.prepareWith(() => ({ meanings: [{ column: "V1", text: "About the first file", unit: "" }] })));
  await act(async () => undefined);
  vi.spyOn(api, "openPreviewedDataset").mockResolvedValue(words("b.csv", ["x", "y"]));
  await act(() => s.current.lookAt("/b.csv"));
  await act(() => s.current.openLooked());
  await act(async () => waiting[0]());
  expect(s.current.data!.columns[0].name).toBe("b.csv");
  expect(s.current.preparation.meanings).toBeUndefined();
});

it("goes on with the next save when one of them could not be made", async () => {
  const s = await open(FILE);
  const broken = new Error("no such column");
  let saves: Promise<unknown>[] = [];
  act(() => {
    saves = [s.current.prepareWith(() => { throw broken; }), s.current.prepareWith(() => ({ missing: [{ column: "V1", value: 9 }] }))];
  });
  await act(async () => undefined);
  await act(async () => waiting[0]());
  expect(await Promise.all(saves)).toEqual([broken, null]);
  expect(s.current.preparation.missing).toEqual([{ column: "V1", value: 9 }]);
});
