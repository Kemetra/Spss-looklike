import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices } from "./analysisChoices";
import { isTest } from "./planRecord";
import { takes } from "./register";
import { isTooWideToCompare, MOST_MEASURES, pairMeasures, pairsPlan, pairsState, startAnswers, stillOpen, type PairAnswers } from "./studyTemplate";
import { pairs, people } from "./testData/pairs";

const answers = (patch: Partial<PairAnswers> = {}): PairAnswers => ({ ...startAnswers(pairMeasures(pairs)), about: "own", ...patch });
const plan = (patch: Partial<PairAnswers> = {}, locale: "ar" | "en" = "en", data = pairs) => pairsPlan(data, answers(patch), locale)!;
/** Each step as its analysis, its result column and its columns. */
const steps = (p: ReturnType<typeof plan>) => p.steps.map((s) => [s.hypothesis, s.choices.kind, s.choices.outcome, s.choices.chosen.join()].join(" "));
const without = (...keys: string[]): DatasetSummary => ({ ...pairs, columns: pairs.columns.filter((c) => !keys.includes(c.key)) });
const changed = (key: string, patch: Partial<DataColumn>): DatasetSummary => ({ ...pairs, columns: pairs.columns.map((c) => (c.key === key ? { ...c, ...patch } : c)) });

describe("what both people have a number for", () => {
  it("is each score and each plain amount, by the name without the role", () => {
    expect(pairMeasures(pairs).map((m) => [m.name, m.keys.join(), m.isScore, m.parts.join()])).toEqual([
      ["climate", "S1a,S1b", true, ""],
      ["trust", "S2a,S2b", true, ""],
      ["everything", "S3a,S3b", true, "S1a,S2a"],
      ["years", "V8a,V8b", false, ""],
    ]);
  });

  it("is never an item of an axis, words, codes, or a column that one of them did not answer", () => {
    const names = (data: DatasetSummary) => pairMeasures(data).map((m) => m.name);
    expect(names(changed("V8a", { labelled: true }))).not.toContain("years");
    expect(names(changed("V8b", { aboutReply: true }))).not.toContain("years");
    expect(names(changed("S1b", { valid: 0, distinct: 0 }))).not.toContain("climate");
    expect(names(changed("S1b", { distinct: 1 }))).not.toContain("climate");
    expect(names(without("S1b"))).not.toContain("climate");
    expect(pairMeasures(people)).toEqual([]);
  });
});

describe("whether the ready plan can be offered", () => {
  it("goes by what the person said, and never by a guess", () => {
    expect(pairsState(people, undefined)).toBe("none");
    expect(pairsState({ ...people, designSign: { unit: "branch" } }, undefined)).toBe("none");
    expect(pairsState(people, { rows: "apart", unit: null })).toBe("none");
    expect(pairsState(people, { rows: "places", unit: "V1" })).toBe("none");
    expect(pairsState(people, { rows: "pairs", unit: "V1" })).toBe("apart");
    expect(pairsState(people, { rows: "pairs", unit: null })).toBe("nameless");
    expect(pairsState(pairs, { rows: "pairs", unit: "V1" })).toBe("ready");
    // Pairs that were joined by an older version, before the question was asked.
    expect(pairsState(pairs, undefined)).toBe("ready");
    // One person at two times is no pair.
    expect(pairsState(pairs, { rows: "times", unit: "V1" })).toBe("none");
    expect(pairsState({ ...pairs, columns: pairs.columns.slice(0, 3) }, { rows: "pairs", unit: "V1" })).toBe("empty");
  });
});

