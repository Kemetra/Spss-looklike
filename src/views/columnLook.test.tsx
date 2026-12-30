import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { ColumnPair, ColumnsLook, LookNumbers, OneColumn } from "../types/columnLook";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { shownLook } from "./columnLook";
import { ColumnLookPanel } from "./ColumnLookPanel";
import { DataTable } from "./DataTable";

vi.mock("../api/client", async (real) => {
  const { api: known, ...rest } = await real<typeof import("../api/client")>();
  return { ...rest, api: { ...known, lookAtColumns: vi.fn() } };
});

const numbers = (min: number, q1: number, median: number, q3: number, max: number, mean: number): LookNumbers => ({ min, q1, median, q3, max, mean, sd: 1.5 });
const column = (key: string, more: Partial<OneColumn>): OneColumn => ({ key, answered: 40, missing: 2, numbers: null, answers: [], others: null, steps: null, ...more });
const age = column("V1", { numbers: numbers(18, 20, 24, 29, 31, 24.4), steps: { start: 15, step: 5, whole: true, bars: [6, 20, 12, 2] } });
const hours = column("V2", { numbers: numbers(1, 1.25, 1.5, 1.75, 2, 1.5), steps: { start: 1, step: 0.5, whole: false, bars: [22, 18] } });
const town = column("V3", { answers: [{ text: "Tanta", count: 30 }, { text: "Rosetta", count: 9 }], others: { answers: 1, people: 1 } });
const look = (columns: OneColumn[], pair: ColumnPair | null = null, leftOut = 0): ColumnsLook => ({ token: "t", people: 42, leftOut, columns, pair });
const about = [
  { key: "V1", name: "Age", kind: "numeric", distinct: 14 },
  { key: "V2", name: "Hours", kind: "numeric", distinct: 30 },
  { key: "V3", name: "Town", kind: "text", distinct: 3 },
  { key: "V4", name: "Own words", kind: "text", distinct: 40 },
].map((c) => ({ valid: 40, missing: 2, answers: [], suspectCodes: [], ...c })) as unknown as DataColumn[];
const names = (l: ColumnsLook) => l.columns.map((c) => about.find((a) => a.key === c.key)!.name);
const shown = (l: ColumnsLook, locale: "en" | "ar" = "en") => shownLook(l, about, names(l), locale);

