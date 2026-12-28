// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { Change, DatasetSummary, Noticed, Reading } from "../types/dataAnalysis";
import { ChangesNote, FileNotes, NamesNote, NamesRow, columnLetters } from "./FileNotes";

afterEach(cleanup);

const lookAt = vi.fn();
const turnRound = vi.fn();
const top = [{ number: 1, cells: ["Survey"] }, { number: 3, cells: ["age", "rate"] }, { number: 4, cells: ["20", "60,5"] }];
function show(noticed: Partial<Noticed>, reading: Reading | null = null, questions: string[] = [], changes?: Change[]) {
  lookAt.mockClear();
  const summary = { sheet: "S", encoding: null, reading, changes, columns: questions.map((question) => ({ question })), noticed: { top, namesRow: 1, startsWithPerson: false, withComma: null, below: [], underOneQuestion: 0, ...noticed } };
  const session = { look: { path: "/f.xlsx", summary }, busy: null, lookAt, turnRound } as never;
  render(
    <I18nProvider>
      <FileNotes session={session} />
      <NamesRow session={session} />
    </I18nProvider>,
  );
}
const asked = () => lookAt.mock.lastCall;
/** The answer to what the notes ask. The quiet way to turn the table round always stands under them. */
const answer = () => screen.getAllByRole("button").filter((b) => !b.classList.contains("link")).at(-1)!;

it("says where the names were found, and takes another row for them", () => {
  show({ namesRow: 3 }, { header: 3, decimalComma: true });
  expect(document.body.textContent).toMatch(/3/);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
  // The other choices about the file stay.
  expect(asked()).toEqual(["/f.xlsx", { sheet: "S", encoding: null, reading: { header: 0, decimalComma: true, twoRows: false, shortNames: true } }]);
});

it("says that the names stand in two rows, and lets the person have it otherwise", () => {
  show({ namesRow: 3 }, { header: 3, decimalComma: false, twoRows: true });
  expect(document.body.textContent).toMatch(/3.*4/);
  expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("two");
  fireEvent.click(answer());
  expect(asked()?.[1].reading).toEqual({ header: 3, decimalComma: false, twoRows: false });
  cleanup();
  // The app did not see it, and the person does.
  show({ namesRow: 3 }, { header: 3, decimalComma: false });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "two" } });
  expect(asked()?.[1].reading).toEqual({ header: 3, decimalComma: false, twoRows: true, shortNames: true });
  cleanup();
  // Nothing stands under the last row that is shown.
  show({ namesRow: 4 }, { header: 4, decimalComma: false });
  expect([...document.querySelectorAll("option")].map((o) => o.value)).not.toContain("two");
});

it("asks about a file without names, and only then about its numbers with a comma", () => {
  show({ startsWithPerson: true, withComma: { column: "60,5", example: "60,5" } });
  fireEvent.click(answer());
  expect(asked()?.[1].reading).toEqual({ header: 0, decimalComma: false });
  cleanup();
  show({ withComma: { column: "rate", example: "60,5" } });
  expect(document.body.textContent).toContain("60.5");
  fireEvent.click(answer());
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
  fireEvent.click(answer());
  expect(asked()?.[1].reading).toEqual({ header: 3, decimalComma: true, withoutEnd: false });
  cleanup();
  show({ below });
  fireEvent.click(answer());
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: false, withoutEnd: true });
});

