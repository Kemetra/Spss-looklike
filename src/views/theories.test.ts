import { expect, it } from "vitest";
import type { DataAnalysisResult, Theory } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { describeTheory, moveTheories, NO_THEORY, readTheories, sameTheory, saysSomething, toTheory } from "./theories";

const order = (...places: (number | null)[]): Theory => ({ name: "", tiedEqual: true, claims: places.map((place, i) => ({ target: "ABC"[i], sign: null, place })) });

it("knows when a theory says nothing, and when two say the same", () => {
  expect(saysSomething(order(1))).toBe(false);
  expect(saysSomething(order(1, 1))).toBe(true);
  expect(saysSomething({ ...order(1, 1), tiedEqual: false })).toBe(false);
  expect(sameTheory(order(1, 2, 3), order(2, 5, 7))).toBe(true);
  expect(sameTheory(order(1, 2, 2), order(1, 3, 2))).toBe(false);
});

it("puts a theory into words", () => {
  expect(describeTheory(order(2, 1, 2), false, "en")).toBe("“B” higher than “A” = “C”");
  expect(describeTheory({ ...order(2, 1, 2), tiedEqual: false }, false, "ar")).toBe("«B» أعلى من «A» و«C»");
});

it("drops the strength of a factor without a direction", () => {
  const choice = { ...NO_THEORY, places: { V1: 1, V2: 2 }, signs: { V1: 1, V2: 0 } };
  const theory = toTheory(choice, [{ id: "V1", name: "a" }, { id: "V2", name: "b" }, { id: "V3", name: "c" }], true);
  expect(theory.claims).toEqual([{ target: "V1", sign: 1, place: 1 }, { target: "V2", sign: 0, place: null }]);
});

it("follows columns that moved, and starts empty from older saved work", () => {
  const [moved] = moveTheories([{ ...NO_THEORY, places: { "V3=2": 1, "V4=1": 2 } }, NO_THEORY], (k) => (k === "V3" ? "V5" : ""));
  expect(moved.places).toEqual({ "V5=2": 1 });
  expect(readTheories({})).toEqual({ theoryAbout: "groups", theories: [NO_THEORY, NO_THEORY] });
});

const label = (key: string) => ({ key, names: [] });
const result = (chances: number[], first: number): DataAnalysisResult => ({
  analysis: "theories", method: "pearson", outcome: "Score", group: "Year", theories: [{ ...order(1, 2), name: "Growth" }, order(1, 1)], notes: [], completeRows: false, missingCodes: [],
  preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 90, rowsTotal: 90, fileName: "f.csv", sheet: null, fileSha256: "abc", rVersion: "4", appVersion: "0", ranAt: "2026-12-25T00:00:00Z",
  tables: [
    { id: "theory_support", subject: null, columns: [label("chance")], rows: chances.map((c, i) => ({ label: label(["theory1", "theory2", "neither"][i]), cells: [c] })) },
    { id: "theory_ratio", subject: null, columns: [label("first"), label("second")], rows: [{ label: label("ratio"), cells: [first, 1 / first] }] },
  ],
});
const words = (r: DataAnalysisResult) => buildReport(r, "en").paragraphs.join(" ");

it("names a leader only when the data separate the theories, and says when both fail", () => {
  expect(words(result([90, 8, 2], 11.25))).toContain("support “Growth” 11.3 times as much as “Second theory”");
  expect(words(result([50, 30, 20], 1.6667))).toContain("do not clearly separate");
  expect(words(result([40, 40, 20], 1))).toContain("support both theories equally");
  const failed = words(result([9, 1, 90], 9));
  expect(failed.indexOf("Neither theory describes")).toBe(0);
  expect(failed).toContain("Between the two only");
  expect(words(result([99.99, 0.01], 9999))).toContain("more than 1000 times");
});

it("keeps the table, the sentence and the drawing in agreement", () => {
  const report = buildReport(result([99.95, 0.03, 0.02], 3331), "en");
  expect(report.tables[0].rows.map((r) => r[1])).toEqual(["> 99.9%", "< 0.1%", "< 0.1%"]);
  expect(report.figures?.[0]).toMatchObject({ type: "shares", bars: [{ text: "> 99.9%" }, { text: "< 0.1%" }, { text: "< 0.1%" }] });
});
