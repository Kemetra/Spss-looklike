import { describe, expect, it } from "vitest";
import type { DatasetSummary, Design } from "../types/dataAnalysis";
import { NO_SHEET, type SheetForm } from "./answerSheet";
import { NO_COVERAGE } from "./coverage";
import { saysOtherwise, sheetForCoverage, sheetSays } from "./sheetDesign";

const answers = (...all: string[]) => all.map((text, value) => ({ text, value, count: 60 }));
const column = (key: string, name: string, distinct: number, more = {}) => ({ key, name, kind: "text", valid: 120, missing: 0, distinct, answers: [], suspectCodes: [], ...more });
const PERSON = column("V1", "Participant code", 120);
const PAIR = column("V2", "Pair code", 60);
const ROLE = column("V3", "Role", 2, { answers: answers("Father", "mother") });
const PLACE = column("V4", "School", 12);
const QUESTIONS = [column("V5", "Mood", 5), column("V6", "Sleep", 5)];
const file = (columns: object[] = [PERSON, PAIR, ROLE, PLACE, ...QUESTIONS], more = {}) => ({ rows: 120, columns, joined: null, ...more }) as unknown as DatasetSummary;
const form = (patch: Partial<SheetForm> = {}): SheetForm => ({ ...NO_SHEET, person: "Participant code", groups: [{ name: "Mood", answers: "" }, { name: "Sleep", answers: "" }], ...patch });
const pairs = (patch: Partial<SheetForm> = {}) => form({ pair: "Pair code", role: "Role", roles: ["mother", "father"], ...patch });
const say = (f: SheetForm | null, data = file()) => sheetSays(f, [], data);

describe("what the sheet for the answers said, beside a file", () => {
  it("offers the pairs and who comes first, as the file writes them", () => {
    expect(say(pairs())).toEqual({ offers: [{ rows: "pairs", unit: "V2", name: "Pair code" }], role: { key: "V3", name: "Role", people: ["mother", "Father"] }, conflicts: [] });
    expect(say(form({ place: "school" }))).toEqual({ offers: [{ rows: "places", unit: "V4", name: "School" }], role: null, conflicts: [] });
    expect(say(form())).toEqual({ offers: [{ rows: "apart", unit: null, name: "Participant code" }], role: null, conflicts: [] });
  });

  it("offers both when the sheet names pairs and places, and chooses neither", () => {
    expect(say(pairs({ place: "School" }))?.offers.map((o) => o.rows)).toEqual(["pairs", "places"]);
  });

  it("says nothing without a sheet, for the file of another study, and once two people stand in one row", () => {
    expect(say(null)).toBeNull();
    expect(say(NO_SHEET)).toBeNull();
    expect(sheetSays(pairs(), null, file())).toBeNull();
    expect(say(pairs(), file([PAIR, ROLE, column("V9", "Income", 90)]))).toBeNull();
    expect(say(pairs(), file(undefined, { joined: { unit: "Pair code" } }))).toBeNull();
    // Nobody asked for a code, a pair or a place, so the sheet says nothing of the people.
    expect(say(form({ person: null }))).toBeNull();
  });

  it("shows a file that does not fit, and offers nothing that cannot be so", () => {
    expect(say(pairs(), file([PERSON, ROLE, ...QUESTIONS]))).toMatchObject({ offers: [], conflicts: [{ code: "gone", holds: "pair", name: "Pair code" }] });
    expect(say(pairs(), file([{ ...PAIR, distinct: 120 }, ROLE, ...QUESTIONS]))).toMatchObject({ offers: [], conflicts: [{ code: "alone", name: "Pair code" }] });
    expect(say(pairs(), file([{ ...PAIR, distinct: 40 }, ROLE, ...QUESTIONS]))).toMatchObject({ offers: [{ rows: "pairs" }], conflicts: [{ code: "more", rows: 120, codes: 40 }] });
    expect(say(form(), file([{ ...PERSON, distinct: 60 }, ...QUESTIONS]))).toMatchObject({ offers: [], conflicts: [{ code: "repeated" }] });
    expect(say(form(), file(undefined, { designSign: { unit: "V2" } }))).toMatchObject({ offers: [], conflicts: [{ code: "sign", name: "Pair code" }] });
  });

  it("offers no column that tells nobody apart", () => {
    for (const patch of [{ distinct: 1 }, { distinct: 0, valid: 0 }]) {
      expect(say(form({ place: "School" }), file([PERSON, { ...PLACE, ...patch }, ...QUESTIONS]))).toMatchObject({ offers: [], conflicts: [{ code: "one", name: "School" }] });
      expect(say(pairs(), file([{ ...PAIR, ...patch }, ROLE, ...QUESTIONS]))).toMatchObject({ offers: [], conflicts: [{ code: "one", name: "Pair code" }] });
    }
    expect(say(form(), file([{ ...PERSON, distinct: 0, valid: 0 }, ...QUESTIONS]))).toBeNull();
  });

  it("knows the columns of an SPSS file by the name beside the short one", () => {
    const spss = [{ ...PAIR, code: "pair" }, { ...ROLE, code: "role" }, { ...QUESTIONS[0], code: "a1" }, { ...QUESTIONS[1], code: "a2" }];
    expect(say(pairs(), file(spss))).toMatchObject({ offers: [{ rows: "pairs", unit: "V2" }], role: { people: ["mother", "Father"] }, conflicts: [] });
    // Two columns with this name beside them: nobody can tell which one is meant.
    expect(say(pairs(), file([...spss, { ...PAIR, key: "V8", code: "other" }]))).toMatchObject({ offers: [], conflicts: [{ code: "gone", holds: "pair" }] });
  });

  it("says nothing once a scale of the sheet is gone from the library, because its questions are not known then", () => {
    const sheet = pairs({ scales: [{ id: "a", letter: 0 }], groups: [{ name: "Mood", answers: "" }] });
    expect(say(sheet)).toBeNull();
    expect(sheetForCoverage(sheet, [], NO_COVERAGE, now)).toBeNull();
  });

  it("does not choose the two people when the file holds others, a third one, or only one of them", () => {
    for (const found of [answers("mother", "son"), answers("mother", "father", "son"), answers("mother"), []])
      expect(say(pairs(), file([PAIR, { ...ROLE, answers: found }, ...QUESTIONS]))).toMatchObject({ offers: [{ rows: "pairs" }], role: null, conflicts: [{ code: "roles", said: ["mother", "father"], found: found.map((a) => a.text) }] });
    expect(say(pairs(), file([PAIR, ...QUESTIONS]))).toMatchObject({ role: null, conflicts: [{ code: "gone", holds: "role" }] });
  });

  it("knows when the kept answer is another one", () => {
    const kept = (rows: Design["rows"], unit: string | null): Design => ({ rows, unit });
    expect(saysOtherwise(say(pairs()), kept("pairs", "V2"))).toBe(false);
    expect(saysOtherwise(say(pairs()), kept("pairs", "V4"))).toBe(true);
    expect(saysOtherwise(say(pairs()), kept("apart", null))).toBe(true);
    expect(saysOtherwise(say(pairs({ place: "School" })), kept("places", "V4"))).toBe(false);
    // The sheet of single people did not ask about places.
    expect(saysOtherwise(say(form()), kept("places", "V4"))).toBe(false);
    expect(saysOtherwise(null, kept("apart", null))).toBe(false);
    expect(saysOtherwise(say(pairs()), undefined)).toBe(false);
  });
});

