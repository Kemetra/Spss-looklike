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

const OF_ONE = [
  "The relationship of climate with stress is stronger for the deputy",
  "Climate matters for stress above all for the deputy",
  "Climate goes with stress mostly for the deputy",
  "Only the deputy's climate is related to the deputy's stress",
  "علاقة climate مع stress أقوى عند deputy",
  "ترتبط climate مع stress خاصة عند deputy",
];
const TWO_SIDED = [
  "علاقة climate مع stress أقوى عند manager منها عند deputy",
  "The relationship of climate with stress is stronger for the manager than for the deputy",
];
const DIFFER = [
  "The relationship of climate with stress differs between manager and deputy",
  "There is a statistically significant difference between manager and deputy in the relationship between climate and stress",
  "تختلف العلاقة بين climate و stress بين manager و deputy",
];

describe("a hypothesis about the two people of a pair", () => {
  it.each([...OF_ONE, ...TWO_SIDED, ...DIFFER])("rests on the difference and not on the link of one person: %s", (text) => {
    const { keys, decision } = judge(alike, text);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith("difference:") && /V3/.test(k))).toBe(true);
    expect(decision.kind).toBe("unsupported");
  });

  it.each([...OF_ONE, ...TWO_SIDED])("asks for whom it is stronger before it decides: %s", (text) => {
    expect(judge(result, text)).toMatchObject({ asks: true, decision: { kind: "undecided" } });
    const own = { findings: ["difference:own|V3a|V3b"] };
    // It is stronger for the deputy, which is the negative direction.
    expect(judge(result, text, { ...own, expected: -1 }).decision.kind).toBe("supported");
    expect(judge(result, text, { ...own, expected: 1 }).decision.kind).toBe("opposite");
  });

  it.each(DIFFER)("does not ask where the text only says that they differ: %s", (text) => {
    expect(judge(result, text)).toMatchObject({ asks: false, decision: { kind: "partly", good: 1, total: 2 } });
  });

  it.each([
    "The climate of the deputy is related to the stress of the deputy",
    "There is a statistically significant relationship between climate (deputy) and stress (deputy) at the 0.05 level",
    "توجد علاقة ذات دلالة إحصائية بين climate (deputy) و stress (deputy)",
  ])("rests on one link where the text plainly speaks of one person: %s", (text) => {
    expect(judge(result, text)).toMatchObject({ asks: false, keys: ["link:own|V5b|V3b"], decision: { kind: "supported" } });
  });

  it("counts a relationship that turns round between the two for neither of them", () => {
    let turned = put(result, "pair_differences", "own|V4a|V4b", { b_first: 0.6, b_second: -0.05, diff: 0.65, p: 0.001, p_holm: 0.002 });
    turned = put(turned, "pair_links", "own|V5a|V4a", { b: 0.6, p: 0.001 });
    const both = { findings: ["difference:own|V3a|V3b", "difference:own|V4a|V4b"], expected: -1 };
    expect(judge(turned, "stronger for the deputy", both).decision).toMatchObject({ kind: "partly", good: 1, total: 2 });
  });

  it("says nothing of a pair whose names are gone from the file", () => {
    const broken = { ...result, tables: result.tables.filter((t) => t.id !== "pair_rest") };
    expect(findingsOf(broken, "en").filter((f) => f.key.startsWith("difference:"))).toEqual([]);
    expect(JSON.stringify(findingsFor(findingsOf(broken, "en"), OF_ONE[0]))).not.toContain("undefined");
  });
});
