import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DatasetSummary, Meaning } from "../types/dataAnalysis";
import { NO_PREPARATION } from "../views/analysisChoices";
import { ColumnMeanings } from "./ColumnMeanings";

const column = (key: string, name: string, patch = {}) => ({ key, name, kind: "numeric", valid: 60, missing: 0, distinct: 3, answers: [], suspectCodes: [], ...patch });
const numbers = [1, 2, 3].map((value) => ({ value, text: String(value), count: 20 }));
const data = {
  columns: [column("V1", "sector", { answers: numbers, categorical: true }), column("V2", "age", { suspectCodes: [99], distinct: 40 }), column("V3", "How calm is your house?", { kind: "text", answers: [{ value: 1, text: "calm", count: 60 }] }), column("V4", "pay", { unit: "pounds", description: "Pay in a month" })],
} as unknown as DatasetSummary;

/** The core writes the words of the person into the columns. */
const written = (meanings: Meaning[]): DatasetSummary => ({ ...data, columns: data.columns.map((c) => { const m = meanings.find((x) => x.column === c.key); return { ...c, description: m?.text || c.description, unit: m?.unit || c.unit }; }) });
const show = (meanings: Meaning[] = [], problem: unknown = null) => {
  const save = vi.fn(async (_: Meaning[]) => problem);
  render(
    <I18nProvider initialLocale="en">
      <ColumnMeanings data={written(meanings)} preparation={{ ...NO_PREPARATION, meanings }} choices={{ noAnswer: {}, roles: {} }} busy={false} onSave={save} />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByText("Write what the columns mean"));
  return save;
};
const plain = (e: Element) => e.textContent!.replace(/[\u2066-\u2069\u200e\u200f]/g, "");
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

it("asks first about the columns that are not clear, and proposes no meaning", () => {
  show();
  const rows = screen.getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(plain(rows[0])).toContain("Its numbers have no names (1, 2, 3). If they are amounts");
  expect(plain(rows[1])).toContain("99 is far from the other numbers");
  for (const box of screen.getAllByRole("textbox")) expect((box as HTMLInputElement).value).toBe("");
  expect(button("Save the meanings").disabled).toBe(true);
  // The others can be written too. A question that says itself what it asks needs no unit.
  fireEvent.click(button("Show the others (2)"));
  const all = screen.getAllByRole("listitem");
  expect(all).toHaveLength(4);
  expect(within(all[2]).getAllByRole("textbox")).toHaveLength(1);
  expect((within(all[3]).getAllByRole("textbox")[0] as HTMLInputElement).placeholder).toBe("Pay in a month");
});

it("takes the names of the numbers from the meaning, in digits of both kinds", () => {
  show([{ column: "V1", text: "Sector: 1 public, 2 private", unit: "" }, { column: "V2", text: "", unit: "years" }]);
  // The third number has no name yet.
  expect(plain(screen.getAllByRole("listitem")[0])).toContain("Its numbers have no names");
  cleanup();
  show([{ column: "V1", text: "القطاع: ١ حكومي، ٢ خاص، ٣ غيرهما", unit: "" }]);
  expect(screen.getAllByRole("listitem").map((r) => r.querySelector("strong")!.textContent)).toEqual(["age"]);
});

it("saves what the person wrote and keeps what was there, and an emptied meaning goes away", async () => {
  const save = show([{ column: "V2", text: "Age of the parent", unit: "years" }, { column: "V3", text: "Calm", unit: "" }]);
  fireEvent.change(within(screen.getAllByRole("listitem")[0]).getAllByRole("textbox")[0], { target: { value: "  1 = public, 2 = private, 3 = other " } });
  fireEvent.click(button(/Show the others/));
  fireEvent.change(screen.getByDisplayValue("Calm"), { target: { value: " " } });
  fireEvent.click(button("Save the meanings"));
  await waitFor(() => expect(save).toHaveBeenCalledWith([{ column: "V1", text: "1 = public, 2 = private, 3 = other", unit: "" }, { column: "V2", text: "Age of the parent", unit: "years" }]));
  expect((await screen.findByRole("status")).textContent).toBe("Saved.");
});

it("keeps the written words when they could not be saved", async () => {
  show([], { code: "unknown" });
  const [first] = screen.getAllByRole("textbox");
  fireEvent.change(first, { target: { value: "Kind of school" } });
  fireEvent.click(button("Save the meanings"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect((first as HTMLInputElement).value).toBe("Kind of school");
  expect(button("Save the meanings").disabled).toBe(false);
});

it("keeps what was typed while a save was on its way, and does not call it saved", async () => {
  let answer = (_: null) => {};
  const save = vi.fn((_: Meaning[]) => new Promise<null>((done) => (answer = done)));
  render(
    <I18nProvider initialLocale="en">
      <ColumnMeanings data={written([])} preparation={NO_PREPARATION} choices={{ noAnswer: {}, roles: {} }} busy={false} onSave={save} />
    </I18nProvider>,
  );
  fireEvent.click(screen.getByText("Write what the columns mean"));
  const box = (row: number) => within(screen.getAllByRole("listitem")[row]).getAllByRole("textbox")[0] as HTMLInputElement;
  fireEvent.change(box(0), { target: { value: "Kind of school" } });
  fireEvent.click(button("Save the meanings"));
  fireEvent.change(box(1), { target: { value: "Age of the parent" } });
  await act(async () => answer(null));
  expect(save).toHaveBeenCalledWith([{ column: "V1", text: "Kind of school", unit: "" }]);
  expect(box(1).value).toBe("Age of the parent");
  expect(screen.queryByRole("status")).toBeNull();
  expect(button("Save the meanings").disabled).toBe(false);
});
