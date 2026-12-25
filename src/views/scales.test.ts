import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import type { Scale } from "../types/planning";
import { NO_PREPARATION } from "./analysisChoices";
import { answersToCode, applyScale, axesForScale, blankScale, findScale, likeness, matchInOrder, matchScale, numberedOtherwise, readItems, readLibrary, scaleFromAxes, scaleProblem } from "./scales";

const column = (key: string, name: string, answers: string[] | number[], patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: typeof answers[0] === "number" ? "numeric" : "text", valid: 10 * answers.length, missing: 0, distinct: answers.length,
  strayText: [], categorical: true, labelled: false, suspectCodes: [], answers: answers.map((a, i) => ({ value: typeof a === "number" ? a : i + 1, text: String(a), count: 10 })), origin: null, ...patch,
});
const file = (...columns: DataColumn[]): DatasetSummary => ({ token: "t", sha256: "s", fileName: "f", sheet: null, sheets: [], encoding: null, rows: 50, preview: [], columns });
const scale: Scale = {
  ...blankScale(),
  name: "Site",
  answers: ["Never", "Rarely", "Sometimes", "Often", "Always"].map((text, i) => ({ value: i + 1, text })),
  axes: [
    { name: "Ease", items: [{ text: "I find pages quickly", reversed: false }, { text: "The site confuses me", reversed: true }] },
    { name: "Trust", items: [{ text: "I trust its prices", reversed: false }, { text: "I would pay on it", reversed: false }] },
  ],
  total: "Whole",
};
const words = ["Never", "Sometimes", "Always"];
const answered = file(
  column("V1", "Q1. I would pay on it", words),
  column("V2", "Site [I find pages quickly]", words),
  column("V3", "The site confuses me", [...words, "Often"]),
  column("V4", "I trust its prices", [...words, "No idea"]),
  column("V5", "Age", [20, 21]),
);
const columnsOf = (found: ReturnType<typeof matchScale>) => found.map((a) => a.map((m) => m.column));

describe("the library", () => {
  it("reads pasted items without their numbers", () => {
    expect(readItems("1. One\n٢- Two\n\n• Three\r\n(4) Four\n1. One\n3 times a day")).toEqual(["One", "Two", "Three", "(4) Four", "3 times a day"]);
  });
  it("names what is missing", () => {
    expect(scaleProblem(scale, [])).toBeNull();
    expect(scaleProblem(scale, [{ ...scale, id: "other" }])).toBe("taken");
    expect(scaleProblem({ ...scale, max: 1 }, [])).toBe("range");
    expect(scaleProblem({ ...scale, answers: scale.answers.slice(1) }, [])).toBe("answers");
    expect(scaleProblem({ ...scale, axes: [scale.axes[0], { ...scale.axes[1], items: scale.axes[0].items }] }, [])).toBe("twice");
    expect(scaleProblem({ ...scale, total: "Ease" }, [])).toBe("total");
  });
  it("keeps readable entries only", () => {
    expect(readLibrary({ scales: [scale, { id: 1 }] })).toEqual([scale]);
    expect(readLibrary(null)).toEqual([]);
  });
});

describe("finding a scale in a file", () => {
  it("goes by the questions, not by their order", () => {
    expect(columnsOf(matchScale(answered, NO_PREPARATION, scale))).toEqual([["V2", "V3"], ["V4", "V1"]]);
    expect(findScale(answered, NO_PREPARATION, [scale]).map((f) => f.matched)).toEqual([4]);
  });
  it("does not take a denied question for the same one", () => {
    expect(likeness("i would pay on it today", "i would not pay on it today")).toBe(0);
    expect(likeness("i would pay on it today", "i would pay on it")).toBeGreaterThan(0.8);
  });
  it("can go by order", () => {
    expect(columnsOf(matchInOrder(answered, NO_PREPARATION, scale, "V1"))).toEqual([["V1", "V2"], ["V3", "V4"]]);
    expect(columnsOf(matchInOrder(answered, NO_PREPARATION, scale, "V3"))).toEqual([["V3", "V4"], ["V5", ""]]);
  });
  it("gives numbers, axes, reversed items and the total", () => {
    const found = matchScale(answered, NO_PREPARATION, scale);
    const { answers } = answersToCode(answered, NO_PREPARATION, scale, found);
    expect(Object.fromEntries(answers.map((a) => [a.text, a.value]))).toEqual({ Never: 1, Sometimes: 3, Always: 5, Often: 4, "No idea": undefined });
    const made = applyScale(answered, NO_PREPARATION, scale, found, answers.map((a) => ({ text: a.text, value: a.value ?? null })));
    expect(made.axes.map((a) => [a.key, a.name, a.items, a.reversed])).toEqual([
      ["S1", "Ease", ["C2", "C3"], ["C3"]],
      ["S2", "Trust", ["C4", "C1"], []],
      ["S3", "Whole", ["S1", "S2"], []],
    ]);
    expect(made.codings).toHaveLength(1);
    expect([...made.codings[0].columns].sort()).toEqual(["V1", "V2", "V3", "V4"]);
  });
  it("points at columns that have other numbers already", () => {
    const found = matchScale(answered, NO_PREPARATION, scale);
    const coded = (always: number): Preparation => ({ ...NO_PREPARATION, codings: [{ columns: ["V1"], answers: [{ text: "Never", value: 1 }, { text: "Always", value: always }] }] });
    expect(numberedOtherwise(answered, coded(5), scale, found)).toEqual([]);
    expect(numberedOtherwise(answered, coded(3), scale, found).map((c) => c.key)).toEqual(["V1"]);
  });
  it("makes no total when an axis is missing", () => {
    const found = matchScale(answered, NO_PREPARATION, scale).map((a, i) => (i === 1 ? [a[0], { column: "", unsure: false }] : a));
    expect(applyScale(answered, NO_PREPARATION, scale, found, []).axes.map((a) => a.name)).toEqual(["Ease"]);
  });
  it("comes back the same from the axes of a file", () => {
    const found = matchScale(answered, NO_PREPARATION, scale);
    const answers = answersToCode(answered, NO_PREPARATION, scale, found).answers.map((a) => ({ text: a.text, value: a.value ?? null }));
    const preparation: Preparation = { ...NO_PREPARATION, ...applyScale(answered, NO_PREPARATION, scale, found, answers) };
    const data = file(...answered.columns, ...[1, 2, 3, 4].map((n) => column(`C${n}`, answered.columns[n - 1].name, [1, 3, 5], { origin: { type: "coded", from: `V${n}` } as DataColumn["origin"] })));
    const back = scaleFromAxes(data, preparation, axesForScale(preparation).map((a) => a.key));
    expect(back.total).toBe("Whole");
    expect(back.answers.map((a) => a.text)).toEqual(["Never", "", "Sometimes", "Often", "Always"]);
    expect(back.axes[0]).toEqual(scale.axes[0]);
    expect(back.axes[1].items.map((i) => i.text)).toEqual(["I trust its prices", expect.stringContaining("I would pay on it")]);
  });
});
