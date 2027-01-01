import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import type { DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION } from "../views/analysisChoices";
import { NameAnswers } from "./NameAnswers";

const data = { columns: [{ key: "V1", name: "sex", kind: "numeric", labelled: false, answers: [{ value: 1, text: "1", count: 12 }, { value: 2, text: "2", count: 1 }] }] } as unknown as DatasetSummary;
afterEach(cleanup);
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save the names" });

it("saves the names that were typed, and no name for two numbers", async () => {
  const onMend = vi.fn(() => Promise.resolve(null));
  render(<I18nProvider><NameAnswers data={data} preparation={NO_PREPARATION} busy={false} start="V1" onMend={onMend} /></I18nProvider>);
  expect(document.activeElement).toBe(screen.getByLabelText("Name for 1, 12 people"));
  expect(save().disabled).toBe(true);
  type("Name for 1, 12 people", " Male ");
  type("Name for 2, 1 person", "Male");
  expect(save().disabled).toBe(true);
  expect(screen.getByText(/^Two numbers have the same name here/)).toBeTruthy();
  // A name that is the other number would be read as that number.
  type("Name for 2, 1 person", "");
  type("Name for 1, 12 people", "2");
  expect(save().disabled).toBe(true);
  type("Name for 1, 12 people", " Male ");
  await act(async () => { fireEvent.click(save()); });
  expect(onMend).toHaveBeenCalledWith({ type: "names", column: "V1", answers: [{ text: "Male", value: 1 }] });
  expect(screen.getByText(/The names were saved/)).toBeTruthy();
});

it("keeps what was typed when it could not be saved", async () => {
  render(<I18nProvider><NameAnswers data={data} preparation={NO_PREPARATION} busy={false} start="V1" onMend={() => Promise.resolve(new Error("data_error|names_twice|sex"))} /></I18nProvider>);
  type("Name for 1, 12 people", "Male");
  await act(async () => { fireEvent.click(save()); });
  expect(screen.getByRole("alert").textContent).toContain("A name in this column is there twice");
  expect(screen.getByLabelText<HTMLInputElement>("Name for 1, 12 people").value).toBe("Male");
});
