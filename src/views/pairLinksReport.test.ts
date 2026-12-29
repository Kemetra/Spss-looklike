import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf } from "./findings";
import { pairDifferences, rolesIn } from "./pairLinksReport";
import { pairs, people } from "./testData/pairs";
import samples from "./testData/sampleResults.json";
import { withoutReport } from "./withoutReport";

/** Invented branches: stress goes with climate more for the deputy, and with trust more for the manager. */
const result = samples.pair_links as unknown as DataAnalysisResult;
const words = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => buildReport(r, locale).paragraphs.join("\n");
/** The same result with other numbers in one row of a table. */
const put = (r: DataAnalysisResult, id: string, row: string, cells: Record<string, number>): DataAnalysisResult => ({
  ...r,
  tables: r.tables.map((t) => (t.id === id ? { ...t, rows: t.rows.map((x) => (x.label.key === row ? { ...x, cells: x.cells.map((c, i) => cells[t.columns[i].key] ?? c) } : x)) } : t)),
});

describe("the report of a relationship of two people", () => {
  it("names what both have by its own name, and who is who", () => {
    expect(rolesIn("trust (head)", "trust (deputy)")).toEqual({ name: "trust", roles: ["head", "deputy"] });
    expect(rolesIn("trust (head)", "care (deputy)").name).toBeNull();
    expect(rolesIn("trust", "care")).toEqual({ name: null, roles: ["trust", "care"] });
    expect(buildReport(result, "en").title).toBe("Is a relationship stronger for one of the two people of a pair?: stress");
  });

  it("says for whom it is stronger only from the test of the difference", () => {
    expect(words(result)).toMatch(/own “climate” with their “stress” is stronger for “deputy” than for “manager”/);
    expect(words(result)).toMatch(/own “trust” with their “stress” is stronger for “manager” than for “deputy”/);
    expect(words(result)).toMatch(/no sufficient evidence that the relationship of the other person's “climate” with “stress” differs/);
    expect(words(result, "ar")).toMatch(/“climate”|«climate»/);
    // Clear for the manager alone, and no clear difference: that is said to be no evidence.
    expect(buildReport(result, "en").cautions).toEqual([expect.stringMatching(/clear for one of the two people and not for the other: the other person's “climate” with “stress”\. That is no evidence/)]);
  });

  it("goes by the corrected p and not by the usual one", () => {
    const [, trust] = pairDifferences(put(result, "pair_differences", "own|V4a|V4b", { p: 0.01, p_holm: 0.07 }));
    expect(trust.clear).toBe(false);
    // An interval beside it can leave out zero, so the text says which p it is.
    expect(words(result)).toMatch(/p = \.018 after Holm\)/);
    expect(words(result, "ar")).toMatch(/بعد تصحيح هولم\)/);
  });

  it("speaks of two directions only where both of them are clear", () => {
    const turned = put(put(result, "pair_differences", "own|V4a|V4b", { b_second: 0.3 }), "pair_links", "own|V5b|V4b", { b: 0.3, p: 0.001 });
    expect(words(turned)).toMatch(/“trust” with their “stress” differs between “manager” and “deputy”: it goes one way for the first and the other way for the second/);
    const unclear = put(put(result, "pair_differences", "own|V4a|V4b", { b_second: 0.02 }), "pair_links", "own|V5b|V4b", { b: 0.02, p: 0.8 });
    expect(words(unclear)).toMatch(/“trust” with their “stress” differs between “manager” and “deputy” \(/);
    expect(words(unclear)).not.toMatch(/the other way/);
    // No side is the stronger one then, so a hypothesis with a direction gets none either.
    for (const r of [turned, unclear]) expect(findingsOf(r, "en").find((f) => f.key === "difference:own|V4a|V4b")!.sign).toBe(0);
  });

  it("puts the differences first among the findings, and the links of each person beside them", () => {
    const found = findingsOf(result, "en");
    expect(found.filter((f) => f.main).map((f) => f.key)).toEqual(["difference:own|V3a|V3b", "difference:own|V4a|V4b", "difference:other|V3b|V3a", "difference:other|V4b|V4a"]);
    expect(found.filter((f) => f.key.startsWith("link:")).length).toBe(8);
    expect(found[0].directions).toEqual(["Stronger for “deputy”", "Stronger for “manager”"]);
    expect(found[0].sign).toBe(-1);
  });
});

const form = (data: typeof pairs, patch: Partial<Choices> = {}) => readChoices(data, { ...NO_CHOICES, kind: "pair_links", ...patch });
describe("the form", () => {
  it("lists what both people have, by the column of the first person", () => {
    const { more } = form(pairs, { outcome: "S2a" });
    expect(more!.outcomes.map((c) => c.key)).toEqual(expect.arrayContaining(["S1a", "S2a", "V8a"]));
    expect([...more!.outcomes, ...more!.listed].filter((c) => !/a$/.test(c.key))).toEqual([]);
    expect(more!.listed.map((c) => c.key)).not.toContain("S2a");
  });

  it("asks for the second person by itself", () => {
    expect(form(pairs, { outcome: "S2a", chosen: ["S1a", "V8a"] }).request).toMatchObject({ outcome: "S2a", further: { others: ["S2b"] }, variables: ["S1a", "S1b", "V8a", "V8b"] });
    expect(form(pairs, { outcome: "S2a" }).request).toBeNull();
  });

  it("offers nothing where each person has a row, or one of the two gave no answer", () => {
    expect(form(people, { outcome: "V8", chosen: ["V8"] }).more!.outcomes).toEqual([]);
    expect(form(people, { outcome: "V8", chosen: ["V8"] }).request).toBeNull();
    const without = { ...pairs, columns: pairs.columns.filter((c) => c.key !== "S1b") };
    expect(form(without, { outcome: "S2a", chosen: ["S1a"] }).request).toBeNull();
  });
});

it("keeps the difference in the list of what one result says without a report", () => {
  expect(JSON.stringify(withoutReport(result, result, "en"))).toContain("0.474");
});
