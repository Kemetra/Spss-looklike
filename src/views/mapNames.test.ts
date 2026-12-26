import { describe, expect, it } from "vitest";
import type { DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION } from "./analysisChoices";
import { closestTo, columnsToName, itemsToChoose, makeOneAxis, namesAsked, saidBefore, withName, type Meaning } from "./mapNames";
import { drawMap, sourceOfPlan, type Drawing } from "./thesisMap";

const AGREE = ["لا أوافق بشدة", "لا أوافق", "محايد", "أوافق", "أوافق بشدة"];
const words = { coded: "بالأرقام", reversed: "معكوسة" };
const column = (key: string, name: string, over: Partial<DataColumn> = {}): DataColumn => ({
  key, name, description: null, kind: "numeric", valid: 100, missing: 0, distinct: 5, strayText: [], categorical: false, labelled: false, suspectCodes: [], low: 1, high: 5, usual: null,
  answers: [1, 2, 3, 4, 5].map((value) => ({ value, text: String(value), count: 20 })),
  origin: null, ...over,
});
const written = (key: string, name: string, texts: string[]) =>
  column(key, name, { kind: "text", categorical: true, distinct: texts.length, low: null, high: null, answers: texts.map((text, i) => ({ value: i + 1, text, count: 100 / texts.length })) });

const data: DatasetSummary = {
  token: "t", fileName: "ردود.xlsx", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 100, preview: [],
  columns: [
    written("V1", "النوع", ["ذكر", "أنثى"]),
    column("V2", "x1_1"), column("V3", "x1_2"), column("V4", "x1_3"),
    written("V5", "أنام بعمق", AGREE), written("V6", "أصحو نشيطًا", AGREE), written("V7", "أنام مبكرًا", AGREE),
    column("V8", "الدرجة", { distinct: 60, answers: [] }),
    written("V9", "هل أنت راض عن سكنك؟", AGREE),
    written("V10", "المدينة", ["القاهرة", "طنطا", "أسوان"]),
  ],
};
const asked: Preparation[] = [];
const look = async (preparation: Preparation): Promise<DatasetSummary> => {
  asked.push(preparation);
  const columns = [...data.columns];
  for (const c of preparation.codings) for (const from of c.columns) columns.push(column(`C${from.slice(1)}`, `${columns.find((x) => x.key === from)!.name} (بالأرقام)`, { origin: { type: "coded", from, answers: c.answers } }));
  for (const a of preparation.axes) {
    for (const item of a.items) if (!columns.some((c) => c.key === item)) throw new Error(`no column ${item}`);
    columns.push(column(a.key, a.name, { distinct: 60, answers: [], origin: { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 0.8, total: false, partial: 0, unscored: 0 } }));
  }
  return { ...data, columns };
};
const PLAN = ["توجد علاقة بين ضغط العمل وجودة النوم", "توجد فروق في جودة النوم تبعًا للنوع", "يؤثر الدعم في الدرجة", "توجد فروق في الدرجة تبعًا للنوع"];
const draw = (lines = PLAN) => drawMap(data, NO_PREPARATION, sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines }], "خطة.docx"), words, look);
const say = async (map: Drawing, name: string, means: Meaning, found: Record<string, string[]> = {}): Promise<Drawing> => ({ ...map, ...(await withName(data, NO_PREPARATION, map, name, means, words, look, async () => found)) });
const steps = (map: Drawing) => map.rows.map((r) => r.steps.map((s) => [s.choices.kind, s.choices.outcome, s.choices.group, s.choices.chosen].flat().filter(Boolean).join(" ")));

