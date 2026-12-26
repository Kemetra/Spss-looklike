import { expect, it } from "vitest";
import type { Axis, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { changedSince, isOwnOnly, withMendsOf } from "./decisions";

const axis = (key: string, name: string, items: string[], patch: Partial<Axis> = {}): Axis => ({ key, name, items, reversed: [], min: 1, max: 5, minAnswered: 1, ...patch }) as Axis;
const work = (columns: string[], preparation: Partial<Preparation> = {}, patch: Partial<SavedSession> = {}): SavedSession => ({
  version: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns, choices: NO_CHOICES, preparation: { ...NO_PREPARATION, ...preparation }, showResult: true, autoUpdate: true, ...patch,
}) as SavedSession;
const made = (variables: string[], before: SavedSession): Made => ({
  work: before,
  request: { analysis: "correlation", outcome: null, group: null, variables, categories: [], missingCodes: [], theories: [], model: null, structure: null, map: null } as unknown as Made["request"],
  followUp: null,
});
const COLUMNS = ["age", "q1", "q2", "q3"];
const changes = (variables: string[], before: SavedSession, now: SavedSession) => changedSince(made(variables, before), now).map((c) => `${c.what} ${c.name}`.trim());

it("names only the decisions that touch the result, wherever its columns stand now", () => {
  const before = work(COLUMNS, { axes: [axis("S1", "Trust", ["V2", "V3"])] });
  const moved = work(["q3", "q2", "q1", "age"], { axes: [axis("S1", "Trust", ["V3", "V2"])] }, { sha256: "two" });
  expect(changes(["V1", "S1"], before, moved)).toEqual([]);
  const now = work(COLUMNS, {
    axes: [axis("S1", "Trust", ["V2", "V3"], { reversed: ["V3"] })],
    missing: [{ column: "V4", value: 9 }],
    codings: [{ columns: ["V2"], answers: [{ text: "yes", value: 1 }] }],
  });
  expect(changes(["V1", "S1"], before, now)).toEqual(["numbers q1", "axis Trust"]);
  expect(changes(["V1"], before, now)).toEqual([]);
  expect(changes(["V4"], before, now)).toEqual(["missing q3"]);
});

it("knows an axis that got another name from one about something else under the same key", () => {
  const before = work(COLUMNS, { axes: [axis("S1", "Trust", ["V2", "V3"])] });
  expect(changes(["S1"], before, work(COLUMNS, { axes: [axis("S1", "Confidence", ["V2", "V3"])] }))).toEqual([]);
  const other = changedSince(made(["S1"], before), work(COLUMNS, { axes: [axis("S1", "Age group", ["V1", "V4"])] }));
  expect(other).toEqual([{ what: "axis_gone", name: "Trust" }]);
  expect(isOwnOnly(other)).toBe(true);
});

it("counts who was left out, and row numbers only in the very same table", () => {
  const before = work(COLUMNS, { excluded: [{ type: "rows", rows: [4] }] });
  expect(changes(["V1"], before, work(COLUMNS))).toEqual(["people"]);
  expect(changes(["V1"], before, work(COLUMNS, {}, { sha256: "two" }))).toEqual([]);
  // Another saving of the same table.
  const [then, now] = [{ ...before, contents: "c" }, work(COLUMNS, {}, { sha256: "two", contents: "c" })];
  expect(changes(["V1"], then, now)).toEqual(["people"]);
  expect(changes(["V1"], work(COLUMNS), work(["q1", "age"], { excluded: [{ type: "answer", column: "V1", text: "no" }] }, { sha256: "two" }))).toEqual(["people"]);
});

it("sees when a number such as 99 got another meaning, and nothing where nobody was asked", () => {
  const said = (noAnswer: Record<string, boolean>) => work(COLUMNS, {}, { choices: { ...NO_CHOICES, noAnswer } });
  expect(changes(["V1"], said({}), said({ "V1:99": true }))).toEqual(["missing age"]);
  expect(changes(["V1"], said({ "V1:99": true }), said({ "V1:99": false }))).toEqual(["missing age"]);
  expect(changes(["V1"], said({ "V1:99": true }), said({}))).toEqual([]);
  expect(changes(["V1"], said({}), said({ "V1:99": false, "V2:99": true }))).toEqual([]);
});

it("takes over mended answers and nothing else", () => {
  const numbers = (column: string, value: number) => ({ type: "numbers" as const, column, answers: [{ text: "fifty", value }] });
  const own = { ...NO_PREPARATION, mends: [numbers("V1", 5), numbers("V2", 1)], axes: [axis("S1", "Trust", ["V2", "V3"])] };
  const both = withMendsOf(own, { ...NO_PREPARATION, mends: [numbers("V1", 50)], axes: [] });
  expect(both.mends).toEqual([numbers("V2", 1), numbers("V1", 50)]);
  expect(both.axes).toEqual(own.axes);
});

it("sees when answers were put together in a group, which is a choice of the result and no mended answer", () => {
  const same = (texts: string[], to: string, grouped = true) => ({ type: "same" as const, column: "V2", texts, to, ...(grouped && { grouped }) });
  const [plain, group] = [work(COLUMNS), work(COLUMNS, { mends: [same(["Master", "Doctorate"], "Higher")] })];
  expect(changes(["V2"], plain, group)).toEqual(["groups q1"]);
  expect(changes(["V2"], group, work(COLUMNS, { mends: [same(["Doctorate", "Master"], "Higher")] }))).toEqual([]);
  expect(changes(["V1"], plain, group)).toEqual([]);
  // A result without the group goes on without it, and one with it keeps it.
  const ways = same(["Master", "Masters"], "Master", false);
  expect(withMendsOf(plain.preparation!, { ...NO_PREPARATION, mends: [ways, ...group.preparation!.mends!] }).mends).toEqual([ways]);
  const own = { ...NO_PREPARATION, mends: [same(["Master", "Masters", "Doctorate"], "Higher")] };
  expect(withMendsOf(own, { ...NO_PREPARATION, mends: [ways] }).mends).toEqual([ways, same(["Master", "Doctorate"], "Higher")]);
});

it("sees when the answers of a column were put in another order", () => {
  const now = work(COLUMNS, { orders: [{ column: "V2", answers: ["low", "high"] }] });
  expect(changes(["V2"], work(COLUMNS), now)).toEqual(["order q1"]);
  expect(changes(["V3"], work(COLUMNS), now)).toEqual([]);
  expect(changes(["V2"], now, now)).toEqual([]);
});
