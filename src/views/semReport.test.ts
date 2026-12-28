import { describe, expect, it } from "vitest";
import { detailsText } from "../i18n/details";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { asHandedIn } from "./publication";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;

/** The same result with other measures of fit and another p of the exact test. */
const withFit = (name: string, fit: Record<string, number>, p: number, scaled?: number): DataAnalysisResult => {
  const copy = structuredClone(results[name]);
  const measures = copy.tables.find((t) => t.id === "sem_fit")!;
  const column = measures.columns.findIndex((c) => c.key === "value");
  for (const [key, value] of Object.entries(fit)) measures.rows.find((r) => r.label.key === key)!.cells[column] = value;
  const test = copy.tables.find((t) => t.id === "sem_test")!;
  test.rows[0].cells[test.columns.findIndex((c) => c.key === "p")] = p;
  copy.notes = copy.notes.filter((n) => n.code !== "not_normal");
  if (scaled !== undefined) {
    copy.notes.push({ code: "not_normal", detail: { key: "", names: [] } });
    const rows = [["chi2", 40], ["p", scaled]] as const;
    copy.printout = [{ id: "sem_fit_all", subject: null, columns: [{ key: "model_scaled", names: [] }], rows: rows.map(([key, value]) => ({ label: { key, names: [] }, cells: [value] })) }];
  }
  return copy;
};
const GOOD = { cfi: 0.98, tli: 0.97, rmsea: 0.04, srmr: 0.04 };
const FAIR = { ...GOOD, cfi: 0.92, tli: 0.91 };
const BAD = { cfi: 0.8, tli: 0.75, rmsea: 0.12, srmr: 0.11 };
const said = (result: DataAnalysisResult) => (["en", "ar"] as const).map((l) => buildReport(result, l));
const text = (report: ReturnType<typeof buildReport>) => report.paragraphs.join("\n");

describe("the fit of a covariance model", () => {
  it("says beside a good fit that a wrong model often fits as well", () => {
    for (const fit of [GOOD, FAIR]) {
      for (const p of [0.4, 0.01]) {
        const [en, ar] = said(withFit("sem", fit, p)).map(text);
        expect(en).toContain("A good fit does not show that the model is right. These measures often stay good when an arrow is missing, or when an item belongs to another axis as well, and other models may fit just as well.");
        expect(ar).toContain("المطابقة الجيدة لا تثبت أن النموذج صحيح. فكثيرًا ما تبقى مؤشرات المطابقة جيدة مع أن سهمًا ناقص، أو أن فقرة تنتمي إلى محور آخر أيضًا");
        // Said once, and not twice in other words.
        expect(en.match(/other models may fit/gi)).toHaveLength(1);
        expect(ar.match(/نماذج أخرى/g)).toHaveLength(1);
      }
    }
    // A model of axes without arrows can't lack one.
    const [en, ar] = said(withFit("cfa", GOOD, 0.4)).map(text);
    expect(en).toContain("These measures often stay good when an item belongs to another axis as well, or when two items share more than their axis");
    expect(en).not.toContain("arrow is missing");
    expect(ar).not.toContain("سهمًا ناقص");
    expect(text(buildReport(results.sem_ordered, "en"))).toContain("SRMR often stays good when an arrow is missing");
  });

  it("does not speak of a good fit where the model does not fit", () => {
    const [en, ar] = said(withFit("sem", BAD, 0.4)).map(text);
    expect(en).toContain("The model does not fit well enough.");
    expect(en).toContain("Other models may fit as well.");
    expect(en + ar).not.toMatch(/A good fit does not show|المطابقة الجيدة لا تثبت/);
  });

  it("says that the exact test errs in small samples too, not in large ones only", () => {
    for (const result of [withFit("sem", GOOD, 0.01), withFit("sem", GOOD, 0.001, 0.02)]) {
      const [en, ar] = said(result);
      expect(text(en)).toContain("In a large sample this test finds even small differences, so read it with the measures above. In a small one it finds a difference too often although the model is right, and with very few people so do those measures.");
      expect(text(ar)).toContain("ومع العينات الصغيرة يجد فرقًا أكثر من اللازم مع أن النموذج صحيح");
      // A thesis tells nobody what to do.
      expect(text(asHandedIn(en))).toContain("so it is read together with the fit measures. In a small one");
      expect(text(asHandedIn(ar))).toContain("لذلك يُقرأ مع مؤشرات المطابقة. ومع العينات الصغيرة");
    }
    for (const result of [withFit("sem", GOOD, 0.4), withFit("sem", GOOD, 0.01, 0.4)]) expect(text(buildReport(result, "en"))).not.toContain("although the model is right");
  });
});

it("says at the choice of the interval that the corrected one gives more false alarms", () => {
  expect(detailsText.en.kindHint).toContain("it gives more false alarms: about 8 in 100 in place of 5");
  expect(detailsText.ar.kindHint).toContain("تعطي إنذارات كاذبة أكثر: نحو 8 من كل 100 بدل 5");
});
