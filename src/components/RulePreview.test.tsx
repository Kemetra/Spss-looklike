import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { Axis, DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION } from "../views/analysisChoices";
import { RulePreview } from "./RulePreview";

const axis: Axis = { key: "S1", name: "Ease", items: ["V1", "V2", "V3", "V4"], reversed: [], min: 1, max: 5, minAnswered: 0.8 };
const page = (own: Partial<Axis> = {}) => (
  <I18nProvider initialLocale="en">
    <RulePreview data={{ token: "one" } as DatasetSummary} axis={{ ...axis, ...own }} next={(a) => ({ ...NO_PREPARATION, axes: [a] })} />
  </I18nProvider>
);
const counted = (unscored: number) => ({ columns: [{ key: "S1", origin: { type: "score", unscored } }] }) as unknown as DatasetSummary;
const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(500)));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("says how many people each rule loses", async () => {
  vi.spyOn(api, "tryPreparation").mockImplementation(async (_, p) => counted(p.axes[0].minAnswered >= 0.8 ? 9 : p.axes[0].minAnswered > 0.5 ? 2 : 0));
  render(page());
  await later();
  expect(screen.getByRole("status")).toHaveTextContent(/9.*2.*0/);
});

it("counts again once a wrong range is put right, and whatever the name is", async () => {
  const tried = vi.spyOn(api, "tryPreparation").mockImplementation(async (_, p) => {
    if (p.axes[0].max < 5 || p.axes[0].name === "Taken") throw new Error("no");
    return counted(0);
  });
  const { rerender } = render(page({ max: 4, name: "Taken" }));
  await later();
  expect(screen.queryByRole("status")).toBeNull();
  rerender(page({ name: "Taken" }));
  await later();
  expect(screen.getByRole("status")).toBeInTheDocument();
  expect(tried).toHaveBeenCalledTimes(6);
});

it("waits for the counts under way, and sends only the newest after them", async () => {
  const waiting: (() => void)[] = [];
  const tried = vi.spyOn(api, "tryPreparation").mockImplementation(() => new Promise((done) => void waiting.push(() => done(counted(1)))));
  const { rerender } = render(page());
  await later();
  const first = tried.mock.calls.length;
  rerender(page({ items: ["V1", "V2", "V3", "V5"] }));
  await later();
  rerender(page({ items: ["V1", "V2", "V3", "V6"] }));
  await later();
  expect(tried).toHaveBeenCalledTimes(first);
  waiting.splice(0).forEach((go) => go());
  await later();
  expect(tried).toHaveBeenCalledTimes(2 * first);
  expect(tried.mock.lastCall![1].axes[0].items).toContain("V6");
});
