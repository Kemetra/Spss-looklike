import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { moveText } from "../i18n/moveStudy";
import { thesesText } from "../i18n/theses";
import type { MissingFile } from "../views/studyMove";
import type { Notice } from "../views/useTheses";
import { ThesisNotices } from "./ThesisNotices";

const setNotice = vi.fn();
const onCheck = vi.fn();
const onFindData = vi.fn();
const t = moveText.en;
const gone = (name: string, patch: Partial<MissingFile> = {}): MissingFile => ({ name, people: null, other: false, ...patch });
function show(notice: Notice | null, patch: object = {}) {
  const theses = { notice, setNotice, answer: vi.fn(), can: true, saving: false, asking: false, elsewhere: false, moving: null, arriving: false, ...patch } as unknown as Parameters<typeof ThesisNotices>[0]["theses"];
  render(<I18nProvider initialLocale="en"><ThesisNotices theses={theses} error={null} missingFile="a.csv" busy={false} onFindData={onFindData} onCheck={onCheck} /></I18nProvider>);
  return notice && screen.getByRole("status");
}
beforeEach(() => {
  vi.useFakeTimers();
  for (const f of [setNotice, onCheck, onFindData]) f.mockReset();
});
afterEach(() => vi.useRealTimers());
const hour = () => act(() => vi.advanceTimersByTimeAsync(3_600_000));

it("names every data file that is gone, and waits until the person has read it", async () => {
  const box = show({ lines: [(w) => w.opened("Mine")], missing: [gone("a.csv"), gone("b.csv")] })!;
  expect([box.textContent?.includes("Not in their place: “a.csv”, “b.csv”."), box.className.includes("callout-warn"), screen.queryByText(thesesText.en.findData)]).toEqual([true, true, null]);
  await hour();
  expect(setNotice).not.toHaveBeenCalled();
});

it("says one thing about the open file and not two", () => {
  expect(show({ lines: [], dataMissing: true, missing: [gone("a.csv"), gone("b.csv")] })!.textContent).not.toContain(thesesText.en.dataMissing("a.csv"));
  expect(screen.getByRole("button", { name: thesesText.en.findData })).toBeTruthy();
});

it("tells two files of one name apart, and says which one lies there with other contents", () => {
  const box = show({ lines: [], missing: [gone("a.csv", { people: 36 }), gone("a.csv", { people: 40, other: true })] })!;
  expect(box.textContent).toContain("“a.csv” (36 people), “a.csv” (40 people).");
  expect(box.textContent).toContain(t.other(["a.csv"]));
});

it("keeps what the person has to read after they were asked something", async () => {
  show({ lines: [(_, l) => moveText[l].arrived("Mine", "/here")], stays: true });
  await hour();
  expect(setNotice).not.toHaveBeenCalled();
});

it("waits in front of the page while a study arrives, and there is nothing to press", async () => {
  show(null, { arriving: true });
  await act(() => vi.advanceTimersByTimeAsync(10));
  const dialog = screen.getByRole("dialog", { name: t.opening });
  expect([dialog.textContent?.includes(t.openingWait), screen.queryAllByRole("button"), dialog.contains(document.activeElement)]).toEqual([true, [], true]);
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.keyDown(document, { key: "Tab" });
  expect([screen.queryByRole("dialog") !== null, dialog.contains(document.activeElement)]).toEqual([true, true]);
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
