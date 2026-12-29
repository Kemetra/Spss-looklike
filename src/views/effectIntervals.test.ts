import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { withoutEmptyIntervals } from "./emptyInterval";
import { findingsOf } from "./findings";
import samples from "./testData/sampleResults.json";
import { vivaQuestions } from "./viva";

const table = (id: string, columns: string[], rows: [string, string[], (number | null)[]][]): ResultTable => ({
  id,
  subject: null,
  columns: columns.map((key) => ({ key, names: [] })),
  rows: rows.map(([key, names, cells]) => ({ label: { key, names }, cells })),
});
const result = (parts: Partial<DataAnalysisResult>): DataAnalysisResult => ({
  analysis: "compare_groups",
  method: "pearson",
  outcome: "Score",
  group: "Team",
  tables: [],
  notes: [],
  completeRows: false,
  robust: false,
  missingCodes: [],
  preparation: { codings: [], reversed: [], scores: [] },
  rowsUsed: 23,
  rowsTotal: 30,
  fileName: "a.xlsx",
  sheet: null,
  fileSha256: "0123456789abcdef",
  rVersion: "4.6.2",
  appVersion: "0.1.0",
  ranAt: "2026-12-24T22:00:00Z",
  ...parts,
});
const plain = (s: string | undefined) => s?.replace(/\u200e/g, "");

const ranks = (cells: (number | null)[], columns = ["value", "ci_low", "ci_high"]) =>
  result({
    tables: [
      table("group_ranks", ["n", "mean_rank"], [["g=1", ["A"], [30, 25]], ["g=2", ["B"], [30, 36]]]),
      table("mann_whitney", ["u", "z", "p", "p_exact"], [["mann_whitney", [], [285, -2.4, 0.015, null]]]),
      table("effect_size", columns, [["rank_biserial", [], cells]]),
    ],
  });
const factorial = (ends: (number | null)[]) =>
  result({
    analysis: "factorial",
    tables: [
      table("between_effects", ["ss", "df", "ms", "f", "p", "partial_eta2", "effect_low", "effect_high"], [
        ["g", ["Team"], [12, 2, 6, 5.1, 0.009, 0.152, ...ends]],
        ["error", [], [67, 57, 1.2, null, null, null, null, null]],
      ]),
    ],
  });

