import { describe, expect, it } from "vitest";
import { plainDecisionText } from "../i18n/plainDecision";
import sample from "./testData/sampleResults.json";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { decide, resolve, type HypothesisKind } from "./chapter";
import type { AnalysisItem } from "./outputs";
import { plainDecision } from "./plainDecision";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const said = (result: DataAnalysisResult, findings: string[] | null, kind: HypothesisKind = "research", locale: "ar" | "en" = "en") => {
  const item = { id: "r", kind: "analysis", result } as unknown as AnalysisItem;
  const linked = resolve([{ itemId: "r", findings, expected: null, skip: [] }], [item], "x", locale, kind);
  return { ...plainDecision(decide(kind, linked, "x"), linked, locale), linked };
};

describe("a decision in plain words", () => {
  it("says what the answers show of the factor of this hypothesis alone, and explains the symbols beside it", () => {
    const { say, symbols, linked } = said(results.regression, null);
    const clear = linked[0].all.filter((f) => !f.main && f.clear && f.sign !== 0 && !f.key.includes("="));
    expect(clear.length).toBeGreaterThan(0);
    const own = said(results.regression, [clear[0].key]);
    expect(own.say[0]).toBe(plainDecisionText.en.supported);
    expect(own.say[1]).toContain(clear[0].names[0]);
    expect(own.say.at(-1)).toBe(plainDecisionText.en.cause);
    expect(own.symbols).toEqual(["B", "t", "p"]);
    expect(say.length).toBeGreaterThan(0);
    expect(symbols).toContain("p");
  });
  it("puts no number and no symbol in the sentences", () => {
    for (const locale of ["en", "ar"] as const) for (const result of Object.values(results)) for (const kind of ["research", "null"] as const) expect(said(result, null, kind, locale).say.filter((s) => /\bp\s*[=<]|\bB\s*=/.test(s))).toEqual([]);
  });
  it("says what to do where nobody has said what the rows are", () => {
    const result = { ...results.regression, engine: 16, preparation: { ...results.regression.preparation, design: undefined }, notes: [{ code: "rows_may_share", detail: { key: "V1", names: ["Family"] } }] } as unknown as DataAnalysisResult;
    expect(said(result, null).say).toEqual([plainDecisionText.en.rows]);
  });
  it("asks for the test where the app cannot tell which factor is meant, and is silent for a question", () => {
    expect(said(results.regression, []).say).toEqual([plainDecisionText.en.choose]);
    expect(said(results.regression, null, "question").say).toEqual([]);
  });
});
