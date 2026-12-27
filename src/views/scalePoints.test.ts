import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { buildReport, levelLimits } from "./analysisReport";
import { misfitsOf } from "./axesInText";
import { guessRange, suggestCodings } from "./questionnaire";
import results from "./testData/sampleResults.json";
import type { DataAnalysisResult } from "../types/dataAnalysis";

/** Scales of any number of answers, not only of five. */

const column = (key: string, answers: { value: number; text: string; count: number }[], patch: Partial<DataColumn> = {}): DataColumn => ({
  key, name: key, description: null, kind: "text", valid: answers.reduce((n, a) => n + a.count, 0), missing: 0, distinct: answers.length,
  strayText: [], categorical: true, labelled: false, suspectCodes: [], answers, origin: null, ...patch,
});
const words = (key: string, texts: string[], patch: Partial<DataColumn> = {}) => column(key, texts.map((text, i) => ({ value: i + 1, text, count: 15 })), patch);
const counts = (key: string, list: number[]) => column(key, list.flatMap((count, i) => (count > 0 ? [{ value: i + 1, text: String(i + 1), count }] : [])), { kind: "numeric" });
const file = (...columns: DataColumn[]): DatasetSummary => ({ token: "t", sha256: "s", fileName: "f", sheet: null, sheets: [], encoding: null, rows: 50, preview: [], columns });
const coded = (...columns: DataColumn[]) => suggestCodings(file(...columns), NO_PREPARATION);
const numbersOf = (texts: string[]) => {
  const drafts = coded(words("V1", texts));
  return texts.map((t) => drafts[0]?.answers.find((a) => a.text === t)?.value);
};

const SEVEN = ["Strongly disagree", "Disagree", "Somewhat disagree", "Neutral", "Somewhat agree", "Agree", "Strongly agree"];
const SEVEN_AR = ["غير موافق بشدة", "غير موافق", "غير موافق إلى حد ما", "محايد", "موافق إلى حد ما", "موافق", "موافق بشدة"];

