import { describe, expect, it } from "vitest";
import { explainError } from "../i18n/dataAnalysis";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport, formatNumber, formatP } from "./analysisReport";

const word = (key: string) => ({ key, names: [] });

const tTest = (p: number, d: number): DataAnalysisResult => ({
  analysis: "compare_groups",
  method: "pearson",
  outcome: "الدرجة",
  group: "النوع",
  tables: [
    {
      id: "group_stats",
      subject: null,
      columns: [word("n"), word("mean")],
      rows: [
        { label: { key: "V2=1", names: ["أنثى"] }, cells: [12, 3.5] },
        { label: { key: "V2=2", names: ["ذكر"] }, cells: [11, 4.25] },
      ],
    },
    {
      id: "t_test",
      subject: null,
      columns: [word("t"), word("p"), word("diff")],
      rows: [{ label: word("welch"), cells: [-2.1, p, -0.75] }],
    },
    { id: "effect_size", subject: null, columns: [word("value")], rows: [{ label: word("cohen_d"), cells: [d] }] },
  ],
  notes: [],
  completeRows: false,
  robust: false,
  missingCodes: [],
  rowsUsed: 23,
  rowsTotal: 30,
  fileName: "a.xlsx",
  sheet: null,
  fileSha256: "0123456789abcdef",
  rVersion: "4.6.2",
  appVersion: "0.1.0",
  ranAt: "2026-12-24T22:00:00Z",
});

describe("regression with robust standard errors", () => {
  it("takes the overall p-value from the robust test and says so", () => {
    const regression = (robust: boolean): DataAnalysisResult => ({
      ...tTest(0.01, -0.9),
      analysis: "regression",
      robust,
      tables: [
        { id: "model", subject: null, columns: [word("r2")], rows: [{ label: word("model"), cells: [0.2] }] },
        { id: "anova", subject: null, columns: [word("p")], rows: [{ label: word("regression"), cells: [0.01] }] },
        { id: "robust_test", subject: null, columns: [word("p")], rows: [{ label: word("regression"), cells: [0.2] }] },
      ],
    });
    expect(buildReport(regression(false), "en").paragraphs[0]).toContain("p = .010");
    const report = buildReport(regression(true), "en");
    expect(report.paragraphs[0]).toContain("p = .200");
    expect(report.footnotes.join()).toContain("HC3");
  });
});

describe("number formats", () => {
  it("never shows a p-value of zero or hides which side of .05 it is on", () => {
    expect(formatP(0.0000001)).toBe("< .001");
    expect(formatP(0.035)).toBe(".035");
    expect(formatP(0.05004)).toBe(".0500");
    expect(formatP(0.0496)).toBe(".0496");
    expect(formatP(1)).toBe("> .999");
  });

  it("keeps tiny coefficients visible and negative zero away", () => {
    expect(formatNumber("b", 0.0000423)).toBe("0.000042");
    expect(formatNumber("b", -0.75)).toBe("-0.750");
    expect(formatNumber("n", 12)).toBe("12");
    expect(formatNumber("df", 17.776)).toBe("17.776");
    expect(formatNumber("b", null)).toBe("");
  });
});

describe("result sentences", () => {
  it("states the direction of a significant difference in both languages", () => {
    expect(buildReport(tTest(0.03, -0.8), "en").paragraphs[0]).toContain("lower in “أنثى” than in “ذكر”");
    expect(buildReport(tTest(0.03, -0.8), "ar").paragraphs[0]).toContain("أقل منه في مجموعة «ذكر»، والفرق دال إحصائيًا");
  });

  it("does not claim equality when nothing is found", () => {
    const text = buildReport(tTest(0.4, -0.1), "en").paragraphs.join(" ");
    expect(text).toContain("no sufficient evidence");
    expect(text).toContain("does not prove");
  });

  it("points out a significant but small difference", () => {
    expect(buildReport(tTest(0.01, -0.1), "en").paragraphs[1]).toContain("small");
  });

  it("reports used and excluded rows, and warns above 5%", () => {
    const notes = buildReport(tTest(0.03, -0.8), "en").footnotes.join(" ");
    expect(notes).toContain("Used: 23. Left out for missing answers: 7.");
    expect(notes).toContain("More than 5%");
  });
});

describe("errors", () => {
  it("translates codes and names the column", () => {
    expect(explainError(new Error("data_error|constant_column|العمر"), "ar")).toMatch(/شبه متساوية.*العمر/);
    expect(explainError("data_error|r_missing|", "en")).toContain("R was not found");
  });
});
