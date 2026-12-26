// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { Noticed, Reading } from "../types/dataAnalysis";
import { FileNotes, NamesRow } from "./FileNotes";

afterEach(cleanup);

const lookAt = vi.fn();
const top = [{ number: 1, cells: ["Survey"] }, { number: 3, cells: ["age", "rate"] }, { number: 4, cells: ["20", "60,5"] }];
function show(noticed: Partial<Noticed>, reading: Reading | null = null) {
  lookAt.mockClear();
  const summary = { sheet: "S", encoding: null, reading, noticed: { top, namesRow: 1, startsWithPerson: false, withComma: null, totalRow: null, ...noticed } };
  const session = { look: { path: "/f.xlsx", summary }, busy: null, lookAt } as never;
  render(
    <I18nProvider>
      <FileNotes session={session} />
      <NamesRow session={session} />
    </I18nProvider>,
  );
}
const asked = () => lookAt.mock.lastCall;

it("says where the names were found, and takes another row for them", () => {
  show({ namesRow: 3 }, { header: 3, decimalComma: true });
  expect(document.body.textContent).toMatch(/3/);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
  // The other choices about the file stay.
  expect(asked()).toEqual(["/f.xlsx", { sheet: "S", encoding: null, reading: { header: 0, decimalComma: true } }]);
});

it("asks about a file without names, and only then about its numbers with a comma", () => {
  show({ startsWithPerson: true, withComma: { column: "60,5", example: "60,5" } });
  fireEvent.click(screen.getByRole("button"));
  expect(asked()?.[1].reading).toEqual({ header: 0, decimalComma: false });
  cleanup();
  show({ withComma: { column: "rate", example: "60,5" } });
  expect(document.body.textContent).toContain("60.5");
  fireEvent.click(screen.getByRole("button"));
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: true });
});

it("shows nothing for a file that names its columns itself", () => {
  show({ top: [], namesRow: null });
  expect(screen.queryByRole("combobox")).toBeNull();
});
