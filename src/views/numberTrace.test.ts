import { describe, expect, it } from "vitest";
import { miniLines } from "../components/MiniResult";
import { setText } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { numberPlaces, piecesOf, type NumberPlace } from "./numberTrace";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id] });
const place = (table: string, at: [number, number]): NumberPlace => ({ itemId: "x", table, row: `row ${at[1]}`, column: "c", at });
const traced = (text: string, places: Map<string, NumberPlace[]>) => piecesOf(text, places).flatMap((p) => (p.place ? [[p.text, p.place.table]] : []));

describe("the numbers of a sentence", () => {
  const places = new Map([
    ["0.15", [place("models", [1, 0]), place("indirect", [2, 0])]],
    ["0.06", [place("indirect", [2, 0])]],
    ["0.24", [place("indirect", [2, 0]), place("levels", [3, 4])]],
    ["12", [place("people", [4, 0])]],
  ]);

  it("are looked up in the row that holds the most of them, not in the first that has one by chance", () => {
    expect(traced("The indirect relationship is 0.15 [0.06, 0.24].", places)).toEqual([["0.15", "indirect"], ["0.06", "indirect"], ["0.24", "indirect"]]);
  });

  it("stay plain text in a name, in a longer number, in a share, and without a table", () => {
    expect(traced("«Axis 0.15» and “class 12” and 0.153, 12%, V12, 12.5 and 0.99", places)).toEqual([]);
    const text = "Of 12 people, 0.15.";
    expect(piecesOf(text, places).map((p) => p.text).join("")).toBe(text);
  });

  it("are found in a bracket that stays in one piece", () => {
    const text = setText("يزيدان معًا (\u200er = 0.15\u200e، \u200ep < .001\u200e).");
    expect(piecesOf(text, places).map((p) => p.text)).toEqual(["يزيدان معًا \u2066(r\u00a0=\u00a0", "0.15", ",\u00a0p\u00a0<\u00a0.001)\u2069."]);
  });

  it("come from the tables as they are shown", () => {
    const all = numberPlaces([item("mediation")], "en");
    const indirect = results.mediation.tables.find((t) => t.id === "indirect")!;
    const low = indirect.rows[0].cells[indirect.columns.findIndex((c) => c.key === "boot_low")] as number;
    expect(all.get(low.toFixed(3))?.some((p) => p.itemId === "mediation" && p.column.includes("Lower"))).toBe(true);
    // One figure alone is everywhere, so it is not traced.
    expect([...all.keys()].filter((k) => /^-?\d$/.test(k))).toEqual([]);
  });
});

describe("the small drawing of a result", () => {
  it("shows the value with its interval, and where nothing would be", () => {
    expect(miniLines(results.correlation)).toMatchObject({ none: 0 });
    // Two tests of one difference are one line.
    expect(miniLines(results.welch)?.lines).toHaveLength(1);
    expect(miniLines(results.anova)?.none).toBeNull();
    for (const name of ["correlation", "welch", "anova", "mediation", "regression"]) for (const l of miniLines(results[name])!.lines) expect(l.low <= l.value && l.value <= l.high).toBe(true);
    expect(miniLines(results.association)).toBeNull();
  });
});
