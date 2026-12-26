import { describe, expect, it } from "vitest";
import type { DataColumn } from "../types/dataAnalysis";
import { emptyMeansNo, tickQuestions } from "./tickQuestions";

const column = (key: string, name: string, texts: string[], more: Partial<DataColumn> = {}) =>
  ({ key, name, origin: null, distinct: texts.length, answers: texts.map((text, i) => ({ value: i + 1, text, count: 3 })), ...more }) as DataColumn;

describe("questions with a column for each choice", () => {
  it("finds them by their names and answers, as SurveyMonkey and KoboToolbox write them", () => {
    const columns = [
      column("V1", "Gender", ["Male", "Female"]),
      column("V2", "Which do you use? [Phone]", ["Phone"]),
      column("V3", "Which do you use? [Laptop]", ["Laptop"]),
      column("V4", "Which do you use? [Other (please specify)]", ["Tablet", "Watch", "TV"]),
      column("V5", "ما الذي تستخدمه؟", ["هاتف", "هاتف حاسوب"]),
      column("V6", "ما الذي تستخدمه؟/هاتف", ["0", "1"]),
      column("V7", "ما الذي تستخدمه؟/حاسوب", ["0", "1"]),
      // Everybody left this one.
      column("V8", "ما الذي تستخدمه؟/ساعة", ["0"]),
      column("V9", "A/True", ["True", "False"]),
      column("V10", "A/B", ["TRUE", "FALSE"]),
    ];
    expect(tickQuestions(columns)).toEqual([
      { question: "Which do you use?", keys: ["V2", "V3"], accepted: [] },
      { question: "ما الذي تستخدمه؟", keys: ["V6", "V7", "V8"], accepted: ["1"] },
      { question: "A", keys: ["V9", "V10"], accepted: ["True", "TRUE"] },
    ]);
    expect([...emptyMeansNo(columns)]).toEqual(["V2", "V3"]);
  });

  it("leaves other columns alone", () => {
    const columns = [
      // The items of a grid have an answer each.
      column("V1", "Rate these [Quiet]", ["Agree", "Disagree"]),
      column("V2", "Rate these [Clean]", ["Agree", "Disagree"]),
      // One column is no list of choices.
      column("V3", "Income/month", ["1"]),
      column("V4", "Which do you use? [Phone]", ["Phone"]),
      column("C5", "Which do you use? [Laptop]", ["1"], { origin: { type: "coded" } as never }),
      // Too many answers to list them.
      column("V6", "Which do you use? [Watch]", [], { distinct: 40 }),
    ];
    expect(tickQuestions(columns)).toEqual([]);
    expect(emptyMeansNo(columns).size).toBe(0);
  });
});
