import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../api/client";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { sayDecided } from "../i18n/fileNow";
import { NO_PREPARATION } from "./analysisChoices";
import { replay } from "./replay";

const FILE = { token: "t", columns: ["pay", "age"].map((name, i) => ({ key: `V${i + 1}`, name })) } as unknown as DatasetSummary;
const meanings = [{ column: "V1", text: "Pay in a month", unit: "pounds" }, { column: "V2", text: "Age", unit: "years" }];
/** What the core was asked, one save after another. A column that is not there stops it, as in the core. */
let asked: Preparation[] = [];
beforeEach(() => {
  asked = [];
  vi.spyOn(api, "prepareDataset").mockImplementation(async (token, wanted) => {
    asked.push(wanted);
    if ([...(wanted.meanings ?? []), ...wanted.missing].some((x) => !["V1", "V2"].includes(x.column))) throw new Error("unknown_column");
    return { ...FILE, token: `${token}+` };
  });
});

it("puts back what the person wrote about columns, also when nothing else was decided", async () => {
  const wanted = { ...NO_PREPARATION, meanings };
  const { data, preparation, lost } = await replay(FILE, wanted);
  expect(asked).toEqual([wanted]);
  expect([data.token, preparation, lost]).toEqual(["t+", wanted, []]);
  asked = [];
  await replay(FILE, NO_PREPARATION);
  expect(asked).toEqual([]);
});

it("loses only what is about a column that is gone, and names it", async () => {
  const gone = { column: "V7", text: "Kind of school", unit: "" };
  const { preparation, lost } = await replay(FILE, { ...NO_PREPARATION, missing: [{ column: "V2", value: 99 }], meanings: [meanings[0], gone, meanings[1]] });
  expect(preparation).toEqual({ ...NO_PREPARATION, mends: [], orders: [], excluded: [], themes: [], joined: null, design: undefined, missing: [{ column: "V2", value: 99 }], meanings });
  expect(lost.map((s) => sayDecided(s, "en").replace(/[\u2066-\u2069]/g, ""))).toEqual(["what you wrote about the meaning of “V7”"]);
  expect(lost[0].isSettled(preparation)).toBe(false);
  expect(lost[0].isSettled({ ...preparation, meanings: [gone] })).toBe(true);
});

it("puts all meanings back in one step when another decision no longer fits", async () => {
  const { preparation, lost } = await replay(FILE, { ...NO_PREPARATION, missing: [{ column: "V9", value: 99 }], meanings });
  // All together, then the decision that does not fit, then the two meanings.
  expect(asked).toHaveLength(3);
  expect(preparation.meanings).toEqual(meanings);
  expect(lost.map((s) => s.what)).toEqual(["missing"]);
});
