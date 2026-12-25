import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DatasetSummary, ResultTable, ThemeSet } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, keepKnown, moveChoices, movePreparation, readChoices, type SavedSession } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { codeKeys, emptySet, fold, frequentWords, matches, placeSet, toggled, withCode, withName, withReading, withoutCode } from "./openAnswers";
import { inThesisVoice } from "./thesisVoice";

const answer = (text: string, count = 1) => ({ id: text, text, count, row: 1 });

describe("searching written answers", () => {
  it("finds a word in its other spellings", () => {
    expect(matches("الأسعار غالية جدًّا", "اسعار غاليه")).toBe(true);
    expect(matches("جمييييل", "جميل")).toBe(true);
    expect(matches("Très CHER", "tres cher")).toBe(true);
    expect(matches("السعر", "الجودة")).toBe(false);
    expect(matches("anything", "")).toBe(true);
    expect(fold("٢٠٢٦؟")).toBe("2026");
  });

  it("counts people and not words, and joins a word with and without its article", () => {
    const words = frequentWords([answer("السعر السعر مرتفع", 2), answer("سعر جيد"), answer("والسعر على كل حال"), answer("the price")]);
    expect(words).toEqual([{ search: "سعر", word: "السعر", people: 4 }, { search: "مرتفع", word: "مرتفع", people: 2 }]);
    // What the button searches for finds every answer that it counted.
    expect(["السعر السعر مرتفع", "سعر جيد", "والسعر على كل حال"].every((t) => matches(t, words[0].search))).toBe(true);
  });
});

describe("the codes", () => {
  const set = withCode(withCode(emptySet("V2"), " price ")!, "quality")!;

  it("have a name of their own", () => {
    expect(set.codes).toEqual([{ id: 1, name: "price" }, { id: 2, name: "quality" }]);
    expect([withCode(set, "price"), withCode(set, "  "), withName(set, 2, "price")]).toEqual([null, null, null]);
    expect(withName(set, 2, "Quality")?.codes[1].name).toBe("Quality");
    expect(codeKeys(set, "second")).toEqual(["U2x1", "U2x2"]);
  });

  it("“none of them” is said, never assumed", () => {
    const read = toggled(toggled(set, "answers", "a", 2), "answers", "a", 1);
    expect(read.answers).toEqual({ a: [1, 2] });
    expect(toggled(toggled(read, "answers", "a", 1), "answers", "a", 2).answers).toEqual({});
    expect(withReading(read, "answers", "b", []).answers.b).toEqual([]);
    // An answer that had only the deleted code must be read again.
    const less = withoutCode({ ...read, answers: { a: [1, 2], b: [], c: [2] }, second: { a: [2] } }, 2);
    expect([less.answers, less.second]).toEqual([{ a: [1], b: [] }, {}]);
  });

  it("a set without codes and answers is not kept", () => {
    expect(placeSet([set], emptySet("V2"))).toEqual([]);
    expect(placeSet([], set)).toEqual([set]);
    const other = { ...set, column: "V5" };
    expect(placeSet([set, other], { ...set, codes: [] , answers: { a: [] } })[1]).toBe(other);
  });
});

const column = (key: string, name: string, more = {}) => ({ key, name, description: null, kind: "text", valid: 9, missing: 0, distinct: 2, strayText: [], categorical: false, labelled: false, suspectCodes: [], answers: [], origin: null, ...more });
const file = (columns: ReturnType<typeof column>[]) => ({ token: "t", sha256: "s", fileName: "f.csv", sheet: null, sheets: [], encoding: null, rows: 9, preview: [], columns }) as unknown as DatasetSummary;
const theme = (key: string, second: boolean) => column(key, key, { categorical: true, origin: { type: "theme", from: "V2", second, read: 9, unread: 0 } });

describe("comparing two readers", () => {
  const data = file([column("V1", "id"), column("V2", "why"), theme("T2x1", false), theme("T2x2", false), theme("U2x1", true), theme("U2x2", true)]);
  const choices = { ...NO_CHOICES, kind: "readers" as const, chosen: ["T2x1", "T2x2"] };

  it("puts the second reader's column beside each code by itself", () => {
    expect(readChoices(data, choices).request).toMatchObject({ analysis: "readers", variables: ["T2x1", "T2x2"], further: { others: ["U2x1", "U2x2"] } });
    // One column cannot stand for two.
    expect(readChoices(data, { ...choices, partners: { T2x2: "U2x1" } }).request).toBeNull();
  });

  it("follows the question to another place in a changed file", () => {
    const codes: ThemeSet = { column: "V2", codes: [{ id: 1, name: "price" }], answers: { a: [1] }, second: {} };
    const saved = { columns: ["id", "why"], choices: { ...choices, partners: { T2x1: "U2x2" } }, preparation: { ...NO_PREPARATION, themes: [codes] } } as unknown as SavedSession;
    const now = file([column("V1", "why"), column("V2", "id")]);
    expect(movePreparation(saved, now).themes).toEqual([{ ...codes, column: "V1" }]);
    expect(moveChoices(saved, now)).toMatchObject({ chosen: ["T1x1", "T1x2"], partners: { T1x1: "U1x2" } });
    expect(keepKnown({ ...choices, chosen: ["T2x1", "T2x9"] }, data).chosen).toEqual(["T2x1"]);
  });
});

const word = (key: string) => ({ key, names: [] as string[] });
const table = (id: string, columns: string[], rows: [string, string[], (number | null)[]][]): ResultTable => ({
  id, subject: null, columns: columns.map(word), rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
const result = (analysis: string, tables: ResultTable[]) => ({
  analysis, method: "pearson", outcome: null, group: null, tables, notes: [], completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] },
  rowsUsed: 40, rowsTotal: 40, fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-25T00:00:00Z",
}) as unknown as DataAnalysisResult;

describe("the sentences", () => {
  const two = result("readers", [table("readers", ["n", "agreed", "kappa", "ci_low", "ci_high"], [["T2x1", ["price"], [40, 90, 0.75, 0.5, 1]], ["T2x2", ["quality"], [40, 60, 0.1, -0.2, 0.4]]])]);

  it("call the agreement by its usual name, and the finding by its interval", () => {
    const text = buildReport(two, "en").paragraphs;
    expect(text[0]).toContain("“price”: the two agree on 90.0% of 40 cases (kappa 0.750");
    expect(text[0]).toContain("substantial agreement");
    expect(text[2]).toMatch(/^Discuss the cases where the two differ, above all for: “quality”\./);
    expect(findingsOf(two, "en").map((f) => [f.names[0], f.clear, f.sign])).toEqual([["price", true, 1], ["quality", false, 1]]);
  });

  it("advice for the two readers stays out of a thesis", () => {
    for (const locale of ["ar", "en"] as const) expect(inThesisVoice(buildReport(two, locale).paragraphs[2], locale)).toBe("");
  });
});
