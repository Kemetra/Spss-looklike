import { describe, expect, it } from "vitest";
import type { DatasetSummary } from "../types/dataAnalysis";
import { groundOf } from "./planGround";

const data = (patch: Partial<DatasetSummary> = {}) => ({ rows: 148, columns: [], excluded: null, joined: null, ...patch }) as unknown as DatasetSummary;
const said = (d: DatasetSummary, n = 3, kinds: string[] = ["correlation"], locale: "ar" | "en" = "en") => groundOf(d, n, new Set(kinds), locale).join("\n");

describe("what a plan fixes before its analyses run", () => {
  it("names who is counted, who is left out, empty answers, the level and the correction", () => {
    const text = said(data({ excluded: { total: 5, rows: [4, 9], answers: [{ column: "consent", text: "no", count: 2 }, { column: "age", text: "18", count: 1, side: "below" }] } }));
    expect(text).toContain("one person or one case, separate from the other rows. Rows: 148.");
    expect(text).toContain("Left out of every analysis: 5. They are: “consent” = no (2), “age” below 18 (1), rows chosen one by one (2).");
    expect(text).toContain("whoever left one is not counted in an analysis that needs it.");
    expect(text).toContain("0.05, with 95% intervals");
    expect(groundOf(data(), 1, new Set(["correlation"]), "en", [90, 95]).join("\n")).toContain("0.05, with 90% and 95% intervals");
    expect(text).toContain("no correction for the number of hypotheses, which is 3");
  });

  it("knows two people in one row, people inside places, and gaps that are estimated", () => {
    const joined = said(data({ rows: 40, joined: { unit: "branch", role: "role", roles: ["manager", "deputy"], units: 40, leftOut: [], leftOutTotal: 0, otherRows: 0, fileColumns: [] } }));
    expect(joined).toContain("each row is one unit of “branch” with the answers of two people about it. Units: 40.");
    expect(joined).not.toContain("separate from the other rows");
    expect(said(data(), 1, ["nested"])).toContain("one person, inside a place");
    expect(said(data(), 1, ["missing_answers"])).toContain("estimates them instead");
    expect(said(data(), 1)).not.toMatch(/number of hypotheses|estimates/);
  });

  it("says as much in Arabic", () => {
    const excluded = { total: 2, rows: [], answers: [{ column: "العمر", text: "18", count: 2, side: "below" as const }] };
    const [en, ar] = (["en", "ar"] as const).map((l) => groundOf(data({ excluded }), 2, new Set(["missing_answers"]), l));
    expect(ar).toHaveLength(en.length);
    expect(ar.join("\n")).toContain("المستبعدون من كل التحليلات: 2، وهم: «العمر» أقل من 18 (2).");
    ar.forEach((line) => expect(line).not.toMatch(/[A-Za-z]/));
  });
});
