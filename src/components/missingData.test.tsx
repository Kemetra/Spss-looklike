import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { ThesisNotices } from "./ThesisNotices";

const setNotice = vi.fn();
const onFindData = vi.fn();
const theses = { notice: { lines: [() => "Mine is open now."], dataMissing: true }, setNotice, answer: vi.fn(), can: true, saving: false, asking: false, elsewhere: false } as unknown as Parameters<typeof ThesisNotices>[0]["theses"];
const page = (missingFile: string | null, busy = false) => (
  <I18nProvider initialLocale="en">
    <ThesisNotices theses={theses} error={null} missingFile={missingFile} busy={busy} onFindData={onFindData} onCheck={vi.fn()} />
  </I18nProvider>
);
const button = () => screen.queryByRole("button", { name: "Show where it is" });

it("names the file that is missing, and asks for it only while the thesis waits for it", () => {
  const { rerender } = render(page("small.csv"));
  expect(screen.getByRole("status")).toHaveTextContent("“small.csv” was not found");
  fireEvent.click(button()!);
  // The notice stays: whoever closes the file window still needs it.
  expect([onFindData.mock.calls.length, setNotice.mock.calls.length]).toEqual([1, 0]);
  rerender(page("small.csv", true));
  expect(button()).toBeDisabled();
  // Other data were opened from the list.
  rerender(page(null));
  expect(button()).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Mine is open now.");
});
