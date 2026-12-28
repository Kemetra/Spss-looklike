import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { Axis, DataAnalysisResult, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Made, type SavedSession } from "./analysisChoices";
import { NEW_CHAPTER, type Chapter, type ChapterChange, type Hypothesis } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON } from "./thesisVoice";

/** A real result of the sample questionnaire, which holds invented answers. */
const result = (sample as unknown as Record<string, DataAnalysisResult>).correlation;
const COLUMNS = ["age", "q1", "q2", "q3"];
const axis = (patch: Partial<Axis> = {}): Axis => ({ key: "S1", name: "Trust", items: ["V2", "V3"], reversed: [], min: 1, max: 5, minAnswered: 1, ...patch }) as Axis;
const made = (preparation: Partial<Preparation> = {}, patch: Partial<SavedSession> = {}): Made => ({
  work: { version: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", columns: COLUMNS, choices: NO_CHOICES, preparation: { ...NO_PREPARATION, axes: [axis()], ...preparation }, showResult: true, autoUpdate: true, ...patch } as SavedSession,
  request: { analysis: "correlation", outcome: null, group: null, variables: ["V1", "S1"], categories: [], missingCodes: [], theories: [], model: null, structure: null, map: null } as unknown as Made["request"],
  followUp: null,
});
const at = (hour: number, rowsTotal = 60): DataAnalysisResult => ({ ...result, ranAt: `2026-12-26T0${hour}:00:00Z`, rowsTotal });
/** A result that was calculated first from `before`, and again from `now`. */
const item = (id: string, before: Made, now: Made, rows = 60): AnalysisItem =>
  ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: now, result: at(5, rows), earlier: [{ replacedAt: "x", made: before, result: at(1) }] }) as unknown as AnalysisItem;
const hypothesis = (id: string): Hypothesis => ({ id, text: "The more the trust, the more the satisfaction", kind: "research", results: [{ itemId: id, findings: null, expected: null, skip: [] }], comment: "" });
const said = (items: AnalysisItem[], patch: Partial<Chapter> = {}, locale: "ar" | "en" = "en") =>
  buildChapter({ ...NEW_CHAPTER, hypotheses: items.map((i) => hypothesis(i.id)), ...patch }, items, DEFAULT_LOOK, locale)
    .blocks!.flatMap((b) => (b.type === "text" ? [b.text.replace(/\u00a0/g, " ")] : []))
    .filter((text) => /numbers of these parts were calculated again|أُعيد حساب أرقام هذه الأجزاء/.test(text));

const reversed = made({ axes: [axis({ reversed: ["V3"] })] });

describe("data that were changed by hand after the first results", () => {
  it("are told once in the chapter, with the parts and what changed", () => {
    const now = made({ axes: [axis({ reversed: ["V3"] })], excluded: [{ type: "rows", rows: [4] }] });
    const [only, ...more] = said([item("a", made(), now), item("b", made(), now)]);
    expect(more).toEqual([]);
    expect(only).toContain("how these axes are calculated: “Trust”; who is left out.");
    expect(only).toContain("Hypothesis 1, Hypothesis 2.");
    const [ar] = said([item("a", made(), now)], {}, "ar");
    expect(ar.replace(/[\u200e\u200f\u2066-\u2069]/g, "")).toContain("طريقة حساب هذه المحاور: «Trust»؛ من استُبعدوا");
    expect(ar).not.toMatch(TO_THE_PERSON);
  });

  it("name an axis as the model calls it", () => {
    const model = (items: string[], m: Made): Made => ({ ...m, request: { ...m.request, analysis: "sem", variables: [], structure: { constructs: [{ name: "Belief", items, formative: false }], paths: [] } } as unknown as Made["request"] });
    expect(said([item("a", model(["V2", "V3"], made()), model(["V2", "R3"], reversed))])[0]).toContain("how these axes are calculated: “Belief”.");
    // An older version of the app calculated it again with the questions that it had.
    expect(said([item("a", model(["V2", "V3"], made()), model(["V2", "V3"], reversed))])).toEqual([]);
    const ranged = (range: number[], m: Made): Made => ({ ...m, request: { ...m.request, analysis: "pls", variables: [], structure: { constructs: [{ name: "Belief", items: ["V2", "V3"], formative: false, range }], paths: [] } } as unknown as Made["request"] });
    const wider = made({ axes: [axis({ max: 7 })] });
    expect(said([item("a", ranged([1, 5], made()), ranged([1, 5], wider))])).toEqual([]);
    expect(said([item("a", ranged([1, 5], made()), ranged([1, 7], wider))])[0]).toContain("“Belief”");
  });

  it("are told when the file itself is another one", () => {
    expect(said([item("a", made(), made({}, { sha256: "two" }), 72)])[0]).toContain("the data file itself (rows before: 60, now: 72)");
  });

  it("do not call an axis changed because a column has another name in the newer file", () => {
    const named = made({}, { sha256: "two", columns: ["age", "about q1", "q2", "q3"] });
    const renamed = item("a", made(), named, 72);
    renamed.earlier![0].names = { q1: "about q1" };
    expect(said([renamed])[0]).toMatch(/the data file itself \(rows before: 60, now: 72\)\.$/);
  });

  it("are not told when nothing differs from the first numbers", () => {
    expect(said([item("a", made(), made())])).toEqual([]);
    const back = item("a", reversed, made());
    back.earlier = [{ ...back.earlier![0], result: at(2) }, { ...back.earlier![0], made: made(), result: at(1) }];
    expect(said([back])).toEqual([]);
    expect(said([{ ...item("a", made(), reversed), earlier: [] }])).toEqual([]);
  });

  it("are not told twice when the chapter tells the change already", () => {
    const change = (patch: Partial<ChapterChange>): ChapterChange => ({
      id: "c", at: "x", data: null, request: "", why: "", seen: true, people: { before: 60, after: 60 }, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: ["a"], before: NO_PREPARATION, after: NO_PREPARATION, ...patch,
    });
    const scales = [{ name: "Trust", added: [], removed: ["q2"] }];
    expect(said([item("a", made(), reversed)], { changes: [change({ scales })] })).toEqual([]);
    expect(said([item("a", made(), reversed)], { changes: [change({ scales, again: ["other"] })] })).toHaveLength(1);
  });
});
