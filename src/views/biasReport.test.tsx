import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { biasChecks } from "./biasReport";
import { StructurePicker } from "./StructurePicker";
import sample from "./testData/sampleResults.json";

const columns: DataColumn[] = [1, 2, 3, 4].map((n) => ({
  key: `V${n}`, name: `q${n}`, description: null, kind: "numeric" as const, valid: 40, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null,
}));
const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 40, preview: [], columns };
const axis = (name: string, ...items: string[]) => ({ name, items, formative: false });
const asked = (constructs: Choices["constructs"], more: Partial<Choices> = {}): Choices => ({ ...NO_CHOICES, kind: "method_bias", constructs, ...more });

const usual = sample.method_bias as unknown as DataAnalysisResult;
/** The same result with other numbers in one column. */
const put = (result: DataAnalysisResult, id: string, column: string, value: number | null): DataAnalysisResult => ({
  ...result,
  tables: result.tables.map((t) => (t.id === id ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === column ? value : c)) })) } : t)),
});
const words = (r: DataAnalysisResult) => buildReport(r, "en").paragraphs.join(" ");

describe("common-method bias", () => {
  it("is asked for with two axes and three items, and without arrows or groups", () => {
    const request = (c: Choices) => readChoices(data, c).request;
    expect(request(asked([axis("A", "V1", "V2")]))).toBeNull();
    expect(request(asked([axis("A", "V1"), axis("B", "V2")]))).toBeNull();
    const whole = request(asked([axis("A", "V1", "V2"), axis("B", "V3")], { paths: [[0, 1]], errors: [["V1", "V2"]], modelGroup: "V4" }));
    expect(whole).toMatchObject({ analysis: "method_bias", group: null, structure: { paths: [], errors: [], constructs: [{ name: "A" }, { name: "B" }] } });
  });

  it("shows neither arrows nor pairs of errors in its form", () => {
    const Page = () => {
      const [choices, setChoices] = useState(asked([axis("A", "V1", "V2"), axis("B", "V3", "V4")]));
      return (
        <I18nProvider initialLocale="en">
          <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => setChoices((c) => ({ ...c, ...patch }))} axes={[]} found={[]} />
        </I18nProvider>
      );
    };
    render(<Page />);
    expect(screen.getByText(/Two axes or more/)).toBeInTheDocument();
    expect(screen.queryByText(/lead to/i)).toBeNull();
  });

  it("never calls the answers free of bias, whatever the checks say", () => {
    expect(biasChecks(usual).passed).toBe(true);
    for (const locale of ["ar", "en"] as const) expect(buildReport(usual, locale).cautions!.join(" ")).toMatch(/does not show that the answers are free|لا يثبت أن الإجابات خالية/);
    for (const [table, column, value, said] of [["one_factor", "percent", 50, "reaches the usual limit of 50%"], ["axis_overlap", "vif", 3.31, "beyond the usual limit of 3.3"]] as const) {
      const high = put(usual, table, column, value);
      expect(biasChecks(high).passed).toBe(false);
      expect(words(high)).toContain(said);
      expect(words(high)).toContain("a sign and not a proof");
      expect(words(high)).not.toContain("free of common-method bias");
    }
    expect(biasChecks(put(usual, "axis_overlap", "vif", 3.3)).passed).toBe(true);
  });

  it("names the relationship that bias explains first, and none where none is clear", () => {
    const { first } = biasChecks(usual);
    expect(words(usual)).toContain(`between “${first!.label.names[0]}” and “${first!.label.names[1]}”`);
    expect(words(put(usual, "axis_bias", "needed", null))).not.toContain("most easily");
    expect(buildReport(usual, "en").tables.flatMap((t) => t.rows.map((r) => r[0]))).toContain("Ease ↔ Interaction");
  });

  it("names an item that goes against its axis", () => {
    expect(words(usual)).toContain("“Ease 4: I find the platform confusing”");
  });

  it("reads the share as it is printed", () => {
    expect(words(put(usual, "one_factor", "percent", 49.97))).toContain("reaches the usual limit of 50%");
    expect(biasChecks(put(usual, "one_factor", "percent", 49.94)).passed).toBe(true);
  });

  it("says that relationships below zero were not worked out", () => {
    expect(words(usual)).not.toContain("below zero");
    const below = put(put(usual, "axis_bias", "r", -0.4), "axis_bias", "needed", null);
    expect(words(below)).toContain("not worked out for relationships below zero: “Ease” and “Interaction”; ");
    expect(words(put(below, "axis_bias", "p", 0.3))).not.toContain("below zero");
  });

  it("does not guess which half of an axis is reversed", () => {
    const split = { ...usual, notes: [{ code: "split_axis", detail: { key: "L1", names: ["Ease"] } }] };
    expect(words(split)).toContain("Half of the items of these axes go against the other half: “Ease”");
  });
});