describe("the answers of the person", () => {
  it("begin with the scores, and never say by themselves what the answers were about", () => {
    expect(startAnswers(pairMeasures(pairs))).toEqual({ chosen: ["S1a", "S2a"], about: null, same: [], outcome: "", by: [] });
    expect(startAnswers(pairMeasures(without("S1a", "S2a", "S3a"))).chosen).toEqual(["V8a"]);
    expect(startAnswers([])).toEqual({ chosen: [], about: null, same: [], outcome: "", by: [] });
  });

  it("are asked for one after the other, and no plan is made before", () => {
    const open = (patch: Partial<PairAnswers>) => {
      const a = answers(patch);
      const found = stillOpen(pairMeasures(pairs), a);
      expect(pairsPlan(pairs, a, "en") === null).toBe(found !== null);
      return found;
    };
    expect(open({})).toBeNull();
    expect(open({ chosen: [] })).toBe("nothing");
    expect(open({ chosen: ["S9a"] })).toBe("nothing");
    expect(open({ chosen: ["S1a", "S3a"] })).toBe("overlap");
    expect(open({ chosen: ["S3a"] })).toBeNull();
    expect(open({ about: null })).toBe("about");
    expect(open({ about: "mixed" })).toBe("same");
    expect(open({ about: "mixed", same: ["V8a"] })).toBe("same");
    expect(open({ about: "mixed", same: ["S1a"] })).toBeNull();
    expect(open({ about: "mixed", chosen: ["S1a"], same: ["S1a"] })).toBe("about");
    expect(open({ outcome: "S1a" })).toBe("by");
    expect(open({ outcome: "S1a", by: ["S1a"] })).toBe("by");
    expect(open({ outcome: "S1a", by: ["S2a"] })).toBeNull();
    // What is to be explained was taken out of the study again.
    expect(open({ outcome: "V8a", by: [] })).toBeNull();
    const many = Array.from({ length: MOST_MEASURES + 1 }, (_, i) => ({ name: `m${i}`, keys: [`S${i}a`, `S${i}b`] as [string, string], isScore: true, parts: [] }));
    expect(stillOpen(many, answers({ chosen: many.map((m) => m.keys[0]) }))).toBe("many");
    expect(startAnswers(many).chosen).toHaveLength(MOST_MEASURES);
    // Every table that holds both people of each measure can take that many.
    for (const kind of ["item_table", "correlation"] as const) expect(MOST_MEASURES * 2).toBeLessThanOrEqual(takes(kind, "columns").most);
  });
});

