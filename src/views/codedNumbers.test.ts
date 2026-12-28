import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { mayBeCodes } from "./codedNumbers";

/** 200 people with the numbers 1 to 27. */
const numbers = (name: string, patch: Partial<DataColumn> = {}): DataColumn => ({
  key: "V2", name, description: null, kind: "numeric", valid: 200, missing: 0, distinct: 27, strayText: [], categorical: false, labelled: false, suspectCodes: [],
  low: 1, high: 27, usual: [3, 14, 25], answers: [], origin: null, ...patch,
});
const score = numbers("Score", { key: "V1", distinct: 90, usual: [3.5, 14.2, 25.1] });
const form = (column: DataColumn, roles: Choices["roles"] = {}) => {
  const data: DatasetSummary = { token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: "UTF-8", rows: 200, preview: [], columns: [score, column] };
  return readChoices(data, { ...NO_CHOICES, kind: "regression", outcome: "V1", chosen: ["V2"], roles });
};

describe("numbers that may be codes for groups", () => {
  it("asks what the numbers mean when the name says that they are codes, although they are many", () => {
    for (const name of ["Governorate", "Branch code", "المحافظة", "رقم الفرع", "كود المدرسة", "city_id"]) expect(mayBeCodes(numbers(name)), name).toBe(true);
    // In an SPSS file the short name says little and the label beside it says it.
    expect(mayBeCodes(numbers("v12", { description: "المحافظة" }))).toBe(true);
    const asked = form(numbers("Governorate"));
    expect(asked.askRole.map((c) => c.name)).toEqual(["Governorate"]);
    expect(asked.request).toBeNull();
    expect(form(numbers("Governorate"), { V2: "code" }).request?.categories).toEqual(["V2"]);
    expect(form(numbers("Governorate"), { V2: "amount" }).request?.categories).toEqual([]);
  });

  it("does not ask about amounts, whole questions and the number of a reply", () => {
    for (const name of ["Age", "العمر", "Years of work", "عدد الأبناء", "عدد سنوات العمل في هذه المدرسة"]) expect(mayBeCodes(numbers(name)), name).toBe(false);
    expect(form(numbers("Age")).request?.categories).toEqual([]);
    expect(mayBeCodes(numbers("Code", { distinct: 200 }))).toBe(false);
    expect(mayBeCodes(numbers("Code", { aboutReply: true }))).toBe(false);
    expect(mayBeCodes(numbers("Region", { usual: [3.5, 14, 25] }))).toBe(false);
    // Few different numbers are always worth the question, whatever the name.
    expect(mayBeCodes(numbers("Age", { distinct: 4, categorical: true }))).toBe(true);
  });
});
