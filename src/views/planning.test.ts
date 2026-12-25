import { describe, expect, it } from "vitest";
import type { PlanResult } from "../types/planning";
import { NO_SAMPLE, exampleStudy, followsFrom, readNumber, readRehearsal, readSample, readStudy, rehearsalReport, sampleReport, verdictOf, without, type Study } from "./planning";

const result = (rows: [string, string, Record<string, number | null>][]): PlanResult => ({ rows: rows.map(([table, row, values]) => ({ table, row, values })), rVersion: "4.3.3", appVersion: "1" });

describe("sample size", () => {
  it("reads both kinds of digits", () => {
    expect([readNumber("٠٫٣"), readNumber("0.3"), readNumber(" 12 "), readNumber("1e5"), readNumber("")]).toEqual([0.3, 0.3, 12, null, null]);
  });
  it("turns the form into a plan with only its own fields", () => {
    expect(readSample({ ...NO_SAMPLE, effect: "-0.5", rows: "x" }).plan).toEqual({ question: "two_groups", alpha: 0.05, power: 0.8, effect: 0.5, share: 0.5, usable: 1 });
    expect(readSample({ ...NO_SAMPLE, question: "relationship", effect: "1.2" }).problem).toBe("effect");
    expect(readSample({ ...NO_SAMPLE, question: "many_groups", groups: "2" }).problem).toBe("groups");
    expect(readSample({ ...NO_SAMPLE, question: "describe", population: "10.5" }).problem).toBe("population");
  });
  it("leads with the medium size, and with one's own when it is given", () => {
    const plan = readSample({ ...NO_SAMPLE, usable: "80" }).plan!;
    const report = sampleReport(plan, result([["needed", "small", { effect: 0.2, n: 788, invite: 985, smaller: 394, larger: 394 }], ["needed", "medium", { effect: 0.5, n: 128, invite: 160, smaller: 64, larger: 64 }]]), "en");
    expect(report.paragraphs.join(" ")).toMatch(/128.*64.*160/);
    expect(report.tables[0].rows[1]).toEqual(expect.arrayContaining(["128", "160", "64"]));
  });
  it("says when no reachable number is enough", () => {
    const report = sampleReport(readSample({ ...NO_SAMPLE, effect: "0.01" }).plan!, result([["needed", "own", { effect: 0.01, n: null, invite: null }]]), "en");
    expect(report.paragraphs[0]).toMatch(/million/);
  });
});

describe("rehearsal", () => {
  const study = exampleStudy("en");
  it("numbers the rows by hypothesis and factor", () => {
    const { plan, tested } = readRehearsal(study, 3) as Extract<ReturnType<typeof readRehearsal>, { problem: null }>;
    expect(plan.tests.map((t) => t.type)).toEqual(["pair", "factors", "groups"]);
    expect(tested.map((t) => [t.hypothesis, t.factor, t.unit, t.truth])).toEqual([[0, null, "r", "medium"], [1, 0, "beta", "medium"], [1, 1, "beta", "small"], [2, null, "d", "none"]]);
  });
  it("stops at what cannot be rehearsed", () => {
    const problem = (patch: Partial<Study>) => readRehearsal({ ...study, ...patch }, 1).problem?.code;
    expect(problem({ people: "5" })).toBe("people");
    expect(problem({ axes: [{ ...study.axes[0], name: study.axes[1].name }, ...study.axes.slice(1)] })).toBe("axisName");
    expect(problem({ groups: [{ ...study.groups[0], parts: [{ name: "a", percent: "50" }, { name: "b", percent: "20" }] }] })).toBe("groupSum");
    expect(problem({ hypotheses: [study.hypotheses[0], { ...study.hypotheses[0], id: "again" }] })).toBe("repeated");
    expect(problem({})).toBeUndefined();
  });
  it("drops what needed a removed axis", () => {
    const left = without(study, study.axes[1].id);
    expect(left.hypotheses.map((h) => h.type)).toEqual(["factors", "groups"]);
    expect(readRehearsal(left, 1).problem).toBeNull();
  });
  it("knows that a relationship can follow from a regression", () => {
    expect(followsFrom(study, study.hypotheses[0])).toBe(-1);
    expect(followsFrom(study, { id: "x", type: "pair", first: study.axes[0].id, second: study.axes[2].id, truth: "small" })).toBe(1);
  });
  it("reads a saved study, and starts again from a broken one", () => {
    expect(readStudy(JSON.parse(JSON.stringify(study)))).toEqual(study);
    expect(readStudy({ ...study, axes: [{}] }).axes).toEqual([]);
  });
  it("says in every title that the answers were invented", () => {
    const { tested } = readRehearsal(study, 3) as Extract<ReturnType<typeof readRehearsal>, { problem: null }>;
    const row = (truth: number, found: number) => ({ truth, found, wrong: 0, mean: truth, low: 0, high: 1, once: truth, once_p: 0.01 });
    const report = rehearsalReport(study, tested, result([
      ["run", "run", { n: 120, times: 1000 }],
      ["tests", "1", row(0.3, 85)], ["tests", "2", row(0.3, 82)], ["tests", "3", row(0.1, 20)], ["tests", "4", row(0, 5)],
      ["sizes", "240", { n: 240 }], ["size:240", "1", { found: 99 }], ["size:240", "2", { found: 98 }], ["size:240", "3", { found: 81 }], ["size:240", "4", { found: 5 }],
      ["alpha", "1", { typical: 0.8, once: 0.79 }],
    ]), "en");
    for (const t of [report, ...report.tables]) expect(t.title).toMatch(/invented/i);
    expect(report.paragraphs[0]).toContain("1 of the 3");
    expect(report.paragraphs[1]).toContain("240");
    expect(report.tables[2].rows[3]).toContain("False alarm: nothing is there");
  });
  it("judges by the usual 80", () => {
    expect([verdictOf(0.3, 80), verdictOf(0.3, 79), verdictOf(0.3, 49), verdictOf(0, 5)]).toEqual(["enough", "maybe", "weak", "nothing"]);
  });
});