describe("one look at a column", () => {
  it("names each bar by the numbers that it holds", () => {
    const whole = shown(look([age]));
    expect(whole.table?.rows).toEqual([["15 to 19", "6", "15.0"], ["20 to 24", "20", "50.0"], ["25 to 29", "12", "30.0"], ["30 to 34", "2", "5.0"]]);
    // A bar of 20 to 24 is drawn around its numbers.
    expect(whole.figure).toMatchObject({ type: "histogram", start: 14.5, step: 5 });
    expect(shown(look([hours])).table?.rows.map((r) => r[0])).toEqual(["1 to less than 1.5", "1.5 to 2"]);
    expect(shown(look([hours]), "ar").table?.rows.map((r) => r[0])).toEqual(["من 1 إلى أقل من 1.5", "من 1.5 إلى 2"]);
  });

  it("writes its few numbers as the results do", () => {
    expect(shown(look([age])).numbers.rows).toEqual([["Age", "40", "2", "18", "31", "24.400", "24", "1.500"]]);
    expect(shown(look([hours])).numbers.rows[0].slice(3)).toEqual(["1", "2", "1.500", "1.500", "1.500"]);
    expect(shown(look([town])).numbers.headers).toHaveLength(3);
  });

  it("says whose answers they are, and who is left out", () => {
    expect(shown(look([age], null, 3)).notes).toEqual(["This is your data as it is prepared today. People in it: 42.", "Left out by you, and not counted here: 3."]);
    expect(shown(look([age], null, 3), "ar").notes.join(" ")).toMatch(/42\. تركتهم خارج التحليل ولا يدخلون هنا: 3\./);
  });

  it("counts what one person wrote, and draws nothing where all wrote their own words", () => {
    const some = shown(look([town]));
    expect(some.table?.rows.map((r) => r[0])).toEqual(["Tanta", "Rosetta", "Other answers"]);
    expect(some.notes.at(-1)).toContain("Their words are not listed here.");
    const none = shown(look([column("V4", { others: { answers: 40, people: 40 } })]));
    expect([none.figure, none.table]).toEqual([null, null]);
    expect(none.notes.at(-1)).toContain("40 different answers in their own words");
  });

  it("marks a picture of single people, so that no file gets it, and hides the numbers of a few of them", () => {
    const along = [{ text: null, people: 3, numbers: null }, { text: null, people: 20, numbers: numbers(1, 1, 1.5, 2, 2, 1.4) }, { text: null, people: 12, numbers: null }, { text: null, people: 0, numbers: null }];
    const both = shown(look([age, hours], { type: "cloud", people: 35, cells: [{ x: 18, y: 1, n: 1 }, { x: 31, y: 2, n: 4 }], gathered: true, along }));
    expect(both.figure).toMatchObject({ type: "cloud", people: true, xRange: [18, 31] });
    expect(both.table?.rows.slice(0, 2)).toEqual([["15 to 19", "fewer than 5", "", ""], ["20 to 24", "20", "1.500", "1.400"]]);
    expect(both.table?.rows).toHaveLength(3);
  });

  it("puts groups beside one another and says which are too small", () => {
    const small = { groups: 1, people: 2 };
    const boxes = shown(look([hours, town], { type: "boxes", people: 38, by: 1, groups: [{ text: "Tanta", people: 28, numbers: numbers(1, 1, 1.5, 2, 2, 1.4) }], small }));
    expect(boxes.figure).toMatchObject({ type: "boxes", title: "Hours in each group of Town", rows: [{ name: "Tanta (28)", text: "1.500 [1, 2]" }] });
    expect(boxes.notes.at(-1)).toBe("Groups of fewer than 5 people are not shown (groups: 1, people: 2).");
    const rows = [{ text: "Tanta", people: 8, counts: [6, 2] }];
    const shares = shown(look([town, age], { type: "answers", people: 8, keys: ["1", "2"], others: false, rows, small: { groups: 0, people: 0 } }));
    expect(shares.figure).toMatchObject({ type: "stacked", ordered: true });
    expect(shares.table?.rows).toEqual([["Tanta", "8", "6 (75.0%)", "2 (25.0%)"]]);
    // More parts than four colours can tell apart, without an order, become shaded cells.
    const many = shown(look([age, town], { type: "answers", people: 8, keys: ["a", "b", "c", "d"], others: true, rows: [{ text: "1", people: 8, counts: [1, 1, 2, 2, 2] }], small: { groups: 0, people: 0 } }));
    expect(many.figure).toMatchObject({ type: "matrix", columns: ["a", "b", "c", "d", "Other answers"] });
  });
});

