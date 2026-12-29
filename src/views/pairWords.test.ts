import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { decide, needsDirection, newLink, resolve } from "./chapter";
import { findingsFor, findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import samples from "./testData/sampleResults.json";

const result = samples.pair_links as unknown as DataAnalysisResult;
/** The same result with other numbers in one row. */
const put = (of: DataAnalysisResult, id: string, key: string, cells: Record<string, number>): DataAnalysisResult => ({
  ...of,
  tables: of.tables.map((t) => (t.id !== id ? t : { ...t, rows: t.rows.map((r) => (r.label.key !== key ? r : { ...r, cells: r.cells.map((c, i) => cells[t.columns[i].key] ?? c) })) })),
});
const item = (of: DataAnalysisResult) => ({ id: "i", kind: "analysis", result: of }) as unknown as AnalysisItem;
const judge = (of: DataAnalysisResult, text: string, patch = {}) => {
  const linked = resolve([{ ...newLink("i"), ...patch }], [item(of)], text, "en");
  return { asks: needsDirection(linked[0], text), decision: decide("research", linked, text), keys: linked[0].chosen.map((f) => f.key) };
};
/** The link of the deputy is clear, and no difference is. */
const alike = result.tables.find((t) => t.id === "pair_differences")!.rows.reduce((of, r) => put(of, "pair_differences", r.label.key, { p: 0.2, p_holm: 0.6 }), result);

/** Every number stays, and the names of the columns are others. */
const named = (of: DataAnalysisResult, ...names: [string, string][]): DataAnalysisResult => JSON.parse(names.reduce((text, [from, to]) => text.split(from).join(to), JSON.stringify(of)));
const links = (keys: string[]) => keys.filter((k) => k.startsWith("link:"));

const STRONGER = [
  "The relationship of climate with stress is stronger for the deputy",
  "The relationship of climate with stress is stronger for the manager than for the deputy",
  "Climate and stress are related especially for the deputy",
  "علاقة climate مع stress أقوى عند deputy",
  "علاقة climate مع stress أقوى عند manager منها عند deputy",
  "ترتبط climate مع stress خاصة عند deputy",
];
const DIFFER = [
  "The relationship of climate with stress differs between manager and deputy",
  "There is a statistically significant difference between manager and deputy in the relationship between climate and stress",
  "تختلف العلاقة بين climate و stress بين manager و deputy",
];
const OF_ONE = [
  "The climate of the deputy is related to the stress of the deputy",
  "Climate (deputy) has a significant effect on stress (deputy)",
  "There is a statistically significant relationship between climate (deputy) and stress (deputy) at the 0.05 level",
  "توجد علاقة ذات دلالة إحصائية بين climate (deputy) و stress (deputy)",
  "يوجد أثر ذو دلالة إحصائية لـ climate (deputy) على stress (deputy)",
];
/** Some word says more than the lists know, or it is not said whose answers are meant. */
const OPEN = [
  "Climate matters for stress above all for the deputy",
  "Only the deputy's climate is related to the deputy's stress",
  "It is the deputy: climate goes with stress",
  "The relationship of trust with stress differs between manager and deputy (deputy > manager)",
  "The relationship of trust with stress differs between manager and deputy, and is significant for the deputy",
  "The relationship of trust with stress differs between the two people: positive for the deputy",
  "There is a relationship between climate and stress",
  "تختلف علاقة trust مع stress بين الطرفين لصالح deputy",
  "علاقة climate مع stress موجودة عند deputy وحده",
];

describe("a hypothesis about the two people of a pair", () => {
  it.each([...STRONGER, ...DIFFER])("rests on the difference and not on the link of one person: %s", (text) => {
    const { keys, decision } = judge(alike, text);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith("difference:") && /V3/.test(k))).toBe(true);
    expect(decision.kind).toBe("unsupported");
  });

  it.each(STRONGER)("asks for whom it is stronger before it decides: %s", (text) => {
    expect(judge(result, text)).toMatchObject({ asks: true, decision: { kind: "undecided" } });
    const own = { findings: ["difference:own|V3a|V3b"] };
    // It is stronger for the deputy, which is the negative direction.
    expect(judge(result, text, { ...own, expected: -1 }).decision.kind).toBe("supported");
    expect(judge(result, text, { ...own, expected: 1 }).decision.kind).toBe("opposite");
    // The link of one person, ticked by hand, is still no answer to this.
    expect(judge(alike, text, { findings: ["link:own|V5b|V3b"] }).decision).toEqual({ kind: "untested", good: 0, total: 0, open: true });
  });

  it.each(DIFFER)("does not ask where the text only says that they differ: %s", (text) => {
    expect(judge(result, text)).toMatchObject({ asks: false, decision: { kind: "partly", good: 1, total: 2 } });
  });

  it.each(OF_ONE)("rests on one link where the text plainly speaks of one person: %s", (text) => {
    for (const of of [result, alike]) expect(judge(of, text)).toMatchObject({ asks: false, keys: ["link:own|V5b|V3b"], decision: { kind: "supported" } });
  });

  it.each(["There is no relationship between climate (deputy) and stress (deputy)", "لا توجد علاقة ذات دلالة إحصائية بين climate (deputy) و stress (deputy)"])("reads a null hypothesis the same way: %s", (text) => {
    const linked = resolve([newLink("i")], [item(alike)], text, "en");
    expect(decide("null", linked, text).kind).toBe("rejected");
  });

  it.each(OPEN)("decides nothing where the words leave it open: %s", (text) => {
    for (const of of [result, alike]) {
      expect(judge(of, text)).toMatchObject({ keys: [], decision: { kind: "untested", open: true } });
      expect(decide("null", resolve([newLink("i")], [item(of)], text, "en"), text)).toMatchObject({ kind: "untested", open: true });
    }
    // What the person points at decides then, and a difference asks for whom.
    expect(judge(result, text, { findings: ["difference:own|V3a|V3b"] }).asks).toBe(true);
  });

  it.each([
    [[["climate (", "strong leadership ("]], "The relationship of leadership with stress is stronger for the manager"],
    [[["climate (", "high workload ("]], "The relationship of workload with stress is higher for the deputy"],
    [[["climate (", "more training ("]], "The relationship of training with stress is more for the deputy"],
    [[["(manager)", "(second carer)"], ["(deputy)", "(main carer)"]], "Climate goes with stress mainly for the main carer"],
    [[["(manager)", "(weaker partner)"], ["(deputy)", "(stronger partner)"]], "The relationship of climate with stress is stronger for the stronger partner"],
    [[["climate (", "القيادة الأقوى ("]], "علاقة القيادة مع stress أقوى عند deputy"],
    [[["climate (", "effect ("], ["stress (", "level ("]], "The relationship of effect with level is stronger for the deputy"],
    [[["climate (manager)", "ma_climate"], ["climate (deputy)", "dep_climate"], ["stress (manager)", "ma_stress"], ["stress (deputy)", "dep_stress"]], "The relationship of dep_climate with dep_stress is stronger"],
  ] as [[string, string][], string][])("sees a comparison beside names that look like it: %j %s", (names, text) => {
    expect(links(judge(named(alike, ...names), text).keys)).toEqual([]);
    expect(judge(named(alike, ...names), text).decision.kind).toBe("unsupported");
    expect(judge(named(result, ...names), text).asks).toBe(true);
  });

  it("is open where a column is called by a word of comparison", () => {
    const of = named(result, ["climate (", "Difference ("]);
    expect(judge(of, "The difference goes with stress for the deputy").keys).toEqual([]);
    expect(judge(of, "The relationship of difference with stress is not strong for the deputy").keys).toEqual([]);
  });

  it("still shows the numbers beside a question and in a reply to a comment", () => {
    expect(judge(result, "What goes with stress above all for the deputy, climate or trust?").keys.length).toBeGreaterThan(0);
    expect(findingsFor(findingsOf(result, "en"), "Please report the B of climate for the deputy").length).toBeGreaterThan(0);
  });

  it("counts a relationship that turns round between the two for neither of them", () => {
    let turned = put(result, "pair_differences", "own|V4a|V4b", { b_first: 0.6, b_second: -0.05, diff: 0.65, p: 0.001, p_holm: 0.002 });
    turned = put(turned, "pair_links", "own|V5a|V4a", { b: 0.6, p: 0.001 });
    const both = { findings: ["difference:own|V3a|V3b", "difference:own|V4a|V4b"], expected: -1 };
    expect(judge(turned, "stronger for the deputy", both).decision).toMatchObject({ kind: "partly", good: 1, total: 2 });
    // Also alone, and whichever of them was chosen before the data changed.
    for (const expected of [1, -1]) expect(judge(turned, "stronger for the deputy", { findings: ["difference:own|V4a|V4b"], expected }).decision.kind).toBe("unsupported");
    expect(judge(turned, "The relationship of trust with stress differs between manager and deputy", { findings: ["difference:own|V4a|V4b"] }).decision.kind).toBe("supported");
  });

  it("says nothing of a pair whose names are gone from the file", () => {
    const broken = { ...result, tables: result.tables.filter((t) => t.id !== "pair_rest") };
    expect(findingsOf(broken, "en")).toEqual([]);
  });
});
