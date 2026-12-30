import { afterEach, expect, it, vi } from "vitest";
import { explainError } from "../i18n/dataAnalysis";
import type { RCodeRequest, Reading } from "../types/dataAnalysis";
import type { Combining } from "../types/measurements";
import { api } from "./client";

afterEach(() => vi.unstubAllGlobals());
const reading = (answerOrder: unknown) => ({ header: null, decimalComma: false, answerOrder }) as Reading;
const asked = () => {
  const calls: { cmd: string; args: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) => {
    const call = JSON.parse(body);
    calls.push(call);
    return { ok: true, json: async () => ({ ok: true, data: call.cmd === "files_now" ? call.args.files.map(({ path }: { path: string }) => ({ sha256: path })) : {} }) };
  });
  return calls;
};

it("a damaged order of answers in a project file is said in plain words, before anything is read", async () => {
  const calls = asked();
  const version = (r: Reading) => ({ path: "/a.csv", sheet: null, encoding: null, reading: r });
  for (const bad of [300, -1, 1.5, "x", true].map(reading)) {
    for (const ask of [() => api.openDataset("/a.csv", { reading: bad }), () => api.previewDataset("/a.csv", { reading: bad }), () => api.openRepeatDataset("/a.csv", { reading: bad }, "en"), () => api.openSampleDataset("ar", bad), () => api.compareVersions(version(reading(2)), version(bad), null, "en"),
      () => api.rCode({ reading: bad } as RCodeRequest), () => api.saveRCode({ reading: bad } as RCodeRequest, "/a.R"), () => api.previewMeasurements({ times: [version(reading(2)), version(bad)] } as unknown as Combining), () => api.combineMeasurements({ times: [version(bad)] } as unknown as Combining, "/b", [])]) {
      const error = await ask().then(() => null, (e: unknown) => e);
      expect(explainError(error, "en")).toMatch(/^The saved work does not say in a form the app can read how the answers in words were put in order/);
      expect(explainError(error, "ar")).toMatch(/^ترتيب الإجابات المكتوبة بالكلمات محفوظ/);
    }
  }
  expect(calls).toEqual([]);
  for (const good of [undefined, null, 0, 1, 2].map(reading)) await api.openDataset("/a.csv", { reading: good });
  await api.openSampleDataset("ar", null);
  expect(calls).toHaveLength(6);
});

it("a file with such an order does not keep the app from looking at the others", async () => {
  const calls = asked();
  const file = (path: string, order: unknown) => ({ path, known: [], reading: reading(order) });
  expect(await api.filesNow([file("/a", 2), file("/b", "x"), file("/c", 1)])).toEqual([{ sha256: "/a" }, null, { sha256: "/c" }]);
  expect(calls).toHaveLength(1);
});
