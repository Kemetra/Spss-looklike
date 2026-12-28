import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices, sessionOf } from "../views/analysisChoices";
import { readTemplate, type Template } from "../views/template";
import { TemplateStart, type Beginning } from "./TemplateStart";

const column = (key: string, name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 90, missing: 0, distinct: 60, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...patch,
});
const file = (names: string[], high = 5): DatasetSummary => ({
  token: "t", fileName: "new.csv", sheet: null, sheets: [], encoding: "UTF-8", sha256: "new", rows: 90, preview: [],
  columns: names.map((n, i) => column(`V${i + 1}`, n, i > 0 ? { answers: [1, high].map((value) => ({ value, text: String(value), count: 45 })) } : {})),
});
const PREPARED: Preparation = { ...NO_PREPARATION, axes: [{ key: "S1", name: "Trust", items: ["V2", "V3"], reversed: ["V3"], min: 1, max: 5, minAnswered: 0.8 }] };
const first = file(["age", "trust 1", "trust 2"]);
const data = { ...first, columns: [...first.columns, column("S1", "Trust", { origin: { type: "score", items: ["V2", "V3"], min: 1, max: 5, minAnswered: 2, total: false, partial: 0, unscored: 0 } })] };
const step = (id: string, chosen: string[]) => {
  const choices = { ...NO_CHOICES, chosen };
  return { id, title: { en: `Describe ${id}`, ar: id }, choices, said: {}, request: { ...readChoices(data, choices).request!, token: "" }, followUp: null };
};
const work = sessionOf(data, { type: "file", path: "" }, NO_CHOICES, PREPARED, false, true);
const template = readTemplate({
  format: "thesis-studio-template", v: 1, columns: work.columns.map((name) => ({ name, kind: "numeric" })), reading: null, preparation: PREPARED, noAnswer: {},
  steps: [step("age", ["V1"]), step("trust", ["S1"])], chapter: { number: "4", feminine: true, before: [], hypotheses: [{ text: "Trust grows", kind: "research", results: [{ step: "trust", expected: 1 }] }] }, look: {},
}) as Template;

const open = vi.spyOn(api, "openRepeatDataset");
const prepare = vi.spyOn(api, "prepareDataset");
const others = [vi.spyOn(api, "saveOutputFile"), vi.spyOn(api, "saveAnalysisSession"), vi.spyOn(api, "saveOutputsDraft"), vi.spyOn(api, "runDataAnalysis")];
beforeEach(() => {
  [open, prepare, ...others].forEach((f) => f.mockReset());
  prepare.mockImplementation(async (_, p) => ({ ...data, ...file(["years", "trust 1", "trust 2"]), token: `p${p.axes.length}` }));
});

async function shown(names: string[], high = 5) {
  const onBegin = vi.fn<(b: Beginning) => void>();
  const onClose = vi.fn();
  open.mockResolvedValue(file(names, high));
  render(<I18nProvider initialLocale="en"><TemplateStart template={template} name="study" onBegin={onBegin} onClose={onClose} /></I18nProvider>);
  fireEvent.change(screen.getByLabelText("Path of the file"), { target: { value: "/new.csv" } });
  fireEvent.click(screen.getByText("Use this file"));
  const go = await screen.findByRole("button", { name: "Start a new thesis with these" });
  return { onBegin, onClose, go };
}

it("matches no column without the person's word, and begins with what they agreed to", async () => {
  const { onBegin, go } = await shown(["ages", "trust 1", "trust 2"]);
  expect(go).toBeDisabled();
  fireEvent.click(screen.getByLabelText("These matches are right"));
  expect(go).toBeEnabled();
  // Without the axis its analysis goes, and the page says what is missing.
  fireEvent.click(screen.getByLabelText(/the axis/));
  expect(screen.getByText(/These cannot be calculated/).parentElement).toHaveTextContent("Describe trust: “Trust”");
  fireEvent.click(screen.getByLabelText(/the axis/));
  fireEvent.click(go);
  await waitFor(() => expect(onBegin).toHaveBeenCalled());
  const { job, chapter, work } = onBegin.mock.lastCall![0];
  expect(job.steps.map((s) => [s.title, s.step.result])).toEqual([["Describe age", null], ["Describe trust", null]]);
  expect(job.renames).toEqual({ age: "ages" });
  expect(chapter?.hypotheses[0].results[0]).toMatchObject({ itemId: job.steps[1].step.id, expected: 1 });
  expect(work.preparation?.axes[0].name).toBe("Trust");
});

it("shows another scale, prepares with the corrected range, and stays where a decision does not fit", async () => {
  const { onBegin, go } = await shown(["age", "trust 1", "trust 2"], 7);
  expect(screen.getByText(/In your file these answers go from 1 to 7/)).toBeInTheDocument();
  prepare.mockRejectedValueOnce("data_error|outside_scale|trust 1: 7 (4)");
  fireEvent.click(go);
  expect(await screen.findByRole("alert")).toHaveTextContent("trust 1: 7 (4)");
  expect(onBegin).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("to: Trust"), { target: { value: "" } });
  expect(go).toBeDisabled();
  fireEvent.change(screen.getByLabelText("to: Trust"), { target: { value: "7" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText(/In your file these answers go from/)).toBeNull();
  fireEvent.click(go);
  await waitFor(() => expect(onBegin).toHaveBeenCalled());
  expect(prepare.mock.lastCall![1].axes[0]).toMatchObject({ min: 1, max: 7, reversed: ["V3"] });
});

it("leaves nothing behind when the person closes it", async () => {
  const { onBegin, onClose } = await shown(["ages", "trust 1", "trust 2"]);
  fireEvent.click(screen.getByText("Close"));
  expect(onClose).toHaveBeenCalled();
  expect([onBegin, prepare, ...others].map((f) => f.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 0]);
});
