import { describe, expect, it } from "vitest";
import type { AiReply, AiStep } from "../types/ai";
import type { ColumnOrigin, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION } from "./analysisChoices";
import type { PlanSection } from "./planText";
import { NO_ANSWERS, analysesIn, answered, directionOf, drawMap, formOf, isReady, keysOf, newStep, preparationOf, questionsOf, readForm, sameChoices, sourceOfPlan, sourceOfReply, type MapSource } from "./thesisMap";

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

  it("does not ask again whether everybody answered once, where My data was told", async () => {
    const map = await drawMap(data, NO_PREPARATION, source, words, look);
    const told = (rows: "apart" | "pairs") => questionsOf({ ...map, data: { ...map.data, design: { rows, unit: null } as unknown as DatasetSummary["design"] } }, NO_ANSWERS);
    expect([told("apart"), told("pairs")].map((q) => [q.once, q.open])).toEqual([[false, 1], [false, 1]]);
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

  const drawnAlone = (hypotheses: string[], lines: string[], found: Record<string, string[]> = {}) =>
    drawMap(data, NO_PREPARATION, sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: hypotheses }], "خطة.docx", lines), words, look, async () => found);
  const QUESTIONNAIRE = ["المحور الأول: الرضا عن العمل", "1. أحب عملي", "2. أفكر في ترك عملي", "المحور الثاني: المناخ", "3. مناخ 1", "4. مناخ 2", "5. مناخ 3"];

  it("reads the axes from the questionnaire, and the analyses from the words of the hypotheses", async () => {
    const map = await drawnAlone(["توجد علاقة بين المناخ والرضا عن العمل", "توجد فروق في الرضا عن العمل تبعًا للنوع", "يؤثر الدخل في الرضا عن العمل"], QUESTIONNAIRE);
    expect(map.axes.map((a) => [a.key, a.name, a.items])).toEqual([["S1", "الرضا عن العمل", ["C2", "C3"]], ["S2", "المناخ", ["C4", "C5", "C6"]]]);
    expect(map.rows.map((r) => r.steps.map((s) => [s.choices.kind, s.choices.outcome, s.choices.group, s.choices.chosen, s.why]))).toEqual([
      [["correlation", "", "", ["S2", "S1"], "relation"]],
      [["compare_groups", "S1", "V1", [], "groups"]],
      [],
    ]);
    // What is not found is said, and what was understood opens the form. Nothing counts as left out.
    expect([map.rows[2].missing, map.rows[2].guess]).toEqual([["الدخل"], { analysis: "regression", outcome: "S1", group: "", variables: [] }]);
    expect([map.rows[2].lacks, map.dropped]).toEqual(["", 0]);
  });

  it("asks about the items that run against their axis, whoever drew it", async () => {
    const alone = await drawnAlone(["توجد فروق في الرضا عن العمل تبعًا للنوع"], QUESTIONNAIRE, { S1: ["C3"] });
    expect(questionsOf(alone, NO_ANSWERS).turn.map((q) => [q.item.key, q.answer])).toEqual([["C3", null]]);
    const drawn = await drawMap(data, NO_PREPARATION, source, words, look, async () => ({ S2: ["C5"] }));
    expect(drawn.axes.map((a) => a.turn)).toEqual([{ C3: null }, { C5: null }]);
    // The assistant named the item in one of the two axes that have it.
    const whole: MapSource = { ...source, axes: [source.axes[0], { key: "A2", name: "بيئة العمل", items: ["V2", "V3", "V4"], reversed: [] }] };
    expect((await drawMap(data, NO_PREPARATION, whole, words, look)).axes.map((a) => a.turn)).toEqual([{ C3: null }, { C3: null }]);
  });

  it("leaves an item with 99 out of its axis whoever drew it, and says so", async () => {
    const answers = [...[1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 20 })), { value: 99, text: "99", count: 3 }];
    const bad = (key: string, name: string) => column(key, name, { answers, high: 99, suspectCodes: [99] });
    const file = { ...data, columns: [...data.columns.slice(0, 1), bad("V2", "مناخ 1"), column("V3", "مناخ 2"), column("V4", "مناخ 3"), bad("V5", "رضا 1"), column("V6", "رضا 2")] };
    const seen = async (from: MapSource) => {
      const map = await drawMap(file, NO_PREPARATION, from, words, async (p) => ({ ...file, columns: [...file.columns, ...p.axes.map((a) => amount(a.key, a.name, { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 0.8, total: false, partial: 0, unscored: 0 }))] }));
      const names = (unfit: typeof map.unfit) => unfit?.map((u) => `${u.column}=${u.value}`);
      return [map.axes.map((a) => [a.name, a.items, names(a.unfit)]), names(map.unfit), map.rows.map((r) => r.lacks), preparationOf(NO_PREPARATION, map, words).axes.map((a) => [a.min, a.max])];
    };
    const plan = [{ id: 1, title: "الفرضيات", kind: "hypotheses" as const, lines: ["توجد فروق في المناخ تبعًا للنوع"] }];
    // By the names of the columns, by the questionnaire, and by the assistant.
    expect(await seen(sourceOfPlan(plan, "خطة.docx"))).toEqual([[["مناخ", ["V3", "V4"], ["V2=99"]]], ["V2=99"], [""], [[1, 5]]]);
    expect(await seen(sourceOfPlan(plan, "خطة.docx", ["المحور الأول: المناخ", "مناخ 1", "مناخ 2", "مناخ 3", "المحور الثاني: الرضا", "رضا 1", "رضا 2"]))).toEqual([[["المناخ", ["V3", "V4"], ["V2=99"]]], ["V2=99", "V5=99"], [""], [[1, 5]]]);
    const ai: MapSource = {
      ...source, hypotheses: [hypothesis("توجد فروق في المناخ تبعًا للنوع"), hypothesis("توجد فروق في الرضا تبعًا للنوع")],
      axes: [{ key: "A1", name: "المناخ", items: ["V2", "V3", "V4"], reversed: [] }, { key: "A2", name: "الرضا", items: ["V5", "V6"], reversed: [] }],
      steps: [step(1, "compare_groups", { outcome: "A1", group: "V1" }), step(2, "compare_groups", { outcome: "A2", group: "V1" })],
    };
    expect(await seen(ai)).toEqual([[["المناخ", ["V3", "V4"], ["V2=99"]]], ["V2=99", "V5=99"], ["", "الرضا"], [[1, 5]]]);
  });

  it("asks once about an item of an axis and of its part, and turns it round in both", async () => {
    const parts = ["المحور الأول: المناخ العام", "البعد الأول: الرضا", "أحب عملي", "أفكر في ترك عملي", "البعد الثاني: البيئة", "مناخ 1", "مناخ 2", "مناخ 3"];
    const map = await drawnAlone(["توجد فروق في المناخ العام تبعًا للنوع", "توجد علاقة بين الرضا والبيئة"], parts, { S1: ["C3"], S3: ["C5"] });
    // The parts of an axis may go different ways: only its own part says that an item runs against the others.
    const whole = map.axes.find((a) => a.name === "المناخ العام")!;
    expect(whole.items).toHaveLength(5);
    expect(map.axes.filter((a) => "C3" in a.turn).map((a) => a.name).sort()).toEqual(["الرضا", "المناخ العام"]);
    expect(questionsOf(map, NO_ANSWERS).turn.map((q) => q.item.key)).toEqual(["C3"]);
  });

  describe("a file with work of an earlier study", () => {
    const item = (n: number, name: string) => column(`V${n}`, name, { code: `a${n}` });
    const score = (key: string, items: string[], over = {}) => ({ column: key, items, reversed: [], ofScores: false, sum: false, min: 1, max: 5, minAnswered: 0.8, short: 0, codesCounted: 0, unturned: [], differing: [], differingTotal: 0, ...over });
    const old: DatasetSummary = {
      ...data,
      columns: [
        written("V1", "النوع", ["ذكر", "أنثى"]), item(2, "أحب عملي"), item(3, "أفكر في ترك عملي"), item(4, "أشعر بالفخر"), item(5, "زملائي يساعدونني"), item(6, "أعمل وحدي"), item(7, "نتعاون في المهام"),
        column("V8", "a3r"), { ...amount("V9", "الرضا"), code: "SAT" }, { ...amount("V10", "التعاون بين الزملاء"), code: "COOP" },
        column("V11", "filter_$", { description: "النوع = 1 (FILTER)", distinct: 2, labelled: true, answers: [{ value: 0, text: "Not Selected", count: 40 }, { value: 1, text: "Selected", count: 60 }] }),
      ],
      found: { copies: [{ column: "V8", of: "V3", turned: true }], scores: [score("V9", ["V2", "V3"], { reversed: ["V3"] }), score("V10", ["V5", "V6", "V7"], { unturned: ["V6"] })] },
    };
    const withAxes = async (p: Preparation): Promise<DatasetSummary> => ({ ...old, columns: [...old.columns, ...p.axes.map((a) => amount(a.key, a.name, { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 0.8, total: false, partial: 0, unscored: 0 }))] });
    const drawnFrom = (hypotheses: string[], lines: string[] = []) => drawMap(old, NO_PREPARATION, sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: hypotheses }], "خطة.docx", lines), words, withAxes);

    it("takes the scores that it holds, with their turned items, and asks where the file says two things", async () => {
      const map = await drawnFrom(["توجد علاقة بين الرضا والتعاون بين الزملاء", "توجد فروق في الرضا تبعًا للنوع"]);
      expect(map.axes.map((a) => [a.key, a.name, a.items, a.turn])).toEqual([["S1", "الرضا", ["V2", "V3"], { V3: true }], ["S2", "التعاون بين الزملاء", ["V5", "V6", "V7"], { V6: null }]]);
      // The older columns with the same names, and the choice of people, are no other answer.
      expect(map.rows.map((r) => r.steps.map((s) => [s.choices.kind, s.choices.outcome, s.choices.group, s.choices.chosen]))).toEqual([[["correlation", "", "", ["S1", "S2"]]], [["compare_groups", "S1", "V1", []]]]);
      expect(questionsOf(map, NO_ANSWERS).turn.map((q) => [q.item.key, q.answer])).toEqual([["V3", true], ["V6", null]]);
    });

    it("calls them as the questionnaire does, also when an item was left out, and finds them by both names", async () => {
      const map = await drawnFrom(["توجد فروق في الرضا تبعًا للنوع", "توجد فروق في السعادة المهنية تبعًا للنوع"], ["المحور الأول: السعادة المهنية", "أحب عملي", "أفكر في ترك عملي", "أشعر بالفخر", "المحور الثاني: روح الفريق", "زملائي يساعدونني", "أعمل وحدي", "نتعاون في المهام"]);
      expect(map.axes.map((a) => [a.name, a.items, a.turn])).toEqual([["السعادة المهنية", ["V2", "V3"], { V3: true }], ["روح الفريق", ["V5", "V6", "V7"], { V6: null }]]);
      expect(map.rows.map((r) => r.steps.map((s) => [s.choices.outcome, s.choices.group]))).toEqual([[["S1", "V1"]], [["S1", "V1"]]]);
    });

    it("turns an item round that has a turned copy in the file, in an axis of the questionnaire", async () => {
      const copied = { ...old, found: { copies: old.found!.copies, scores: [] } };
      const plan = sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: ["توجد فروق في السعادة المهنية تبعًا للنوع"] }], "خطة.docx", ["المحور الأول: السعادة المهنية", "أحب عملي", "أفكر في ترك عملي", "أشعر بالفخر"]);
      const map = await drawMap(copied, NO_PREPARATION, plan, words, async (p) => ({ ...(await withAxes(p)), found: copied.found }));
      expect(map.axes.map((a) => [a.items, a.turn])).toEqual([[["V2", "V3", "V4"], { V3: true }]]);
    });
  });

  it("gives an axis a name that no column has", async () => {
    const taken = { ...data, columns: data.columns.map((c) => (c.key === "V7" ? { ...c, name: "المناخ" } : c)) };
    const map = await drawMap(taken, NO_PREPARATION, sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: ["توجد علاقة"] }], "خطة.docx", QUESTIONNAIRE), words, async (p) => ({ ...(await look(p)), columns: (await look(p)).columns.map((c) => (c.key === "V7" ? { ...c, name: "المناخ" } : c)) }));
    const names = map.axes.map((a) => a.name);
    expect(names).toHaveLength(2);
    expect(names).not.toContain("المناخ");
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

