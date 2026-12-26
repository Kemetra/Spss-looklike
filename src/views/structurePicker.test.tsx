import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices, type Choices } from "./analysisChoices";
import { suggestAxes } from "./questionnaire";
import { StructurePicker } from "./StructurePicker";

const AXES = ["Support", "Trust", "Ease", "Quality", "Loyalty", "Fairness"];
const columns: DataColumn[] = AXES.flatMap((a, i) => [1, 2, 3].map((n) => ({
  key: `V${i * 3 + n}`, name: `${a} ${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: `${value}`, count: 8 })), origin: null,
})));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };

let now: Choices;
const Page = ({ start = {} }: { start?: Partial<Choices> }) => {
  const [choices, setChoices] = useState<Choices>({ ...NO_CHOICES, kind: "pls", ...start });
  now = choices;
  const found = suggestAxes(data, NO_PREPARATION).map(({ name, items }) => ({ name, items, range: null }));
  return (
    <I18nProvider initialLocale="en">
      <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={found} />
    </I18nProvider>
  );
};

describe("building a model of many axes", () => {
  it("makes the axes that the names of the columns show, once", () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Make the axes from the column names (6)" }));
    expect(now.constructs.map((c) => c.name)).toEqual(AXES);
    expect(now.constructs[1].items).toEqual(["V4", "V5", "V6"]);
    expect(screen.queryByRole("button", { name: /from the column names/ })).toBeNull();
  });

  it("offers no axis whose items are in the model already", () => {
    render(<Page start={{ constructs: [{ name: "Mine", items: ["V1"], formative: false }] }} />);
    expect(screen.getByRole("button", { name: "Make the axes from the column names (5)" })).toBeTruthy();
    expect(screen.getByText(/suggest these axes: Trust, Ease/)).toBeTruthy();
  });

  it("folds what leads to each axis into a line that says what is chosen", () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: /from the column names/ }));
    const line = screen.getByText("Leads to “Ease”:").closest("details")!;
    expect(line.open).toBe(false);
    expect(within(line).getByText("nothing yet")).toBeTruthy();
    fireEvent.click(within(line).getByLabelText("Support"));
    fireEvent.click(within(line).getByLabelText("Trust"));
    expect(now.paths).toEqual([[0, 2], [1, 2]]);
    expect(within(line).getByText("Support, Trust")).toBeTruthy();
  });
});
