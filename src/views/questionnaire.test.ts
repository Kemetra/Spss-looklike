import { answerRules, neededAnswers } from "./questionnaire";
import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { blankCoding, guessRange, itemColumns, otherTextColumns, readRows, suggestAxes, suggestCodings, withAxis } from "./questionnaire";

const column = (key: string, name: string, answers: Record<string, number> | number[], patch: Partial<DataColumn> = {}): DataColumn => {
  const list = Array.isArray(answers)
    ? answers.map((value) => ({ value, text: String(value), count: 10 }))
    : Object.entries(answers).map(([text, count], i) => ({ value: i + 1, text, count }));
  return {
    key, name, description: null, kind: Array.isArray(answers) ? "numeric" : "text", valid: list.reduce((n, a) => n + a.count, 0), missing: 0,
    distinct: list.length, strayText: [], categorical: true, labelled: false, suspectCodes: [], answers: list, origin: null, ...patch,
  };
};
const file = (...columns: DataColumn[]): DatasetSummary => ({
  token: "t", sha256: "s", fileName: "f", sheet: null, sheets: [], encoding: null, rows: 50, preview: [], columns,
});
const numbers = (...columns: DataColumn[]) =>
  suggestCodings(file(...columns), NO_PREPARATION).map((d) => Object.fromEntries(d.answers.map((a) => [a.text, a.value])));

describe("numbers for answers in words", () => {
  it("recognises the usual scales in either spelling", () => {
    expect(numbers(column("V1", "a", { "موافق بشدة": 9, موافق: 8, محايد: 7, "غير موافق": 6, "غير موافق بشدة": 5 }))).toEqual([
      { "موافق بشدة": 5, موافق: 4, محايد: 3, "غير موافق": 2, "غير موافق بشدة": 1 },
    ]);
    expect(numbers(column("V1", "a", { "أوافق": 9, "لا أوافق": 6, "أوافق إلى حدٍّ ما": 3 }))).toEqual([{ "أوافق": 3, "أوافق إلى حدٍّ ما": 2, "لا أوافق": 1 }]);
    expect(numbers(column("V1", "a", { "دائمًا": 9, "أحياناً": 6, "أبدًا": 3 }))).toEqual([{ "دائمًا": 3, "أحياناً": 2, "أبدًا": 1 }]);
    expect(numbers(column("V1", "a", { "بدرجة كبيرة جداً": 9, "بدرجة كبيرة": 9, "بدرجة متوسطة": 6, "بدرجة قليلة": 3, "بدرجة قليلة جداً": 1 }))).toEqual([
      { "بدرجة كبيرة جداً": 5, "بدرجة كبيرة": 4, "بدرجة متوسطة": 3, "بدرجة قليلة": 2, "بدرجة قليلة جداً": 1 },
    ]);
    expect(numbers(column("V1", "a", { "Strongly agree": 9, Agree: 9, Disagree: 6, "Strongly disagree": 3 }))).toEqual([
      { "Strongly agree": 4, Agree: 3, Disagree: 2, "Strongly disagree": 1 },
    ]);
    expect(numbers(column("V1", "a", { نعم: 9, لا: 9 }))).toEqual([{ نعم: 1, لا: 0 }]);
  });

  it("never gives two different answers of one column the same number", () => {
    expect(numbers(column("V1", "a", { Excellent: 9, "Very good": 8, Good: 7, Fair: 6, Poor: 5 }))).toEqual([{ Excellent: 5, "Very good": 4, Good: 3, Fair: 2, Poor: 1 }]);
    expect(numbers(column("V1", "a", { ممتاز: 9, "جيد جدًا": 8, جيد: 7, مقبول: 6, ضعيف: 5 }))).toEqual([{ ممتاز: 5, "جيد جدًا": 4, جيد: 3, مقبول: 2, ضعيف: 1 }]);
    expect(numbers(column("V1", "a", { موافق: 20, محايد: 9, "موافق إلى حد ما": 9, "غير موافق": 6 }))[0]).toMatchObject({ محايد: undefined, "موافق إلى حد ما": undefined });
  });

  it("never gives “I don't know” the middle, and asks about a word it does not know", () => {
    expect(numbers(column("V1", "a", { نعم: 20, "إلى حد ما": 9, لا: 9, "لا أعرف": 4, نعمم: 1 }))).toEqual([
      { نعم: 3, "إلى حد ما": 2, لا: 1, "لا أعرف": null, نعمم: undefined },
    ]);
  });

  it("keeps one scale for columns of one kind and names those without the outer answers", () => {
    const [draft] = suggestCodings(
      file(column("V1", "a", { "موافق بشدة": 9, موافق: 8, "غير موافق": 6 }), column("V2", "b", { موافق: 8, محايد: 7, "غير موافق": 6 }), column("V3", "النوع", { ذكر: 9, أنثى: 9 })),
      NO_PREPARATION,
    );
    expect(draft.columns).toEqual(["V1", "V2"]);
    expect(draft.answers.map((a) => a.value)).toEqual([5, 4, 3, 2]);
    expect(draft.narrow).toEqual(["V2"]);
  });

  it("repairs a number column with a stray word, and leaves gender to the person", () => {
    const data = file(column("V1", "a", { "1": 9, "٢": 8, "3": 7, خطأ: 1 }, { strayText: [{ text: "خطأ", count: 1 }], strayCells: 1 }), column("V2", "النوع", { ذكر: 9, أنثى: 9 }), column("V3", "x", { ذكر: 3 }));
    const drafts = suggestCodings(data, NO_PREPARATION);
    expect(drafts.map((d) => d.answers.map((a) => a.value))).toEqual([[3, 2, 1, undefined]]);
    expect(otherTextColumns(data, NO_PREPARATION, drafts).map((c) => c.key)).toEqual(["V2"]);
    expect(blankCoding(data, NO_PREPARATION, "V2").answers.every((a) => a.value === undefined)).toBe(true);
  });

  it("keeps the number that the form already wrote before the words", () => {
    // The form's own number wins, also when it runs against the usual direction.
    expect(numbers(column("V1", "a", { "1 - موافق بشدة": 9, "2 - موافق": 8, "3 - محايد": 7, "٤ - غير موافق": 6 }))).toEqual([
      { "1 - موافق بشدة": 1, "2 - موافق": 2, "3 - محايد": 3, "٤ - غير موافق": 4 },
    ]);
    // Words the app does not know are not suggested, but the form for them starts with the written numbers.
    const unknown = file(column("V1", "a", { "2 - Bus": 9, "1 - Tram": 8 }));
    expect(suggestCodings(unknown, NO_PREPARATION)).toEqual([]);
    expect(blankCoding(unknown, NO_PREPARATION, "V1").answers.map((a) => a.value)).toEqual([2, 1]);
    // A range of years is not a numbered answer.
    expect(suggestCodings(file(column("V1", "a", { "1 - 3 years": 9, "4 - 6 years": 8 })), NO_PREPARATION)).toEqual([]);
  });
});

