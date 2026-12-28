import { describe, expect, it } from "vitest";
import type { PlanResult } from "../types/planning";
import { chosenIn, decide, decisionPaper, isDecisionOld, isReasonOld, isSameStudy, toFindOut } from "./decisionPaper";
import { exampleStudy, readRehearsal, readStudy, twoDesigns, type Study, type Tested } from "./planning";

type Rows = [string, string, Record<string, number | null>][];
const result = (rows: Rows): PlanResult => ({ rows: rows.map(([table, row, values]) => ({ table, row, values })), rVersion: "4.3.3", appVersion: "1" });
const cell = (truth: number, found: number) => ({ truth, found, found_error: 2, low: 0.1, high: 0.4, ends_error: 0.02, n: 160, failed: 0 });
const truths = [0.3, 0.3, 0.1, 0];
/** Two designs. The first hypothesis is found less often with the second one. */
const rows = (second: number, clear: number, supposed = truths): Rows => [
  ...[1, 2].flatMap((d): Rows => [["designs", `${d}`, { n: 200, times: 1000 }], ...supposed.map((x, i): Rows[number] => [`design:${d}`, `${i + 1}`, cell(x, x === 0 ? 5 : d === 2 && i === 0 ? second : 90)])]),
  ...supposed.map((_, i): Rows[number] => ["design_change:1:2", `${i + 1}`, { change: i === 0 ? second - 90 : 0, change_error: 3, clear: i === 0 ? clear : 0 }]),
];

const base = exampleStudy("en");
const [, classes] = twoDesigns("200");
const study: Study = { ...base, seed: 7, designs: [{ ...classes, id: "a" }, { ...classes, id: "b", places: "10", each: "20", alike: "0.2", leave: "20" }] };
const testedOf = (s: Study): Tested[] => {
  const read = readRehearsal(s, 7);
  if (read.problem) throw new Error(read.problem.code);
  return read.tested;
};
const tested = testedOf(study);

