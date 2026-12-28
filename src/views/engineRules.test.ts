import { describe, expect, it } from "vitest";
import core from "../../src-tauri/crates/core/src/data_analysis.rs?raw";
import provider from "../../src-tauri/crates/ai/src/provider.rs?raw";
import { DEFAULT_MODELS } from "../ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { CHANGED_BY, ENGINE, canDiffer, olderRules } from "./engineRules";

const by = (analysis: string, engine?: number) => ({ analysis, ...(engine && { engine }) }) as Pick<DataAnalysisResult, "analysis" | "engine">;

describe("the rules of the calculation", () => {
  it("have the same number here as in the core, and each number says what it changed", () => {
    expect(/pub const ENGINE: u32 = (\d+);/.exec(core)?.[1]).toBe(String(ENGINE));
    expect(Object.keys(CHANGED_BY).map(Number)).toEqual(Array.from({ length: ENGINE - 1 }, (_, i) => i + 2));
  });

  it("make a result old only where its numbers can differ", () => {
    expect(["regression", "sem", "choices"].map((a) => canDiffer(by(a)))).toEqual([true, true, true]);
    expect([2, 5, 9, 10].map((n) => canDiffer(by("sem", n)))).toEqual([true, true, true, false]);
    // Only a model with an axis made of axes is searched for from another place since 12.
    const whole = (engine: number) => ({ ...by("sem", engine), structure: { constructs: [{ name: "a", items: ["x"] }, { name: "b", items: [], parts: [0] }] } }) as unknown as DataAnalysisResult;
    expect([10, 11, 12].map((n) => canDiffer(whole(n)))).toEqual([true, true, false]);
    expect(canDiffer({ ...by("regression", 7), structure: {} } as unknown as DataAnalysisResult)).toBe(false);
    expect([3, 4, 9].map((n) => canDiffer(by("steadiness", n)))).toEqual([true, false, false]);
    expect([3, 4].map((n) => canDiffer(by("profiles", n)))).toEqual([true, false]);
    expect([9, 10, 11].map((n) => canDiffer(by("pls", n)))).toEqual([true, true, false]);
    expect(canDiffer(by("regression", 2))).toBe(false);
    expect(canDiffer(by("published"))).toBe(false);
    // What a newer version calculated is not old.
    expect([olderRules(by("sem", 99)), olderRules(by("sem", ENGINE)), olderRules(by("sem", 7)), olderRules(by("sem"))]).toEqual([null, null, 7, 1]);
  });

  it("are for a table that is put together those of its oldest result", () => {
    const table = (...results: ReturnType<typeof by>[]) => ({ analysis: "joined", joined: { sources: results.map((result) => ({ result })) } }) as unknown as DataAnalysisResult;
    const said = (t: DataAnalysisResult) => [olderRules(t), canDiffer(t)];
    expect(said(table(by("pls", ENGINE), by("pls", ENGINE)))).toEqual([null, false]);
    expect(said(table(by("pls", ENGINE), by("pls", 10)))).toEqual([10, true]);
    expect(said(table(by("regression", ENGINE), by("regression", 5)))).toEqual([5, false]);
    expect(said(table(by("regression", ENGINE), by("regression")))).toEqual([1, true]);
  });
});

it("a draft names the model that the app really asks by itself", () => {
  const models = Object.fromEntries([...provider.slice(provider.indexOf("fn default_model")).matchAll(/Self::(\w+) => "([^"]*)"/g)].slice(0, 4).map(([, who, model]) => [who.toLowerCase(), model]));
  expect(models).toEqual(DEFAULT_MODELS);
});
