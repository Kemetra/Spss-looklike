import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { NO_PREPARATION } from "../views/analysisChoices";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { OrderAnswers } from "./OrderAnswers";

const column = (key: string, name: string, texts: string[], more = {}) => ({ key, name, kind: "text", distinct: texts.length, strayCells: 0, answers: texts.map((text, i) => ({ value: i + 1, text, count: 10 * (i + 1) })), ...more });
const data = {
  columns: [column("V1", "Level", ["High", "Low", "Middle"]), column("V2", "Age", ["20", "30"], { kind: "numeric" }), column("V3", "City", ["Cairo", "Giza"], { distinct: 40 })],
} as unknown as DatasetSummary;

afterEach(cleanup);
const show = (preparation: Preparation = NO_PREPARATION) => {
  const onSave = vi.fn(() => Promise.resolve(null));
  render(<I18nProvider><OrderAnswers data={data} preparation={preparation} busy={false} onSave={onSave} /></I18nProvider>);
  fireEvent.change(screen.getByLabelText("Column"), { target: { value: "V1" } });
  return onSave;
};
const order = () => screen.getAllByRole("listitem", { hidden: true }).map((li) => li.getAttribute("data-answer"));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name, hidden: true }));

it("moves an answer, takes the focus along and says where it stands", async () => {
  const onSave = show();
  // Only words whose answers are all listed can be put in order.
  expect(screen.getAllByRole("option", { hidden: true }).map((o) => o.textContent)).toEqual(["Choose...", "Level"]);
  expect(order()).toEqual(["High", "Low", "Middle"]);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save the order", hidden: true }).disabled).toBe(true);
  press("Move “High” down");
  expect(order()).toEqual(["Low", "High", "Middle"]);
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Move “High” down");
  press("Move “High” down");
  // It stands at the end, so the button that is left has the focus.
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Move “High” up");
  expect(screen.getByRole("status", { hidden: true }).textContent).toBe("“High” is now number 3 of 3.");
  await act(async () => press("Save the order"));
  expect(onSave).toHaveBeenCalledWith({ ...NO_PREPARATION, orders: [{ column: "V1", answers: ["Low", "Middle", "High"] }] });
});

it("goes back to the order of the app", async () => {
  const onSave = show({ ...NO_PREPARATION, orders: [{ column: "V1", answers: ["High", "Low", "Middle"] }] });
  press("Turn it round");
  expect(order()).toEqual(["Middle", "Low", "High"]);
  await act(async () => press("Back to the app's order"));
  expect(onSave).toHaveBeenCalledWith(NO_PREPARATION);
});
