import { describe, expect, it } from "vitest";
import type { Coverage, CoverageForm, Pairs } from "../types/coverage";
import { coverageText } from "../i18n/coverage";
import { askedIn, frameOf, judge, NO_COVERAGE, percent, readCount, readCoverage, withAsked, withoutGroup } from "./coverage";

const pairs = (patch: Partial<Pairs> = {}): Pairs => ({ codes: 40, whole: 30, halves: [6, 4, 0], sameRole: 0, tooMany: 0, unclearRole: 0, byRole: [36, 34], unnamed: 0, alike: 0, twoPlaces: 0, ...patch });
const found = (patch: Partial<Coverage> = {}): Coverage => ({
  rows: 70,
  onlyCodes: 0,
  pairColumns: [],
  columns: [],
  roleColumns: [],
  roleTexts: [],
  groupColumns: [],
  refused: [],
  roleAnswers: [],
  pairs: null,
  groups: [
    { text: "North", people: 50, pairs: 28, whole: 22 },
    { text: "South", people: 20, pairs: 12, whole: 8 },
  ],
  ...patch,
});
const form = (patch: Partial<CoverageForm> = {}): CoverageForm => ({ ...NO_COVERAGE, group: "Region", ...patch });
const numbers = (eligible: string, asked: string, groups: [string, string, string][] = []) => ({ eligible, asked, groups: groups.map(([name, e, a]) => ({ column: "Region", name, eligible: e, asked: a })) });
const codes = (f: CoverageForm, c: Coverage, person: string | null = null) => judge(f, c, person).lines.map((l) => `${l.state} ${l.code}`);
const line = (f: CoverageForm, c: Coverage, code: string) => judge(f, c, null).lines.find((l) => l.code === code);

describe("who has answered, beside who was asked", () => {
  it("cannot judge without the numbers, and makes none up", () => {
    const { rows, lines } = judge(form(), found(), null);
    expect(lines.map((l) => `${l.state} ${l.code}`)).toEqual(["unknown askedUnknown", "unknown eligibleUnknown", "unknown groupsUnknown"]);
    expect(rows.map((r) => [r.name, r.answered, r.share])).toEqual([[null, 70, null], ["North", 50, null], ["South", 20, null]]);
    expect(lines[2].names).toEqual(["North", "South"]);
  });
  it("gives the shares when the numbers fit", () => {
    const f = form({ people: numbers("400", "١٤٠", [["North", "200", "80"], ["South", "200", "60"]]) });
    expect(codes(f, found())).toEqual(["fits askedShare", "fits eligibleShare", "fits groupsFit"]);
    expect(judge(f, found(), null).rows.map((r) => r.share)).toEqual([0.5, 0.625, 1 / 3]);
  });
  it("names a total that is smaller than what came, and shows no share for it", () => {
    const f = form({ group: "", people: numbers("60", "65") });
    expect(codes(f, found({ groups: [] }))).toEqual(["look askedMore", "look eligibleLess"]);
    expect(judge(f, found({ groups: [] }), null).rows[0].share).toBeNull();
    expect(codes(form({ group: "", people: numbers("60", "") }), found({ groups: [] }))).toEqual(["unknown askedUnknown", "look eligibleAnswered"]);
  });
  it("names a place from which nobody answered or nobody was asked", () => {
    const f = form({ people: numbers("400", "150", [["North", "200", "80"], ["South", "", "60"], ["West", "50", "10"], ["East", "50", "0"]]) });
    expect(line(f, found(), "groupsNobody")?.names).toEqual(["West"]);
    expect(line(f, found(), "groupsNotAsked")?.names).toEqual(["East"]);
    expect(judge(f, found(), null).rows.map((r) => [r.name, r.answered, r.added])).toEqual([[null, 70, false], ["North", 50, false], ["South", 20, false], ["West", 0, true], ["East", 0, true]]);
  });
  it("names places whose numbers contradict themselves or the total", () => {
    const f = form({ people: numbers("400", "100", [["North", "30", "40"], ["South", "", "30"]]) });
    expect(line(f, found(), "groupsMore")?.names).toEqual(["North"]);
    expect(line(f, found(), "groupsLess")?.names).toEqual(["North"]);
    expect(line(f, found(), "groupsSum")).toMatchObject({ state: "look", n: 70, of: 100 });
    // A place without a number leaves the sum open, unless it is too large already.
    const open = form({ people: numbers("", "100", [["North", "", "60"]]) });
    expect(line(open, found(), "groupsSum")).toBeUndefined();
    const large = form({ people: numbers("", "100", [["North", "", "101"]]) });
    expect(line(large, found(), "groupsSum")).toMatchObject({ n: 101, of: 100 });
    const list = form({ people: numbers("100", "", [["North", "60", ""], ["South", "50", ""]]) });
    expect(line(list, found(), "groupsListSum")).toMatchObject({ n: 110, of: 100 });
  });
  it("names a place that is written in two ways, and answers without a place", () => {
    const two = found({ groups: [...found().groups, { text: "north ", people: 3, pairs: 0, whole: 0 }, { text: "", people: 2, pairs: 0, whole: 0 }] });
    expect(line(form(), two, "groupsWritten")?.names).toEqual(["North", "north "]);
    expect(line(form(), two, "groupsBlank")?.n).toBe(2);
    expect(judge(form(), two, null).rows.at(-1)).toMatchObject({ name: "", share: null });
    expect(line(form(), two, "groupsUnknown")?.names).not.toContain("");
  });
  it("does not take numbers of another column for places without answers", () => {
    const f = form({ group: "Sex", people: numbers("", "", [["West", "9", "9"]]) });
    expect(judge(f, found(), null).rows.map((r) => r.name)).toEqual([null, "North", "South"]);
  });
});

