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
const words = (key: string, texts: string[], patch: Partial<DataColumn> = {}) => column(key, texts.map((text, i) => ({ value: i + 1, text, count: 9 })), patch);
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
    preparation: { ...sample.preparation, scores: sample.preparation.scores.map((s) => ({ ...s, min: 1, max })) },
    tables: sample.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, cells: r.cells.map((c, i) => (t.columns[i].key === "level" ? level : c)) })) })),
  });

  it.each([[3, "high", 3], [4, "very high", 4], [5, "very high", 5], [6, "very high", 6], [7, "very high", 7]])("stand beside a scale of %i answers", (max, word, level) => {
    const [line] = levelLimits(scaled(max, level), "en");
    expect(line.split(", ")).toHaveLength(max);
    expect(line).toMatch(new RegExp(`${word} ≤ ${max}\\.00$`));
    expect(JSON.stringify(buildReport(scaled(max, level), "en").tables)).toContain(word);
  });

  it("have a middle on seven and none on six", () => {
    expect(levelLimits(scaled(7, 1), "en")[0]).toContain("medium ≤ 4.43");
    expect(levelLimits(scaled(6, 1), "en")[0]).not.toContain("medium");
    expect(levelLimits(scaled(10, 1), "en")).toEqual([]);
  });
});
