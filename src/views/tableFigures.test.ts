import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportFigures } from "../components/ReportFigures";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, ReportFigure, ReportTable, Written } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { newChoice, publication } from "./publication";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
/** The numbers in a text. A minus may be written as a sign of its own. */
const numbers = (s: string) => plain(s).replace(/−/g, "-").match(/-?\d*\.?\d+/g) ?? [];

/** What a drawing writes as a number, beside the names in it. */
function written(f: ReportFigure): string[] {
  const texts = (list: (Written | null)[]) => list.flatMap((w) => (w ? [w.text] : []));
  if (f.type === "matrix") return f.rows.flatMap((r) => texts(r.cells));
  if (f.type === "stacked") return f.rows.flatMap((r) => texts(r.parts));
  if (f.type === "dots") return f.rows.flatMap((r) => texts(r.values));
  if (f.type === "boxes") return f.rows.map((r) => r.text);
  if (f.type === "forest") return f.rows.flatMap((r) => r.cells ?? []);
  return [];
}

const all = Object.entries(results).flatMap(([name, result]) => (["en", "ar"] as const).map((locale) => ({ name, locale, report: buildReport(result, locale) })));

describe("the drawings of tables", () => {
  it("write only numbers that stand in the tables, letter for letter", () => {
    const strange = all.flatMap(({ name, locale, report }) => {
      const tables: ReportTable[] = [...report.tables, ...(report.more?.tables ?? [])];
      const there = new Set(tables.flatMap((t) => t.rows.flat()).flatMap(numbers));
      return (report.figures ?? []).flatMap((f) => written(f).flatMap(numbers).filter((n) => !there.has(n)).map((n) => `${name} ${locale} ${f.type}: ${n}`));
    });
    expect(strange).toEqual([]);
  });

  // Each has a test, and so a time limit, of its own: all of them together can be too much for a slow computer.
  it.each(all)("can be drawn without a part that other programs cannot read: $name, $locale", ({ report }) => {
    const html = renderToStaticMarkup(createElement(I18nProvider, null, createElement(ReportFigures, { figures: report.figures })));
    expect(html).not.toMatch(/NaN|Infinity|undefined|<foreignObject/);
  });

  it("exist for the analyses that had only tables", () => {
    const kinds = (name: string) => (buildReport(results[name], "en").figures ?? []).map((f) => f.type);
    const missing = ["descriptives", "correlations", "regression", "logistic", "association", "anova", "paired", "mediation", "find_factors", "known_mean", "test_items", "counts_poisson", "raters_two"].filter((name) => kinds(name).length === 0);
    expect(missing).toEqual([]);
  });

  it("stay out of a chapter and of the file for publication when they only repeat", () => {
    const twice = all.filter(({ locale, report }) => locale === "en" && report.figures?.some((f) => f.again));
    expect(twice.length).toBeGreaterThan(5);
    for (const { name, report } of twice) {
      const figures = (preset: "publication" | "evidence") => publication(report, newChoice(preset)).figures ?? [];
      expect(figures("publication").some((f) => f.again), name).toBe(false);
      expect(figures("evidence").some((f) => f.again), name).toBe(true);
    }
  });
});
