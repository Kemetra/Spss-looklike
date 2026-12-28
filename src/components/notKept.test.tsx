import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { thesesText } from "../i18n/theses";
import { useKeeper } from "../keep";
import { ThesisNotices } from "./ThesisNotices";

const t = thesesText.en;
const save = vi.fn();
const saveElsewhere = vi.fn();
type Shown = Parameters<typeof ThesisNotices>[0];
const props = { theses: { notice: null, can: true, saving: false, asking: false, save, saveElsewhere }, error: null, onFindData: vi.fn() } as unknown as Shown;

/** A page whose work cannot be kept. */
const Page = ({ why }: { why: string }) => {
  const { keep } = useKeeper(() => Promise.reject(why));
  return <I18nProvider initialLocale="en"><button type="button" onClick={() => keep("a note")}>write</button><ThesisNotices {...props} /></I18nProvider>;
};
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it.each([
  ["Database error: database is locked", t.notKept, t.save, save],
  // The place of the thesis is most likely on the same full disk.
  ["data_error|disk_full|", t.notKeptFull, t.saveElsewhere, saveElsewhere],
] as const)("says why work is not kept, and offers what helps: %s", async (why, text, button, pressed) => {
  render(<Page why={why} />);
  fireEvent.click(screen.getByText("write"));
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(screen.getByRole("alert").textContent).toContain(text);
  fireEvent.click(screen.getByRole("button", { name: button }));
  expect(pressed).toHaveBeenCalledTimes(1);
});