describe("the intervals of the effect sizes", () => {
  it("stand in the results chapter after the size of a rank test", () => {
    const [found] = findingsOf(ranks([-0.367, -0.59, -0.08]), "en");
    expect([plain(found.size), plain(found.interval)]).toEqual(["r_rb = -0.367", "95% CI [-0.590, -0.080]"]);
  });

  it("stand beside the partial eta squared of their own test", () => {
    expect(plain(findingsOf(factorial([0.012, 0.299]), "en")[0].stat)).toBe("F(2, 57) = 5.100, ηp² = 0.152, 95% CI [0.012, 0.299], p = .009");
  });

  it("are left out for a result that was saved before they existed", () => {
    expect(findingsOf(ranks([-0.367], ["value"]), "en")[0].interval).toBeUndefined();
    expect(plain(findingsOf(factorial([null, null]), "en")[0].stat)).toBe("F(2, 57) = 5.100, ηp² = 0.152, p = .009");
    expect(buildReport(ranks([-0.367], ["value"]), "en").footnotes.join(" ")).not.toContain("without an interval");
  });

  it("are not shown as [0, 0] beside an eta squared above it, which would read as proof of no difference", () => {
    const groups = ["A", "B", "C"].map((g, i): [string, string[], number[]] => [`g=${i}`, [g], [20, 3 + i / 1000, 1, 0.2, 2.5, 3.5]]);
    const three = (ends: [number, number]) =>
      result({
        tables: [
          table("group_stats", ["n", "mean", "sd", "se", "ci_low", "ci_high"], groups),
          table("welch_anova", ["f", "df1", "df2", "p"], [["welch", [], [0.01, 2, 38, 0.99]]]),
          table("effect_size", ["value", "ci_low", "ci_high"], [["eta_squared", [], [0.0004, ...ends]]]),
        ],
      });
    const saved = three([0, 0]);
    const row = (r: DataAnalysisResult) => buildReport(r, "en").tables.flatMap((t) => t.rows).find((x) => x[0] === "Eta-squared")!;
    expect(plain(row(three([0, 0.02])).join("|"))).toMatch(/0\.020$/);
    expect(plain(row(saved).join("|"))).not.toMatch(/\|0?\.?0+\|/);
    for (const locale of ["en", "ar"] as const) expect(buildReport(saved, locale).footnotes.join(" ")).toContain(locale === "en" ? "This does not prove that there is no difference." : "وهذا لا يثبت عدم وجود فرق.");
    expect(findingsOf(saved, "en")[0].interval).toBeUndefined();
    expect(plain(findingsOf(three([0, 0.02]), "en")[0].interval)).toContain("[0.000, 0.020]");
    // What was saved stays as it is.
    expect(saved.tables[2].rows[0].cells).toEqual([0.0004, 0, 0]);
    // A value of 0 lies inside [0, 0].
    const none = { ...saved, tables: [table("effect_size", ["value", "ci_low", "ci_high"], [["eta_squared", [], [0, 0, 0]]])] };
    expect(withoutEmptyIntervals(none)).toBe(none);
    const several = result({ analysis: "outcomes", tables: [table("outcome_tests", ["f", "eta_squared", "effect_low", "effect_high"], [["y", ["Y"], [0.01, 0.0004, 0, 0]], ["z", ["Z"], [4, 0.1, 0.01, 0.2]]])] });
    expect(withoutEmptyIntervals(several).tables[0].rows.map((r) => r.cells.slice(2))).toEqual([[null, null], [0.01, 0.2]]);
    expect(buildReport(several, "en").footnotes.join(" ")).toContain("This does not prove that there is no difference.");
  });

  it("are not shown for the agreement of raters where they turn round", () => {
    const at = (single: [number, number], average: [number, number]) => {
      const of = structuredClone(samples.raters_amounts) as unknown as DataAnalysisResult;
      const icc = of.tables.find((t) => t.id === "icc")!;
      [single, average].forEach((ends, i) => ends.forEach((v, e) => (icc.rows[i].cells[icc.columns.findIndex((c) => c.key === (e ? "ci_high" : "ci_low"))] = v)));
      return of;
    };
    const turned = at([-1.09, 0.84], [23.76, 0.91]);
    const saved = structuredClone(turned);
    for (const locale of ["en", "ar"] as const) {
      const report = buildReport(turned, locale);
      const words = JSON.stringify(report).replace(/\\?u200e|\u200e/g, "");
      expect(words).not.toMatch(/23\.76|-1\.09/);
      expect(report.footnotes.join(" ")).toContain(locale === "en" ? "No interval for “the same mark”" : "لا توجد فترة ثقة لـ«نفس الدرجة»");
      // The agreement on the order keeps its own.
      expect(words).toContain("0.342");
      const asked = vivaQuestions([{ id: "i", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: turned }], null, locale);
      expect(JSON.stringify(asked)).not.toMatch(/23\.76/);
    }
    expect(turned).toEqual(saved);
    const sound = at([-0.2, 0.84], [-0.9, 0.91]);
    expect(withoutEmptyIntervals(sound)).toBe(sound);
    expect(buildReport(sound, "en").footnotes.join(" ")).not.toContain("No interval for");
  });

  it("have a name in both languages", () => {
    for (const locale of ["en", "ar"] as const) {
      const headers = buildReport(factorial([0.012, 0.299]), locale).tables.flatMap((t) => t.headers);
      expect(headers.some((h) => h.includes(locale === "en" ? "Effect size, 95% CI, Lower" : "حجم الأثر، فترة الثقة 95%: من"))).toBe(true);
      expect(headers.join(" ")).not.toContain("effect_");
    }
  });

  it("say why there is none where the groups are more alike than chance makes them", () => {
    const alike = result({
      analysis: "association",
      tables: [table("chi_square", ["chi2", "df", "p"], [["pearson_chi2", [], [0.001, 2, 0.999]]]), table("effect_size", ["value", "ci_low", "ci_high"], [["cramer_v", [], [0.004, null, null]]])],
    });
    expect(buildReport(alike, "en").footnotes.join(" ")).toContain("This does not prove that there is no difference.");
    expect(buildReport(alike, "ar").footnotes.join(" ")).toContain("لا يثبت عدم وجود فرق");
  });

  it("explain an interval that starts at 0 beside a clear test", () => {
    const edge = result({
      tables: [
        table("group_ranks", ["n", "mean_rank"], [["g=1", ["A"], [20, 25]], ["g=2", ["B"], [20, 30]], ["g=3", ["C"], [20, 36]]]),
        table("kruskal", ["h", "df", "p"], [["kruskal", [], [6.1, 2, 0.047]]]),
        table("effect_size", ["value", "ci_low", "ci_high"], [["epsilon_squared", [], [0.103, 0, 0.25]]]),
      ],
    });
    expect(buildReport(edge, "en").footnotes.join(" ")).toContain("The interval of epsilon squared starts at 0 although the test is clear.");
  });
});
