import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { findingsOf, testKey } from "./findings";
import { manovaTerms } from "./manovaReport";
import { partsOf, sourcesOf } from "./references";
import { withoutReport } from "./withoutReport";
import samples from "./testData/sampleResults.json";

const usual = samples.manova as unknown as DataAnalysisResult;
const two = samples.manova_two as unknown as DataAnalysisResult;
/** The same result with another number in some rows of a column. */
const put = (result: DataAnalysisResult, id: string, row: (key: string) => boolean, column: string, value: number): DataAnalysisResult => ({
  ...result,
  tables: result.tables.map((t) => (t.id === id ? { ...t, rows: t.rows.map((r) => (row(r.label.key) ? { ...r, cells: r.cells.map((c, i) => (t.columns[i].key === column ? value : c)) } : r)) } : t)),
});
/** The same result with a result that is not equally spread in the groups. */
const uneven = (r: DataAnalysisResult) => put(r, "manova_levene", (k) => k === "V17", "p_median", 0.01);
const words = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => buildReport(r, locale).paragraphs.join(" ");
const noted = (r: DataAnalysisResult, code: string, key = "", names: string[] = []) => ({ ...r, notes: [...r.notes, { code, detail: { key, names } }] });

const column = (key: string, words: string[] = [], categorical = false): DataColumn => ({
  key, name: key, description: null, kind: words.length > 0 ? "text" : "numeric", valid: 60, missing: 0, distinct: words.length || (categorical ? 3 : 40), strayText: [], categorical: categorical || words.length > 0, labelled: false, suspectCodes: [], origin: null,
  answers: words.map((w, i) => ({ value: i + 1, text: w, count: 10 })),
}) as DataColumn;
const data = {
  token: "t", fileName: "f.csv", rows: 60, sheet: null, sheets: [], encoding: null, sha256: "x", preview: [],
  columns: [column("V1", ["a", "b"]), column("V2", ["c", "d", "e"]), column("V3", ["f", "g"]), column("V4"), column("V5"), column("V6"), column("V7", [], true)],
} as unknown as DatasetSummary;
const read = (choices: Partial<Choices>) => readChoices(data, { ...NO_CHOICES, kind: "manova", ...choices });

