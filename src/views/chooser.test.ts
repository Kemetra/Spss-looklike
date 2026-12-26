import { describe, expect, it } from "vitest";
import { KINDS, NO_CHOICES } from "./analysisChoices";
import { CHOOSER, follow, isAdvice, type Advice, type Question } from "./chooser";

const paths = (at: Question | Advice, answers: number[] = []): { answers: number[]; advice: Advice }[] =>
  isAdvice(at) ? [{ answers, advice: at }] : at.options.flatMap((o, i) => paths(o.next, [...answers, i]));
const all = paths(CHOOSER);

describe("the question tree", () => {
  it("reaches every analysis in at most four questions", () => {
    const reached = new Set<string>(all.map((p) => p.advice.kind));
    // A new kind of analysis needs a place in chooser.ts.
    expect(KINDS.filter((k) => !reached.has(k))).toEqual([]);
    expect(Math.max(...all.map((p) => p.answers.length))).toBeLessThanOrEqual(4);
  });

  it("asks everything in both languages, with answers that differ", () => {
    const visit = (at: Question | Advice) => {
      const pairs = isAdvice(at) ? [at.why, ...(at.also ? [at.also] : [])] : [at.ask, ...at.options.flatMap((o) => [o.text, ...(o.example ? [o.example] : [])])];
      for (const [en, ar] of pairs) {
        expect(en).not.toMatch(/[\u0600-\u06ff]/);
        expect(ar).toMatch(/[\u0600-\u06ff]|^كما/);
      }
      if (isAdvice(at)) return;
      expect(new Set(at.options.map((o) => o.text[1])).size).toBe(at.options.length);
      expect(at.options.length).toBeGreaterThan(1);
      at.options.forEach((o) => visit(o.next));
    };
    visit(CHOOSER);
  });

  it("settles only choices that exist, and follows the answers", () => {
    for (const { answers, advice } of all) {
      expect(follow(answers)).toBe(advice);
      for (const key of Object.keys(advice.set ?? {})) expect(NO_CHOICES).toHaveProperty(key);
    }
    expect(follow([])).toBe(CHOOSER);
    expect(follow([1, 2, 3])).toMatchObject({ kind: "association", set: { askedTwice: true } });
  });

  it("leads answers with an order to ranks, and says that they need numbers first", () => {
    const ordered = all.filter(({ answers }) => {
      const before = follow(answers.slice(0, -1));
      return !isAdvice(before) && /One answer with an order|answers from low to high/.test(before.options[answers[answers.length - 1]].text[0]);
    });
    expect(ordered.map(({ advice }) => [advice.kind, advice.set?.ranks ?? advice.set?.method])).toEqual([["compare_groups", true], ["repeated", true], ["correlation", "spearman"]]);
    for (const { advice } of ordered) expect(advice.also?.[0]).toContain("give them numbers in their order first");
  });

  it("names what else could be defended, and never lets the result decide", () => {
    const said = (kind: string, set: object = {}) => all.find(({ advice }) => advice.kind === kind && Object.entries(set).every(([k, v]) => advice.set?.[k as "ranks"] === v))!.advice.also?.[0] ?? "";
    expect(said("compare_groups", { ranks: false })).toContain("before you see the results");
    expect(said("regression")).toMatch(/for each factor alone, answer two different questions.*before you see the results/);
    expect(said("repeated", { ranks: false })).toContain("would lose the link between them");
  });
});
