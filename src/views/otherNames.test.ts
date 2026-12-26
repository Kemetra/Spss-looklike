import { expect, it } from "vitest";
import type { Axis, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { axesWithout, calledAs, otherNames } from "./otherNames";

const axis = (key: string, name: string, items: string[]): Axis => ({ key, name, items, reversed: [], min: 1, max: 5, minAnswered: 1 });
const saved = (axes: Axis[], patch: Partial<SavedSession> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "old", columns: ["gender", "trust 1", "trust 2", "trust 3", "note"],
  choices: { ...NO_CHOICES, group: "V1" }, preparation: { ...NO_PREPARATION, axes }, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z", ...patch,
});
const file = (names: string[]) => ({ columns: names.map((name, i) => ({ key: `V${i + 1}`, name })) }) as unknown as DatasetSummary;
const TRUST = [axis("S1", "Trust", ["V2", "V3", "V4"]), axis("S2", "Two", ["V2", "V3"])];

it("asks only about columns that the work uses, and says which axes lose items", () => {
  expect(otherNames(saved(TRUST), file(["gender", "trust 1", "trust in others 2", "trust 3"]))).toEqual({
    gone: ["trust 2"],
    free: ["trust in others 2"],
    suggested: { "trust 2": "" },
    axes: [{ name: "Trust", was: 3, now: 2 }, { name: "Two", was: 2, now: 0 }],
  });
  // The note is gone too, and nobody used it.
  expect(otherNames(saved(TRUST), file(["trust 1", "trust 2", "trust 3", "gender"]))).toBeNull();
  expect(otherNames(saved([]), file(["Gender ", "trust 1"]))).toMatchObject({ gone: ["gender"], suggested: { gender: "Gender " }, axes: [] });
});

it("finds the axis of today that stands without a column that was renamed", () => {
  const made = { work: saved(TRUST), request: { variables: ["S1"], categories: [], missingCodes: [], theories: [] } as unknown as Made["request"], followUp: null };
  const today = (items: string[]) => calledAs(saved([axis("S1", "Trust", items)]), { "trust 2": "trust in others 2" });
  expect(axesWithout(made, today(["V2", "V4"]), ["trust 2"])).toEqual(["Trust"]);
  expect(axesWithout(made, today(["V2", "V3", "V4"]), ["trust 2"])).toEqual([]);
  expect(axesWithout(made, today(["V2", "V4"]), [])).toEqual([]);
  expect(axesWithout(made, null, ["trust 2"])).toEqual([]);
});