describe("several results at once", () => {
  it("asks for groups and two results, and takes one more column of groups at most", () => {
    expect(read({ chosen: ["V4", "V5"] }).request).toBeNull();
    expect(read({ group: "V1", chosen: ["V4"] }).request).toBeNull();
    expect(read({ group: "V1", chosen: ["V4", "V5"] }).request).toMatchObject({ analysis: "manova", group: "V1", variables: ["V4", "V5"], outcome: null });
    expect(read({ group: "V1", chosen: ["V4", "V5"], others: ["V2", "V6"] }).request).toMatchObject({ further: { others: ["V2", "V6"] } });
    const crowded = read({ group: "V1", chosen: ["V4", "V5"], others: ["V2", "V3"] });
    expect(crowded.more?.crossed).toEqual(["V2", "V3"]);
    expect(crowded.request).toBeNull();
  });

  it("asks what numbers of a few kinds mean before it holds them constant", () => {
    const start: Partial<Choices> = { group: "V1", chosen: ["V4", "V5"], others: ["V2", "V7"] };
    expect(read(start).askRole.map((c) => c.key)).toEqual(["V7"]);
    expect(read(start).request).toBeNull();
    expect(read({ ...start, roles: { V7: "amount" } }).request).not.toBeNull();
    expect(read({ ...start, roles: { V7: "code" } }).request).toBeNull();
  });

  it("leads with Pillai's trace, and with Johansen's and Welch's tests where the spreads differ", () => {
    expect(words(usual)).toContain("Pillai's V = 0.116, F(6, 232) = 2.389, p = .029");
    expect(testKey(usual)).toBe("manova");
    // A disagreement alone changes nothing: without unequal spreads the usual test is the better one.
    const apart = put(usual, "manova_tests", (k) => k.endsWith("|welch"), "p", 0.2);
    expect(manovaTerms(apart)[0]).toMatchObject({ split: false, clear: true });
    expect(testKey(apart)).toBe("manova");
    const split = uneven(apart);
    expect(manovaTerms(split)[0]).toMatchObject({ split: true, clear: false });
    expect(words(split)).toMatch(/There is no sufficient evidence that the groups of “Study year” differ[^.]*\(Johansen, F\(6, 77.258\).*Two tests disagree here/);
    expect(words(split, "ar")).toMatch(/لا توجد أدلة كافية على أن مجموعات «Study year» تختلف.*يختلف اختباران هنا/);
    expect(words(split)).toContain("“Mean satisfaction” (Welch, F(2, 76.772) = 6.960, p = .005)");
    expect(words(split)).not.toContain("little harm");
    expect(findingsOf(split, "en")[0]).toMatchObject({ clear: false, main: true });
    expect(findingsOf(split, "en").find((f) => f.key.endsWith("V19"))!.stat).toContain("F(2, 76.772)");
    expect(testKey(split)).toBe("manova_unequal");
    expect(sourcesOf(split)).toEqual(expect.arrayContaining(["johansen", "welchAnova", "olson"]));
    expect(partsOf(usual).flatMap((c) => c.sources)).toEqual(expect.arrayContaining(["johansen", "box", "holm"]));
  });

  it("shows the test that the text follows when some people are left out, and no held column", () => {
    const apart = uneven(put(usual, "manova_tests", (k) => k.endsWith("|welch"), "p", 0.2));
    const rows = withoutReport(apart, usual, "en").tables[0].rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(["Study year", "2.806", ".200", expect.any(String), "2.389", ".029", expect.any(String)]);
    expect(rows[0][3]).not.toBe(rows[0][6]);
    expect(withoutReport(two, two, "en").tables[0].rows.map((r) => r[0]).sort()).toEqual(["Gender", "Gender × Study year", "Study year"]);
  });

  it("does not read one result into the whole, nor the whole into one result", () => {
    const none = put(usual, "manova_follow", () => true, "p_holm", 0.4);
    expect(words(none)).toContain("No single result shows a clear difference on its own");
    const alone = put(put(usual, "manova_tests", () => true, "p", 0.3), "manova_follow", (k) => k.endsWith("V19"), "p_holm", 0.01);
    expect(buildReport(alone, "en").cautions!.join(" ")).toContain("On its own, “Mean satisfaction”");
    // The mix that sets the groups apart is not described where nothing sets them apart.
    expect(words(alone)).not.toContain("mix of the results");
  });

  it("puts the change of one grouping with the other first, and never takes a held column for a question", () => {
    expect(testKey(two)).toBe("mancova");
    expect(manovaTerms(two).filter((t) => t.held).map((t) => t.names)).toEqual([["Age"]]);
    expect(buildReport(two, "en").title).toContain("Gender × Study year");
    expect(buildReport(two, "en").paragraphs[0]).toContain("changes with “Study year”, with “Age” held constant");
    expect(findingsOf(two, "en").filter((f) => f.main)).toHaveLength(3);
    const changes = put(two, "manova_tests", (k) => k.startsWith("V1|V3|"), "p", 0.001);
    expect(words(changes)).toContain("The difference does not change clearly in any single result");
    const inOne = put(changes, "manova_follow", (k) => k === "V1|V3|V19", "p_holm", 0.001);
    expect(words(inOne)).toContain("One by one, the difference changes clearly in “Mean satisfaction”");
    expect(words(inOne, "ar")).toContain("يتغير الفرق بوضوح في «Mean satisfaction»");
    expect(words(changes)).toContain("are averages that may describe no group well");
    expect(words(put(two, "manova_slopes", () => true, "p", 0.01))).toContain("does not go with the results in the same way in every group: “Age”");
  });

  it("says which of two groups is higher only where nothing else is in the model", () => {
    const groups = ["First", "Second"];
    const pair = { ...usual, tables: usual.tables.map((t) => (t.id === "manova_stats" ? { ...t, rows: t.rows.filter((r) => groups.includes(r.label.names[0])) } : t)) };
    const ease = findingsOf(pair, "en").find((f) => f.key.endsWith("V17"))!;
    // 3.39 in the first group and 3.32 in the second.
    expect(ease.sign).toBe(-1);
    expect(ease.directions?.[0]).toBe("“First” is higher");
    expect(findingsOf(two, "en").every((f) => f.directions === null)).toBe(true);
  });

  it("warns of what disturbs the tests", () => {
    const crossed = uneven(noted(two, "uneven_groups"));
    expect(buildReport(crossed, "en").cautions!.join(" ")).toMatch(/not equally spread in them: “Mean ease”.*too many differences where the small groups are the widely spread ones/);
    expect(words(uneven(two))).toContain("nearly the same size, so this usually does little harm");
    // Groups too small for Johansen's test: the tests of each result alone still allow for the spreads.
    const small = noted({ ...usual, tables: usual.tables.map((t) => (t.id === "manova_tests" ? { ...t, rows: t.rows.filter((r) => !r.label.key.endsWith("|welch")) } : t)) }, "uneven_groups");
    expect(buildReport(uneven(small), "en").cautions!.join(" ")).toContain("With these groups there is no dependable test");
    expect(testKey(uneven(small))).toBe("manova");
    expect(partsOf(uneven(small)).flatMap((c) => c.sources)).toContain("welchAnova");
    expect(words(noted(usual, "far_people", "3"))).toContain("very unusual for their group: 3");
    expect(words(noted(usual, "results_alike", "V17|V18", ["Mean ease", "Mean interaction"]))).toContain("“Mean ease” and “Mean interaction”");
    const flat = { ...usual, tables: usual.tables.filter((t) => t.id !== "manova_box") };
    expect(buildReport(noted(flat, "box_left_out"), "en").footnotes.join(" ")).toContain("Box's test cannot be calculated here");
  });
});
