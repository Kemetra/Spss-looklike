import { describe, expect, it } from "vitest";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { mapChangeText } from "../i18n/mapChange";
import { DEFAULT_LOOK } from "../look";
import type { AiChangeReply } from "../types/ai";
import type { DataAnalysisResult, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type Choices } from "./analysisChoices";
import { NEW_CHAPTER, newLink, readChapter, type Chapter, type ChapterChange } from "./chapter";
import { buildChapter } from "./chapterReport";
import { againFor, answersMeant, beforeLast, changesOfReply, effectOf, followAnswers, isWhole, preparationAfter, scalesOf, type ChangeOf, type MapChange, studyForAi } from "./mapChange";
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
const reply = (patch: Partial<AiChangeReply>): AiChangeReply => ({ type: "change", leaveOut: [], bringBack: [], join: [], scales: [], steps: [], cannot: [], dropped: 0, note: "", ...patch });
const read = (patch: Partial<AiChangeReply>, preparation = base) => changesOfReply(reply(patch), data, preparation, [], () => "جملة", "ar");
const names = ["الخبرة", "الفرقة", "فقرة 1", "فقرة 2", "فقرة 3", "فقرة 4"];

/** A result of the open file that asked about these columns. */
const made = (id: string, choices: Partial<Choices>, request: string[]): AnalysisItem =>
  ({
    id, kind: "analysis", createdAt: "2026-01-01T00:00:00Z", title: null, aiDraft: null, result: results.correlation,
    made: { request: { analysis: "correlation", variables: request }, work: { source: { type: "file", path: "/f" }, sha256: "x", sheet: null, columns: names, choices: { ...NO_CHOICES, kind: "correlation", ...choices } } },
  }) as unknown as AnalysisItem;
const saved = [made("a", {}, ["S1", "V1"]), made("b", {}, ["S2", "V1"]), made("c", {}, ["S3", "V1"]), made("alone", {}, ["S1", "V1"])];
const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: ["a", "b", "c"].map((id) => ({ id: `h${id}`, text: `توجد علاقة ${id}`, kind: "research", results: [newLink(id)], comment: "" })) };