describe("the names that the file does not have", () => {
  it("are asked once each, with the hypotheses that wait for them", async () => {
    expect(namesAsked(await draw())).toEqual([
      { name: "ضغط العمل", rows: 1, key: undefined },
      { name: "جودة النوم", rows: 2, key: undefined },
      { name: "الدعم", rows: 1, key: undefined },
    ]);
  });

  it("complete every hypothesis that speaks of them", async () => {
    let map = await draw();
    expect(steps(map)).toEqual([[], [], [], ["compare_groups V8 V1"]]);
    const ready = map.rows[3];
    map = await say(map, "جودة النوم", { items: ["V5", "V6", "V7"] });
    // The answers became numbers, and the items an axis with the name of the plan.
    const sleep = map.axes.find((a) => a.name === "جودة النوم")!;
    expect(sleep.items).toEqual(["C5", "C6", "C7"]);
    expect(steps(map)).toEqual([[], [`compare_groups ${sleep.key} V1`], [], ["compare_groups V8 V1"]]);
    expect(map.rows[0].missing).toEqual(["ضغط العمل"]);
    expect(map.rows[3]).toBe(ready);
    expect(namesAsked(map).map((n) => n.key)).toEqual([undefined, sleep.key, undefined]);
  });

  it("give their name to an axis that had only a code", async () => {
    let map = await draw();
    const code = map.axes.find((a) => a.name === "x1")!;
    map = await say(map, "ضغط العمل", { key: code.key });
    expect(map.axes.find((a) => a.key === code.key)?.name).toBe("ضغط العمل");
    expect(map.data.columns.find((c) => c.key === code.key)?.name).toBe("ضغط العمل");
    map = await say(map, "الدعم", { key: code.key });
    expect(map.axes.find((a) => a.key === code.key)?.name).toBe("ضغط العمل");
    expect(steps(map)[2]).toEqual([`regression V8 ${code.key}`]);
    // Another answer takes the name back.
    map = await say(map, "ضغط العمل", "none");
    expect(map.axes.find((a) => a.key === code.key)?.name).toBe("x1");
  });

  it("say what the file lacks", async () => {
    const map = await say(await draw(), "جودة النوم", "none");
    expect(map.rows.map((r) => r.lacks)).toEqual(["جودة النوم", "جودة النوم", "", ""]);
    expect(map.rows[0].missing).toEqual(["ضغط العمل"]);
    expect(namesAsked(map)[1].key).toBeNull();
  });

  it("make an axis without the item that has 99, and with it once 99 is no answer", async () => {
    const bad = { ...data, columns: data.columns.map((c) => (c.key === "V3" ? { ...c, suspectCodes: [99], answers: [...c.answers, { value: 99, text: "99", count: 4 }] } : c)) };
    const said: Meaning = { items: ["V2", "V3", "V4"] };
    const seen = async (p: Preparation) => ({ ...bad, columns: [...bad.columns, ...(await look(p)).columns.slice(data.columns.length)] });
    const source = sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: PLAN.slice(0, 1) }], "خطة.docx");
    const start = await drawMap(bad, NO_PREPARATION, source, words, seen);
    expect(makeOneAxis(bad, NO_PREPARATION, ["V2", "V3", "V4"])).toBe(true);
    expect(makeOneAxis(bad, NO_PREPARATION, ["V2", "V3"])).toBe(false);
    const map = { ...start, ...(await withName(bad, NO_PREPARATION, start, "ضغط العمل", said, words, seen)) };
    const pressure = map.axes.find((a) => a.name === "ضغط العمل")!;
    expect([pressure.items, pressure.unfit, map.unfit]).toEqual([["V2", "V4"], [{ column: "V3", value: 99 }], [{ column: "V3", value: 99 }]]);
    // The person chose three items, so an axis drawn again has all three.
    expect(saidBefore(map, await draw())).toEqual([["ضغط العمل", said]]);
    // The axis of the column names has the same item, so the note about it stays until no axis does.
    const none = async (from: Drawing) => (await withName(bad, NO_PREPARATION, from, "ضغط العمل", "none", words, seen)).unfit;
    expect(await none(map)).toEqual(pressure.unfit);
    expect(await none({ ...map, axes: [pressure] })).toEqual([]);
  });

  it("can be answered again: the earlier axis goes", async () => {
    let map = await say(await draw(), "جودة النوم", { items: ["V5", "V6", "V7"] });
    const before = map.axes.length;
    map = await say(map, "جودة النوم", { items: ["V5", "V6"] });
    expect(map.axes).toHaveLength(before);
    expect(map.axes.find((a) => a.name === "جودة النوم")?.items).toEqual(["C5", "C6"]);
    map = await say(map, "جودة النوم", { key: "V8" });
    expect(map.axes).toHaveLength(before - 1);
    expect(steps(map)[1]).toEqual(["compare_groups V8 V1"]);
  });

  it("read one written question as amounts, and groups as groups", async () => {
    const map = await say(await draw(["توجد فروق في الرضا العام تبعًا للنوع", "توجد فروق في الدرجة تبعًا للرضا العام"]), "الرضا العام", { key: "V9" });
    expect(steps(map)).toEqual([["compare_groups C9 V1"], ["compare_groups V8 V9"]]);
  });

  it("choose between two columns that could both be meant", async () => {
    const twins: DatasetSummary = { ...data, columns: [data.columns[0], column("V2", "الرضا", { distinct: 40, answers: [] }), column("V3", "الرضا", { distinct: 40, answers: [] })] };
    const plan = sourceOfPlan([{ id: 1, title: "الفرضيات", kind: "hypotheses", lines: ["توجد فروق في الرضا تبعًا للنوع"] }], "خطة.docx");
    const map = await drawMap(twins, NO_PREPARATION, plan, words, async () => twins);
    expect(map.rows[0].missing).toEqual(["الرضا"]);
    const next = await withName(twins, NO_PREPARATION, map, "الرضا", { key: "V3" }, words, async () => twins);
    expect(next.rows[0].steps[0].choices.outcome).toBe("V3");
  });

  it("leave a hypothesis alone when the person chose its analysis", async () => {
    let map = await draw();
    const own = { ...map.rows[1], own: true };
    map = { ...map, rows: map.rows.map((r) => (r.id === own.id ? own : r)) };
    map = await say(map, "جودة النوم", "none");
    expect(map.rows[1]).toBe(own);
    expect(namesAsked(map).map((n) => [n.name, n.rows])).toEqual([["ضغط العمل", 1], ["جودة النوم", 1], ["الدعم", 1]]);
  });

  it("ask about the items of a new axis that run the other way, and keep the answers that were given", async () => {
    let map = await say(await draw(), "جودة النوم", { items: ["V5", "V6", "V7"] }, { S2: ["C7"] });
    expect(map.axes.map((a) => a.turn)).toEqual([{}, { C7: null }]);
    map.axes[1].turn = { C7: true };
    map = await say(map, "الدعم", { items: ["V6", "V7"] }, { S2: ["C7"] });
    expect(map.axes.map((a) => a.turn)).toEqual([{}, { C7: true }, { C7: true }]);
  });

  it("are shown with the columns that sound like them first", async () => {
    const map = await draw();
    expect(closestTo("الرضا عن السكن", map.data)).toEqual(["V9"]);
    expect(closestTo("ضغط العمل", map.data)).toEqual([]);
  });
});

