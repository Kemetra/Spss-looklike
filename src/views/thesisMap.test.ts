import { describe, expect, it } from "vitest";
import type { AiReply, AiStep } from "../types/ai";
import type { ColumnOrigin, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { NO_ANSWERS, answered, directionOf, drawMap, formOf, isReady, preparationOf, questionsOf, readForm, sourceOfPlan, sourceOfReply, type MapSource } from "./thesisMap";

const AGREE = ["لا أوافق بشدة", "لا أوافق", "محايد", "أوافق", "أوافق بشدة"];
const words = { coded: "بالأرقام", reversed: "معكوسة" };

const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null,
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 20 })),
  origin: null, ...over,
});
const written = (key: string, name: string, texts: string[]) =>
  column(key, name, { kind: "text", categorical: true, distinct: texts.length, low: null, high: null, answers: texts.map((text, i) => ({ value: i + 1, text, count: 100 / texts.length })) });
const amount = (key: string, name: string, origin: ColumnOrigin | null = null) => column(key, name, { distinct: 60, answers: [], origin });

const data: DatasetSummary = {
  token: "t", fileName: "ردود.xlsx", sheet: "Sheet1", sheets: ["Sheet1"], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    written("V1", "النوع", ["ذكر", "أنثى"]),
    written("V2", "أحب عملي", AGREE),
    written("V3", "أفكر في ترك عملي", AGREE),
    written("V4", "مناخ 1", AGREE),
    written("V5", "مناخ 2", AGREE),
    written("V6", "مناخ 3", AGREE),
    amount("V7", "الدرجة الكلية"),
    written("V8", "المدينة", ["القاهرة", "طنطا", "أسوان"]),
  ],
};

/** The part of `prepare.rs` that the map rests on: new columns with fixed keys. */
const asked: Preparation[] = [];
const look = async (preparation: Preparation): Promise<DatasetSummary> => {
  asked.push(preparation);
  const columns = [...data.columns];
  for (const c of preparation.codings)
    for (const from of c.columns) {
      const old = columns.find((x) => x.key === from)!;
      columns.push(column(`C${from.slice(1)}`, `${old.name} (بالأرقام)`, { origin: { type: "coded", from, answers: c.answers } }));
    }
  for (const a of preparation.axes) {
    for (const item of a.items) if (!columns.some((c) => c.key === item)) throw new Error(`no column ${item}`);
    columns.push(amount(a.key, a.name, { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 0.8, total: false, partial: 0, unscored: 0 }));
  }
  return { ...data, columns };
};

const step = (hypothesis: number, analysis: AiStep["analysis"], over: Partial<AiStep>): AiStep => ({ hypothesis, analysis, outcome: null, group: null, variables: [], reason: "سبب", ...over });
const hypothesis = (text: string, lacks = "") => ({ text, kind: "research" as const, section: "الفرضيات", lacks });
const source: MapSource = {
  from: "ai", file: "خطة.docx", dropped: 0, lost: 0, note: "",
  hypotheses: [hypothesis("توجد علاقة موجبة بين المناخ والرضا"), hypothesis("توجد فروق في الرضا تبعًا للنوع"), hypothesis("يتأثر الرضا بالدخل", "عمود للدخل"), hypothesis("تؤثر الثقافة في الرضا")],
  axes: [
    { key: "A1", name: "الرضا", items: ["V2", "V3"], reversed: ["V3"] },
    { key: "A2", name: "المناخ", items: ["V4", "V5", "V6", "V8"], reversed: [] },
    { key: "A3", name: "الثقافة", items: ["V8", "V7"], reversed: [] },
  ],
  steps: [
    step(1, "correlation", { variables: ["A1", "A2"] }),
    step(1, "correlation", { variables: ["A2", "A1"] }),
    step(2, "compare_groups", { outcome: "A1", group: "V1" }),
    step(4, "correlation", { variables: ["A3", "A1"] }),
  ],
};

