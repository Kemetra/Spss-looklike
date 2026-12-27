import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn } from "../types/dataAnalysis";
import { ColumnRows } from "./ColumnRows";

const column = (key: string, name: string, more: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 40, missing: 0, distinct: 3, strayText: [], categorical: false, labelled: false, suspectCodes: [], origin: null,
  answers: [{ value: 1, text: "1", count: 10 }, { value: 2, text: "2", count: 20 }, { value: 3, text: "3", count: 10 }], ...more,
});
const show = (columns: DataColumn[], chosen: string[] = [], onLook = vi.fn()) => {
  render(<I18nProvider><ColumnRows columns={columns} chosen={chosen} onLook={onLook} /></I18nProvider>);
  return onLook;
};
const row = (name: string) => screen.getByRole("button", { name }).closest("li")!;

beforeEach(() => localStorage.setItem("thesis-studio-locale", "en"));

it("says of each column its kind, how the answers are spread, and in words what needs a look", () => {
  const onLook = show([
    column("V1", "Ease"),
    column("V2", "Age", { missing: 4, suspectCodes: [99], strayCells: 2 }),
    column("V3", "Town", { kind: "text", answers: [{ value: 1, text: "Tanta", count: 30 }, { value: 2, text: "Rosetta", count: 10 }] }),
  ], ["V3"]);
  expect(row("Ease").textContent).toMatch(/^EaseNumbers[\d.]+$/);
  expect(row("Ease").querySelectorAll("circle")).toHaveLength(40);
  expect(row("Age").textContent!.replace(/[\u2066\u2069]/g, "")).toContain("4 empty. Does 99 mean no answer? Words among the numbers: 2");
  expect(within(row("Town")).getByText("Rosetta")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Town" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Age" }));
  expect(onLook).toHaveBeenCalledWith("V2");
});

it("never shows an answer that one person alone gave, only how many there are", () => {
  show([column("V1", "Town", { kind: "text", distinct: 2, answers: [{ value: 1, text: "Tanta", count: 39 }, { value: 2, text: "My own village", count: 1 }] })]);
  expect(row("Town").textContent).toBe("TownWordsDifferent answers: 2");
});

it("folds a long file, and opens it", () => {
  show(Array.from({ length: 20 }, (_, i) => column(`V${i}`, `Question ${i}`)));
  expect(screen.getAllByRole("listitem")).toHaveLength(6);
  fireEvent.click(screen.getByRole("button", { name: "Show all 20 columns" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(20);
});
