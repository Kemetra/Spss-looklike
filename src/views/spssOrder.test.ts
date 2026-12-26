import { describe, expect, it } from "vitest";
import type { AnalysisKind, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";

const word = (key: string) => ({ key, names: [] });
const column = (key: string, name: string) => ({ key, names: [name] });

const table = (id: string, columns: string[], rows: [string, ...(number | null)[]][]): ResultTable => ({
  id,
  subject: null,
  columns: columns.map(word),
  rows: rows.map(([key, ...cells]) => ({ label: key.startsWith("V") ? column(key, key.toLowerCase()) : word(key), cells })),
});

const result = (analysis: AnalysisKind, tables: ResultTable[]): DataAnalysisResult => ({
  analysis,
  method: "pearson",
  outcome: "Score",
  group: "Sex",
  tables,
  notes: [],
  completeRows: false, preparation: { codings: [], reversed: [], scores: [] },
  missingCodes: [],
  rowsUsed: 18,
  rowsTotal: 20,
  fileName: "a.csv",
  sheet: null,
  fileSha256: "0123456789abcdef",
  rVersion: "4.6.2",
  appVersion: "0.1.0",
  ranAt: "2026-12-24T22:00:00Z",
});
const titles = (r: DataAnalysisResult, locale: "en" | "ar" = "en") => buildReport(r, locale).tables.map((t) => t.title);

const twoGroups = result("compare_groups", [
  table("group_stats", ["n", "mean", "sd", "se"], [["V2=1", 9, 3, 1, 0.5], ["V2=2", 9, 4, 1, 0.5]]),
  table("t_test", ["t", "df", "p", "diff", "se_diff", "ci_low", "ci_high"], [
    ["welch", -2.5, 15.5, 0.02, -1, 0.4, -1.9, -0.1],
    ["equal", -2.6, 16, 0.03, -1, 0.4, -1.8, -0.2],
  ]),
  table("effect_size", ["value", "ci_low", "ci_high"], [["cohen_d", -1, -2, 0]]),
  table("levene", ["f", "df1", "df2", "p"], [["levene", 0.7, 1, 16, 0.42]]),
]);

describe("tables in SPSS's order", () => {
  it("shows two groups as SPSS does, with the equal-variances row first", () => {
    expect(titles(twoGroups)).toEqual(["Group Statistics", "Independent Samples Test", "Independent Samples Effect Sizes"]);
    const test = buildReport(twoGroups, "en").tables[1];
    expect(test.headers.slice(1)).toEqual([
      "F (Levene)", "Sig. (Levene)", "t", "df", "Sig. (2-tailed)", "Mean Difference", "Std. Error Difference", "95% CI, Lower", "95% CI, Upper",
    ]);
    expect(test.rows[0]).toEqual(["Equal variances assumed", "0.700", ".420", "-2.600", "16", ".030", "-1.000", "0.400", "-1.800", "-0.200"]);
    expect(test.rows[1].slice(0, 5)).toEqual(["Equal variances not assumed (Welch)", "", "", "-2.500", "15.500"]);
  });

  it("still takes the sentence from the Welch row, and says so", () => {
    const report = buildReport(twoGroups, "en");
    expect(report.paragraphs[0]).toContain("p = .020");
    expect(report.footnotes.join(" ")).toContain("The sentence uses the row “Equal variances not assumed (Welch)”");
  });

  it("draws the average of each group, and keeps the numbers behind the drawing out of the tables", () => {
    const drawn = { ...twoGroups, tables: [...twoGroups.tables, table("group_ranges", ["mean", "ci_low", "ci_high"], [["V2=1", 3, 2.2, 3.8], ["V2=2", 4, 3.2, 4.8]])] };
    const report = buildReport(drawn, "en");
    expect(report.tables.map((t) => t.title)).toEqual(titles(twoGroups));
    expect(report.figures).toMatchObject([{ type: "forest", none: null, rows: [{ value: 3, low: 2.2, high: 3.8 }, { value: 4, low: 3.2, high: 4.8 }] }]);
    // A result saved before that table was made shows the spread of the answers, and says that it is no interval.
    const older = buildReport(twoGroups, "en").figures;
    expect(older).toMatchObject([{ type: "forest", none: null, rows: [{ value: 3, low: 2, high: 4 }, { value: 4, low: 3, high: 5 }] }]);
    expect(older?.[0].caption).toContain("no confidence interval");
  });

  it("gives Arabic tables their SPSS name too", () => {
    expect(titles(twoGroups, "ar")[0]).toBe("إحصاءات المجموعات (Group Statistics)");
  });

  it("orders three or more groups as SPSS does", () => {
    const one = (id: string) => table(id, ["p"], [["x", 0.5]]);
    const r = result("compare_groups", ["group_stats", "welch_anova", "games_howell", "anova", "tukey", "effect_size", "levene"].map(one));
    expect(titles(r)).toEqual([
      "Descriptives",
      "Tests of Homogeneity of Variances",
      "ANOVA",
      "ANOVA Effect Sizes",
      "Robust Tests of Equality of Means",
      "Multiple Comparisons: Tukey HSD",
      "Multiple Comparisons: Games-Howell",
    ]);
  });

  it("puts Scheffé after Tukey", () => {
    const one = (id: string) => table(id, ["p"], [["x", 0.5]]);
    const r = result("compare_groups", ["group_stats", "scheffe", "anova", "tukey", "games_howell"].map(one));
    expect(titles(r).slice(-3)).toEqual(["Multiple Comparisons: Tukey HSD", "Multiple Comparisons: Scheffé", "Multiple Comparisons: Games-Howell"]);
  });

  it("does not name the effect size of ranks or categories after a t-test or an ANOVA", () => {
    const one = (id: string) => table(id, ["value"], [["x", 0.5]]);
    expect(titles(result("compare_groups", ["group_ranks", "mann_whitney", "effect_size"].map(one)))).toEqual(["Ranks", "Mann-Whitney test", "Effect size"]);
    expect(titles(result("association", ["crosstab", "expected_counts", "chi_square", "effect_size"].map(one)), "ar")[1]).toBe("التكرارات المتوقعة لو لم توجد علاقة");
  });

  it("puts r, its p-value and N together for every pair of columns", () => {
    const pairs = table("correlation_pairs", ["r", "ci_low", "ci_high", "p", "n"], [["pair", 0.5, 0.1, 0.8, 0.0001, 17]]);
    pairs.rows[0].label = { key: "V1|V2", names: ["v1", "v2"] };
    const r = result("correlation", [table("correlation_descriptives", ["mean", "sd", "n"], [["V1", 1, 2, 18], ["V2", 3, 4, 17]]), pairs]);
    const [first, matrix, detail] = buildReport(r, "en").tables;
    expect([first.title, matrix.title, detail.title]).toEqual(["Descriptive Statistics", "Correlations", "Correlation details"]);
    expect(matrix.headers).toEqual(["", "v1", "v2"]);
    expect(matrix.rows).toEqual([
      ["v1: Pearson Correlation", "1", "0.500"],
      ["Sig. (2-tailed)", "", "< .001"],
      ["N", "18", "17"],
      ["v2: Pearson Correlation", "0.500", "1"],
      ["Sig. (2-tailed)", "< .001", ""],
      ["N", "17", "17"],
    ]);
  });

  it("lists the factors before the regression tables", () => {
    const r = result("regression", [
      table("model", ["r", "r2", "adj_r2", "see", "n"], [["model", 0.5, 0.25, 0.2, 1, 18]]),
      table("anova", ["f", "p"], [["regression", 5, 0.03]]),
      table("coefficients", ["b", "se", "beta", "t", "p", "ci_low", "ci_high", "vif", "tolerance"], [
        ["constant", 1, 1, null, 1, 0.3, 0, 2, null, null],
        ["V1", 1, 1, 0.5, 1, 0.03, 0, 2, 1.25, 0.8],
        ["V3", 1, 1, 0.5, 1, 0.03, 0, 2, 1.25, 0.8],
      ]),
    ]);
    const tables = buildReport(r, "en").tables;
    expect(tables.map((t) => t.title)).toEqual(["Variables Entered/Removed", "Model Summary", "ANOVA", "Coefficients"]);
    expect(tables[0].rows).toEqual([["1", "v1, v3", "", "Enter"]]);
    expect(tables[3].headers.slice(-2)).toEqual(["Tolerance", "VIF"]);
    const robust = { ...r, robust: true, tables: [...r.tables, table("robust_test", ["f", "p"], [["regression", 4, 0.04]])] };
    expect(buildReport(robust, "ar").tables.map((t) => t.title)[3]).toBe("اختبار النموذج كله بأخطاء متينة (HC3)");
  });

  it("splits the questionnaire items into SPSS's two tables", () => {
    const r = result("reliability", [
      table("reliability", ["alpha", "ci_low", "ci_high", "alpha_std", "items"], [["scale", 0.8, 0.7, 0.9, 0.81, 2]]),
      table("items", ["mean", "sd", "item_total_r", "alpha_if_deleted", "n", "scale_mean", "scale_var"], [["V1", 3, 1, 0.6, 0.7, 18, 9, 4]]),
    ]);
    const tables = buildReport(r, "en").tables;
    expect(tables.map((t) => t.title)).toEqual(["Case Processing Summary", "Reliability Statistics", "Item Statistics", "Item-Total Statistics"]);
    expect(tables[0].rows).toEqual([["Valid", "18", "90.0"], ["Excluded", "2", "10.0"], ["Total", "20", "100.0"]]);
    expect(tables[1].headers.slice(1, 4)).toEqual(["Cronbach's Alpha", "Cronbach's Alpha Based on Standardized Items", "N of Items"]);
    expect(tables[3].headers.slice(1)).toEqual([
      "Scale Mean if Item Deleted", "Scale Variance if Item Deleted", "Corrected Item-Total Correlation", "Cronbach's Alpha if Item Deleted",
    ]);
  });

  it("shows a list saved before these numbers existed, without empty columns", () => {
    const old = result("reliability", [table("items", ["mean", "sd", "item_total_r"], [["V1", 3, 1, 0.6]])]);
    const last = buildReport(old, "en").tables.at(-1);
    expect(last?.headers).toEqual(["", "Corrected Item-Total Correlation"]);
  });

  it("shows the tables of the axes after the known ones, with the level as a word and not as a number for Excel", () => {
    const prepared = {
      ...result("item_table", [table("axis_scores", ["mean", "weight", "level"], [["V1", 4.4, 88, 5]])]),
      preparation: { codings: [], reversed: [], scores: [{ name: "v1", items: 3, min: 1, max: 5, minAnswered: 2, partial: 0, unscored: 0 }] },
    };
    const [axes] = buildReport(prepared, "en").tables;
    expect(axes.headers).toEqual(["", "Mean", "Relative weight %", "Level"]);
    expect(axes.rows).toEqual([["v1", "4.400", "88.0", "very high"]]);
    expect(axes.numbers).toEqual([[4.4, 88, null]]);
  });
});
