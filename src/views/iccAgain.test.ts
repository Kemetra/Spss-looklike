import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { partsOf } from "./references";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const plain = (s: string) => s.replace(/[\u200e\u2066-\u2069]/g, "");

/** A result as the engine gives it now: with the interval from drawing the rows again. */
function drawnAgain(name: "raters_amounts" | "steady_twice", rows: number, lost = 0): DataAnalysisResult {
  const copy = structuredClone(results[name]);
  const t = copy.tables.find((x) => /icc$/.test(x.id))!;
  for (const [key, value] of [["boot_low", 0.111], ["boot_high", 0.888]] as const) {
    t.columns.push({ key, names: [] });
    t.rows.forEach((r) => r.cells.push(value));
  }
  const note = (code: string, key: string) => copy.notes.push({ code, detail: { key, names: [] } });
  note("boot_samples", "5000");
  note("boot_seed", "20251225");
  if (lost > 0) note("boot_dropped", String(lost));
  return { ...copy, rowsUsed: rows };
}

describe("the bootstrap interval of an ICC", () => {
  for (const name of ["raters_amounts", "steady_twice"] as const) {
    for (const locale of ["en", "ar"] as const) {
      const words = (r: DataAnalysisResult) => {
        const { paragraphs, footnotes, tables } = buildReport(r, locale);
        return { text: plain(paragraphs.join("\n")), foot: plain(footnotes.join("\n")), heads: tables.flatMap((t) => t.headers) };
      };

      it(`${name}, ${locale}: is told apart from the first interval, with its samples and its start`, () => {
        const { text, foot, heads } = words(drawnAgain(name, 60));
        expect(text).toContain("[0.111, 0.888]");
        expect(text).not.toMatch(/fewer than 30|عن 30/);
        expect(text).toMatch(/these (raters|two times) only|هؤلاء المحكمين فقط|هاتين المرتين فقط/);
        expect(foot).toMatch(/5000[^]*20251225/);
        expect(heads).toContain(locale === "en" ? "Bootstrap 95% CI, Lower" : "فترة الثقة 95% بإعادة المعاينة: من");
        expect(new Set(heads.filter((h) => /95%/.test(h))).size).toBeGreaterThanOrEqual(4);
      });

      it(`${name}, ${locale}: warns when the rows are few`, () => {
        expect(words(drawnAgain(name, 29)).text).toMatch(/fewer than 30|عن 30/);
      });

      it(`${name}, ${locale}: names the samples that were lost`, () => {
        expect(words(drawnAgain(name, 60, 40)).foot).toMatch(/\b40\b/);
      });

      it(`${name}, ${locale}: a result from before says nothing of it`, () => {
        const { text, foot } = words(results[name]);
        expect(text + foot).not.toMatch(/bootstrap/i);
      });
    }
  }

  it("is cited only where it stands", () => {
    const cited = (r: DataAnalysisResult) => partsOf(r).flatMap((p) => p.sources);
    expect(cited(drawnAgain("raters_amounts", 60))).toContain("efronBoot");
    expect(cited(results.raters_amounts)).not.toContain("efronBoot");
  });
});