describe("pairs", () => {
  const f = form({ group: "", pair: "Pair", role: "Role", roles: ["Mother", "Father"], needed: "50", people: numbers("9", "9"), pairs: numbers("100", "80") });
  const c = found({ groups: [], pairs: pairs() });
  it("counts pairs against pairs, never people", () => {
    const { rows, unit } = judge(f, c, null);
    expect([unit, rows[0].answered, rows[0].whole, rows[0].share, rows[0].wholeShare]).toEqual(["pairs", 40, 30, 0.5, 0.375]);
    expect(codes(f, c)).toEqual(["fits askedShare", "fits eligibleShare", "fits pairsFit", "look neededLeft"]);
    expect(line(f, c, "neededLeft")).toMatchObject({ n: 20, of: 50 });
    expect(codes({ ...f, needed: "30" }, c)).toContain("fits neededReached");
    expect(codes({ ...f, needed: "" }, c)).toContain("unknown neededUnknown");
  });
  it("names every planted mistake with its count", () => {
    const bad = found({ groups: [], pairs: pairs({ sameRole: 1, tooMany: 2, unclearRole: 3, unnamed: 4, alike: 5, twoPlaces: 6 }) });
    const said = judge(f, bad, "Pair").lines.filter((l) => l.state === "look");
    expect(said.map((l) => [l.code, l.n])).toEqual([["pairsPerson", undefined], ["pairsSameRole", 1], ["pairsTooMany", 2], ["pairsUnclearRole", 3], ["pairsUnnamed", 4], ["pairsAlike", 5], ["pairsTwoPlaces", 6], ["neededLeft", 20]]);
    expect(codes(f, bad)).not.toContain("fits pairsFit");
  });
  it("says that the sides are not known without two different roles", () => {
    for (const patch of [{ role: "" }, { roles: ["Mother", ""] as [string, string] }, { roles: ["Mother", " mother"] as [string, string] }]) {
      expect(codes({ ...f, ...patch }, c)).toContain("unknown rolesUnknown");
      expect(codes({ ...f, ...patch }, c)).not.toContain("fits pairsFit");
    }
    expect(codes(f, { ...c, refused: ["role"] })).toContain("unknown rolesUnknown");
  });
  it("judges nothing about pairs while the column is gone", () => {
    const { rows, lines, unit } = judge(f, found({ groups: [], refused: ["pair"] }), null);
    expect([unit, rows[0].answered, rows[0].share]).toEqual(["pairs", null, null]);
    expect(lines.map((l) => `${l.state} ${l.code}`)).toEqual(["unknown pairsGone"]);
  });
});

