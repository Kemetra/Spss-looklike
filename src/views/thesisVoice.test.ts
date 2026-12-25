import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const sources = import.meta.glob(["./*Report.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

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

  it("changes no number and no name", () => {
    expect(inThesisVoice("“Your data plan” is 3.21 (p = .031).", "en")).toBe("“Your data plan” is 3.21 (p = .031).");
    expect(inThesisVoice("تؤيد بياناتك «النمو» بقدر 4.20 مرة.", "ar")).toBe("تؤيد البيانات «النمو» بقدر 4.20 مرة.");
  });
});