describe("axes", () => {
  it("splits a grid with one title by the codes of its questions, also into axes of two", () => {
    const names = ["Rate the library [QU1: It is quiet]", "Rate the library [QU2: It is calm]", "Rate the library [ST1: Staff help me]", "Rate the library [ST2: Staff are kind]", "Rate the library [ST3: Staff answer]"];
    const data = (list: string[]) => file(...list.map((n, i) => column(`V${i + 1}`, n, [1, 2, 3, 4, 5])));
    expect(suggestAxes(data(names), NO_PREPARATION).map((a) => [a.name, a.items])).toEqual([["QU", ["V1", "V2"]], ["ST", ["V3", "V4", "V5"]]]);
    // One question without a code: nothing to go by, so the title stays the axis.
    expect(suggestAxes(data([...names, "Rate the library [It opens early]"]), NO_PREPARATION).map((a) => [a.name, a.items.length])).toEqual([["Rate the library", 6]]);
  });

  it("reads them from the column names", () => {
    const five = [1, 2, 3, 4, 5];
    const names = ["سهولة 1: المنصة سهلة", "سهولة 2: سريعة", "سهولة 3: واضحة", "Q2_1", "Q2_2", "Q2_3", "قيّم ما يلي [الشرح واضح]", "قيّم ما يلي [الوقت كافٍ]", "قيّم ما يلي [المكان مناسب]", "العمر"];
    const data = file(...names.map((n, i) => column(`V${i + 1}`, n, five)));
    expect(suggestAxes(data, NO_PREPARATION).map((a) => [a.name, a.items.length])).toEqual([["سهولة", 3], ["Q2", 3], ["قيّم ما يلي", 3]]);
  });

  it("keeps the number of an axis apart from that of its item", () => {
    const names = ["Axis 1 item 1", "Axis 1 item 2", "Axis 1 item 3", "Axis 10 item 1", "Axis 10 item 2", "Axis 10 item 3", "المحور 2 فقرة 1", "المحور 2 فقرة 2", "المحور 2 فقرة 3", "Ease 1: has 5 pages", "Ease 2: has 3 pages", "Ease 3: fast"];
    const data = file(...names.map((n, i) => column(`V${i + 1}`, n, [1, 2, 3, 4, 5])));
    expect(suggestAxes(data, NO_PREPARATION).map((a) => [a.name, a.items.length])).toEqual([["Axis 1", 3], ["Axis 10", 3], ["المحور 2", 3], ["Ease", 3]]);
  });

  it.each([
    [["Trust 1 - Q1", "Trust 2 - Q2", "Trust 3 - Q3", "Ease 1 - Q4", "Ease 2 - Q5", "Ease 3 - Q6"], [["Trust", 3], ["Ease", 3]]],
    [["الثقة 1 سؤال 1", "الثقة 2 سؤال 2", "الثقة 3 سؤال 3"], [["الثقة", 3]]],
    [["Ease 1: Of 10 questions 5 were clear", "Ease 2: fast", "Ease 3: nice"], [["Ease", 3]]],
    [["Axis 1: item 1", "Axis 1: item 2", "Axis 1: item 3", "Axis 2 – item 1", "Axis 2 – item 2", "Axis 2 – item 3"], [["Axis 1", 3], ["Axis 2", 3]]],
  ])("takes the number before the word for an item for the axis only where several share it: %s", (names, axes) => {
    const data = file(...names.map((n, i) => column(`V${i + 1}`, n, [1, 2, 3, 4, 5])));
    expect(suggestAxes(data, NO_PREPARATION).map((a) => [a.name, a.items.length])).toEqual(axes);
  });

  it("finds the same axes when the question is no part of the names, and also once the answers are numbers", () => {
    const asked = (name: string, question: string, i: number) => column(`V${i + 1}`, name, { yes: 5, no: 5 }, { question });
    const said = [["QU1: It is quiet", "Rate"], ["QU2: It is calm", "Rate"], ["ST1: Staff help me", "Rate"], ["ST2: Staff are kind", "Rate"], ["I learned much", "الأداء"], ["I work faster", "الأداء"], ["I feel sure", "الأداء"]];
    const words = said.map(([name, question], i) => asked(name, question, i));
    const coded = words.map((c, i) => column(`C${i + 1}`, `${c.name} (number)`, [1, 2, 3], { origin: { type: "coded", from: c.key, answers: [] } }));
    expect(suggestAxes(file(...words, ...coded), NO_PREPARATION).map((a) => [a.name, a.items])).toEqual([["QU", ["C1", "C2"]], ["ST", ["C3", "C4"]], ["الأداء", ["C5", "C6", "C7"]]]);
  });

  it("goes by the short names of an SPSS file, also where its questions stand as names", () => {
    const asked = ["The work is clear", "The pay is fair", "My manager listens", "I am proud", "I would come again", "I speak well of it"];
    const columns = asked.map((name, i) => column(`V${i + 1}`, name, [1, 2, 3, 4, 5], { code: ["sat1", "sat2", "sat3", "loy1", "loy2", "loy3"][i] }));
    expect(suggestAxes(file(...columns), NO_PREPARATION).map((a) => [a.name, a.items])).toEqual([["sat", ["V1", "V2", "V3"]], ["loy", ["V4", "V5", "V6"]]]);
  });

  it("starts from the options, not only from the answers seen", () => {
    expect(guessRange([column("V1", "a", [2, 3, 4])])).toEqual([1, 5]);
    const coded = column("C1", "a", [2, 3], { origin: { type: "coded", from: "V1", answers: [{ text: "x", value: 1 }, { text: "y", value: 3 }, { text: "z", value: null }] } });
    expect(guessRange([coded])).toEqual([1, 3]);
    expect(itemColumns(file(coded, column("V2", "b", [1.5, 2]), column("V3", "c", { a: 1 }))).map((c) => c.key)).toEqual(["C1"]);
  });
});

