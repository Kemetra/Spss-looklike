import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, NO_CHOICE_DRAFT, choiceTitles, makeSets, peopleNeeded, readChoiceDraft, readChoiceForm, timesShown, toldBy, type ChoiceForm, type ChoicePlan } from "./choiceQuestions";

const form = (patch: Partial<ChoiceForm> = {}): ChoiceForm => ({ parts: [{ name: "Price", levels: "300\n500\n700" }, { name: "Place", levels: "online\n in a  hall \n\n" }], questions: "8", options: 2, none: true, ...patch });
const problem = (patch: Partial<ChoiceForm>) => {
  const read = readChoiceForm(form(patch));
  return "problem" in read ? read.problem : null;
};
const parts = (...p: [string, string][]) => ({ parts: p.map(([name, levels]) => ({ name, levels })) });

describe("the form", () => {
  it("reads the features and their levels", () => {
    expect(readChoiceForm(form())).toMatchObject({ parts: [{ name: "Price", levels: ["300", "500", "700"] }, { name: "Place", levels: ["online", "in a hall"] }], questions: 8, least: 2 });
    expect(readChoiceForm(form({ questions: "٨" }))).toMatchObject({ questions: 8 });
  });
  it("says what is missing", () => {
    expect(problem(parts(["a", "1\n2"]))).toBe("few_parts");
    expect(problem(parts(["a", "1\n2"], ["", "1\n2"]))).toBe("part_name");
    expect(problem(parts(["a", "1\n2"], [" a", "1\n2"]))).toBe("part_twice");
    expect(problem(parts(["a", "1\n2"], ["b", "1"]))).toBe("few_levels");
    expect(problem(parts(["a", "1\n2"], ["b", "1\n2\n3\n4\n5\n6\n7"]))).toBe("many_levels");
    expect(problem(parts(["a", "1\n2"], ["b", "1\n1 "]))).toBe("level_twice");
    for (const wrong of ["x=y", "x;y", "x؛y", "x|y"]) expect(problem(parts(["a", "1\n2"], ["b", `1\n${wrong}`]))).toBe("marks");
    expect(problem(parts(["a:", "1\n2"], ["b", "1\n2"]))).toBe("marks");
    expect(problem({ questions: String(MAX_QUESTIONS + 1) })).toBe("count");
    expect(problem({ questions: "2", none: false })).toBe("few_questions");
  });
});

describe("the questions", () => {
  it("reach the most that can be told, where that is known", () => {
    // Two options that differ in everything tell one unit about each feature with two levels.
    const sets = makeSets([2, 2, 2], 4, 2, false, 1)!;
    expect(toldBy(sets, [2, 2, 2], false)).toBeCloseTo(3 * Math.log(4), 9);
    expect(sets.every(([a, b]) => a.every((l, i) => l !== b[i]))).toBe(true);
  });
  it("tell more than questions at random, and never repeat themselves", () => {
    const sizes = [3, 2, 4, 3];
    const sets = makeSets(sizes, 12, 3, true, 5)!;
    let state = 7;
    const next = (n: number) => (state = (state * 48271) % 2147483647) % n;
    const chance = Array.from({ length: 200 }, () => toldBy(Array.from({ length: 12 }, () => Array.from({ length: 3 }, () => sizes.map(next))), sizes, true));
    expect(toldBy(sets, sizes, true)).toBeGreaterThan(Math.max(...chance));
    expect(new Set(sets.map((s) => s.map(String).sort().join("|"))).size).toBe(12);
    expect(sets.every((s) => new Set(s.map(String)).size === 3)).toBe(true);
  });
  it("show the levels of a feature about equally often", () => {
    const plan: ChoicePlan = { parts: ["a", "b", "c"].map((name, i) => ({ name, levels: ["1", "2", "3"].slice(0, i === 1 ? 2 : 3) })), sets: makeSets([3, 2, 3], 9, 2, true, 3)!, none: true };
    for (const shown of timesShown(plan)) expect(Math.max(...shown) - Math.min(...shown)).toBeLessThanOrEqual(2);
    expect(peopleNeeded(plan)).toBe(Math.ceil((500 * 3) / 18));
  });
  it("are the same for the same seed, and others for another", () => {
    const make = (seed: number) => JSON.stringify(makeSets([3, 3, 2], 8, 2, false, seed));
    expect(make(4)).toBe(make(4));
    expect(make(4)).not.toBe(make(5));
  });
  it("say so when there are not that many", () => {
    expect(makeSets([2, 2], 7, 2, false, 1)).toBeNull();
    expect(makeSets([2, 2], 6, 2, false, 1)).toHaveLength(6);
  });
  it("become titles that the analysis reads", () => {
    const plan: ChoicePlan = { parts: [{ name: "Price", levels: ["300", "500"] }, { name: "Place", levels: ["online", "hall"] }], sets: [[[0, 1], [1, 0]]], none: true };
    expect(choiceTitles(plan, "en")[0]).toMatchObject({ title: "1) A: Price = 300; Place = hall | B: Price = 500; Place = online | C: none of these", answers: ["A", "B", "C"] });
    expect(choiceTitles(plan, "ar")[0].title).toBe("1) أ: Price = 300؛ Place = hall | ب: Price = 500؛ Place = online | ج: لا شيء منها");
  });
});

it("opens what was kept, and starts afresh when it cannot be read", () => {
  const kept = { form: form(), plan: { parts: [{ name: "a", levels: ["1", "2"] }], sets: [[[0], [1]]], none: false } };
  expect(readChoiceDraft(kept)).toEqual(kept);
  expect(readChoiceDraft({ ...kept, plan: { ...kept.plan, sets: [[[0], [2]]] } })).toEqual({ ...kept, plan: null });
  for (const raw of [null, 3, {}, { form: { parts: "x" } }]) expect(readChoiceDraft(raw)).toBe(NO_CHOICE_DRAFT);
});
