import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { decide, needsDirection, newLink, resolve, withTests, type HypothesisKind } from "./chapter";
import { leftOut } from "./chapterCautions";
import { decisionRow } from "./chapterReport";
import { documentText } from "../i18n/chapter";
import { findingsFor, findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { settledLinks } from "./thesisWords";
import samples from "./testData/sampleResults.json";

const result = samples.pair_links as unknown as DataAnalysisResult;
/** The same result with other numbers in one row. */
const put = (of: DataAnalysisResult, id: string, key: string, cells: Record<string, number>): DataAnalysisResult => ({
  ...of,
  tables: of.tables.map((t) => (t.id !== id ? t : { ...t, rows: t.rows.map((r) => (r.label.key !== key ? r : { ...r, cells: r.cells.map((c, i) => cells[t.columns[i].key] ?? c) })) })),
});
const item = (of: DataAnalysisResult) => ({ id: "i", kind: "analysis", result: of }) as unknown as AnalysisItem;
const judge = (of: DataAnalysisResult, text: string, patch = {}, kind: HypothesisKind = "research") => {
  const linked = resolve([{ ...newLink("i"), ...patch }], [item(of)], text, "en", kind);
  return { asks: needsDirection(linked[0], text), decision: decide(kind, linked, text), keys: linked[0].chosen.map((f) => f.key) };
};
/** The link of the deputy is clear, and no difference is. */
const alike = result.tables.find((t) => t.id === "pair_differences")!.rows.reduce((of, r) => put(of, "pair_differences", r.label.key, { p: 0.2, p_holm: 0.6 }), result);

const TEXTS = [
  "The relationship of climate with stress is stronger for the deputy",
  "Climate matters for stress above all for the deputy",
  "The relationship of climate with stress differs between manager and deputy",
  "The climate of the deputy is related to the stress of the deputy",
  "Climate is related to stress for both the manager and the deputy",
  "The higher the climate of the deputy, the lower the stress of the deputy",
  "There is a significant difference in stress between manager and deputy",
  "علاقة climate مع stress أقوى عند manager منها عند deputy",
  "توجد علاقة ذات دلالة إحصائية بين climate (deputy) و stress (deputy)",
  "Is the relationship of climate with stress stronger for the deputy?",
  "",
];
const DIFFERENCE = "difference:own|V3a|V3b";
const LINK = "link:own|V5b|V3b";
const STRONGER = TEXTS[0];

describe("a hypothesis about the two people of a pair", () => {
  it.each(TEXTS)("gets no decision before the person says which test decides: %s", (text) => {
    for (const of of [result, alike])
      for (const kind of ["research", "null"] as const) {
        const linked = resolve([newLink("i")], [item(of)], text, "en", kind);
        expect(decide(kind, linked, text)).toEqual({ kind: "untested", good: 0, total: 0, open: true });
        // What is settled before the names are translated keeps it open too.
        const settled = settledLinks({ text, kind, results: [newLink("i")] }, [item(of)], "en");
        expect(decide(kind, resolve(settled, [item(of)], text, "en", kind), text)).toMatchObject({ kind: "untested", open: true });
      }
  });

  it("gets none either while another result stands beside it, or when the chosen test is gone from a newer result", () => {
    const other = { ...item(samples.regression as unknown as DataAnalysisResult), id: "o" };
    const linked = resolve([{ ...newLink("o"), findings: findingsOf(other.result, "en").map((f) => f.key) }, newLink("i")], [other, item(result)], STRONGER, "en", "research");
    expect(decide("research", linked, STRONGER)).toMatchObject({ kind: "untested", open: true });
    expect(judge(result, STRONGER, { findings: ["difference:own|gone|gone"] }).decision).toMatchObject({ kind: "untested", open: true });
  });

  it.each(TEXTS)("asks for whom it should be stronger where a difference decides: %s", (text) => {
    const own = { findings: [DIFFERENCE] };
    expect(judge(result, text, own)).toMatchObject({ asks: true, decision: { kind: "undecided", stronger: true } });
    // It is stronger for the deputy, which is the negative direction.
    expect(judge(result, text, { ...own, expected: -1 }).decision.kind).toBe("supported");
    expect(judge(result, text, { ...own, expected: 1 }).decision.kind).toBe("opposite");
    expect(judge(result, text, { ...own, expected: 0 }).decision.kind).toBe("supported");
    for (const expected of [null, 0, 1, -1]) expect(judge(alike, text, { ...own, expected }).decision.kind).toBe("unsupported");
  });

  it("goes by the link of one person where the person says so, and names the difference that was left out", () => {
    const text = "The climate of the deputy is related to the stress of the deputy";
    expect(judge(alike, text, { findings: [LINK] })).toMatchObject({ asks: false, decision: { kind: "supported", good: 1, total: 1 } });
    for (const said of [text, STRONGER, "Climate matters above all for the deputy"]) {
      const linked = resolve([{ ...newLink("i"), findings: [LINK] }], [item(alike)], said, "en", "research");
      expect(leftOut(linked, said).map((f) => f.key)).toEqual([DIFFERENCE]);
      const h = { id: "h", kind: "research" as const, text: said, results: [], comment: "" };
      expect(decisionRow("H1", h, linked, "en", documentText("en", false)).at(-1)).toMatch(/^Supported \(the difference between the two people is another test, not counted here\)/);
    }
    // Both people, each by their own link.
    expect(judge(alike, TEXTS[4], { findings: [LINK, "link:own|V5a|V3a"] }).decision).toMatchObject({ kind: "supported", good: 2 });
  });

  it("takes the direction for the difference alone where a link stands beside it", () => {
    const up = put(result, "pair_links", "own|V5b|V3b", { b: 0.7 });
    for (const of of [result, up]) expect(judge(of, STRONGER, { findings: [DIFFERENCE, LINK], expected: -1 }).decision).toMatchObject({ kind: "supported", good: 2 });
  });

  it("counts a relationship that turns round between the two for neither of them", () => {
    let turned = put(result, "pair_differences", "own|V4a|V4b", { b_first: 0.6, b_second: -0.05, diff: 0.65, p: 0.001, p_holm: 0.002 });
    turned = put(turned, "pair_links", "own|V5a|V4a", { b: 0.6, p: 0.001 });
    const trust = { findings: ["difference:own|V4a|V4b"] };
    expect(judge(turned, STRONGER, { findings: [DIFFERENCE, ...trust.findings], expected: -1 }).decision).toMatchObject({ kind: "partly", good: 1, total: 2 });
    // Also alone, and whichever of them was chosen before the data changed.
    for (const expected of [1, -1]) expect(judge(turned, STRONGER, { ...trust, expected }).decision.kind).toBe("unsupported");
    expect(judge(turned, STRONGER, { ...trust, expected: 0 }).decision.kind).toBe("supported");
  });

  it("forgets the direction when another test is ticked, because it means something else there", () => {
    const all = findingsOf(result, "en");
    const link = { ...newLink("i"), findings: [LINK], expected: -1 as const };
    expect(withTests(link, all, [DIFFERENCE])).toMatchObject({ findings: [DIFFERENCE], expected: null });
    expect(judge(result, STRONGER, withTests(link, all, [DIFFERENCE])).decision.kind).toBe("undecided");
    const other = findingsOf(samples.regression as unknown as DataAnalysisResult, "en");
    expect(withTests(link, other, [other[0].key]).expected).toBe(-1);
  });

  it("still shows the numbers beside a question and in a reply to a comment", () => {
    expect(judge(result, "What goes with stress above all for the deputy, climate or trust?", {}, "question").keys.length).toBeGreaterThan(0);
    // The kind that the person chose counts, and not how the words look.
    expect(judge(result, "The climate of the deputy is related to the stress of the deputy", {}, "question").keys.length).toBeGreaterThan(0);
    expect(findingsFor(findingsOf(result, "en"), "Please report the B of climate for the deputy").length).toBeGreaterThan(0);
  });

  it("says nothing of a pair whose names are gone from the file", () => {
    const broken = { ...result, tables: result.tables.filter((t) => t.id !== "pair_rest") };
    expect(findingsOf(broken, "en")).toEqual([]);
  });
});