describe("the panel", () => {
  const data = { token: "one", columns: about, weightedBy: "w", preview: [["18", "1", "Tanta", "A long answer in one person's own words"]] } as DatasetSummary;
  const page = (d: DatasetSummary) => (
    <I18nProvider initialLocale="en">
      <ColumnLookPanel data={d} />
    </I18nProvider>
  );
  beforeEach(() => {
    vi.mocked(api.lookAtColumns).mockReset();
  });

  const withRows = (locale: "en" | "ar" = "en") =>
    render(
      <I18nProvider initialLocale={locale}>
        <ColumnLookPanel data={data} table={(chosen, onLook) => <DataTable data={data} rows={1} chosen={chosen} onLook={onLook} />} />
      </I18nProvider>,
    );
  const heading = (name: string) => within(screen.getByRole("table")).getByRole("button", { name });

  it("opens a look from the heading of a column, and goes back to it on closing", async () => {
    vi.mocked(api.lookAtColumns).mockResolvedValue(look([age]));
    withRows();
    expect(screen.queryByRole("button", { name: "Close the look" })).toBeNull();
    const pressed = heading("Age");
    expect(pressed).toHaveAttribute("aria-pressed", "false");
    act(() => pressed.focus());
    fireEvent.click(pressed);
    await screen.findByText(/People in it: 42\./);
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Column")).toHaveValue("V1");
    // What needs a look stands in the look too, and not only in the list of columns.
    expect(screen.getByRole("region", { name: "Look at a column" })).toHaveTextContent("2 empty");
    fireEvent.click(screen.getByRole("button", { name: "Close the look" }));
    expect(screen.getByLabelText("Column")).toHaveValue("");
    expect(pressed).toHaveFocus();
    expect(screen.queryByText(/People in it/)).toBeNull();
  });

  it("goes back to the list on closing when the column was chosen there", async () => {
    vi.mocked(api.lookAtColumns).mockResolvedValue(look([age]));
    withRows();
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "V1" } });
    await screen.findByText(/People in it: 42\./);
    fireEvent.click(screen.getByRole("button", { name: "Close the look" }));
    expect(screen.getByLabelText("Column")).toHaveFocus();
  });

  it("does not move the page for a look that was closed while it was still counted", async () => {
    let count: (look: ColumnsLook) => void = () => {};
    vi.mocked(api.lookAtColumns).mockReturnValueOnce(new Promise((done) => (count = done))).mockResolvedValue(look([age]));
    const moved = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = moved;
    // The look stands far below the part of the page that is in sight.
    const far = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 5000, 300, 300));
    try {
      withRows();
      const other = heading("Age");
      fireEvent.click(heading("Hours"));
      fireEvent.click(screen.getByRole("button", { name: "Close the look" }));
      await act(async () => count(look([hours])));
      fireEvent.change(screen.getByLabelText("Column"), { target: { value: "V1" } });
      await screen.findByText(/People in it: 42\./);
      expect(moved).not.toHaveBeenCalled();
      // The same place is brought into sight when a heading asks for it.
      fireEvent.click(other);
      await waitFor(() => expect(moved).toHaveBeenCalled());
    } finally {
      far.mockRestore();
      Element.prototype.scrollIntoView = before;
    }
  });

  it.each([["en", "ArrowRight", "ArrowLeft"], ["ar", "ArrowLeft", "ArrowRight"]] as const)("is one stop of the Tab key, with the arrows from name to name (%s)", (locale, next, before) => {
    withRows(locale);
    const stops = () => within(screen.getByRole("table")).getAllByRole("button").filter((b) => b.tabIndex === 0).map((b) => b.textContent);
    expect(stops()).toEqual(["Age"]);
    act(() => heading("Age").focus());
    fireEvent.keyDown(heading("Age"), { key: next });
    expect(heading("Hours")).toHaveFocus();
    expect(stops()).toEqual(["Hours"]);
    fireEvent.keyDown(heading("Hours"), { key: "End" });
    expect(heading("Own words")).toHaveFocus();
    fireEvent.keyDown(heading("Own words"), { key: before });
    expect(heading("Town")).toHaveFocus();
  });

  it("asks again when the data are prepared in another way, and saves no picture of single people", async () => {
    vi.mocked(api.lookAtColumns).mockImplementation(async (token, keys) =>
      keys.length === 1 ? { ...look([age]), token } : { ...look([age, hours], { type: "cloud", people: 35, cells: [{ x: 18, y: 1, n: 1 }, { x: 31, y: 2, n: 4 }], gathered: false, along: age.steps!.bars.map((people) => ({ text: null, people, numbers: null })) }), token },
    );
    const { rerender } = render(page(data));
    expect(api.lookAtColumns).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "V1" } });
    await screen.findByText(/People in it: 42\./);
    expect(screen.getByRole("region", { name: "Look at a column" })).toHaveTextContent("The weights of the file are not applied.");
    expect(document.querySelectorAll(".save-drawing")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Beside another column"), { target: { value: "V2" } });
    await waitFor(() => expect(screen.getByRole("img", { name: /larger circle/ })).toBeInTheDocument());
    expect(document.querySelectorAll(".save-drawing")).toHaveLength(0);
    rerender(page({ ...data, token: "two" }));
    await waitFor(() => expect(api.lookAtColumns).toHaveBeenLastCalledWith("two", ["V1", "V2"]));
  });
});
