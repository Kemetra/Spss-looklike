import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { PreparePanel } from "./PreparePanel";

const columns = ["Support", "Trust"].flatMap((a, i) => [1, 2, 3].map((n) => ({
  key: `V${i * 3 + n}`, name: `${a} ${n}`, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `${value}`, count: 8 })), origin: null,
}))) as unknown as DataColumn[];
const file = (token: string) => ({ token, sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns }) as unknown as DatasetSummary;
let now: Preparation;
const prepareWith = vi.fn(async (change: (p: Preparation) => Partial<Preparation>) => {
  now = { ...now, ...change(now) };
  return null;
});
const page = (token: string, data = file(token)) => (
  <I18nProvider initialLocale="en">
    <PreparePanel session={{ data, preparation: now, prepareWith, busy: null, change: () => {}, setTab: () => {} } as unknown as Parameters<typeof PreparePanel>[0]["session"]} planning={{ library: null } as unknown as Parameters<typeof PreparePanel>[0]["planning"]} onMap={toMap} />
  </I18nProvider>
);
const toMap = vi.fn();
const all = () => screen.getByRole("button", { name: "Make both axes" });
const fine = { notes: [] } as unknown as DataAnalysisResult;

beforeEach(() => {
  now = NO_PREPARATION;
  prepareWith.mockClear();
});
afterEach(() => vi.restoreAllMocks());

const against = (r: unknown) => ((JSON.stringify(r).includes("V4") ? { notes: [{ code: "reversed_item", detail: { key: "V6", names: [] } }] } : fine) as unknown as DataAnalysisResult);

it.each([["Yes, turn it round and save the axis", ["V6"]], ["No, save the axis as it is", []]])("asks one question about an item that goes the other way: %s", async (answer, reversed) => {
  vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r) => against(r));
  const { rerender } = render(page("one"));
  await act(async () => void fireEvent.click(all()));
  rerender(page("two"));
  expect(now.axes.map((a) => a.name)).toEqual(["Support"]);
  expect(screen.getByText(/The answers to .*Trust 3.* go against the rest of .*Trust/)).toBeTruthy();
  // No answer is suggested.
  const answers = ["Yes, turn it round and save the axis", "No, save the axis as it is", "Look at the items"].map((name) => screen.getByRole("button", { name: new RegExp(name) }).className);
  expect(new Set(answers).size).toBe(1);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: new RegExp(answer) })));
  expect(now.axes.map((a) => [a.name, a.reversed])).toEqual([["Support", []], ["Trust", reversed]]);
});

it("asks nothing about answers that have other numbers now", async () => {
  vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r) => against(r));
  const { rerender } = render(page("one"));
  await act(async () => void fireEvent.click(all()));
  const other = { ...file("two"), columns: columns.map((c) => ({ ...c, answers: c.answers.map((a) => ({ ...a, value: 6 - a.value })) })) };
  rerender(page("two", other));
  expect(screen.queryByText(/go against the rest/)).toBeNull();
  expect(screen.getByRole("button", { name: /^Review “Trust”/ })).toBeEnabled();
});

it("names an axis that a person has to look at", async () => {
  vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r) => (JSON.stringify(r).includes("V4") ? ({ notes: [{ code: "weak_item", detail: { key: "V6", names: [] } }] } as unknown as DataAnalysisResult) : fine));
  const { rerender } = render(page("one"));
  await act(async () => void fireEvent.click(all()));
  rerender(page("two"));
  expect(screen.getByText(/1 axis was made\..*Look at these yourself.*Trust/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Review “Trust”/ })).toBeEnabled();
});

it("makes nothing of columns that changed meanwhile, and lets the person press again", async () => {
  let finish = (_: DataAnalysisResult) => {};
  const run = vi.spyOn(api, "runDataAnalysis").mockImplementation(() => new Promise((r) => (finish = r)));
  const { rerender } = render(page("one"));
  await act(async () => void fireEvent.click(all()));
  expect(all()).toBeDisabled();
  rerender(page("two"));
  run.mockResolvedValue(fine);
  await act(async () => finish(fine));
  expect(prepareWith).not.toHaveBeenCalled();
  expect(screen.getByText(/The data changed while the app was looking/)).toBeTruthy();
  expect(all()).toBeEnabled();
  await act(async () => void fireEvent.click(all()));
  expect(now.axes.map((a) => a.name)).toEqual(["Support", "Trust"]);
});

it("points to the short way from the questionnaire file until there is an axis", () => {
  const { rerender } = render(page("one"));
  fireEvent.click(screen.getByRole("button", { name: "Read them in the thesis map" }));
  expect(toMap).toHaveBeenCalledTimes(1);
  now = { ...now, axes: [{ key: "S1", name: "Support", items: ["V1", "V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] };
  rerender(page("two"));
  expect(screen.queryByRole("button", { name: "Read them in the thesis map" })).toBeNull();
});