const now = {
  columns: ["Participant code", "Pair code", "Role", "Sex", "School", "Mood", "Sleep"],
  pairColumns: ["Participant code", "Pair code"],
  roleColumns: ["Role", "Sex"],
  roleFits: [{ found: ["mother", "father"], others: false }, { found: [null, null], others: true }],
  groupColumns: ["School"],
};
describe("the count of whole pairs", () => {
  it("takes what is open from the sheet, and leaves what the person chose", () => {
    expect(sheetForCoverage(pairs({ place: "School" }), [], NO_COVERAGE, now)).toEqual({ patch: { pair: "Pair code", role: "Role", roles: ["mother", "father"], group: "School" }, otherwise: [], people: null });
    expect(sheetForCoverage(pairs(), [], { ...NO_COVERAGE, pair: "Pair code", role: "Role", roles: ["mum", ""] }, now)).toBeNull();
    // Another column was chosen for the pair, so the role is not that of its two people.
    expect(sheetForCoverage(pairs(), [], { ...NO_COVERAGE, pair: "Participant code" }, now)).toEqual({ patch: {}, otherwise: ["Pair code"], people: null });
    expect(sheetForCoverage(pairs(), [], { ...NO_COVERAGE, pair: "Pair code", role: "Sex" }, now)).toEqual({ patch: {}, otherwise: ["Role"], people: null });
  });
  it("offers nothing that the file does not have", () => {
    expect(sheetForCoverage(pairs(), [], NO_COVERAGE, { ...now, pairColumns: [], groupColumns: [] })).toBeNull();
    expect(sheetForCoverage(form(), [], NO_COVERAGE, now)).toBeNull();
    expect(sheetForCoverage(null, [], NO_COVERAGE, now)).toBeNull();
  });
  it("says nothing for the file of another study with the same names", () => {
    expect(sheetForCoverage(pairs({ place: "School" }), [], NO_COVERAGE, { ...now, columns: ["Pair code", "Role", "School", "Income"] })).toBeNull();
  });
  it("shows other people than the two of the sheet, and never writes them over", () => {
    const said = ["mother", "father"];
    const file = (found: (string | null)[], others: boolean) => ({ ...now, roleFits: [{ found, others }] });
    expect(sheetForCoverage(pairs(), [], NO_COVERAGE, file([null, null], true))).toEqual({ patch: { pair: "Pair code", role: "Role" }, otherwise: [], people: { name: "Role", said, chosen: null } });
    expect(sheetForCoverage(pairs(), [], NO_COVERAGE, file(["mother", "father"], true))?.patch.roles).toBeUndefined();
    // Only one of the two has answered so far. The file writes it in its own way.
    expect(sheetForCoverage(pairs(), [], NO_COVERAGE, file(["MOTHER", null], false))?.patch.roles).toEqual(["MOTHER", "father"]);
    const chose = (roles: [string, string]) => sheetForCoverage(pairs(), [], { ...NO_COVERAGE, pair: "Pair code", role: "Role", roles }, now);
    expect(chose(["son", "aunt"])).toEqual({ patch: {}, otherwise: [], people: { name: "Role", said, chosen: ["son", "aunt"] } });
    // The order of the two changes no count.
    expect(chose(["father", " Mother"])).toBeNull();
  });
});