it("says that names are short, and writes the whole ones when the person wants them", () => {
  show({ underOneQuestion: 5 }, { header: null, decimalComma: false, shortNames: true }, ["Rate these", "Rate these"]);
  expect(document.body.textContent).toMatch(/5 .*Rate these/);
  fireEvent.click(answer());
  expect(asked()?.[1].reading).toEqual({ header: null, decimalComma: false, shortNames: false });
  cleanup();
  // Several questions are not listed.
  show({ underOneQuestion: 5 }, { header: null, decimalComma: false, shortNames: true }, ["Rate these", "How often"]);
  expect(document.body.textContent).not.toMatch(/Rate these|How often/);
  cleanup();
  show({ underOneQuestion: 5 });
  fireEvent.click(answer());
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

it("offers to turn a table round, and to read it as it stands again", () => {
  const people = { number: 28, cells: ["Mean", "3.5"] };
  show({ onItsSide: true, startsWithPerson: true, withComma: { column: "60,5", example: "60,5" } }, { header: 3, decimalComma: false });
  // The other questions wait until the table stands as it should.
  const [turn, ...others] = screen.getAllByRole("button");
  expect(others).toEqual([]);
  fireEvent.click(turn);
  expect(turnRound.mock.lastCall).toMatchObject(["/f.xlsx", { reading: { header: 3 } }]);
  cleanup();
  show({ below: [people] }, { header: 3, decimalComma: false, turned: true, withoutEnd: true });
  expect(document.body.textContent).toMatch(/AB \(.*Mean/);
  expect(screen.getAllByRole("option")[1].textContent).toContain("C: age");
  fireEvent.click(screen.getAllByRole("button")[0]);
  expect(turnRound.mock.lastCall?.[1].reading.turned).toBe(true);
  cleanup();
  // Where the app sees nothing, the person can still say it.
  show({}, { header: null, decimalComma: false });
  fireEvent.click(screen.getByRole("button"));
  expect(turnRound).toHaveBeenCalledTimes(3);
});

it("names the cells that Excel could not calculate, and reads the file again", () => {
  const cells = { column: "mean", error: "#DIV/0!", cells: 5, rows: [3, 5, 7] };
  show({ withoutResult: [cells] }, { header: 3, decimalComma: true });
  expect(document.body.textContent).toMatch(/mean.*#DIV\/0!.*3.*5.*7.*2/);
  fireEvent.click(answer());
  expect(asked()).toEqual(["/f.xlsx", { sheet: "S", encoding: null, reading: { header: 3, decimalComma: true } }]);
  cleanup();
  // A formula that was never calculated is another matter, with another way out.
  const open = ["a", "b", "c", "d", "e"].map((column) => ({ column, error: "", cells: 1, rows: [28] }));
  show({ withoutResult: [cells, ...open] }, { header: 3, decimalComma: false, turned: true });
  const [errors, notCalculated] = [...document.querySelectorAll(".callout-warn")].map((c) => c.textContent);
  expect(errors).toMatch(/mean.*C.*E.*G/);
  expect(notCalculated).toMatch(/a.*AB.*c.*AB.*2/);
  cleanup();
  // In a table on its side the rows are not people yet.
  show({ onItsSide: true, withoutResult: [cells] });
  expect(document.body.textContent).not.toMatch(/DIV/);
});

it("calls columns as a spreadsheet does", () => {
  expect([1, 5, 26, 27, 52, 53, 702, 703].map(columnLetters)).toEqual(["A", "E", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
});

it("says what is read in another way than it stands in the file, a line for each kind, with what is lost first", () => {
  const codes = ["id", "phone", "card", "room"].map((column) => ({ what: "codes" as const, column, example: "007", cells: 9 }));
  const merged = { what: "merged" as const, column: "city", example: "A2:A9", cells: 7 };
  show({}, null, [], [...codes, merged]);
  const lines = [...document.querySelectorAll("li")].map((li) => li.textContent!);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(/city.*A2:A9.*7/);
  // Long lists end in how many more there are.
  expect(lines[1]).toMatch(/id.*007.*phone.*card/);
  expect(lines[1]).not.toContain("room");
  expect(lines[1]).toContain("1");
  expect(document.querySelector("li")!.closest(".callout")!.classList).toContain("callout-warn");
  cleanup();
  // Nothing is lost here, so it is no warning.
  show({}, null, [], codes);
  expect(document.querySelector("li")!.closest(".callout")!.classList).not.toContain("callout-warn");
  cleanup();
  show({}, null, [], []);
  expect(document.querySelector("li")).toBeNull();
  // A table on its side has other columns once it is turned round.
  cleanup();
  show({ onItsSide: true }, null, [], codes);
  expect(document.querySelector("li")).toBeNull();
});

it("says the same under the open data in one line, which is open when something is lost", () => {
  const note = (changes?: Change[]) => {
    cleanup();
    render(
      <I18nProvider>
        <ChangesNote quiet changes={changes} />
      </I18nProvider>,
    );
    return document.querySelector("details");
  };
  const empty: Change = { what: "empty", column: "town", example: "NA", cells: 2 };
  const codes: Change = { what: "codes", column: "id", example: "007", cells: 9 };
  const quiet = note([codes, empty, { ...empty, column: "age" }])!;
  expect(quiet.open).toBe(false);
  expect(quiet.querySelector("summary")!.textContent).toContain("2");
  expect(quiet.textContent).toContain("town");
  // The codes stand among the things to check, with a way to make numbers of them.
  expect(quiet.textContent).not.toContain("007");
  expect(note([empty, { what: "digits", column: "n", example: "12345678901234567", cells: 1 }])!.open).toBe(true);
  // Each column that loses something is named, however many there are.
  const lost = ["n1", "n2", "n3", "n4", "n5"].map((column): Change => ({ what: "digits", column, example: "12345678901234567", cells: 1 }));
  for (const { column } of lost) expect(note(lost)!.textContent).toContain(column);
  expect(note([codes])).toBeNull();
  expect(note()).toBeNull();
});

it("has words for every kind of change in both languages", () => {
  const kinds = ["codes", "zeros", "digits", "shortened", "empty", "days", "merged", "missing", "same_name", "decimals", "numbers", "one_answer", "one_name", "old_times"] as const;
  for (const locale of ["ar", "en"]) {
    localStorage.setItem("thesis-studio-locale", locale);
    show({}, null, [], kinds.map((what) => ({ what, column: `c_${what}`, example: "1", cells: 1 })));
    expect(document.querySelectorAll("li")).toHaveLength(kinds.length);
    for (const what of kinds) expect(document.body.textContent).toContain(`c_${what}`);
    cleanup();
  }
  localStorage.removeItem("thesis-studio-locale");
});
