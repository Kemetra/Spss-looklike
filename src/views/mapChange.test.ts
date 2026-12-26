import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { AiChangeReply } from "../types/ai";
import type { DataAnalysisResult, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Choices } from "./analysisChoices";
import { NEW_CHAPTER, newLink, readChapter, type Chapter, type ChapterChange } from "./chapter";
import { buildChapter } from "./chapterReport";
import { againFor, answersMeant, beforeLast, changesOfReply, effectOf, isWhole, preparationAfter, scalesOf, type ChangeOf, type MapChange } from "./mapChange";
import type { AnalysisItem, OutputItem } from "./outputs";
import { NO_ANSWERS } from "./thesisMap";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null, answers: [], origin: null, ...over,
});
const answers = (...texts: string[]) => texts.map((text, i) => ({ value: i + 1, text, count: 10 }));
const items = ["V3", "V4", "V5", "V6"].map((k, i) => column(k, `فقرة ${i + 1}`, { answers: answers("1", "2", "3", "4", "5") }));
const score = (key: string, name: string, from: string[], total = false) => column(key, name, { distinct: 40, origin: { type: "score", items: from, min: 1, max: 5, minAnswered: 0.8, total, partial: 0, unscored: 0 } });
const data: DatasetSummary = {
  token: "t", fileName: "ردود.xlsx", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    column("V1", "الخبرة", { distinct: 30, high: 30 }),
    column("V2", "الفرقة", { kind: "text", categorical: true, answers: answers("الأولى", "الثانية", "الثالثة") }),
    ...items,
    column("C2", "الفرقة (بالأرقام)", { origin: { type: "coded", from: "V2", answers: [] } }),
    score("S1", "الرضا", ["V3", "V4"]), score("S2", "الدعم", ["V5", "V6"]), score("S3", "الكل", ["S1", "S2"], true),
  ],
};
const axis = (key: string, name: string, from: string[]) => ({ key, name, items: from, reversed: [], min: 1, max: 5, minAnswered: 0.8 });
const base: Preparation = { ...NO_PREPARATION, axes: [axis("S1", "الرضا", ["V3", "V4"]), axis("S2", "الدعم", ["V5", "V6"]), axis("S3", "الكل", ["S1", "S2"])] };
const reply = (patch: Partial<AiChangeReply>): AiChangeReply => ({ type: "change", leaveOut: [], bringBack: [], scales: [], steps: [], cannot: [], dropped: 0, note: "", ...patch });
const read = (patch: Partial<AiChangeReply>, preparation = base) => changesOfReply(reply(patch), data, preparation, [], () => "جملة");
const names = ["الخبرة", "الفرقة", "فقرة 1", "فقرة 2", "فقرة 3", "فقرة 4"];

/** A result of the open file that asked about these columns. */
const made = (id: string, choices: Partial<Choices>, request: string[]): AnalysisItem =>
  ({
    id, kind: "analysis", createdAt: "2026-01-01T00:00:00Z", title: null, aiDraft: null, result: results.correlation,
    made: { request: { analysis: "correlation", variables: request }, work: { source: { type: "file", path: "/f" }, sha256: "x", sheet: null, columns: names, choices: { ...NO_CHOICES, kind: "correlation", ...choices } } },
  }) as unknown as AnalysisItem;
const saved = [made("a", {}, ["S1", "V1"]), made("b", {}, ["S2", "V1"]), made("c", {}, ["S3", "V1"]), made("alone", {}, ["S1", "V1"])];
const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: ["a", "b", "c"].map((id) => ({ id: `h${id}`, text: `توجد علاقة ${id}`, kind: "research", results: [newLink(id)], comment: "" })) };