describe("a hypothesis that the page writes for a test", () => {
  it("names every part of the test, in both languages", () => {
    for (const locale of ["ar", "en"] as const) {
      const { sentence } = mapChangeText[locale];
      for (const kind of ["manova", "mixed_design", "nested"] as const) for (const part of ["GROUP", "ONE", "TWO"]) expect(sentence(kind, "OUT", "GROUP", ["ONE", "TWO"]), kind).toContain(part);
      expect(sentence("nested", "OUT", "GROUP", ["ONE"])).toContain("OUT");
    }
  });
});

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
    const next = preparationAfter(base, [{ ...(changes[0] as ChangeOf<"scale">), turn: { V5: true } }], data);
    expect(next.axes[0]).toMatchObject({ items: ["V4", "V5"], reversed: ["V5"] });
    expect(base.axes[0].items).toEqual(["V3", "V4"]);
  });

  it("brings back only those who were left out", () => {
    const out: Preparation = { ...base, excluded: [{ type: "answer", column: "V2", text: "الأولى" }, { type: "rows", rows: [4] }] };
    const { changes, dropped } = read({ bringBack: ["V2", "V1"] }, out);
    expect(dropped).toBe(1);
    expect(preparationAfter(out, changes, data).excluded).toEqual([{ type: "rows", rows: [4] }]);
  });

  it("puts answers together under the name that was asked for, or one made of their own", () => {
    const join = (answers: string[], name = "", column = "V2") => ({ column, answers, name });
    const of = (...all: ReturnType<typeof join>[]) => read({ join: all });
    expect(of(join(["الاولي", "الثانية"], "المبتدئون")).changes).toMatchObject([{ type: "join", column: "V2", texts: ["الأولى", "الثانية"], to: "المبتدئون", unknown: [] }]);
    // A name that is one of the answers is written as the column has it.
    expect(of(join(["الأولى", "الثانية"], "الثانيه"), join(["الثالثة", "الرابعة"])).changes).toMatchObject([{ to: "الثانية" }, { texts: ["الثالثة"], unknown: ["الرابعة"], to: "الثالثة" }]);
    expect(of(join(["الأولى", "الثانية"])).changes).toMatchObject([{ to: "الأولى والثانية" }]);
    // An answer to an item stands at a distance from the others, and no answer is in two groups.
    expect(of(join(["1", "2"], "قليل", "V3"), join(["الأولى", "الثانية"], "أ"), join(["الثانية", "الثالثة"], "ب"))).toMatchObject({ changes: [{ to: "أ" }], dropped: 2 });
  });

  it("means every way of writing an answer by its word", () => {
    const sex = column("V7", "النوع", { kind: "text", categorical: true, answers: answers("Female", "Male", "male", "MALE") });
    const own = { ...data, columns: [...data.columns, sex] };
    const [change] = changesOfReply(reply({ join: [{ column: "V7", answers: ["male"], name: "Male" }] }), own, base, [], () => "", "ar").changes;
    expect(change).toMatchObject({ texts: ["Male", "male", "MALE"], to: "Male", unknown: [] });
    const { mends } = preparationAfter(base, [change], own);
    expect(mends).toEqual([{ type: "same", column: "V7", texts: ["Male", "male", "MALE"], to: "Male" }]);
  });

  it("is not whole without two answers and a name that nobody else gave", () => {
    const join: ChangeOf<"join"> = { id: "1", type: "join", column: "V2", texts: ["الأولى", "الثانية"], to: "المبتدئون", unknown: [] };
    const whole = (over: Partial<ChangeOf<"join">>) => isWhole({ ...join, ...over }, data, NO_ANSWERS);
    expect([whole({}), whole({ to: " " }), whole({ to: "الثالثة" }), whole({ texts: ["الأولى"] }), whole({ column: "" })]).toEqual([true, false, false, false, false]);
    expect(preparationAfter(base, [{ ...join, to: "الثالثة" }], data)).toBe(base);
    expect(preparationAfter(base, [join], data).mends).toEqual([{ type: "same", column: "V2", texts: ["الأولى", "الثانية"], to: "المبتدئون", grouped: true }]);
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

  it("reaches the results that use a column whose answers are put together, also by one of its groups", async () => {
    const join: MapChange = { id: "4", type: "join", column: "V2", texts: ["الأولى", "الثانية"], to: "المبتدئون", unknown: [] };
    const own = [...saved, made("d", {}, ["S1", "V2"]), made("e", {}, ["S1", "V2=1"]), made("f", {}, ["S1", "C2"])];
    const linked: Chapter = { ...chapter, before: ["d", "e", "f"].map(newLink) };
    expect(againFor(linked, own, data, base, [join], null).map((s) => s.id)).toEqual(["d", "e"]);
    const together = data.columns.map((c) => (c.key === "V2" ? { ...c, answers: [{ value: 1, text: "الثالثة", count: 10 }, { value: 2, text: "المبتدئون", count: 20 }] } : c));
    expect(await effectOf(linked, own, data, base, [join], null, async () => ({ ...data, columns: together }))).toMatchObject({ joined: { 4: 20 }, people: { before: 100, after: 100 } });
  });

  it("keeps a new analysis about the same answer when others are put together", () => {
    const join: MapChange = { id: "4", type: "join", column: "V2", texts: ["الأولى", "الثانية"], to: "المبتدئون", unknown: [] };
    const test: MapChange = { id: "5", type: "test", hypothesis: null, text: "", choices: { ...NO_CHOICES, kind: "logistic", outcome: "V2", event: "3" }, reason: "" };
    const together = { ...data, columns: data.columns.map((c) => (c.key === "V2" ? { ...c, answers: answers("الثالثة", "المبتدئون") } : c)) };
    const now = { data: together, preparation: preparationAfter(base, [join], data) };
    expect(followAnswers([join, test], { data, preparation: base }, now)).toMatchObject([join, { choices: { event: "1" } }]);
    expect(followAnswers([join, test], now, now)).toBeNull();
    expect(followAnswers([join], { data, preparation: base }, now)).toBeNull();
  });

  it("checks an axis with its new items in the place of the old check, and leaves the check of another axis", async () => {
    const check = (id: string, chosen: string[]) => made(id, { kind: "reliability", chosen }, chosen);
    const own = [...saved, check("r1", ["V3", "V4"]), check("r2", ["V5", "V6"])];
    const linked: Chapter = { ...chapter, before: ["r1", "r2"].map(newLink) };
    const wider: MapChange = { ...scale, turn: { V5: false } };
    const look = async () => ({ ...data, columns: data.columns.map((c) => (c.key === "S1" ? score("S1", "الرضا", ["V3", "V4", "V5"]) : c)) });
    const effect = await effectOf(linked, own, data, base, [wider], null, look);
    expect(effect.renewed).toMatchObject([{ type: "test", instead: "r1", choices: { kind: "reliability", chosen: ["V3", "V4", "V5"] } }]);
    expect(effect.again.map((s) => s.id)).toEqual(["a", "c"]);
    expect((await effectOf(linked, own, data, base, [out], null, async () => data)).again.map((s) => s.id)).toEqual(["a", "b", "c", "r1", "r2"]);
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

  it("leaves the results of the made-up answers in another order as they are", () => {
    const reading = { header: null, decimalComma: false, answerOrder: 1 };
    const sample = saved.map((s): OutputItem =>
      s.kind === "analysis" && s.made ? { ...s, made: { ...s.made, work: { ...s.made.work, source: { type: "sample", locale: "ar" }, reading: s.id === "a" ? reading : undefined } } } : s,
    );
    const reached = [data, { ...data, reading }].map((d) => againFor(chapter, sample, d, base, [out], null).map((s) => s.id));
    expect(reached).toEqual([["b", "c"], ["a"]]);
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
    joined: [{ column: "الفرقة", texts: ["الأولى", "الثانية"], to: "المبتدئون" }], added: ["hc"], replaced: [], described: [], again: ["a"], before: base, after: base,
  };
  const later: Chapter = { ...chapter, changes: [change] };
  const text = (c: Chapter, locale: "ar" | "en") => JSON.stringify(buildChapter(c, [], DEFAULT_LOOK, locale));

  it("keeps a change in the file, and opens a file from before there were any", () => {
    expect(readChapter(JSON.parse(JSON.stringify(later)))?.changes).toEqual([change]);
    // A change from before answers could be put together.
    expect(readChapter({ ...later, changes: [{ ...change, joined: undefined }] })?.changes).toEqual([{ ...change, joined: [] }]);
    expect(readChapter(JSON.parse(JSON.stringify(chapter)))).not.toHaveProperty("changes");
    expect(readChapter({ ...later, changes: [{ id: 1 }, change] })?.changes).toHaveLength(1);
  });

  it("says who was left out after the results were seen, and why, and which hypothesis came later", () => {
    const ar = text(later, "ar");
    expect(ar).toContain("بعد الاطلاع على النتائج الأولى، استُبعد من التحليلات من ينطبق عليه ما يلي، والعدد بين القوسين: «الخبرة» أقل من 1 (20). وتغير عدد الأشخاص من 100 إلى 80.");
    expect(ar).toContain("وسبب ذلك: لا يمثلون الدراسة");
    expect(ar).toContain("حُذفت من محور «الرضا» هذه الفقرات: «فقرة 1».");
    expect(ar).toContain("جُمعت في «الفرقة» هذه الإجابات وتُحسب إجابة واحدة باسم «المبتدئون»: «الأولى»، «الثانية».");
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

it("names an analysis that no plan can name by its own result, without columns that another one left or the group that it is about", () => {
  const model = { ...made("b", { kind: "pls", outcome: "V1", group: "V2", chosen: ["S1"] }, []), result: { ...results.pls, only: { column: "Illness", text: "Diabetes", groups: 2 } } } as AnalysisItem;
  const { hypotheses } = studyForAi(chapter, [made("a", { outcome: "V1", group: "V2", chosen: ["S1", "S2"] }, []), model], data, base, dataAnalysisText.en.kinds, "en");
  expect(hypotheses.map((h) => h.analyses)).toEqual([["Relationship between columns: الرضا, الدعم"], ["Model of axes (PLS-SEM): Ease, Interaction, Satisfaction"], []]);
});