it("runs one analysis for two hypotheses only when both have the same test", async () => {
  const { data: now } = await drawMap(data, NO_PREPARATION, source, words, look);
  const two = readForm(now, { analysis: "correlation", outcome: "", group: "", variables: ["S1", "S2"] })!;
  const groups = readForm(now, { analysis: "compare_groups", outcome: "S1", group: "V8", variables: [] })!;
  const steps = [two, { ...two, chosen: [...two.chosen].reverse() }, { ...two, method: "spearman" as const }, groups, { ...groups, ranks: true }];
  expect(analysesIn(steps.map((c) => newStep(c))).map((s) => s.choices)).toEqual([steps[0], steps[2], steps[3], steps[4]]);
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
  // People inside places: the same question as a regression.
  expect(directionOf("يؤثر التدريب إيجابًا في الرضا", "nested")).toBe(1);
  expect(directionOf("There is a positive effect of training on the reduction of anxiety", "regression")).toBeNull();
  expect(directionOf("Positive thinking is related to satisfaction", "correlation")).toBeNull();
  expect(directionOf("Training has a positive effect on satisfaction", "regression")).toBe(1);
});

describe("an analysis after another one in the same form", () => {
  const before = { outcome: "C1", group: "C2", second: "C7", focal: "C8", mediators: ["C9"], chosen: ["C3", "C4"] };

  it("has only the columns of its own places", () => {
    const keys = (kind: "correlation" | "compare_groups" | "regression" | "outcomes" | "association" | "mediation") => keysOf({ ...NO_CHOICES, ...before, kind });
    expect(keys("correlation")).toEqual(["C3", "C4"]);
    expect(keys("compare_groups")).toEqual(["C1", "C2"]);
    expect(keys("association")).toEqual(["C1", "C2"]);
    expect(keys("regression")).toEqual(["C1", "C3", "C4"]);
    expect(keys("outcomes")).toEqual(["C2", "C3", "C4"]);
    expect(keys("mediation")).toEqual(["C1", "C8", "C9"]);
    // An analysis that no step can name keeps all, because nothing here knows its places.
    expect(keysOf({ ...NO_CHOICES, ...before, kind: "nested" })).toEqual(["C1", "C2", "C3", "C4"]);
  });

  it("is the same analysis as one from an empty form", () => {
    expect(sameChoices({ ...NO_CHOICES, ...before, kind: "correlation" }, { ...NO_CHOICES, kind: "correlation", chosen: ["C4", "C3"] })).toBe(true);
    expect(sameChoices({ ...NO_CHOICES, ...before, kind: "correlation" }, { ...NO_CHOICES, kind: "correlation", chosen: ["C4", "C5"] })).toBe(false);
  });
});

describe("a hypothesis that an assistant quotes from a table", () => {
  it("gets the sentence of the plan and not the raw row", () => {
    const sections: PlanSection[] = [{ id: 1, title: "Hypotheses", kind: "hypotheses", lines: ["QU | Quiet of the rooms | H1a", "LI | Light of the rooms | H1b", "H1a–b: Each aspect has a positive effect on focus."] }];
    const reply: Extract<AiReply, { type: "map" }> = { type: "map", hypotheses: [{ paragraph: 1, quote: "QU | Quiet of the rooms | H1a", lacks: "" }], axes: [], steps: [], dropped: 0, lost: 0, note: "" };
    expect(sourceOfReply(reply, sections, "plan.docx").hypotheses).toMatchObject([{ text: "Quiet of the rooms (QU): Each aspect has a positive effect on focus.", kind: "research" }]);
  });
});
