import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { directionsOf } from "./axisDirections";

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