describe("the proposed plan", () => {
  it("describes the study first, then compares inside the pairs and looks at what goes together", () => {
    const p = plan();
    expect(steps(p)).toEqual([
      "0 descriptives  V3a,V3b",
      "0 item_table  S1a,S1b,S2a,S2b",
      "0 reliability  V4a,V5a",
      "0 reliability  V4b,V5b",
      "0 reliability  V6a,V7a",
      "0 reliability  V6b,V7b",
      "1 repeated  S1a,S1b",
      "2 repeated  S2a,S2b",
      "3 correlation  S1a,S1b,S2a,S2b",
    ]);
    expect(p.hypotheses.map((h) => h.text)).toEqual(["Do “manager” and “deputy” differ in “climate”?", "Do “manager” and “deputy” differ in “trust”?", "What goes together, for each person and between “manager” and “deputy”?"]);
  });

  it("asks about agreement only where both answered about the same thing", () => {
    expect(steps(plan({ about: "mixed", same: ["S2a", "S3a"] })).filter((s) => s.includes("raters"))).toEqual(["2 raters  S2a,S2b"]);
    const all = plan({ about: "same" });
    expect(steps(all).filter((s) => s.includes("raters"))).toEqual(["1 raters  S1a,S1b", "3 raters  S2a,S2b"]);
    expect(all.steps.find((s) => s.choices.kind === "raters")!.choices.rating).toBe("amounts");
    expect(steps(plan()).some((s) => s.includes("raters"))).toBe(false);
  });

  it("explains a result for each role by itself, from the answers of both people", () => {
    const p = plan({ chosen: ["S1a", "S2a", "V8a"], outcome: "S2a", by: ["S1a", "V8a", "S3a"] });
    expect(steps(p).slice(-3)).toEqual(["5 regression S2a S1a,V8a,S1b,V8b", "6 regression S2b S1b,V8b,S1a,V8a", "7 pair_links S2a S1a,V8a"]);
    expect(p.hypotheses.slice(-3).map((h) => h.text)).toEqual(["Does “trust” of “manager” go with “climate” and “years” of “manager” and of “deputy”?", "Does “trust” of “deputy” go with “climate” and “years” of “deputy” and of “manager”?", "Does what goes with “trust” differ between “manager” and “deputy”, for “climate” and “years”?"]);
    // Two results are no test of the difference between them.
    for (const s of p.steps.slice(-3, -1)) expect(s.reason).toMatch(/that is no proof that the two roles differ/);
    expect(p.steps.at(-1)!.reason).toMatch(/compares each relationship of one with the same relationship of the other/);
    // The model gets both people's answers, each beside that of the other.
    expect(readChoices(pairs, p.steps.at(-1)!.choices).request).toMatchObject({ analysis: "pair_links", outcome: "S2a", further: { others: ["S2b"] }, variables: ["S1a", "S1b", "V8a", "V8b"] });
  });

  it("says when so many answers go with the result that the comparison of the two people is left out", () => {
    const [one] = pairMeasures(pairs);
    const many = Array.from({ length: 12 }, (_, i) => ({ ...one, keys: [`${i}a`, `${i}b`] as [string, string], name: `m${i}` }));
    const by = (n: number) => ({ ...answers(), chosen: many.map((m) => m.keys[0]), outcome: "0a", by: many.slice(1, n + 1).map((m) => m.keys[0]) });
    expect(isTooWideToCompare(many, by(10))).toBe(false);
    expect(isTooWideToCompare(many, by(11))).toBe(true);
    expect(isTooWideToCompare(many, { ...by(11), outcome: "" })).toBe(false);
  });

  it.each(["en", "ar"] as const)("holds questions, each with a different text and a reason, and analyses that the form takes (%s)", (locale) => {
    const p = plan({ chosen: ["S1a", "S2a", "V8a"], about: "same", outcome: "S2a", by: ["S1a", "V8a"] }, locale);
    expect(p.hypotheses).toHaveLength(10);
    // A question gets no decision, and none of them says which way it will go.
    expect(new Set(p.hypotheses.map((h) => h.kind))).toEqual(new Set(["question"]));
    expect(new Set(p.hypotheses.map((h) => h.text)).size).toBe(10);
    expect(p.steps.filter((s) => s.hypothesis > 0).map((s) => s.hypothesis)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const s of p.steps) {
      expect(readChoices(pairs, s.choices).request?.variables).toEqual(s.choices.kind === "pair_links" ? s.choices.chosen.flatMap((k) => [k, k.replace(/a$/, "b")]) : s.choices.chosen);
      expect(s.reason).not.toBe("");
    }
    expect(p.steps.some((s) => isTest({ analysis: s.choices.kind }))).toBe(true);
    // No word of a cause, except to say that it shows none.
    for (const { text } of p.hypotheses) expect(text).not.toMatch(/effect|cause|impact|أثر|تأثير|سبب/);
  });

  it("does not calculate again what the chapter tells already", () => {
    const have = [{ id: "r1", choices: { ...NO_CHOICES, kind: "reliability" as const, chosen: ["V4a", "V5a"] } }, { id: "r2", choices: { ...NO_CHOICES, chosen: ["V3a", "V3b"] } }];
    expect(steps(pairsPlan(pairs, answers(), "en", have)!).filter((s) => s.startsWith("0"))).toEqual(["0 item_table  S1a,S1b,S2a,S2b", "0 reliability  V4b,V5b", "0 reliability  V6a,V7a", "0 reliability  V6b,V7b"]);
  });

  it("asks one plain question about one measure", () => {
    expect(plan({ chosen: ["S1a"] }).hypotheses.map((h) => h.text)).toEqual(["Do “manager” and “deputy” differ in “climate”?", "Does “climate” of “manager” go with “climate” of “deputy”?"]);
  });

  it("is not made for one person in each row", () => {
    expect(pairsPlan(people, answers(), "en")).toBeNull();
  });
});
