// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DatasetSummary, Noticed, Reading } from "../types/dataAnalysis";
import { FileNotes, NamesNote, NamesRow } from "./FileNotes";

afterEach(cleanup);

const lookAt = vi.fn();
const top = [{ number: 1, cells: ["Survey"] }, { number: 3, cells: ["age", "rate"] }, { number: 4, cells: ["20", "60,5"] }];
function show(noticed: Partial<Noticed>, reading: Reading | null = null, questions: string[] = []) {
  lookAt.mockClear();
  const summary = { sheet: "S", encoding: null, reading, columns: questions.map((question) => ({ question })), noticed: { top, namesRow: 1, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0, ...noticed } };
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

it("says which rows under the table are left out, and lets the person count them", () => {
  const below = [{ number: 42, cells: ["Total", "1460", "110"] }, { number: 43, cells: ["Mean", "36.5"] }];
  show({ below }, { header: 3, decimalComma: true, withoutEnd: true });
  expect(document.body.textContent).toMatch(/42 .*Total.*43 .*Mean/);
  fireEvent.click(screen.getAllByRole("button").at(-1)!);
  expect(asked()?.[1].reading).toEqual({ header: 3, decimalComma: true, withoutEnd: false });
  cleanup();
  show({ below });
  fireEvent.click(screen.getByRole("button"));
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: false, withoutEnd: true });
});

it("says that names are short, and writes the whole ones when the person wants them", () => {
  show({ underOneQuestion: 5 }, { header: null, decimalComma: false, shortNames: true }, ["Rate these", "Rate these"]);
  expect(document.body.textContent).toMatch(/5 .*Rate these/);
  fireEvent.click(screen.getByRole("button"));
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: false, shortNames: false });
  cleanup();
  // Several questions are not listed.
  show({ underOneQuestion: 5 }, { header: null, decimalComma: false, shortNames: true }, ["Rate these", "How often"]);
  expect(document.body.textContent).not.toMatch(/Rate these|How often/);
  cleanup();
  show({ underOneQuestion: 5 });
  fireEvent.click(screen.getByRole("button"));
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: false, shortNames: true });
});

it("offers the questions of an SPSS file as names, and the short names again", () => {
  const onName = vi.fn();
  const note = (fileName: string, ...columns: object[]) => {
    cleanup();
    render(
      <I18nProvider>
        <NamesNote data={{ fileName, columns } as DatasetSummary} busy={false} onName={onName} />
      </I18nProvider>,
    );
    return screen.queryByRole("button");
  };
  const origin = null;
  fireEvent.click(note("a.sav", { name: "Is it easy?", code: "q1", origin })!);
  expect(document.body.textContent).toContain("q1");
  fireEvent.click(note("a.SAV", { name: "q1", description: "Is it easy?", origin })!);
  expect(onName.mock.calls).toEqual([[false], [true]]);
  // Nothing to choose: no questions in the file, or no SPSS file.
  expect(note("a.sav", { name: "q1", description: null, origin })).toBeNull();
  expect(note("a.xlsx", { name: "q1", description: "Is it easy?", origin })).toBeNull();
});
