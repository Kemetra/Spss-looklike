import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";

const row = (key: string, names: string[], cells: (number | null)[]) => ({ label: { key, names }, cells });
const table = (id: string, columns: string[], rows: ReturnType<typeof row>[]) => ({ id, subject: null, columns: columns.map((key) => ({ key, names: [] })), rows }) as ResultTable;
const TEST = ["loss", "loss_other", "gap", "t", "p"];

/** A model with one arrow, whose tests against the average and the regression are these. */
function model(average: [gap: number, p: number], lines: [gap: number, p: number] | null): DataAnalysisResult {
  const test = (id: string, [gap, p]: [number, number]) => table(id, TEST, [row("L2", ["Y"], [0.3, 0.3 - gap, gap, gap < 0 ? -2 : 2, p]), row("overall", [], [0.3, 0.3 - gap, gap, gap < 0 ? -2 : 2, p])]);
  return {
    analysis: "pls",
    fileName: "a.csv", fileSha256: "0".repeat(64), rVersion: "R 4.4.1", ranAt: "2026-12-25T10:00:00Z",
    rowsTotal: 98,
    rowsUsed: 98,
    method: "pearson",
    notes: [],
    missingCodes: [],
    preparation: { codings: [], reversed: [], scores: [] },
    model: null,
    structure: { constructs: ["A", "Y"].map((name) => ({ name, items: [`${name}1`, `${name}2`], formative: false })), paths: [[0, 1]] },
    tables: [
      table("pls_paths", ["b", "se", "t", "p"], [row("L1|L2", ["A", "Y"], [0.5, 0.1, 5, 0.001])]),
      table("pls_predict", ["q2_predict", "rmse", "rmse_lm", "rmse_ia", "mae", "mae_lm", "mae_ia"], [row("V3", ["Y1"], [0.35, 0.55, 0.57, 0.68, 0.44, 0.43, 0.55]), row("V4", ["Y2"], [-0.01, 0.9004, 0.8996, 0.89, 0.7, 0.71, 0.69])]),
      table("pls_predict_axes", ["q2_predict", "rmse", "mae"], [row("L2", ["Y"], [0.53, 0.68, 0.55])]),
      test("pls_cvpat_average", average),
      ...(lines ? [test("pls_cvpat_lines", lines)] : []),
    ],
  } as unknown as DataAnalysisResult;
}
const told = (average: [number, number], lines: [number, number] | null, locale: "ar" | "en" = "en") => buildReport(model(average, lines), locale).paragraphs.find((p) => (locale === "en" ? /has not seen/ : /لم يره/).test(p))!;

describe("predicting people that the model has not seen", () => {
  it("says no more than the tests do", () => {
    expect(told([-0.2, 0.0001], [-0.02, 0.01])).toMatch(/better than their average does \(p < \.001\), and also better than a linear regression/);
    expect(told([-0.2, 0.0001], [-0.02, 0.3])).toMatch(/no sufficient evidence of a difference from a linear regression/);
    expect(told([-0.2, 0.0001], [0.02, 0.01])).toMatch(/linear regression on all the items predicts it better/);
    expect(told([-0.2, 0.0001], null)).toMatch(/does \(p < \.001\)\.$/);
    expect(told([-0.01, 0.6], [-0.05, 0.001])).toMatch(/^There is no sufficient evidence that the model predicts “Y”/);
    expect(told([0.2, 0.01], null)).toMatch(/less well than simply giving everyone the average/);
    expect(told([-0.01, 0.6], null, "ar")).toMatch(/لا توجد أدلة كافية/);
  });

  it("marks the errors beside those of the linear model", () => {
    const { tables, figures, notes } = buildReport(model([-0.2, 0.0001], [0.05, 0.001]), "en").more!;
    const [items] = tables.filter((t) => t.title.startsWith("Predicting people the model has not seen: items"));
    expect(items.headers.slice(1, 4)).toEqual(["Q²predict", "PLS-SEM: RMSE", "Linear model (LM): RMSE"]);
    // Two errors that are printed alike (0.900) carry no mark.
    expect(items.marks).toEqual([["good", "good", null, null, "high", null, null], ["low", null, null, null, "good", null, null]]);
    expect(items.place).toMatchObject({ part: "Prediction", card: "PLSpredict MV summary" });
    // A test in favour of the other way is no good news, however small its p.
    const [lines] = tables.filter((t) => t.title.startsWith("Is the model better than a linear"));
    expect(lines.headers[2]).toBe("Loss of the linear model (LM)");
    expect(lines.rows[1][0]).toBe("All together");
    expect(lines.marks![0][4]).toBe("unclear");
    expect(tables.find((t) => t.title.startsWith("Is the model better than the average"))!.marks![0][4]).toBe("good");
    expect(figures.some((f) => f.type === "levels" && f.x === "Q²predict")).toBe(true);
    expect(notes.join()).toContain("Shmueli et al., 2019");
  });

  it("says why there is no prediction", () => {
    const few = { ...model([-0.2, 0.01], null), notes: [{ code: "predict_few", detail: { key: "30", names: [] } }] } as unknown as DataAnalysisResult;
    few.tables = few.tables.filter((t) => t.id === "pls_paths");
    const report = buildReport(few, "en");
    expect(JSON.stringify(report)).toContain("needs at least 30 people");
    expect(report.paragraphs.join()).not.toMatch(/has not seen, the model/);
  });
});
