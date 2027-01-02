import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_ANSWERS, pairIn, withRows } from "./thesisMap";
import { NO_PREPARATION } from "./analysisChoices";

const column = (key: string, distinct: number, answers: string[] = []) => ({ key, name: key, origin: null, valid: 97 * 2, distinct, answers: answers.map((text) => ({ text })) }) as unknown as DataColumn;
const file = (units: number, more: Partial<DatasetSummary> = {}) => ({ columns: [column("V1", units), column("V2", 2, ["Gardener", "Neighbour"]), column("V3", 4)], designSign: { unit: "V1", role: "V2" }, ...more }) as unknown as DatasetSummary;

describe("rows that name one unit, on the map", () => {
  it("are asked about with the column that tells the two people apart", () => {
    expect(pairIn(file(97), NO_ANSWERS)).toMatchObject({ two: true, role: "V2", roles: [{ key: "V2" }] });
    expect(pairIn(file(100), NO_ANSWERS)).toMatchObject({ two: true });
  });
  it("are no two people where a unit has many rows", () => expect(pairIn(file(20), NO_ANSWERS)).toMatchObject({ two: false }));
  it("are not asked about once somebody said it, or where the file shows no such thing", () => {
    for (const more of [{ design: { rows: "apart", unit: null } }, { designSign: undefined }] as unknown as Partial<DatasetSummary>[]) expect(pairIn(file(97, more), NO_ANSWERS)).toBeNull();
  });
  it("become one row, or stay apart, only as the person said", () => {
    expect(withRows(NO_PREPARATION, file(97), NO_ANSWERS)).toBe(NO_PREPARATION);
    expect(withRows(NO_PREPARATION, file(97), { ...NO_ANSWERS, rows: "apart" })).toMatchObject({ design: { rows: "apart", unit: null } });
    expect(withRows(NO_PREPARATION, file(97), { ...NO_ANSWERS, rows: "mean" })).toMatchObject({ joined: { unit: "V1", role: "V2", first: "Gardener", second: "Neighbour" } });
  });
});
