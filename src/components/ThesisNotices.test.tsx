import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { moveText } from "../i18n/moveStudy";
import { thesesText } from "../i18n/theses";
import type { Notice } from "../views/useTheses";
import { ThesisNotices } from "./ThesisNotices";

const setNotice = vi.fn();
const onCheck = vi.fn();
const onFindData = vi.fn();
const t = moveText.en;
function show(notice: Notice) {
  const theses = { notice, setNotice, answer: vi.fn(), can: true, saving: false, asking: false, elsewhere: false, moving: null } as unknown as Parameters<typeof ThesisNotices>[0]["theses"];
  render(<I18nProvider initialLocale="en"><ThesisNotices theses={theses} error={null} onFindData={onFindData} onCheck={onCheck} /></I18nProvider>);
  return screen.getByRole("status");
}
beforeEach(() => {
  vi.useFakeTimers();
  for (const f of [setNotice, onCheck, onFindData]) f.mockReset();
});
afterEach(() => vi.useRealTimers());
const hour = () => act(() => vi.advanceTimersByTimeAsync(3_600_000));

it("names every data file that is gone, and waits until the person has read it", async () => {
  const box = show({ lines: [(w) => w.opened("Mine")], missing: ["a.csv", "b.csv"] });
  expect([box.textContent?.includes(t.missing(["a.csv", "b.csv"])), box.className.includes("callout-warn"), screen.queryByText(thesesText.en.findData)]).toEqual([true, true, null]);
  await hour();
  expect(setNotice).not.toHaveBeenCalled();
});

it("says one thing about the open file and not two", () => {
  expect(show({ lines: [], dataMissing: true, missing: ["a.csv", "b.csv"] }).textContent).not.toContain(thesesText.en.dataMissing);
  expect(screen.getByRole("button", { name: thesesText.en.findData })).toBeTruthy();
});

it("calculates again only when the person presses the button", async () => {
  show({ lines: [(_, l) => moveText[l].sameR("4.3.3")], check: ["r1", "r2"] });
  await hour();
  expect([onCheck.mock.calls, setNotice.mock.calls]).toEqual([[], []]);
  fireEvent.click(screen.getByRole("button", { name: t.check }));
  expect([onCheck.mock.calls, setNotice.mock.calls]).toEqual([[[["r1", "r2"]]], [[null]]]);
});

it("lets good news pass by itself", async () => {
  show({ lines: [(_, l) => moveText[l].beside(["a.csv"])] });
  await hour();
  expect(setNotice).toHaveBeenCalledWith(null);
});
