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
  const coded = { type: "coded", from: "V1", answers: [1, 2, 3, 4, 5].map((value) => ({ text: String(value), value })) };
  const column = (key: string, most: number, origin: unknown = null) => ({ key, name: key, kind: "numeric", valid: 9, missing: 0, distinct: most, categorical: true, suspectCodes: [], origin, answers: Array.from({ length: most }, (_, i) => ({ value: i + 1, text: String(i + 1), count: 1 })) });
  const three = (first: number) => [0, 1, 2].map((i) => `V${first + i}`);
  const data = {
    token: "t",
    rows: 9,
    columns: [...three(1).map((k) => column(k, 5)), ...three(4).map((k) => column(k, 6)), ...three(7).map((k) => column(k, 4)), ...three(10).map((k) => column(k, 4, coded)), ...three(13).map((k) => column(k, 5)),
      column("V16", 5), column("V17", 5), column("V18", 7), ...three(19).map((k) => ({ ...column(k, 5), suspectCodes: [99] })), ...three(22).map((k) => column(k, 99))],
  } as unknown as DatasetSummary;
  const axis = (name: string, items: string[], more: Partial<Axis> = {}): Axis => ({ key: "S1", name, items, reversed: [], min: 1, max: 5, minAnswered: 0.8, ...more });
  const good = axis("Good", three(1));
  const names = (axes: Axis[]) => axes.map((a) => a.name);
  const answer = (notes: (about13: boolean) => [string, string][]) => vi.spyOn(api, "runDataAnalysis").mockImplementation(async (r: DataAnalysisRequest) => said(notes(JSON.stringify(r).includes("V13"))));
  const sort = (axes: Axis[]) => sortSuggested(data, axes, () => {});

  it("makes what is clear and asks one question about an item that goes the other way", async () => {
    answer((about13) => (about13 ? [["reversed_item", "V15"]] : []));
    const looked: number[] = [];
    // Nobody gave the highest of the numbers that the person approved, but the scale is known.
    const { ready, turned, open } = await sortSuggested(data, [good, axis("Turned", three(13)), axis("Approved numbers", three(10))], (n) => looked.push(n));
    expect(names(ready)).toEqual(["Good", "Approved numbers"]);
    expect(turned.map((t) => [t.axis.name, t.against])).toEqual([["Turned", ["V15"]]]);
    expect(open).toEqual([]);
    expect(looked).toEqual([1, 2, 3]);
  });

  it("leaves a scale whose end is a guess, a marked item and a name that is a question", async () => {
    answer(() => []);
    const unclear = [axis("Somebody answered 6", three(4)), axis("Nobody answered 5", three(7)), axis("One slip of the pen", three(16), { max: 7 }), axis("A code for no answer", three(19)), axis("Too many options", three(22), { max: 99 }), axis("Marked in the file", three(1), { reversed: ["V3"] }), axis("How far do you agree with these?", three(1))];
    expect((await sort([...unclear, good])).ready).toEqual([good]);
  });

  it("never makes an axis whose directions nobody could look at", async () => {
    // Two items say nothing about which of them is reversed.
    answer(() => []);
    expect((await sort([axis("Two", ["V1", "V2"])])).ready).toEqual([]);
    answer((about13) => (about13 ? [["several_axes", "2"]] : []));
    expect(names((await sort([good, axis("More than one", three(13))])).ready)).toEqual(["Good"]);
    answer((about13) => (about13 ? [["weak_item", "V14"]] : []));
    expect(names((await sort([good, axis("Hardly linked", three(13))])).ready)).toEqual(["Good"]);
    vi.spyOn(api, "runDataAnalysis").mockRejectedValue("no R");
    expect((await sort([good])).ready).toEqual([]);
  });
});