it("reads row numbers the way people write them", () => {
  expect(readRows("12, 40 - 42 ،٥")).toEqual([5, 12, 40, 41, 42]);
  expect(["", "x", "9-3", "3-"].map(readRows)).toEqual([null, null, null, null]);
});

it("gives a new axis a key of its own when another one was saved meanwhile, and changes a saved axis in its place", () => {
  const axis = (key: string, name: string) => ({ key, name, items: ["V1", "V2"], reversed: [], min: 1, max: 5, minAnswered: 0.8 });
  const calm = axis("S1", "Calm");
  expect(withAxis([], calm, true)).toEqual([calm]);
  expect(withAxis([calm], axis("S1", "Trust"), true)).toEqual([calm, axis("S2", "Trust")]);
  expect(withAxis([calm, axis("S2", "Trust")], axis("S1", "Calm home"), false)).toEqual([axis("S1", "Calm home"), axis("S2", "Trust")]);
});

describe("the rule for a score", () => {
  it("counts as the calculation does, and offers one missing answer where 80% are all items", () => {
    expect([[0.8, 5], [0.8, 4], [0.75, 4], [2 / 3, 3], [0.5, 5], [1, 6], [0, 3]].map(([share, items]) => neededAnswers(share, items))).toEqual([4, 4, 3, 2, 3, 6, 1]);
    expect(answerRules(4, 0.8)).toEqual([1, 0.8, 0.75, 0.5]);
    expect(answerRules(3, 0.8).map((s) => neededAnswers(s, 3))).toEqual([3, 3, 2, 2]);
    expect(answerRules(6, 0.6)).toEqual([1, 0.8, 0.6, 0.5]);
    expect(answerRules(2, 1)).toEqual([1, 0.8, 0.5]);
  });
});
