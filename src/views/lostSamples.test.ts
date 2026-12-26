import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { lostSamples } from "./lostSamples";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
/** The same result as if this many of its samples had no solution. */
function without(name: string, lost: number): DataAnalysisResult {
  const copy = structuredClone(results[name]);
  copy.notes = copy.notes.filter((n) => n.code !== "boot_dropped").map((n) => (n.code === "boot_samples" ? { ...n, detail: { ...n.detail, key: "5000", names: [] } } : n));
  if (lost > 0) copy.notes.push({ code: "boot_dropped", detail: { key: String(lost), names: [] } });
  return copy;
}
const headings = (r: DataAnalysisResult, locale: "ar" | "en") => buildReport(r, locale).tables.flatMap((t) => t.headers);

describe("intervals from samples of which some have no solution", () => {
  it("says beside the interval, in the text and in the warnings that it is unsure", () => {
    for (const name of ["sem", "cfa", "pls", "mediation"]) {
      const report = buildReport(without(name, 1150), "en");
      const marked = headings(without(name, 1150), "en").filter((h) => h.startsWith("Unsure: "));
      expect(marked.length, name).toBeGreaterThan(1);
      expect(marked.every((h) => /95% CI/.test(h)), name).toBe(true);
      for (const place of [report.paragraphs, report.cautions ?? []]) expect(place.join("\n"), name).toContain("1150 of the 5000 repeated samples (23%) could not be calculated, so the 95% intervals rest on the other 3850");
      expect(headings(without(name, 1150), "ar").filter((h) => h.startsWith("غير مؤكدة: ")), name).toHaveLength(marked.length);
      expect(buildReport(without(name, 1150), "ar").paragraphs.join("\n"), name).toContain("غير مؤكدة");
    }
  });

  it("marks from the share that could hide a whole end of the interval, which is 2.5%", () => {
    expect(lostSamples(without("sem", 125))).toEqual({ asked: 5000, lost: 125, used: 4875, unsure: false });
    expect(lostSamples(without("sem", 126))?.unsure).toBe(true);
    expect(headings(without("sem", 125), "en").some((h) => h.startsWith("Unsure"))).toBe(false);
    // Fewer are still told, with the number that the intervals rest on.
    expect(buildReport(without("sem", 125), "en").footnotes.join("\n")).toContain("The intervals rest on 4875.");
  });

  it("changes nothing but words", () => {
    const [clean, marked] = [0, 1150].map((lost) => buildReport(without("sem", lost), "en"));
    expect(marked.tables.map((t) => t.rows)).toEqual(clean.tables.map((t) => t.rows));
    expect(marked.tables.map((t) => t.numbers)).toEqual(clean.tables.map((t) => t.numbers));
    expect(clean.tables.map((t) => t.headers)).toEqual(marked.tables.map((t) => t.headers.map((h) => h.replace("Unsure: ", ""))));
  });

  it("says how many samples had a solution when there are no intervals", () => {
    const none = without("sem", 0);
    none.notes = none.notes.filter((n) => !n.code.startsWith("boot_"));
    for (const [code, key] of [["no_intervals", ""], ["samples_tried", "200"], ["samples_solved", "16"]]) none.notes.push({ code, detail: { key, names: [] } });
    expect(buildReport(none, "en").paragraphs.join("\n")).toContain("only 16 of 200 had a solution");
    // A result that was saved before the app counted them still has its sentence.
    none.notes = none.notes.filter((n) => !n.code.startsWith("samples_"));
    expect(buildReport(none, "en").paragraphs.join("\n")).toContain("for most of the repeated samples. This model is not stable");
  });
});
