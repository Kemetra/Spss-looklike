import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf, testName } from "./findings";
import { foundAxes, withFoundAxes } from "./foundAxes";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const text = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).paragraphs.join("\n").replace(/\u200e/g, "");
/** The same result with one cell changed. */
function changed(r: DataAnalysisResult, table: string, row: string, column: string, value: number): DataAnalysisResult {
  const copy = structuredClone(r);
  const t = copy.tables.find((x) => x.id === table)!;
  t.rows.find((x) => x.label.key === row)!.cells[t.columns.findIndex((c) => c.key === column)] = value;
  return copy;
}

const column = (key: string, words: string[]): DataColumn => ({
  key, name: key, description: null, kind: words.length > 0 ? "text" : "numeric", valid: 60, missing: 0, distinct: words.length || 40, strayText: [], categorical: words.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: words.map((w, i) => ({ value: i + 1, text: w, count: 10 })),
}) as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", ["new", "old"]), column("V2", ["Phone"]), column("V3", ["Laptop"]), column("V4", ["yes", "no"]), column("V5", []), column("V6", []), column("V7", [])],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, ...choices });

describe("choosing", () => {
  it("asks for the groups and two times or more, in the order they were ticked", () => {
    const start: Partial<Choices> = { kind: "mixed_design", chosen: ["V6", "V5"] };
    expect(read(start).request).toBeNull();
    expect(read({ ...start, group: "V1" }).request).toMatchObject({ analysis: "mixed_design", group: "V1", variables: ["V6", "V5"], outcome: null });
    expect(read({ ...start, group: "V1", chosen: ["V5"] }).request).toBeNull();
  });

  it("needs two steps without a gap, and asks which factors are codes", () => {
    const start: Partial<Choices> = { kind: "blocks", outcome: "V7", chosen: ["V5", "V6"], roles: { V5: "amount", V6: "code" } };
    expect(read(start).more?.stepsWrong).toBe(true);
    expect(read({ ...start, steps: { V6: "3" } }).request).toBeNull();
    expect(read({ ...start, steps: { V6: "2" } }).request).toMatchObject({ outcome: "V7", more: { steps: [1, 2] } });
  });

  it("holds constant only columns that are not in the relationship", () => {
    const form = read({ kind: "partial", chosen: ["V5", "V6"], others: ["V6", "V1"] });
    expect(form.more?.others).toEqual(["V1"]);
    expect(form.request).toMatchObject({ variables: ["V5", "V6"], further: { others: ["V1"] } });
    expect(read({ kind: "partial", chosen: ["V5", "V6"] }).request).toBeNull();
  });

  it("takes any average, and a percentage only between 0 and 100", () => {
    const mean: Partial<Choices> = { kind: "known_number", chosen: ["V5"] };
    expect(read(mean).request).toBeNull();
    expect(read({ ...mean, known: "0" }).request).toMatchObject({ more: { task: "mean", number: 0 } });
    const share: Partial<Choices> = { kind: "known_number", task: "share", outcome: "V1", event: "2" };
    expect(read({ ...share, known: "100" }).request).toBeNull();
    expect(read({ ...share, known: "60" }).request).toMatchObject({ outcome: "V1", event: 2, variables: [], more: { task: "share", number: 60 } });
  });

  it("asks what a tick is only where the column does not say it", () => {
    const start: Partial<Choices> = { kind: "many_choices", chosen: ["V2", "V3"] };
    expect(read(start).more?.opinions).toEqual([]);
    expect(read(start).request).toMatchObject({ group: null, variables: ["V2", "V3"], more: { task: "ticks" } });
    const mixed = { ...start, chosen: ["V2", "V3", "V4"] };
    expect(read(mixed).more?.opinions).toEqual(["yes", "no"]);
    expect(read(mixed).request).toBeNull();
    expect(read({ ...mixed, accepted: ["yes", "gone"] }).request).toMatchObject({ more: { accepted: ["yes"] } });
  });

  it("takes exactly two columns for the same people twice", () => {
    const twice = (chosen: string[]) => read({ kind: "steadiness", task: "twice", chosen }).request;
    expect(twice(["V5"])).toBeNull();
    expect(twice(["V5", "V6"])).not.toBeNull();
    expect(twice(["V5", "V6", "V7"])).toBeNull();
  });
});

