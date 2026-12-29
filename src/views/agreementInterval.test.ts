import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { noAgreementInterval } from "./agreementInterval";
import { buildReport } from "./analysisReport";
import { withoutEmptyIntervals } from "./emptyInterval";
import samples from "./testData/sampleResults.json";
import { vivaQuestions } from "./viva";
import { withoutReport } from "./withoutReport";

type Ends = Partial<Record<"icc" | "ci_low" | "ci_high" | "boot_low" | "boot_high" | "p", number | null>>;
/** A real result of the sample questionnaire with other numbers of the agreement, as R gave them for the files that are named below. */
const put = (name: "raters_amounts" | "steady_twice", rows: Record<string, Ends>, raters = 2): DataAnalysisResult => {
  const of = structuredClone(samples[name]) as unknown as DataAnalysisResult;
  const t = of.tables.find((x) => x.id === "icc" || x.id === "twice_icc")!;
  for (const key of ["boot_low", "boot_high"]) {
    if (t.columns.some((c) => c.key === key)) continue;
    t.columns.push({ key, names: [] });
    for (const r of t.rows) r.cells.push(null);
  }
  const at = (key: string) => t.columns.findIndex((c) => c.key === key);
  for (const r of t.rows) {
    r.cells[at("df1")] = 5;
    r.cells[at("df2")] = 5 * (raters - 1);
    for (const [key, v] of Object.entries(rows[r.label.key] ?? {})) r.cells[at(key)] = v;
  }
  return of;
};
const TABLE = { raters_amounts: "icc", steady_twice: "twice_icc" } as const;
/** Six rows and weak agreement. */
const FEW = { exact_single: { icc: 0.01, ci_low: -1.09, ci_high: 0.79, boot_low: -0.6, boot_high: 0.7 }, exact_average: { icc: 0.02, ci_low: 35.148, ci_high: 0.883 }, alike_single: { icc: 0.011, ci_low: -0.75, ci_high: 0.77 } };
/** The agreement of one rater is so low that the average has none: R leaves out only the ends of the average. */
const LOW = { exact_single: { icc: -1.108, ci_low: -1.43, ci_high: -0.083 }, exact_average: { icc: 20.483, ci_low: null, ci_high: null }, alike_single: { icc: -0.6, ci_low: -0.93, ci_high: 0.2 } };
/** The second rater used the scale the other way round. */
const REVERSED = { exact_single: { icc: -0.945, ci_low: -1.005, ci_high: -0.903, boot_low: -0.996, boot_high: -0.633 }, exact_average: { icc: -34.4, ci_low: 214.37, ci_high: -9.289 }, alike_single: { icc: -0.94, ci_low: -0.97, ci_high: -0.88 } };

describe("the interval of the same mark", () => {
  it.each(["raters_amounts", "steady_twice"] as const)("is not shown where its lower end is below any agreement, and the page says why (%s)", (name) => {
    for (const locale of ["en", "ar"] as const)
      for (const rows of [FEW, LOW, REVERSED]) {
        const result = put(name, rows);
        const saved = structuredClone(result);
        const report = buildReport(result, locale);
        const words = JSON.stringify([report.paragraphs, report.tables, report.figures, report.footnotes]).replace(/\\u200e|\u200e/g, "");
        expect(words).not.toMatch(/35\.148|0\.883|-1\.09|20\.483|-1\.43|214\.37|-9\.289|-1\.005/);
        expect(report.footnotes.join(" ")).toContain(locale === "en" ? "There is no F interval for “the same" : "لا توجد فترة ثقة من توزيع F");
        // Nothing sends the person to an interval that is not there.
        expect(words).not.toMatch(/first interval|second 95% interval|two intervals|الأولى أكثر أمانًا|فترة ثقة 95% ثانية|واحدة من الفترتين|undefined/);
        expect([...report.paragraphs, ...report.footnotes].join(" ")).not.toMatch(/undefined|null|NaN/);
        expect(result).toEqual(saved);
        const asked = JSON.stringify(vivaQuestions([{ id: "i", kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result }], null, locale));
        expect(asked).not.toMatch(/35\.148|20\.483|-1\.43|214\.37/);
      }
  });

  it("names few rows as the reason only where the raters do not contradict each other", () => {
    const why = (rows: Record<string, Ends>, people = false) => {
      const result = withoutEmptyIntervals(put(people ? "steady_twice" : "raters_amounts", rows));
      return noAgreementInterval(result.tables.find((t) => t.id === TABLE[people ? "steady_twice" : "raters_amounts"]), people)?.join(" ") ?? "";
    };
    expect(why(FEW)).toContain("few rows");
    expect(why(FEW, true)).toContain("few people");
    expect(why(REVERSED)).toContain("contradict each other");
    expect(why(REVERSED, true)).toContain("the other way round");
    expect(why(REVERSED)).not.toContain("few rows");
  });

  it("stays where it is sound, also below zero, and by the number of raters", () => {
    const sound = { exact_single: { icc: 0.2, ci_low: -0.2, ci_high: 0.84 }, exact_average: { icc: 0.3, ci_low: -0.9, ci_high: 0.91 } };
    for (const result of [put("raters_amounts", sound), structuredClone(samples.raters_amounts) as unknown as DataAnalysisResult, structuredClone(samples.steady_twice) as unknown as DataAnalysisResult]) {
      expect(withoutEmptyIntervals(result)).toBe(result);
      expect(buildReport(result, "en").footnotes.join(" ")).not.toContain("no F interval");
    }
    // -.3 is possible for two raters and not for five.
    const at = { exact_single: { icc: 0.1, ci_low: -0.3, ci_high: 0.6 }, exact_average: { icc: 0.3, ci_low: null, ci_high: null } };
    expect(withoutEmptyIntervals(put("raters_amounts", at, 2))).toEqual(put("raters_amounts", at, 2));
    expect(withoutEmptyIntervals(put("raters_amounts", at, 5))).not.toEqual(put("raters_amounts", at, 5));
  });

  it("is no evidence beside the same analysis without some people", () => {
    const { tables } = withoutReport(put("raters_amounts", { ...FEW, exact_average: { ...FEW.exact_average, p: 0.49 } }), structuredClone(samples.raters_amounts) as unknown as DataAnalysisResult, "en");
    const row = tables[0].rows[1];
    expect(row.slice(1, 4).map((c) => c.replace(/\u200e/g, ""))).toEqual(["0.020", "p = .490", "No"]);
    expect(row[5]).toMatch(/^\[/);
  });
});
