import { describe, expect, it } from "vitest";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";

const word = (key: string) => ({ key, names: [] as string[] });
const row = (key: string, names: string[], cells: (number | null)[]) => ({ label: { key, names }, cells });
const table = (id: string, subject: ResultTable["subject"], columns: ResultTable["columns"], rows: ResultTable["rows"]): ResultTable => ({ id, subject, columns, rows });

/** Three axes that lead to Y, and the same model for men and women. */
const model = (weights: number, holm: number): DataAnalysisResult => ({
  analysis: "pls", method: "pearson", outcome: null, group: "Gender", model: null,
  structure: { constructs: ["A", "B", "C", "Y"].map((name) => ({ name, items: [`${name}1`], formative: false })), paths: [[0, 3], [1, 3], [2, 3]] },
  tables: [
    table("pls_total", null, ["b", "boot_low", "boot_high"].map(word), [
      row("L1|L4", ["A", "Y"], [0.5, 0.3, 0.7]),
      row("L2|L4", ["B", "Y"], [0.6, 0.4, 0.8]),
      row("L3|L4", ["C", "Y"], [0.1, -0.1, 0.3]),
    ]),
    table("pls_importance", { key: "L4", names: ["Y"] }, ["importance", "performance", "min", "max"].map(word), [
      row("L1", ["A"], [0.45, 40, 1, 5]),
      row("L2", ["B"], [0.62, 80, 1, 5]),
      row("L3", ["C"], [0.1, 20, 1, 5]),
      row("L4", ["Y"], [null, 60, 1, 5]),
    ]),
    table("pls_invariance", null, ["same_weights", "limit", "same_p", "mean_gap", "mean_p", "spread_p"].map(word), [row("L1", ["A"], [0.9, 0.95, weights, 0.1, 0.4, 0.5])]),
    table("pls_group_paths", null, [{ key: "V1=1", names: ["Men"] }, { key: "V1=2", names: ["Women"] }, word("difference"), word("p"), word("p_holm")], [row("L1|L4", ["A", "Y"], [0.7, 0.2, 0.5, 0.01, holm])]),
  ],
  notes: [
    { code: "seen_range", detail: { key: "L1", names: ["A"] } },
    { code: "permutations", detail: word("1000") },
    { code: "boot_samples", detail: word("5000") },
    { code: "boot_seed", detail: word("1") },
  ],
  completeRows: false, missingCodes: [], preparation: { codings: [], reversed: [], scores: [] }, rowsUsed: 100, rowsTotal: 100,
  fileName: "f.csv", sheet: null, fileSha256: "x", rVersion: "4", appVersion: "1", ranAt: "2026-12-25T00:00:00Z",
}) as DataAnalysisResult;

const text = (result: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(result, locale).paragraphs.join("\n");

describe("what matters most", () => {
  it("names the strongest axis, and the one with room for improvement", () => {
    const shown = text(model(0.5, 0.02));
    expect(shown).toContain("10 more points out of 100 in “B” go with 6.2 more in “Y”, the most of all axes");
    // C has the lowest level, but nothing shows that it matters.
    expect(shown).toContain("If a higher “Y” is wanted, there is most room in: “A”.");
    expect(shown).toContain("lowest and highest answers that people gave for: A");
    const figure = buildReport(model(0.5, 0.02), "en").figures!.find((f) => f.type === "priorities")!;
    expect(figure.type === "priorities" && figure.points.map((p) => p.clear)).toEqual([true, true, false]);
    expect(figure.type === "priorities" && figure.middle.performance).toBeCloseTo(140 / 3);
  });

  it("does not rank a result with one axis before it", () => {
    const one = model(0.5, 0.02);
    one.tables[1].rows.splice(1, 2);
    expect(buildReport(one, "en").figures!.some((f) => f.type === "priorities")).toBe(false);
    expect(text(one)).not.toContain("the most of all axes");
  });
});

describe("two groups", () => {
  it("says which relationship differs, by the p-value that allows for several tests", () => {
    expect(text(model(0.5, 0.02))).toContain("It is 0.700 in “Men” and 0.200 in “Women” (p = .020)");
    expect(text(model(0.5, 0.06))).toContain("no sufficient evidence that any relationship differs");
  });

  it("warns first when an axis is made up differently", () => {
    expect(text(model(0.5, 0.02))).toContain("so their relationships can be compared");
    const shown = text(model(0.01, 0.02));
    expect(shown).toContain("do not rely on comparing its relationships");
    expect(shown.indexOf("do not rely")).toBeLessThan(shown.indexOf("differs between the groups"));
    expect(text(model(0.01, 0.02), "ar")).toContain("فلا تعتمد على مقارنة علاقاته");
  });
});