describe("what a first reviewer found", () => {
  const six = [{ text: "North", people: 12, pairs: 6, whole: 6 }, { text: "South", people: 12, pairs: 6, whole: 6 }];
  const base = (patch: Partial<Coverage> = {}, more: Partial<Pairs> = {}) => found({ rows: 24, groups: six, pairs: pairs({ codes: 12, whole: 12, halves: [0, 0, 0], byRole: [12, 12], ...more }), ...patch });
  const f = (asked: ReturnType<typeof numbers>) => form({ pair: "Pair", role: "Role", roles: ["Mother", "Father"], needed: "9", pairs: asked });
  it("a place where people answered without a whole code is not a silent one", () => {
    const c = base({ groups: [...six, { text: "West", people: 2, pairs: 0, whole: 0 }] }, { unnamed: 2 });
    expect(line(f(numbers("", "")), c, "groupsNobody")).toBeUndefined();
  });
  it("gives no share and no fit from numbers that contradict one another", () => {
    const list = judge(f(numbers("20", "24")), base(), null);
    expect([list.rows[0].share, list.rows[0].wholeShare]).toEqual([null, null]);
    expect(list.lines.map((l) => l.code)).not.toContain("askedShare");
    const sum = judge(f(numbers("100", "24", [["North", "", "20"], ["South", "", "20"]])), base(), null);
    expect(sum.rows.map((r) => r.share)).toEqual([null, null, null]);
    expect(sum.lines.filter((l) => l.state === "fits").map((l) => l.code)).toEqual(["pairsFit", "neededReached"]);
    const lists = judge(f(numbers("30", "24", [["North", "20", ""], ["South", "20", ""]])), base(), null);
    expect(lists.lines.map((l) => l.code)).toContain("askedShare");
    expect(lists.lines.map((l) => l.code)).not.toContain("eligibleShare");
    const north = judge(f(numbers("", "", [["North", "10", "20"], ["South", "", "20"]])), base(), null);
    expect(north.rows.map((r) => r.share)).toEqual([null, null, 0.3]);
  });
  it("does not build a share on a number that was just named as wrong", () => {
    expect(judge(f(numbers("100", "5")), base(), null).lines.map((l) => l.code)).not.toContain("eligibleShare");
  });
  it("names a place where nobody was asked and somebody without a pair answered", () => {
    const c = base({ groups: [...six, { text: "West", people: 2, pairs: 0, whole: 0 }] }, { unnamed: 2 });
    const asked = f(numbers("", "40", [["North", "", "20"], ["South", "", "20"], ["West", "0", "0"]]));
    expect(line(asked, c, "groupsMore")?.names).toEqual(["West"]);
    expect(line(asked, c, "groupsLess")?.names).toEqual(["West"]);
    expect(line(asked, c, "groupsFit")).toBeUndefined();
  });
  it("does not warn about nothing", () => {
    const { rows, lines } = judge(f(numbers("", "")), base({ groups: [...six, { text: "", people: 1, pairs: 0, whole: 0 }] }), null);
    expect(rows.map((r) => r.name)).toEqual([null, "North", "South"]);
    expect(lines.map((l) => l.code)).not.toContain("groupsBlank");
  });
  it("cannot judge zero of zero", () => {
    expect(codes(form({ group: "", people: numbers("0", "0") }), found({ groups: [] }))).toEqual(["look askedMore", "look eligibleAnswered"]);
    expect(codes(form({ group: "", people: numbers("0", "0") }), found({ rows: 0, groups: [] }))).toEqual(["unknown askedUnknown", "unknown eligibleUnknown"]);
  });
  it("speaks of pairs where it counts pairs, and says how many are whole", () => {
    const l = line(f(numbers("50", "24")), base({}, { codes: 12, whole: 8 }), "askedShare")!;
    expect(l).toMatchObject({ n: 12, of: 24, whole: 8, unit: "pairs" });
    expect(coverageText.en.lines.askedShare(l, "", percent(l.n! / l.of!))).toMatch(/24 pairs.*12 \(50%\).*both.*8/);
    expect(coverageText.ar.lines.askedShare(l, "", "50%")).toMatch(/24 زوج.*8/);
  });
  it("names one person of a pair whose role is not one of the two", () => {
    expect(line(f(numbers("", "")), base({}, { codes: 13, halves: [0, 0, 1] }), "pairsHalfUnclear")).toMatchObject({ state: "look", n: 1 });
  });
  it("knows roles as the file does: in any digits and with marks of direction", () => {
    for (const roles of [["1", "١"], ["Mother", "\u200fmother"]] as [string, string][]) expect(codes({ ...f(numbers("", "")), roles }, base())).toContain("unknown rolesUnknown");
  });
  it("does not take a sign between thousands for a decimal", () => {
    expect(["1،000", "1.000", "1٫000", "1,000", "-1", "", "٠", " 12 "].map(readCount)).toEqual([null, null, null, null, null, null, 0, 12]);
  });
});

describe("what is kept", () => {
  it("comes back as it was, and what cannot be read is empty", () => {
    const f = form({ pair: "Pair", roles: ["a", "b"], needed: "9", pairs: numbers("1", "2", [["x", "3", "4"]]) });
    expect(readCoverage(JSON.parse(JSON.stringify(f)))).toEqual(f);
    expect(readCoverage({ pair: 3, roles: "x", people: { groups: [null, { name: "x" }] } })).toEqual(NO_COVERAGE);
    expect(readCoverage(null)).toBeUndefined();
  });
  it("writes the numbers of the unit that is looked at", () => {
    let f = withAsked(form(), null, { asked: "7" });
    f = withAsked({ ...f, pair: "Pair" }, null, { asked: "3" });
    f = withAsked(f, "North", { eligible: "5" });
    f = withAsked(f, "North", { asked: "4" });
    expect([f.people.asked, f.pairs.asked, f.people.groups.length]).toEqual(["7", "3", 0]);
    expect(askedIn(f, "North")).toEqual({ eligible: "5", asked: "4" });
    expect(askedIn({ ...f, group: "Sex" }, "North")).toEqual({ eligible: "", asked: "" });
    expect(withoutGroup(f, "North").pairs.groups).toEqual([]);
  });
  it("asks for the columns that were chosen", () => {
    expect(frameOf(form({ role: "Role" }), { type: "column", name: "Code" })).toEqual({ pair: null, role: null, roles: ["", ""], group: "Region", person: "Code" });
    expect(frameOf(form({ pair: "Pair", role: "Role", group: "" }), { type: "auto" })).toEqual({ pair: "Pair", role: "Role", roles: ["", ""], group: null, person: null });
  });
});

it("never rounds a share to all or to nobody", () => {
  expect([percent(1), percent(2999 / 3000), percent(1 / 3000), percent(0), percent(1 / 3)]).toEqual(["100%", "99.9%", "0.1%", "0%", "33.3%"]);
});

it("has every sentence in both languages", () => {
  expect(Object.keys(coverageText.ar.lines)).toEqual(Object.keys(coverageText.en.lines));
});