describe("a request that was read", () => {
  it("finds the answers that are meant, and leaves two that could be to the person", () => {
    const [, year] = data.columns;
    expect(answersMeant(year, ["الاولي", "الرابعة"])).toEqual({ answers: ["الأولى"], unknown: ["الرابعة"] });
    expect(answersMeant(column("V9", "x", { answers: answers("غير موافق", "غير موافق بشدة") }), ["موافق"])).toEqual({ answers: [], unknown: ["موافق"] });
  });

  it("leaves people out by the column of the file, also when a prepared one was named", () => {
    const { changes, dropped } = read({ leaveOut: [{ column: "C2", answers: ["الأولى"], below: 3, above: null, quote: "" }, { column: "S1", answers: [], below: 2, above: null, quote: "" }] });
    // An axis is no answer that somebody gave, and a year in words has no limit.
    expect(changes).toMatchObject([{ type: "leave_out", column: "V2", answers: ["الأولى"], below: null }]);
    expect(dropped).toBe(1);
  });

  it("changes the items of an axis, never of a total, and asks which way a new item runs", () => {
    expect(scalesOf(base).map((a) => a.key)).toEqual(["S1", "S2"]);
    const { changes, dropped } = read({ scales: [{ key: "S1", add: ["V5"], remove: ["V3"] }, { key: "S2", add: [], remove: ["V5"] }, { key: "S3", add: ["V3"], remove: [] }, { key: "S1", add: ["V1"], remove: [] }] });
    // The last one is a second change of an axis that has one.
    expect(changes).toMatchObject([{ key: "S1", turn: { V5: null }, remove: ["V3"] }]);
    expect(dropped).toBe(3);
    const whole = (over: Partial<ChangeOf<"scale">>) => isWhole({ ...(changes[0] as ChangeOf<"scale">), ...over }, data, NO_ANSWERS);
    expect([whole({}), whole({ turn: { V5: false } }), whole({ turn: {}, remove: [] })]).toEqual([false, true, false]);
    const next = preparationAfter(base, [{ ...(changes[0] as ChangeOf<"scale">), turn: { V5: true } }]);
    expect(next.axes[0]).toMatchObject({ items: ["V4", "V5"], reversed: ["V5"] });
    expect(base.axes[0].items).toEqual(["V3", "V4"]);
  });

  it("brings back only those who were left out", () => {
    const out: Preparation = { ...base, excluded: [{ type: "answer", column: "V2", text: "الأولى" }, { type: "rows", rows: [4] }] };
    const { changes, dropped } = read({ bringBack: ["V2", "V1"] }, out);
    expect(dropped).toBe(1);
    expect(preparationAfter(out, changes).excluded).toEqual([{ type: "rows", rows: [4] }]);
  });

  it("makes no analysis of columns that do not fit it", () => {
    const step = { hypothesis: 0, analysis: "compare_groups" as const, outcome: "S1", group: "V2", variables: [], reason: "" };
    const { changes, dropped } = read({ steps: [step, { ...step, outcome: "V2", group: "S1" }] });
    expect(changes).toMatchObject([{ type: "test", hypothesis: null, text: "جملة" }]);
    expect(dropped).toBe(1);
  });
});

