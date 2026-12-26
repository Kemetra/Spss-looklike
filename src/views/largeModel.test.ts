import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { keyNumbers } from "./presentation";
import sample from "./testData/sampleResults.json";

/** The sample model grown to twelve axes and seventeen arrows, three of them negative and one not clear. */
const NAMES = Array.from({ length: 12 }, (_, i) => `Axis ${String.fromCharCode(65 + i)}`);
const PATHS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [1, 4], [2, 5], [3, 5], [4, 5], [5, 6], [5, 7], [6, 8], [7, 8], [8, 9], [8, 10], [9, 11], [10, 11]] as const;
const NEGATIVE = [4, 8, 15];
const UNCLEAR = 11;

function large(): DataAnalysisResult {
  const result = structuredClone((sample as unknown as Record<string, DataAnalysisResult>).pls);
  result.structure = { ...result.structure!, constructs: NAMES.map((name) => ({ name, items: ["V4", "V5", "V6"], formative: false })), paths: PATHS.map(([a, b]) => [a, b]) };
  const table = (id: string) => result.tables.find((t) => t.id === id)!;
  const paths = table("pls_paths");
  const set = (cells: (number | null)[], values: Record<string, number>) => cells.map((v, i) => values[paths.columns[i].key] ?? v);
  paths.rows = PATHS.map(([a, b], i) => {
    const sign = NEGATIVE.includes(i) ? -1 : 1;
    const values = i === UNCLEAR ? { b: 0.03, p: 0.6, t: 0.5, boot_low: -0.1, boot_high: 0.15 } : { b: sign * (0.3 + i / 100), p: 0.0001, t: sign * 5, boot_low: sign > 0 ? 0.2 : -0.6, boot_high: sign > 0 ? 0.6 : -0.2 };
    return { label: { key: `L${a + 1}|L${b + 1}`, names: [NAMES[a], NAMES[b]] }, cells: set(paths.rows[0].cells, values) };
  });
  const r2 = table("pls_r2");
  r2.rows = NAMES.slice(1).map((n, i) => ({ label: { key: `L${i + 2}`, names: [n] }, cells: [0.2 + i / 100, 0.19 + i / 100] }));
  const quality = table("pls_quality");
  quality.rows = NAMES.map((n, i) => ({ label: { key: `L${i + 1}`, names: [n] }, cells: quality.rows[0].cells }));
  result.tables = result.tables.filter((t) => t.id !== "pls_indirect");
  return result;
}

describe("a large model in words", () => {
  for (const locale of ["ar", "en"] as const) {
    const report = buildReport(large(), locale);
    const words = report.paragraphs.map((p) => p.replace(/[\u200e\u200f]/g, ""));
    it(`names every relationship once, in ${locale}`, () => {
      PATHS.forEach(([a, b], i) => {
        const both = words.filter((p) => p.includes(NAMES[a]) && p.includes(NAMES[b]));
        expect(both.length, `${NAMES[a]} to ${NAMES[b]}`).toBeGreaterThan(0);
        if (i !== UNCLEAR) expect(words.join("\n"), `${i}`).toContain((NEGATIVE.includes(i) ? "-" : "") + (0.3 + i / 100).toFixed(3));
      });
      // The direction is said in words, and the negative ones are not left to the reader to find.
      const negative = words.filter((p) => (locale === "ar" ? /سالبة/ : /negative/).test(p)).join("\n");
      for (const i of NEGATIVE) expect(negative).toContain(NAMES[PATHS[i][1]]);
    });

    it(`says how much of every outcome is explained, in ${locale}`, () => {
      const shares = words.filter((p) => p.includes("%")).join("\n");
      for (const n of NAMES.slice(1)) expect(shares).toContain(n);
    });

    it(`has what the model leads to among its first numbers, in ${locale}`, () => {
      const [first] = keyNumbers(large(), report).filter((k) => k.term === "R²");
      expect(first.name).toContain("Axis L");
      expect(first.value).toBe("0.300");
    });

    it(`has a title of one or two lines, in ${locale}`, () => {
      expect(report.title.length).toBeLessThan(90);
      expect(report.title).toContain("Axis A");
      expect(report.title).toContain("9");
    });
  }
});