describe("a file with work of an earlier study", () => {
  const score = { column: "V6", items: ["V2", "V3", "V4"], reversed: ["V4"], ofScores: false, sum: false, min: 1, max: 5, minAnswered: 0.8, short: 0, codesCounted: 0, unturned: [], differing: [], differingTotal: 0 };
  const old: DatasetSummary = {
    ...data, fileName: "old.sav",
    columns: [
      written("V1", "Gender", ["Male", "Female"]), column("V2", "I sleep well", { code: "q1" }), column("V3", "I wake up fresh", { code: "q2" }), column("V4", "I lie awake", { code: "q3" }), column("V5", "q3r"),
      column("V6", "SLPmean", { distinct: 60, answers: [] }), column("V7", "I eat late", { code: "q4" }), column("V8", "I skip breakfast", { code: "q5" }),
      column("V9", "filter_$", { distinct: 2, description: "age > 20 (FILTER)", answers: [{ value: 0, text: "Not Selected", count: 20 }, { value: 1, text: "Selected", count: 80 }] }),
    ],
    found: { copies: [{ column: "V5", of: "V4", turned: true }], scores: [score] },
  };
  const seen = async (p: Preparation): Promise<DatasetSummary> => ({ ...old, columns: [...old.columns, ...p.axes.map((a) => column(a.key, a.name, { distinct: 60, answers: [], origin: { type: "score", items: a.items, min: a.min, max: a.max, minAnswered: 0.8, total: false, partial: 0, unscored: 0 } }))] });
  const drawn = () => drawMap(old, NO_PREPARATION, sourceOfPlan([{ id: 1, title: "Hypotheses", kind: "hypotheses", lines: ["Sleep quality differs by gender", "Eating habits differ by gender"] }], "plan.docx"), words, seen);

  it("offers no turned copy, no older score beside its axis and no choice of cases", async () => {
    const map = await drawn();
    expect(columnsToName(map.data).map((c) => c.key)).toEqual(["V1", "V2", "V3", "V4", "V7", "V8", "S1"]);
    expect(itemsToChoose(old, NO_PREPARATION).map((c) => c.key)).toEqual(["V2", "V3", "V4", "V7", "V8"]);
  });

  it("calls a score that nobody described by the name in the plan", async () => {
    const map = await drawn();
    expect(map.axes.map((a) => [a.name.startsWith("SLPmean"), a.items, a.turn])).toEqual([[true, ["V2", "V3", "V4"], { V4: true }]]);
    const next = await withName(old, NO_PREPARATION, map, "sleep quality", { key: "S1" }, words, seen);
    expect(next.axes.map((a) => a.name)).toEqual(["Sleep quality"]);
    expect(next.rows[0].steps.map((s) => [s.choices.kind, s.choices.outcome, s.choices.group])).toEqual([["compare_groups", "S1", "V1"]]);
  });

  it("turns an item round in a new axis when the file has it turned", async () => {
    const plain = { ...old, found: { copies: old.found!.copies, scores: [] } };
    const map = { ...(await drawn()), axes: [], data: plain };
    const next = await withName(plain, NO_PREPARATION, map, "sleep quality", { items: ["V2", "V4"] }, words, async (p) => ({ ...(await seen(p)), found: plain.found }));
    expect(next.axes.map((a) => [a.name, a.turn])).toEqual([["Sleep quality", { V4: true }]]);
  });
});
