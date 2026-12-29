import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { doubtNotes } from "./modelChecks";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const sources = import.meta.glob(["./*Report.ts", "./lostSamples.ts", "./orderedAnswers.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Drawings are not part of a thesis chapter. */
const isCaption = (s: string) => /The number is the answer above|The answer above adds up|الإجابة المذكورة أعلاه|الإجابة أعلاه تجمع/.test(s);

describe("the voice of a thesis", () => {
  it("leaves no sentence of any analysis that talks to the person", () => {
    for (const locale of ["ar", "en"] as const) {
      for (const [name, result] of Object.entries(results)) {
        const { paragraphs, footnotes, tables } = buildReport(result, locale);
        for (const text of [...paragraphs, ...footnotes, ...tables.map((t) => t.title)]) {
          expect(inThesisVoice(text, locale), `${name}, ${locale}`).not.toMatch(TO_THE_PERSON);
        }
      }
    }
  });

  // Many sentences appear only for unusual data, so the texts themselves are read too. If this fails after a new
  // sentence such as "check your file", add its neutral form to thesisVoice.ts.
  it("knows every sentence in the source that does", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(4);
    for (const [file, code] of Object.entries(sources)) {
      const withoutComments = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      for (const [, , raw] of withoutComments.matchAll(/(["`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
        const text = raw.replace(/\$\{[^{}]*\}/g, "X");
        if (!text.includes(" ") || isCaption(text)) continue;
        const locale = /[\u0621-\u064a]/.test(text) ? "ar" : "en";
        const plain = inThesisVoice(text, locale);
        expect(plain, file).not.toMatch(TO_THE_PERSON);
      }
    }
  });

  it("keeps the interval, and not the advice, beside the smallest value that matters", () => {
    const voiced = (name: string, matters: number | null, locale: "ar" | "en") => buildReport({ ...results[name], matters }, locale).paragraphs.map((t) => inThesisVoice(t, locale));
    for (const locale of ["ar", "en"] as const) {
      for (const name of ["welch", "anova", "correlation", "correlations", "paired", "repeated"]) {
        for (const matters of [null, 0.001, 0.05, 0.3, 0.5, 0.9]) for (const text of voiced(name, matters, locale)) expect(text, `${name}, ${matters}`).not.toMatch(TO_THE_PERSON);
      }
    }
    expect(voiced("welch", null, "en")).toContain("The 95% confidence interval for the difference runs from -0.346 to 0.279. Values outside it are less compatible with these answers.");
    expect(voiced("correlation", 0.1, "en").join("\n")).toContain("The relationship is large enough to matter: the whole interval is beyond 0.100, the smallest value set as important.");
    expect(voiced("welch", 0.9, "ar").join("\n")).toContain("لا يوجد فرق بالقدر الذي اعتُبر مهمًا: فترة الثقة 95% من");
  });

  it("leaves out the choice that would give errors by place, and keeps what is wrong with those of the model", () => {
    for (const names of [["hours"], ["hours", "age"]]) {
      const notes = names.map((name) => ({ code: "changes_by_place", detail: { key: name, names: [name] } }));
      const said = doubtNotes({ ...results.nested, notes } as DataAnalysisResult).changes_by_place(names.join(", "));
      const [en, ar] = [inThesisVoice(said[0], "en"), inThesisVoice(said[1], "ar")];
      expect(said[0] + said[1]).toMatch(/Take each place as one piece.*اعتبار كل مكان قطعة واحدة/s);
      expect(en).toContain("too small");
      expect(ar).toContain("أصغر من اللازم");
      expect(en + ar).not.toMatch(/as one piece|choices of this analysis|قطعة واحدة|اختيار/);
      for (const text of [en, ar]) expect(text).not.toMatch(TO_THE_PERSON);
    }
  });

  it("keeps the name of an axis that is made of axes, which is no predictor", () => {
    expect(inThesisVoice("المحاور التي تتكوّن من محاور أخرى (عوامل من الدرجة الثانية)", "ar")).toBe("المحاور التي تتكوّن من محاور أخرى (عوامل من الدرجة الثانية)");
    expect(inThesisVoice("النموذج فيه عوامل كثيرة", "ar")).toBe("النموذج فيه متغيرات مستقلة كثيرة");
  });

  it("changes no number and no name", () => {
    expect(inThesisVoice("“Your data plan” is 3.21 (p = .031).", "en")).toBe("“Your data plan” is 3.21 (p = .031).");
    expect(inThesisVoice("تؤيد بياناتك «النمو» بقدر 4.20 مرة.", "ar")).toBe("تؤيد البيانات «النمو» بقدر 4.20 مرة.");
  });
});