describe("the effect of a change", () => {
  const out: MapChange = { id: "1", type: "leave_out", column: "V1", answers: [], below: 1, above: null, unknown: [] };
  const scale: MapChange = { id: "2", type: "scale", key: "S1", turn: {}, remove: [] };
  const again = (...changes: MapChange[]) => againFor(chapter, saved, data, base, changes, null).map((s) => s.id);

  it("reaches every result of the chapter when people go, and the axis with its totals when items change", () => {
    expect(again(out)).toEqual(["a", "b", "c"]);
    expect(again(scale)).toEqual(["a", "c"]);
  });

  it("does not make a result again that another analysis takes the place of", () => {
    expect(again(out, { id: "3", type: "test", hypothesis: "hb", text: "", choices: NO_CHOICES, reason: "" })).toEqual(["a", "c"]);
  });

  it("leaves the results of another copy of the same file as they are", () => {
    const of = (id: string, copy: string) => saved.filter((s) => s.id === id).map((s): OutputItem => (s.kind === "analysis" && s.made ? { ...s, made: { ...s.made, entry: { id: copy } } } : s));
    const copies = [...of("a", "first"), ...of("b", "second"), ...saved.filter((s) => s.id === "c")];
    expect(againFor(chapter, copies, data, base, [out], "first").map((s) => s.id)).toEqual(["a", "c"]);
    expect(againFor(chapter, copies, data, base, [out], "second").map((s) => s.id)).toEqual(["b", "c"]);
  });

  it("counts the people and the groups, and names what it does not reach", async () => {
    const other = { ...made("old", {}, ["V1"]), made: null } as OutputItem;
    const more: Chapter = { ...chapter, before: [newLink("old")] };
    const look = async (): Promise<DatasetSummary> => ({ ...data, rows: 80, excluded: { total: 20, rows: [], answers: [{ column: "الخبرة", text: "1", side: "below", count: 20 }] } });
    expect(await effectOf(more, [...saved, other], data, base, [out], null, look)).toMatchObject({ people: { before: 100, after: 80 }, out: { 1: 20 }, left: 1 });
    // Words alone leave the data as they are, so nobody looks.
    expect(await effectOf(more, saved, data, base, [], null, () => Promise.reject(new Error("looked")))).toMatchObject({ preparation: base, again: [], left: 0 });
  });
});

describe("the chapter after a change", () => {
  const change: ChapterChange = {
    id: "k", at: "2026-02-01T00:00:00Z", data: "file", request: "استبعد", why: "لا يمثلون الدراسة", seen: true, people: { before: 100, after: 80 },
    out: [{ column: "الخبرة", text: "1", side: "below", count: 20 }], back: [], scales: [{ name: "الرضا", added: [], removed: ["فقرة 1"] }],
    added: ["hc"], replaced: [], described: [], again: ["a"], before: base, after: base,
  };
  const later: Chapter = { ...chapter, changes: [change] };
  const text = (c: Chapter, locale: "ar" | "en") => JSON.stringify(buildChapter(c, [], DEFAULT_LOOK, locale));

  it("keeps a change in the file, and opens a file from before there were any", () => {
    expect(readChapter(JSON.parse(JSON.stringify(later)))?.changes).toEqual([change]);
    expect(readChapter(JSON.parse(JSON.stringify(chapter)))).not.toHaveProperty("changes");
    expect(readChapter({ ...later, changes: [{ id: 1 }, change] })?.changes).toHaveLength(1);
  });

  it("says who was left out after the results were seen, and why, and which hypothesis came later", () => {
    const ar = text(later, "ar");
    expect(ar).toContain("بعد الاطلاع على النتائج الأولى، استُبعد من التحليلات من ينطبق عليه ما يلي، والعدد بين القوسين: «الخبرة» أقل من 1 (20). وتغير عدد الأشخاص من 100 إلى 80.");
    expect(ar).toContain("وسبب ذلك: لا يمثلون الدراسة");
    expect(ar).toContain("حُذفت من محور «الرضا» هذه الفقرات: «فقرة 1».");
    expect(ar.match(/استكشافية/g)).toHaveLength(1);
    expect(text({ ...later, changes: [{ ...change, why: " " }] }, "en")).toContain("[Write the reason for this change here]");
    // Before any result there is nothing to be honest about.
    expect(text({ ...later, changes: [{ ...change, seen: false }] }, "ar")).not.toMatch(/بعد الاطلاع/);
  });

  it("can show each hypothesis as it was", () => {
    const old = results.welch;
    const now = [{ ...saved[0], earlier: [{ result: old, made: null, aiDraft: null, replacedAt: "2026-02-01T00:00:05Z", names: {} }] }, ...saved.slice(1)] as OutputItem[];
    const was = beforeLast(later, now)!;
    expect(was.chapter.hypotheses.map((h) => h.id)).toEqual(["ha", "hb"]);
    expect(was.items[0]).toMatchObject({ result: { analysis: old.analysis } });
    expect(beforeLast(chapter, now)).toBeNull();
  });
});
