import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataColumn, DatasetSummary, Structure } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, withoutConstruct, type Choices } from "./analysisChoices";
import { madeOfAxes, outerModel } from "./axesOfAxes";
import { StructurePicker } from "./StructurePicker";

const columns: DataColumn[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  key: `V${n}`, name: `q${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 7, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  answers: [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, text: `${value}`, count: 6 })), origin: null,
}));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const axis = (name: string, ...items: string[]) => ({ name, items, formative: false });
const constructs = [axis("Speed", "V1", "V2"), axis("Care", "V3", "V4"), axis("Loyalty", "V5", "V6"), { ...axis("Quality"), parts: [0, 1] }];
const model: Choices = { ...NO_CHOICES, kind: "pls", constructs, paths: [[3, 2]] };

let now: Choices;
const Page = ({ start }: { start: Choices }) => {
  const [choices, setChoices] = useState(start);
  now = choices;
  return (
    <I18nProvider initialLocale="en">
      <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={[]} />
    </I18nProvider>
  );
};

describe("an axis made of axes", () => {
  it("is asked for with its parts, and its parts need no arrows", () => {
    expect(readChoices(data, model).request?.structure).toMatchObject({ constructs: [{}, {}, {}, { items: [], parts: [0, 1] }], paths: [[3, 2]] });
    expect(readChoices(data, { ...model, constructs: [...constructs.slice(0, 3), { ...constructs[3], parts: [0] }] }).request).toBeNull();
    // Nor in an analysis that compares groups by the items of each axis.
    expect(readChoices(data, { ...model, kind: "fairness" }).request).toBeNull();
  });

  it("keeps its parts when another axis goes", () => {
    const shifted = { constructs: [axis("Ease"), ...constructs.slice(0, 3), { ...constructs[3], parts: [1, 2] }], paths: [[4, 3]] as [number, number][], moderations: [[1, 2, 3]] as [number, number, number][] };
    expect(withoutConstruct(shifted, 0)).toEqual({ constructs, paths: [[3, 2]], moderations: [[0, 1, 2]] });
    expect(withoutConstruct(model, 0).constructs[2].parts).toEqual([0]);
  });

  it("is built from the form, and takes the arrows of its parts away", () => {
    render(<Page start={{ ...model, constructs: constructs.slice(0, 3), paths: [[0, 2]] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Add an axis made of axes" }));
    const parts = within(screen.getByRole("group", { name: /The axes that it is made of/ }));
    fireEvent.click(parts.getByLabelText("Speed"));
    fireEvent.click(parts.getByLabelText("Care"));
    expect(now.constructs[3].parts).toEqual([0, 1]);
    expect(now.paths).toEqual([]);
    expect(within(screen.getByRole("group", { name: "Leads to “Loyalty”:" })).queryByLabelText("Speed")).toBeNull();
  });

  it("is drawn with its parts as its items", () => {
    const structure: Structure = { constructs, paths: [[3, 2]] };
    const outer = outerModel(structure);
    expect(outer.keys).toEqual(["L3", "L4"]);
    expect(outer.constructs.map((c) => c.items)).toEqual([["V5", "V6"], ["Speed", "Care"]]);
    expect(outer.paths).toEqual([[1, 0]]);
    expect(madeOfAxes(structure)).toEqual([{ name: "Quality", formative: false, parts: ["Speed", "Care"] }]);
  });
});