describe("answers in words", () => {
  it.each([
    ["seven", SEVEN],
    ["seven in Arabic", SEVEN_AR],
    ["six, without a middle", SEVEN.filter((t) => t !== "Neutral")],
    ["five with somewhat", ["Strongly disagree", "Somewhat disagree", "Neutral", "Somewhat agree", "Strongly agree"]],
    ["four with somewhat", ["Strongly disagree", "Somewhat disagree", "Somewhat agree", "Strongly agree"]],
    ["satisfaction", ["Very dissatisfied", "Dissatisfied", "Somewhat dissatisfied", "Neutral", "Somewhat satisfied", "Satisfied", "Very satisfied"]],
    ["how often", ["Never", "Rarely", "Occasionally", "Sometimes", "Frequently", "Usually", "Always"]],
    ["how often in Arabic", ["أبدا", "نادرا جدا", "نادرا", "أحيانا", "غالبا", "غالبا جدا", "دائما"]],
    ["how much", ["منخفض جدا", "منخفض", "أقل من المتوسط", "متوسط", "أعلى من المتوسط", "مرتفع", "مرتفع جدا"]],
  ])("get the numbers from 1 on: %s", (_, texts) => {
    expect(numbersOf(texts)).toEqual(texts.map((_, i) => i + 1));
  });

  it("keep their places when nobody chose the lowest of seven", () => {
    expect(numbersOf(SEVEN.slice(1))).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it("of one grid share one scale, and a scale of five elsewhere stays one of five", () => {
    const five = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
    const drafts = coded(words("V1", SEVEN, { question: "Trust" }), words("V2", ["Disagree", "Agree", "Strongly agree"], { question: "Trust" }), words("V3", five, { question: "Use" }));
    expect(drafts.map((d) => d.columns)).toEqual([["V1", "V2"], ["V3"]]);
    expect(drafts.map((d) => d.answers.find((a) => a.text === "Strongly agree")?.value)).toEqual([7, 5]);
  });
});

/** Columns with a name of their own each, and the numbers that every text got: undefined where the person is asked. */
const drafted = (...columns: DataColumn[]) => coded(...columns).map((d) => ({ columns: d.columns, values: Object.fromEntries(d.answers.map((a) => [a.text, a.value])) }));
const FIVE = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];

describe("answers that leave the scale open", () => {
  it.each([
    ["five frequencies in Arabic", ["نادرا جدا", "نادرا", "أحيانا", "غالبا", "دائما"]],
    ["six frequencies in Arabic", ["أبدا", "نادرا جدا", "نادرا", "أحيانا", "غالبا", "دائما"]],
    ["the lowest and four more", ["أبدا", "نادرا", "أحيانا", "غالبا", "غالبا جدا"]],
    ["five frequencies", ["Never", "Occasionally", "Often", "Usually", "Always"]],
    ["six frequencies", ["Never", "Occasionally", "Sometimes", "Often", "Usually", "Always"]],
    ["seven without both ends", SEVEN.slice(1, 6)],
    ["six without the highest", ["Strongly disagree", "Disagree", "Somewhat disagree", "Somewhat agree", "Agree"]],
    ["four with somewhat, without the highest", ["Strongly disagree", "Somewhat disagree", "Somewhat agree"]],
  ])("are the person's to number: %s", (_, texts) => {
    const values = numbersOf(texts);
    expect(values).toContain(undefined);
    // What is numbered stays in the order of the answers.
    const given = values.filter((v): v is number => typeof v === "number");
    expect(new Set(given).size).toBe(given.length);
    expect([...given].sort((a, b) => a - b)).toEqual(given);
  });

  it("are asked about when too few people answered to miss the middle", () => {
    const six = SEVEN.filter((t) => t !== "Neutral");
    const few = column("V1", six.map((text, i) => ({ value: i + 1, text, count: 8 })));
    expect(new Set(coded(few)[0].answers.map((a) => a.value))).toEqual(new Set([undefined]));
  });
});

describe("columns of seven answers beside others", () => {
  const some = ["Disagree", "Somewhat agree", "Agree", "Strongly agree"];

  it("share the scale of the axis that their names tell", () => {
    const found = drafted(words("V1", SEVEN, { name: "Trust 1" }), words("V2", some, { name: "Trust 2" }), words("V3", ["Neutral", "Agree", "Strongly agree"], { name: "Trust 3" }));
    expect(found).toHaveLength(1);
    expect(found[0].columns).toEqual(["V1", "V2", "V3"]);
    expect(SEVEN.map((t) => found[0].values[t])).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("are asked about when nothing says that they belong together", () => {
    for (const texts of [some, ["Neutral", "Agree", "Strongly agree"], FIVE]) {
      const found = drafted(words("V1", SEVEN, { name: "Q1" }), words("V2", texts, { name: "Q2" }));
      expect(found.map((d) => d.columns)).toEqual([["V1"], ["V2"]]);
      expect(found[0].values["Strongly agree"]).toBe(7);
      expect(new Set(Object.values(found[1].values))).toEqual(new Set([undefined]));
    }
  });

  it.each([
    ["Part 1 Q", "Part 2 Q"], ["Section 1 - Q", "Section 2 - Q"], ["المحور 1 عبارة ", "المحور 2 عبارة "],
  ])("keep a part of five apart from a part of seven: %s", (seven, five) => {
    const found = drafted(...[1, 2, 3].flatMap((i) => [words(`A${i}`, SEVEN, { name: `${seven}${i}` }), words(`B${i}`, FIVE, { name: `${five}${i}` })]));
    expect(found.map((d) => d.columns)).toEqual([["A1", "A2", "A3"], ["B1", "B2", "B3"]]);
    expect(FIVE.map((t) => found[1].values[t])).toEqual([1, 2, 3, 4, 5]);
  });

  it.each(["Statement ", "العبارة رقم ", "Trust "])("are asked about when all five answers stand beside seven under one name: %s", (name) => {
    const found = drafted(words("V1", SEVEN, { name: `${name}1` }), words("V2", FIVE, { name: `${name}2` }), words("V3", ["Neutral", "Agree"], { name: `${name}3` }));
    expect(found.map((d) => d.columns)).toEqual([["V1"], ["V2", "V3"]]);
    expect(new Set(Object.values(found[1].values))).toEqual(new Set([undefined]));
  });

  it("are asked about when they could be of a shorter scale that lacks an answer", () => {
    const six = SEVEN.filter((t) => t !== "Neutral");
    for (const texts of [six, six.slice(0, 5), ["Strongly disagree", "Somewhat disagree", "Somewhat agree"]]) {
      const found = drafted(words("V1", SEVEN, { name: "Q1" }), words("V2", texts, { name: "Q2" }));
      expect(new Set(Object.values(found.find((d) => d.columns.includes("V2"))!.values))).toEqual(new Set([undefined]));
    }
  });

  it.each([
    ["two numbers that begin alike", "10. I trust it", "11. I use it", SEVEN.filter((t) => t !== "Neutral")],
    ["frequencies without one place", "Q1", "Q2", ["Never", "Occasionally", "Sometimes", "Often", "Usually", "Always"]],
  ])("are asked about where the names tell nothing: %s", (_, first, second, texts) => {
    const seven = texts[0] === "Never" ? ["Never", "Rarely", "Occasionally", "Sometimes", "Often", "Usually", "Always"] : SEVEN;
    const found = drafted(words("V1", seven, { name: first }), words("V2", texts, { name: second }));
    expect(new Set(Object.values(found.find((d) => d.columns.includes("V2"))!.values))).toEqual(new Set([undefined]));
  });

  it("are asked about under a name that two scales already share", () => {
    const found = drafted(...[SEVEN, FIVE, SEVEN.filter((t) => t !== "Neutral")].map((texts, i) => words(`V${i + 1}`, texts, { name: `Survey ${i + 1}` })));
    expect(found.find((d) => d.columns.includes("V3"))!.values.Agree).toBeUndefined();
  });

  it("have numbers of their own when another part of the file has a shorter scale", () => {
    const four = ["Strongly disagree", "Somewhat disagree", "Somewhat agree", "Strongly agree"];
    const found = drafted(words("V1", SEVEN, { name: "Trust 1" }), words("V2", four, { name: "Usefulness 1" }), words("V3", FIVE, { name: "Loyalty 1" }));
    expect(found.map((d) => d.values["Strongly agree"])).toEqual([7, 4, 5]);
    const loose = drafted(words("V1", SEVEN, { name: "Q1" }), words("V2", four, { name: "Q2" }));
    expect(loose.find((d) => d.columns.includes("V2"))?.values["Strongly agree"]).toBeUndefined();
  });

  it("change nothing for a file without a scale of seven", () => {
    const found = drafted(words("V1", FIVE, { name: "Q1" }), words("V2", ["Disagree", "Neutral", "Agree"], { name: "Q2" }));
    expect(found).toHaveLength(1);
    expect(FIVE.map((t) => found[0].values[t])).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("the range of an axis", () => {
  it("ends at 4 or 6 when many chose it and nobody chose more", () => {
    expect(guessRange([counts("V1", [20, 30, 60, 60])])).toEqual([1, 4]);
    expect(guessRange([counts("V1", [9, 20, 30, 60, 60, 70])])).toEqual([1, 6]);
    expect(guessRange([counts("V1", [9, 20, 30, 60, 60, 70, 50])])).toEqual([1, 7]);
  });

  it("leaves room for a higher answer when few people chose the highest one", () => {
    expect(guessRange([counts("V1", [60, 60, 60, 10])])).toEqual([1, 5]);
    expect(guessRange([counts("V1", [0, 5, 5, 5])])).toEqual([1, 5]);
  });

  it("counts the people of one item, not the answers of all items together", () => {
    const ease = ["V1", "V2", "V3", "V4", "V5"].map((k) => counts(k, [2, 5, 8, 10]));
    expect(guessRange(ease)).toEqual([1, 5]);
  });

  it("stays the usual one while another item of the file goes further", () => {
    const four = counts("V1", [20, 30, 60, 60]);
    expect(guessRange([four], [four, counts("V2", [9, 9, 9, 9, 9])])).toEqual([1, 5]);
    expect(guessRange([four], [four, counts("V2", [20, 30, 60, 60])])).toEqual([1, 4]);
  });

  it("is that of the numbers that a person gave to the words", () => {
    const answers = FIVE.map((text, i) => ({ text, value: i + 1 }));
    expect(guessRange([{ ...counts("R1", [20, 30, 60, 60]), origin: { type: "coded", from: "V1", answers } as DataColumn["origin"] }])).toEqual([1, 5]);
  });

  it("does not take the one 5 of an item for a mistake where the others end at 4", () => {
    const others = ["V1", "V2", "V3"].map((k) => counts(k, [20, 30, 60, 60]));
    expect(misfitsOf([...others, counts("V4", [20, 30, 60, 60, 1])])).toEqual([]);
  });
});

describe("words for the mean", () => {
  const sample = (results as unknown as Record<string, DataAnalysisResult>).three_levels;
  const scaled = (max: number, level: number): DataAnalysisResult => ({
    ...sample,
    details: undefined,
    engine: 8,
    preparation: { ...sample.preparation, scores: sample.preparation.scores.map((s) => ({ ...s, min: 1, max })) },
    tables: sample.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "level" ? level : c)) })) })),
  });

  it.each([[3, "high", 3], [4, "very high", 4], [5, "very high", 5], [6, "very high", 6], [7, "very high", 7]])("stand beside a scale of %i answers", (max, word, level) => {
    const [line] = levelLimits(scaled(max, level), "en");
    expect(line.split(", ")).toHaveLength(max);
    expect(line).toMatch(new RegExp(`${word} ≤ ${max}\\.00$`));
    expect(JSON.stringify(buildReport(scaled(max, level), "en").tables)).toContain(word);
  });

  it("are not told for a result that was saved before they were in its table", () => {
    for (const [max, lines] of [[4, 0], [5, 1], [6, 0], [7, 0]]) expect(levelLimits({ ...scaled(max, 1), engine: 7 }, "en")).toHaveLength(lines);
    expect(levelLimits({ ...scaled(7, 1), engine: 7, details: { levels: 5 } }, "en")).toHaveLength(1);
  });

  it("have a middle on seven and none on six", () => {
    expect(levelLimits(scaled(7, 1), "en")[0]).toContain("medium ≤ 4.43");
    expect(levelLimits(scaled(6, 1), "en")[0]).not.toContain("medium");
    expect(levelLimits(scaled(10, 1), "en")).toEqual([]);
  });
});
