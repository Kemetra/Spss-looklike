import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { twoRunsText } from "../i18n/twoRuns";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import type { OutputItem } from "./outputs";
import { StudyRuns } from "./StudyRuns";
import { GROUPS, ran, work } from "./testData/plans";
import sample from "./testData/sampleResults.json";

const file = vi.hoisted(() => ({ raw: null as unknown }));
vi.mock("../api/client", async (original) => {
  const real = await original<{ api: object }>();
  return { ...real, pickOpenFileDialog: async () => "/x/a.tsout", api: { ...real.api, openOutputFile: async () => file.raw } };
});

const SAMPLE = sample as unknown as Record<string, DataAnalysisResult>;
const chapter = (text: string) => ({ title: "", number: "", feminine: true, before: [], hypotheses: [{ id: "1", text, kind: "research", results: [], comment: "" }] }) as never;
const held = (result: DataAnalysisResult, id: string): OutputItem => ({ ...ran(GROUPS, "2026-12-27T10:00:00Z", work()), id, made: null, result: { ...structuredClone(result), fileSha256: "one" } });
const DAMAGED = { kind: "analysis", id: "q", result: { analysis: "regression", tables: "damaged" } };
const texts = Object.values(twoRunsText);
const has = (container: HTMLElement, pick: (t: (typeof texts)[number]) => string) => texts.some((t) => container.textContent!.includes(pick(t)));

async function page(before: unknown[], after: OutputItem[], was = "H", is = "H") {
  file.raw = { format: "thesis-studio-output", v: 1, savedAt: "", work: null, items: before, chapter: chapter(was) };
  const { container } = render(<I18nProvider><StudyRuns items={after} chapter={chapter(is)} path={null} onShowResult={() => {}} /></I18nProvider>);
  fireEvent.click(container.querySelector("button")!);
  await vi.waitFor(() => expect(has(container, (t) => t.limits)).toBe(true));
  return container;
}

it("shows hypotheses, unread entries and lonely results also where no result has a partner", async () => {
  const shown = await page([held(SAMPLE.welch, "a"), DAMAGED], [held(SAMPLE.reliability, "b")], "Old words", "New words");
  for (const pick of [(t: (typeof texts)[number]) => t.nothingShared, (t: (typeof texts)[number]) => t.gone, (t: (typeof texts)[number]) => t.added, (t: (typeof texts)[number]) => t.decisions, (t: (typeof texts)[number]) => t.open]) expect(has(shown, pick)).toBe(true);
  expect(shown.textContent).toContain("New words");
});

it("does not say that everything is the same when something was not compared", async () => {
  const shown = await page([held(SAMPLE.welch, "a"), DAMAGED], [held(SAMPLE.welch, "a")]);
  expect([has(shown, (t) => t.allSame(1)), has(shown, (t) => t.partSame(1)), shown.querySelector(".callout-ok")]).toEqual([false, true, null]);
});
