import { describe, expect, it } from "vitest";
import type { Following } from "../types/responses";
import { clockText, explainResponsesError, responsesText } from "../i18n/responses";
import { NO_COVERAGE } from "./coverage";
import { daysLeft, formName, lastDays, localDay, paceOf, personOf, personValue, readFollowings, readTarget, withLog } from "./responses";

const day = (text: string, count: number) => ({ text, count });

describe("the pace of the responses", () => {
  it("counts the last week, with the days on which nobody answered", () => {
    const days = [day("2026-12-01", 50), day("2026-12-14", 6), day("2026-12-20", 8)];
    expect(paceOf(days, "2026-12-20")).toBe(2);
    expect(paceOf(days, "2026-12-23")).toBeCloseTo(8 / 7);
    expect(paceOf([day("2026-12-18", 9), day("2026-12-20", 3)], "2026-12-20")).toBe(4);
  });
  it("says nothing after a day or two, or without times", () => {
    expect(paceOf([day("2026-12-19", 30), day("2026-12-20", 30)], "2026-12-20")).toBeNull();
    expect(paceOf([], "2026-12-20")).toBeNull();
  });
  it("carries the pace on to the number that is needed", () => {
    expect(daysLeft(143, 220, 6)).toBe(13);
    expect([daysLeft(220, 220, 6), daysLeft(1, 220, 0), daysLeft(1, 220, null), daysLeft(1, 220, 0.1)]).toEqual([null, null, null, null]);
  });
  it("shows a day without responses, over a change of month", () => {
    expect(lastDays([day("2026-11-29", 1), day("2026-12-02", 4)], 14)).toEqual([day("2026-11-29", 1), day("2026-11-30", 0), day("2026-12-01", 0), day("2026-12-02", 4)]);
    expect(lastDays([day("2026-01-01", 1), day("2026-12-02", 4)], 3).map((d) => d.text)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });
  it("goes by the person's own day", () => {
    expect(localDay(new Date(2026, 11, 25, 0, 30))).toBe("2026-12-25");
  });
});

describe("what is kept about a questionnaire", () => {
  const following: Following = { id: "a", name: "x", path: "C:\\d\\x.xlsx", sha256: "s", target: "٢٢٠", person: { type: "column", name: "كود" }, keep: "last", group: "النوع", groupTarget: "", log: [{ at: "2026-12-25T10:00:00Z", fileName: "x.csv", before: 0, after: 9 }] };
  it("comes back as it was, and leaves out what cannot be read", () => {
    expect(readFollowings(JSON.parse(JSON.stringify({ v: 1, all: [following, { id: 3 }, null] })))).toEqual([following]);
    expect(readFollowings({ all: [{ id: "b", path: "/y/z.xlsx", log: "?" }] })[0]).toMatchObject({ name: "z", person: { type: "auto" }, keep: "first", log: [] });
    expect(readFollowings(null)).toEqual([]);
    // What is known about the people who were asked comes back too, and is not invented for older work.
    const coverage = { ...NO_COVERAGE, pair: "كود", people: { eligible: "9", asked: "٧", groups: [{ column: "الفرع", name: "غرب", eligible: "", asked: "3" }] } };
    expect(readFollowings({ all: [{ ...following, coverage }] })).toEqual([{ ...following, coverage }]);
    expect("coverage" in readFollowings({ all: [following] })[0]).toBe(false);
  });
  it("does not grow for ever", () => {
    let f = following;
    for (let i = 0; i < 250; i++) f = withLog(f, { ...following.log[0], after: i });
    expect([f.log.length, f.log.at(-1)?.after]).toEqual([200, 249]);
  });
  it("reads names, numbers and choices", () => {
    expect([formName("C:\\d\\رضا العملاء.csv.zip"), formName("/a/b.c (Responses).xlsx")]).toEqual(["رضا العملاء", "b.c (Responses)"]);
    expect(["٢٢٠", "0", "-4", "1.5", "x", ""].map(readTarget)).toEqual([220, null, null, null, null, null]);
    for (const value of ["c:كود", "answers", "nobody"]) expect(personValue(personOf(value), null)).toBe(value);
    expect([personValue({ type: "auto" }, "mail"), personValue({ type: "auto" }, null)]).toEqual(["c:mail", "nobody"]);
  });
});

it("explains every problem in both languages", () => {
  expect(Object.keys(responsesText.ar.errors)).toEqual(Object.keys(responsesText.en.errors));
  expect(explainResponsesError(new Error("data_error|responses_no_column|كود"), "ar")).toMatch(/كود$/);
  expect(explainResponsesError("data_error|file_not_found|/x", "en")).toBe("The file was not found.");
  expect(clockText(-540, "en")).toBe("9:00 hours");
});