describe("the written result", () => {
  it("puts the difference between the changes first, and never proves that two groups changed alike", () => {
    expect(text(results.before_after_groups)).toMatch(/^The change over the times differs between the groups/);
    expect(text(results.before_after_groups)).toContain("“New”: the average rose by 9.700");
    const none = changed(results.before_after_groups, "mixed_tests", "times_groups", "p", 0.4);
    expect(text(none)).toContain("This does not prove that they changed alike.");
    expect(text(changed(results.before_after_groups, "mixed_gaps", "V2|V1=1|V1=2", "p", 0.01))).toContain("The groups differed already at “Before”");
  });

  it("uses the corrected row when there are three times", () => {
    expect(findingsOf(results.three_times_groups, "en")[0].stat).toContain("F(1.813, 105.17)");
    expect(testName(results.three_times_groups, "en")).toContain("Greenhouse-Geisser");
    expect(testName(results.before_after_groups, "en")).not.toContain("Greenhouse-Geisser");
  });

  it("says what each step adds, or that it is not known to add", () => {
    expect(text(results.steps)).toContain("Step 2 adds “Mean ease”, “Mean interaction”, and this explains 24.4% more");
    expect(text(changed(results.steps, "block_steps", "step2", "p_change", 0.3))).toContain("There is no sufficient evidence that this explains more");
  });

  it("names what is held constant and compares with the plain relationship", () => {
    expect(text(results.partial)).toContain("With “Mean interaction” held constant");
    expect(text(changed(results.partial, "partial_pairs", "V17|V19", "r_plain", 0.7))).toContain("weaker than without holding anything (0.700)");
    expect(text(changed(results.partial, "partial_pairs", "V17|V19", "r_plain", -0.2))).toContain("in the opposite direction");
  });

  it("gives percentages of the people and says that they add up to more than 100", () => {
    expect(text(results.choices_ticks)).toContain("“Uses a laptop” differs between the groups: “New” 77.8%, “Usual” 37.0%");
    expect(buildReport(results.choices_list, "en").footnotes.join(" ")).toContain("more than 100%");
    expect(text(results.choices_list, "ar")).toContain("«WhatsApp» (90.4%)");
  });

  it("warns when a questionnaire falls short, or everyone moved between two times", () => {
    expect(text(changed(results.steady_once, "omega", "scale", "omega", 0.5))).toContain("below .70");
    expect(text(results.steady_twice)).toContain("Everyone together moved");
  });
});

describe("axes from a factor analysis", () => {
  const label = (key: string) => ({ key, names: [key] });
  const found = {
    ...results.find_factors,
    tables: [{ id: "factor_loadings", subject: null, columns: [label("factor1"), label("factor2"), label("extraction")], rows: [[-0.7, 0.1], [-0.6, 0], [0.8, 0.1], [0.1, 0.9], [0.5, 0.6], [0.2, 0.3]].map((v, i) => ({ label: label(i === 5 ? "R6" : `V${i + 1}`), cells: [...v, 0.5] })) }],
  } as DataAnalysisResult;
  const item = (key: string) => ({ ...column(key, []), distinct: 5, answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 9 })) });
  const items = { ...data, columns: ["V1", "V2", "V3", "V4", "V5", "V6"].map(item) } as DatasetSummary;

  it("turns round the fewer items of an axis, and marks an item of two axes", () => {
    const [first, second] = foundAxes(found, items);
    expect(first.map((i) => [i.key, i.reversed])).toEqual([["V1", false], ["V2", false], ["V3", true]]);
    expect(second.map((i) => [i.key, i.clear])).toEqual([["V4", true], ["V5", false]]);
  });

  it("goes back to the item behind one that was turned round already", () => {
    const strong = structuredClone(found);
    strong.tables[0].rows[5].cells = [-0.9, 0, 0.5];
    const origin = { type: "reversed", from: "V6", min: 1, max: 5 };
    const turned = { ...items, columns: [...items.columns, { ...item("R6"), origin }] } as DatasetSummary;
    // It goes with V1 and V2 only after it was turned round, so its own answers run against them.
    const [first] = foundAxes(strong, turned);
    expect(first.map((i) => i.key)).toEqual(["V1", "V2", "V3", "V6"]);
    expect(first[3].reversed).toBe(!first[0].reversed);
  });

  it("adds axes with keys and a range of their own", () => {
    const [first] = foundAxes(found, items);
    const old = { ...NO_PREPARATION, axes: [{ key: "S4", name: "Old", items: ["V5"], reversed: [], min: 1, max: 5, minAnswered: 0.8 }] };
    const { axes } = withFoundAxes(old, items, [{ name: " Trust ", items: first }], old.words);
    expect(axes).toHaveLength(2);
    expect(axes[1]).toMatchObject({ key: "S5", name: "Trust", items: ["V1", "V2", "V3"], reversed: ["V3"], min: 1, max: 5 });
  });
});
