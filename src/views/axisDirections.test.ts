import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { Axis, DataAnalysisRequest, DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import { directionsOf, sortSuggested } from "./axisDirections";

const ITEMS = ["C1", "C2", "C3", "C4", "C5"];
const said = (notes: [string, string][]) => ({ notes: notes.map(([code, key]) => ({ code, detail: { key, names: [] } })) }) as unknown as DataAnalysisResult;
const look = (notes: [string, string][], reversed: string[]) => directionsOf(said(notes), { items: ITEMS, reversed });

describe("the direction of the items of an axis", () => {
  it("is right when the marked items are those that go against the rest", () => {
    expect(look([], [])).toEqual({ against: [], doubled: [], reversed: [] });
    expect(look([["reversed_item", "C4"]], ["C4"])).toEqual({ against: [], doubled: [], reversed: ["C4"] });
  });

  it("names an item that nobody marked", () => {
    expect(look([["reversed_item", "C4"]], [])).toEqual({ against: ["C4"], doubled: [], reversed: ["C4"] });
    expect(look([["reversed_item", "C4"], ["reversed_item", "C2"]], ["C4"])).toEqual({ against: ["C2"], doubled: [], reversed: ["C2", "C4"] });
  });

  it("names an item that was marked although its answers go with the rest", () => {
    expect(look([], ["C4"])).toEqual({ against: [], doubled: ["C4"], reversed: [] });
    expect(look([["reversed_item", "C2"]], ["C4"])).toEqual({ against: ["C2"], doubled: ["C4"], reversed: ["C2"] });
  });

  it("accepts either side as the reversed one", () => {
    const two: [string, string][] = [["reversed_item", "C1"], ["reversed_item", "C2"]];
    expect(look(two, ["C3", "C4", "C5"])).toEqual({ against: [], doubled: [], reversed: ["C3", "C4", "C5"] });
    expect(look(two, ["C3", "C4"])).toEqual({ against: ["C5"], doubled: [], reversed: ["C3", "C4", "C5"] });
  });

  it("says nothing about an item that is hardly linked to the rest", () => {
    expect(look([["weak_item", "C4"]], ["C4"])).toEqual({ against: [], doubled: [], reversed: ["C4"] });
    // With several axes, R names no weak items, so a marked one stays a matter for the person.
    expect(look([["several_axes", "2"]], ["C4"])).toEqual({ against: [], doubled: [], reversed: ["C4"] });
  });
});

describe("making all suggested axes at once", () => {
  afterEach(() => vi.restoreAllMocks());
  const column = (key: string, most = 5) => ({ key, name: key, kind: "numeric", valid: 9, missing: 0, distinct: most, categorical: true, suspectCodes: [], origin: null, answers: Array.from({ length: most }, (_, i) => ({ value: i + 1, text: String(i + 1), count: 1 })) });
  const data = { token: "t", rows: 9, columns: ["V1", "V2", "V3", "V4", "V5", "V6"].map((k) => column(k)).concat(["V7", "V8", "V9"].map((k) => column(k, 6))) } as unknown as DatasetSummary;
  const axis = (name: string, items: string[], more: Partial<Axis> = {}): Axis => ({ key: "S1", name, items, reversed: [], min: 1, max: 5, minAnswered: 0.8, ...more });
  const [good, turned] = [axis("Good", ["V1", "V2", "V3"]), axis("Turned", ["V4", "V5", "V6"])];
  const names = (axes: Axis[]) => axes.map((a) => a.name);

  it("makes what is clear and leaves the rest to the person", async () => {
    const run = vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r: DataAnalysisRequest) => said(JSON.stringify(r).includes("V4") ? [["reversed_item", "V6"]] : []));
    const looked: number[] = [];
    const marked = axis("Marked in the file", ["V1", "V2", "V3"], { reversed: ["V3"] });
    const question = axis("How far do you agree with these?", ["V1", "V2", "V3"]);
    // Somebody answered 6, so the scale does not end at 5.
    const wider = axis("Wider", ["V7", "V8", "V9"]);
    const { ready, open } = await sortSuggested(data, [good, turned, marked, question, wider], (n) => looked.push(n));
    expect(names(ready)).toEqual(["Good"]);
    expect(names(open)).toEqual(["Turned", "Marked in the file", "How far do you agree with these?", "Wider"]);
    expect(looked).toEqual([1, 2, 3, 4, 5]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("makes them without R too, as each one is saved then", async () => {
    vi.spyOn(api, "runDataAnalysis").mockRejectedValue("no R");
    expect(names((await sortSuggested(data, [good, turned], () => {})).ready)).toEqual(["Good", "Turned"]);
  });
});
