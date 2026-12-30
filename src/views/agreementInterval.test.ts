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
  // R writes these two wherever it gives a bootstrap interval.
  if (Object.values(rows).some((r) => r.boot_low !== undefined)) of.notes = [...of.notes, ...[["boot_samples", "5000"], ["boot_seed", "20251225"]].map(([code, key]) => ({ code, detail: { key, names: [] } }))];
  return of;
};
const TABLE = { raters_amounts: "icc", steady_twice: "twice_icc" } as const;
/** Six rows and weak agreement. */
const FEW = { exact_single: { icc: 0.01, ci_low: -1.09, ci_high: 0.79, boot_low: -0.6, boot_high: 0.7 }, exact_average: { icc: 0.02, ci_low: 35.148, ci_high: 0.883 }, alike_single: { icc: 0.011, ci_low: -0.75, ci_high: 0.77 } };
/** The agreement of one rater is so low that the average has none: R leaves out only the ends of the average. */
const LOW = { exact_single: { icc: -1.108, ci_low: -1.43, ci_high: -0.083 }, exact_average: { icc: 20.483, ci_low: null, ci_high: null }, alike_single: { icc: -0.6, ci_low: -0.93, ci_high: 0.2 } };
/** The second rater used the scale the other way round. */
const REVERSED = { exact_single: { icc: -0.945, ci_low: -1.005, ci_high: -0.903, boot_low: -0.996, boot_high: -0.633 }, exact_average: { icc: -34.4, ci_low: 214.37, ci_high: -9.289 }, alike_single: { icc: -0.94, ci_low: -0.97, ci_high: -0.88 } };

/** Two raters that turn the scale: R's own rule breaks off, although one rater's agreement stays above -1. */
const NO_ENDS = { exact_single: { icc: -0.486, ci_low: null, ci_high: null, boot_low: -0.7, boot_high: -0.2 }, exact_average: { icc: -1.89, ci_low: null, ci_high: null }, alike_single: { icc: -0.94, ci_low: -0.97, ci_high: -0.86, boot_low: -0.98, boot_high: -0.8 } };
/** Twelve rows: the bootstrap reaches below -1 as well. */
const BOTH = { exact_single: { icc: -0.79, ci_low: -1.097, ci_high: -0.504, boot_low: -1.118, boot_high: -0.327 }, exact_average: { icc: -7.6, ci_low: 22.71, ci_high: -2.03, boot_low: 19.95, boot_high: -0.97 }, alike_single: { icc: -0.78, ci_low: -0.93, ci_high: -0.4, boot_low: -0.95, boot_high: -0.35 } };

describe("the interval of the same mark", () => {
  it.each(["raters_amounts", "steady_twice"] as const)("is not shown where its lower end is below any agreement, and the page says why (%s)", (name) => {
    for (const locale of ["en", "ar"] as const)
      for (const rows of [FEW, LOW, REVERSED, NO_ENDS, BOTH]) {
        const result = put(name, rows);
        const saved = structuredClone(result);
        const report = buildReport(result, locale);
        const words = JSON.stringify([report.paragraphs, report.tables, report.figures, report.footnotes]).replace(/\\u200e|\u200e/g, "");
        expect(words).not.toMatch(/35\.148|0\.883|-1\.09|20\.483|-1\.43|214\.37|-9\.289|-1\.005|-1\.097|-1\.118|22\.71|19\.95/);
        // The reason says no more than is true of every such file.
        // The lowest value is named only where the estimate itself lies below it.
        expect(/lowest value|أقل قيمة ممكنة/.test(report.footnotes.join(" "))).toBe(report.tables.some((x) => x.of?.rows.includes("exact_average") && x.numbers?.[x.of.rows.indexOf("exact_average")][0] === null));
        expect(report.footnotes.join(" ")).toContain(locale === "en" ? "There is no F interval for “the same" : "لا توجد فترة ثقة من توزيع F");
        // Nothing sends the person to an interval that is not there.
        expect(words).not.toMatch(/first interval|second 95% interval|two intervals|الأولى أكثر أمانًا|الفترة الأولى|فترة ثقة 95% ثانية|واحدة من الفترتين|undefined/);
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

  it("says of the bootstrap what is left of it", () => {
    const notes = (name: "raters_amounts" | "steady_twice", rows: Record<string, Ends>) => buildReport(put(name, rows), "en").footnotes.join(" ");
    for (const name of ["raters_amounts", "steady_twice"] as const) {
      expect(notes(name, NO_ENDS)).toContain("The intervals in the other columns come from the F distribution");
      expect(notes(name, NO_ENDS)).not.toContain("no bootstrap interval");
      expect(notes(name, BOTH)).toContain("There is no bootstrap interval for “the same");
      // With an interval of its own the page still tells the first from the second.
      expect(notes(name, { exact_single: { icc: 0.2, ci_low: -0.2, ci_high: 0.84, boot_low: -0.1, boot_high: 0.6 } })).toContain("The first interval comes from the F distribution");
    }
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
    expect(tables[0].headers.filter((h) => h === "95% interval or p").length).toBeGreaterThan(0);
  });

  it("is no change of the conclusion where only the other side has a number that cannot be", () => {
    const sound = structuredClone(samples.raters_amounts) as unknown as DataAnalysisResult;
    const report = withoutReport(sound, put("raters_amounts", LOW), "en");
    const said = [...report.paragraphs, ...report.tables.map((t) => t.note ?? "")].join(" ");
    expect(said).not.toMatch(/average of the raters/);
    expect(JSON.stringify(report)).toContain("There is no F interval");
  });

  it("names the side that has no interval", () => {
    const sound = structuredClone(samples.raters_amounts) as unknown as DataAnalysisResult;
    const low = put("raters_amounts", LOW);
    const notes = (a: DataAnalysisResult, b: DataAnalysisResult, locale: "ar" | "en") => withoutReport(a, b, locale).footnotes;
    expect(notes(sound, sound, "en")).toEqual([]);
    expect(notes(sound, low, "en")).toEqual([expect.stringMatching(/^Without them \(\d+\): There is no F interval/)]);
    expect(notes(low, sound, "ar")).toEqual([expect.stringMatching(/^الجميع \(\d+\): لا توجد فترة ثقة/)]);
    expect(notes(low, put("raters_amounts", REVERSED), "en").map((x) => x.split(" (")[0])).toEqual(["Everyone", "Without them"]);
  });

  it.each(["raters_amounts", "steady_twice"] as const)("is missing in the drawing, which names the row (%s)", (name) => {
    for (const [i, locale] of (["en", "ar"] as const).entries()) {
      const captionOf = (r: DataAnalysisResult) => buildReport(r, locale).figures?.flatMap((f) => (f.type === "forest" ? [f.caption] : [])).join(" ") ?? "";
      const said = ["Not drawn, because the table gives no interval: “", "بلا فترة ثقة في الجدول، لذلك لا يظهر في الرسم: «"][i];
      expect(captionOf(samples[name] as unknown as DataAnalysisResult)).not.toContain(said);
      const one = captionOf(put(name, { exact_single: { ci_low: null, ci_high: null } }));
      expect(one).toContain(said);
      expect(one.split(said)[1]).toMatch(/^[^”»]+[”»]\./);
    }
  });
});
