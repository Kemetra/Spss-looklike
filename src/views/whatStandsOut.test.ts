import { describe, expect, it } from "vitest";
import type { DataCheck, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { findingsOf, settled } from "./whatStandsOut";

const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 5, strayText: [], strayCells: 0, categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: [], origin: null, ...over,
});
const data = {
  token: "t", rows: 100,
  columns: [column("V1", "q1"), column("V2", "q2"), column("V3", "City", { kind: "text" }), column("V4", "Age", { strayText: [{ text: "forty", count: 3 }], strayCells: 3 })],
} as unknown as DatasetSummary;
const clean: DataCheck = {
  token: "t", incomplete: [], incompleteTotal: 0, countedColumns: 4, repeated: [], repeatedTotal: 0, repeatedIn: 0, comparedColumns: 4, twice: [], several: [], below: [], hidden: [], sameAnswer: [], sameAnswerTotal: 0, items: 2, odd: [], spellings: [], smallGroups: [],
};
const plain = { ...data, columns: data.columns.slice(0, 3) };
const found = (over: Partial<DataCheck>, of = plain, preparation: Preparation = NO_PREPARATION) => findingsOf({ ...clean, ...over }, of, preparation);

describe("what stands out in a file", () => {
  it("is nothing in a clean file, and leaves small matters to the page of the data", () => {
    expect(found({})).toEqual([]);
    expect(found({
      incomplete: [{ row: 4, missing: 3 }], incompleteTotal: 1, sameAnswer: [{ row: 5, answer: "3" }], sameAnswerTotal: 1,
      smallGroups: [{ column: "V3", text: "Aswan", count: 2 }], odd: [{ column: "V1", value: 40, reason: "far", rows: [3], count: 1 }],
    })).toEqual([]);
  });

  it("leaves out the rows that are no people, and the later rows of a person", () => {
    const [below, hidden, twice] = found({ below: [102, 103], hidden: [7], twice: [{ rows: [3, 9, 20], mail: null }, { rows: [5, 6], mail: "V3" }] });
    expect(twice).toEqual({ what: "twice", rows: [6, 9, 20] });
    const all = [below, hidden, twice].reduce<Preparation>((p, f) => settled(p, f)!, NO_PREPARATION);
    expect(all.excluded).toEqual([{ type: "rows", rows: [102, 103] }, { type: "rows", rows: [7] }, { type: "rows", rows: [6, 9, 20] }]);
  });

  it("does not take out rows that only have the same choices, because they can be two people", () => {
    const [finding, ...more] = found({ repeated: [[4, 9], [5, 7]], repeatedTotal: 2 });
    expect([finding, more]).toEqual([{ what: "copies", groups: 2 }, []]);
    expect(settled(NO_PREPARATION, finding)).toBeNull();
  });

  it("says once that 99 is no answer, for every column that has it", () => {
    const [code, beyond, ...more] = found({ odd: [
      { column: "V1", value: 99, reason: "code", rows: [2, 3], count: 2 },
      { column: "V2", value: 99, reason: "code", rows: [2], count: 1 },
      { column: "V2", value: 7, reason: "scale", rows: [8], count: 1 },
    ] });
    expect(more).toEqual([]);
    expect(code).toMatchObject({ what: "code", value: 99, cells: 3 });
    const kept = { ...NO_PREPARATION, missing: [{ column: "V3", value: 9 }] };
    expect(settled(settled(kept, code)!, beyond)!.missing).toEqual([{ column: "V3", value: 9 }, { column: "V1", value: 99 }, { column: "V2", value: 99 }, { column: "V2", value: 7 }]);
  });

  it("joins an answer that was written in several ways to the way that most people used", () => {
    const [finding] = found({ spellings: [{ column: "V3", texts: ["cairo", "Cairo"], counts: [2, 40] }] });
    expect(settled(NO_PREPARATION, finding)!.mends).toEqual([{ type: "same", column: "V3", texts: ["cairo", "Cairo"], to: "Cairo" }]);
  });

  it("sends the person to the answers where only they can say what is meant", () => {
    const list = found({ several: [{ column: "V3", example: "a, b" }] }, data);
    expect(list).toEqual([{ what: "words", column: "V4", cells: 3 }, { what: "several", column: "V3" }]);
    expect(list.map((f) => settled(NO_PREPARATION, f))).toEqual([null, null]);
    const mended: Preparation = { ...NO_PREPARATION, codings: [{ columns: ["V4"], answers: [{ text: "forty", value: 40 }] }] };
    expect(found({}, data, mended)).toEqual([]);
  });
});