describe("the paper for a decision between designs", () => {
  it("holds the designs, what is supposed, the chances and what nobody has shown yet, and says first that the answers are invented", () => {
    const text = decisionPaper(study, tested, result(rows(60, 1)), "en");
    expect(text.split("\n")[1]).toMatch(/^Written before collecting\. .*invented answers/);
    expect(text).toMatch(/- Design A: How people are reached: 20 places of 10; People you ask: 200; .*\(ICC\): 0\.100;/);
    expect(text).toMatch(/- Design B: .*10 places of 20; .*20%/);
    expect(text).toMatch(/\(.+\): Design A 90% \(±2\), Design B 60% \(±2\)\./);
    expect(text).toContain("The clearest difference");
    expect(text).toMatch(/\(ICC\) in an earlier study\. The designs take 0\.100, 0\.200\./);
    expect(text).toMatch(/The decision: Not decided yet\n.*: No reason is written yet/);
    expect(text).toContain("starts from number 7");
    // Each part with chances says it once more, for whoever copies only that part.
    for (const [locale, word] of [["en", "Invented answers"], ["ar", "إجابات وهمية"]] as const) {
      const parts = decisionPaper(study, tested, result(rows(60, 1)), locale).split("\n\n");
      for (const part of parts.filter((p) => /90%/.test(p))) expect(part.startsWith(word), part).toBe(true);
    }
    expect(text).toMatch(/Alpha of the scales in step 1: .*0\.8/);
    const own = { ...study, designs: study.designs!.map((d) => ({ ...d, alpha: "0.7" })) };
    expect(decisionPaper(own, tested, result(rows(60, 1)), "en")).not.toContain("step 1:");
    const arabic = decisionPaper(study, tested, result(rows(60, 1)), "ar");
    expect(arabic.split("\n")[1]).toContain("إجابات وهمية");
    expect(arabic).toContain("القرار: لم يُحسم بعد");
  });

  it("does not choose where chance alone could make the difference, and judges nothing where nothing is supposed", () => {
    const first = (s: Study, r: Rows) => toFindOut(s, testedOf(s), result(r), "en")[0];
    expect(first(study, rows(89, 0))).toMatch(/does not choose between these designs/);
    expect(first(study, rows(60, 1))).toMatch(/^Where each supposed size comes from/);
    const nothing: Study = { ...study, hypotheses: study.hypotheses.map((h) => (h.type === "factors" ? { ...h, factors: h.factors.map((f) => ({ ...f, truth: "none" as const })) } : { ...h, truth: "none" as const })) };
    const lines = toFindOut(nothing, testedOf(nothing), result(rows(5, 0, [0, 0, 0, 0])), "en");
    expect(lines[0]).toMatch(/cannot say which design finds more/);
    expect(lines.join(" ")).not.toMatch(/supposed size comes from/);
  });

  it("asks for what the designs take for granted, and only for that", () => {
    const lines = (s: Study) => toFindOut(s, tested, result(rows(60, 1)), "en").join(" ");
    const same: Study = { ...study, designs: study.designs!.map((d) => ({ ...d, alike: "0.1", leave: "0" })) };
    expect(lines(same)).toMatch(/takes the same ICC.*nobody does/);
    expect(lines(study)).not.toMatch(/takes the same ICC|nobody does/);
    const alone: Study = { ...study, designs: study.designs!.map((d) => ({ ...d, inPlaces: false })) };
    expect(lines(alone)).not.toMatch(/ICC|places agree/);
    expect(lines(study)).toContain("places agree");
    const measured: Study = { ...study, axes: study.axes.map((a) => ({ ...a, items: "١", alpha: "" })) };
    expect(lines(measured)).not.toContain("alpha");
  });

  it("keeps the choice with the study, and drops it when the study is another one", () => {
    const chosen = decide(decide(study, { design: "b" }), { why: "The schools agreed" });
    expect(chosenIn(chosen)).toBe(1);
    expect(decisionPaper(chosen, tested, result(rows(60, 1)), "en")).toMatch(/The decision: Design B\nWhy, and who agreed: The schools agreed/);
    // It is no part of what was rehearsed, and another start of the chance is the same study.
    expect(isSameStudy(study, chosen)).toBe(true);
    expect(chosenIn({ ...chosen, seed: 8 })).toBe(1);
    expect(readStudy(JSON.parse(JSON.stringify(chosen)))).toEqual(chosen);
    expect(isSameStudy(chosen, { ...chosen, seed: 8 })).toBe(false);
    // The store of the app sorts the parts by their names, and a list of questions has no order.
    const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : typeof x === "object" && x !== null ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);
    const reopened = readStudy(sorted(JSON.parse(JSON.stringify(chosen))));
    expect(JSON.stringify(reopened)).not.toBe(JSON.stringify(chosen));
    expect([chosenIn(reopened), isDecisionOld(reopened), isReasonOld(reopened)]).toEqual([1, false, false]);
    const divided = (whole: string[]): Study => ({ ...study, designs: study.designs!.map((d) => ({ ...d, whole })) });
    expect(isSameStudy(divided(["x", "y"]), divided(["y", "x"]))).toBe(true);
    expect(isSameStudy(divided(["x", "y"]), divided(["x"]))).toBe(false);
    for (const damaged of [{ design: 1 }, null, "x"]) expect(readStudy({ ...study, decision: damaged })).toEqual(study);

    const other: Study = { ...chosen, designs: chosen.designs!.map((d) => (d.id === "b" ? { ...d, places: "5" } : d)) };
    expect(isSameStudy(other, chosen)).toBe(false);
    expect([chosenIn(other), isDecisionOld(other)]).toEqual([null, true]);
    const text = decisionPaper(other, tested, result(rows(60, 1)), "en");
    expect(text).toMatch(/The decision: Not decided yet/);
    expect(text).toMatch(/: \(Written before the study was changed\) The schools agreed/);
    // The other way round it is the study of the decision again.
    expect(chosenIn({ ...other, designs: chosen.designs })).toBe(1);
    expect(chosenIn({ ...chosen, designs: [chosen.designs![0]] })).toBeNull();
    expect(isDecisionOld(study)).toBe(false);
  });

  it("never takes over a reason that was written for another study without saying so", () => {
    const paper = (s: Study) => decisionPaper(s, tested, result(rows(60, 1)), "en").split("\n").filter((l) => /^(The decision|Why)/.test(l));
    const more = (s: Study): Study => ({ ...s, designs: s.designs!.map((d) => ({ ...d, places: "30" })) });
    const chosen = decide(decide(study, { design: "b" }), { why: "Twenty classes agreed" });
    const old = "Why, and who agreed: (Written before the study was changed) Twenty classes agreed";
    expect(paper(more(decide(chosen, { design: "" })))).toEqual(["The decision: Not decided yet", old]);
    expect(paper(decide(more(chosen), { design: "b" }))).toEqual(["The decision: Design B", old]);
    // It holds again once the person says so, or writes another one.
    expect(isReasonOld(decide(more(chosen), { why: "Twenty classes agreed" }))).toBe(false);
    expect(paper(decide(more(chosen), { why: "Thirty agreed" }))).toEqual(["The decision: Not decided yet", "Why, and who agreed: Thirty agreed"]);
    // What the person wrote never stands like a line of the paper.
    expect(paper(decide(chosen, { why: "a\nThe decision: Design D" }))).toEqual(["The decision: Design B", "Why, and who agreed: a The decision: Design D"]);
  });
});