describe("drawing the map", () => {
  it("turns answers into numbers, makes the axes, and names the real columns", async () => {
    const map = await drawMap(data, NO_PREPARATION, source, words, look);
    expect(map.axes.map((a) => [a.key, a.name, a.items, a.turn])).toEqual([
      ["S1", "الرضا", ["C2", "C3"], { C3: null }],
      ["S2", "المناخ", ["C4", "C5", "C6"], {}],
    ]);
    expect(map.rows.map((r) => r.steps.map((s) => [s.choices.kind, s.choices.outcome, s.choices.group, s.choices.chosen]))).toEqual([
      [["correlation", "", "", ["S1", "S2"]]],
      [["compare_groups", "S1", "V1", []]],
      [],
      [],
    ]);
    // The income is not in the file, and neither are the items of the third axis.
    expect(map.rows.map((r) => r.lacks)).toEqual(["", "", "عمود للدخل", "الثقافة"]);
    expect(map.dropped).toBe(1);
  });

  it("waits for what only the person knows", async () => {
    const map = await drawMap(data, NO_PREPARATION, source, words, look);
    const before = questionsOf(map, NO_ANSWERS);
    expect(before.turn.map((q) => [q.axis.name, q.item.key, q.answer])).toEqual([["الرضا", "C3", null]]);
    expect([before.once, before.open]).toEqual([true, 2]);
    const [relation, groups] = map.rows.flatMap((r) => r.steps);
    expect([isReady(map.data, relation, NO_ANSWERS), isReady(map.data, groups, NO_ANSWERS)]).toEqual([true, false]);
    expect(isReady(map.data, groups, { ...NO_ANSWERS, once: true })).toBe(true);
    expect(isReady(map.data, groups, { ...NO_ANSWERS, once: false })).toBe(false);
    expect(answered(groups.choices, { ...NO_ANSWERS, once: true }).paired).toBe(false);
  });

  it("leaves in the preparation only what its steps use", async () => {
    const map = await drawMap(data, NO_PREPARATION, source, words, look);
    map.axes[0].turn = { C3: true };
    const all = preparationOf(NO_PREPARATION, map, words);
    expect(all.axes.map((a) => [a.key, a.reversed, a.min, a.max])).toEqual([["S1", ["C3"], 1, 5], ["S2", [], 1, 5]]);
    expect(all.codings.flatMap((c) => c.columns)).toEqual(["V2", "V3", "V4", "V5", "V6"]);
    const some = preparationOf(NO_PREPARATION, { ...map, rows: [map.rows[1]] }, words);
    expect(some.axes.map((a) => a.key)).toEqual(["S1"]);
    expect(some.codings.flatMap((c) => c.columns)).toEqual(["V2", "V3"]);
    expect(preparationOf(NO_PREPARATION, { ...map, rows: [] }, words)).toBe(NO_PREPARATION);
  });

  it("uses an axis that the person has made already", async () => {
    const first = await drawMap(data, NO_PREPARATION, source, words, look);
    const base = preparationOf(NO_PREPARATION, first, words);
    const prepared = await look(base);
    asked.length = 0;
    const again = await drawMap(prepared, base, source, words, look);
    expect(again.axes.map((a) => [a.key, a.own])).toEqual([["S1", true], ["S2", true]]);
    expect(asked).toHaveLength(0);
    expect(questionsOf(again, NO_ANSWERS).turn).toHaveLength(0);
    expect(preparationOf(base, again, words)).toBe(base);
  });

  it("reads one written question as numbers only where the analysis needs them", async () => {
    const alone: MapSource = { ...source, axes: [], hypotheses: source.hypotheses.slice(0, 2), steps: [step(1, "compare_groups", { outcome: "V2", group: "V1" }), step(2, "association", { outcome: "V3", group: "V1" })] };
    const map = await drawMap(data, NO_PREPARATION, alone, words, look);
    expect(map.rows.map((r) => r.steps[0]?.choices.outcome)).toEqual(["C2", "V3"]);
    expect(preparationOf(NO_PREPARATION, map, words).codings.flatMap((c) => c.columns)).toEqual(["V2"]);
  });

  it("works from the plan alone, with the axes that the names show", async () => {
    const plan = sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: ["توجد علاقة بين المناخ والرضا"] }], "خطة.docx");
    const map = await drawMap(data, NO_PREPARATION, plan, words, look);
    expect(map.rows.map((r) => [r.text, r.steps.length])).toEqual([["توجد علاقة بين المناخ والرضا", 0]]);
    expect(map.axes.map((a) => [a.key, a.name, a.items])).toEqual([["S1", "مناخ", ["C4", "C5", "C6"]]]);
    // No numbers are made for questions that are in no axis.
    expect(map.data.columns.some((c) => c.key === "C2")).toBe(false);
  });
});

describe("the reply of the assistant", () => {
  it("keeps the words of the plan with the heading above them", () => {
    const sections = [{ id: 1, title: "الأهداف", kind: "goals" as const, lines: ["هدف"] }, { id: 2, title: "الفرضيات", kind: "hypotheses" as const, lines: ["مقدمة", "H1: لا توجد فروق في الرضا"] }];
    const reply: Extract<AiReply, { type: "map" }> = { type: "map", hypotheses: [{ paragraph: 3, quote: "H1: لا توجد فروق  في الرضا", lacks: "" }], axes: [], steps: [], dropped: 0, lost: 0, note: "" };
    expect(sourceOfReply(reply, sections, "خطة.docx").hypotheses).toEqual([{ text: "لا توجد فروق في الرضا", kind: "null", section: "الفرضيات", lacks: "" }]);
  });
});

describe("a step that the person fills in", () => {
  it("must fit the form", async () => {
    const map = await drawMap(data, NO_PREPARATION, source, words, look);
    expect(readForm(map.data, { analysis: "compare_groups", outcome: "S1", group: "", variables: [] })).toBeNull();
    const made = readForm(map.data, { analysis: "compare_groups", outcome: "S1", group: "V8", variables: ["S2"] });
    expect(made && formOf(made)).toEqual({ analysis: "compare_groups", outcome: "S1", group: "V8", variables: [] });
  });
});

it("reads a direction only when the hypothesis states one", () => {
  expect(directionOf("توجد علاقة موجبة بين المناخ والرضا", "correlation")).toBe(1);
  expect(directionOf("There is a negative relationship", "regression")).toBe(-1);
  expect(directionOf("توجد علاقة إيجابية أو سلبية", "correlation")).toBeNull();
  expect(directionOf("توجد فروق إيجابية", "compare_groups")).toBeNull();
  // The sign belongs to the relationship, and not to what is measured.
  expect(directionOf("توجد علاقة بين التفكير الإيجابي والرضا", "correlation")).toBeNull();
  expect(directionOf("كلما زاد التفكير الإيجابي قل القلق", "correlation")).toBeNull();
  expect(directionOf("يوجد أثر إيجابي للتدريب في خفض القلق", "regression")).toBeNull();
  expect(directionOf("يوجد أثر إيجابي للتدريب على الرضا", "regression")).toBe(1);
  expect(directionOf("يؤثر التدريب إيجابًا في الرضا", "regression")).toBe(1);
  expect(directionOf("There is a positive effect of training on the reduction of anxiety", "regression")).toBeNull();
  expect(directionOf("Positive thinking is related to satisfaction", "correlation")).toBeNull();
  expect(directionOf("Training has a positive effect on satisfaction", "regression")).toBe(1);
});
