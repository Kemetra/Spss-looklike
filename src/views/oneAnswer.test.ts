import { describe, expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import type { AnalysisItem } from "./outputs";
import { withoutRareAnswers } from "./ownWords";
import { resultForAi } from "./resultsForAi";
import kept from "./testData/oneAnswer.json";

/** Real results of the app on invented people: one is an imam, one answered "No" where the others said "Yes" or "Perhaps", and one is 91 years old (`one_answer_tests.rs`). */
const results = kept as unknown as Record<string, DataAnalysisResult>;
const NAMES = Object.keys(results);
const LOCALES = ["en", "ar"] as const;
const item = (result: DataAnalysisResult, made: AnalysisItem["made"] = null) => ({ result, made });
const old = ({ saidByOne: _, ...result }: DataAnalysisResult): DataAnalysisResult => result;
/** The same result with another word for an answer, in the labels alone. */
const renamed = (result: DataAnalysisResult, from: string, to: string): DataAnalysisResult => JSON.parse(JSON.stringify(result).replaceAll(`"${from}"`, `"${to}"`));
const sent = (result: DataAnalysisResult, locale: "en" | "ar", made: AnalysisItem["made"] = null) => JSON.stringify(resultForAi(item(result, made), locale));
const instead = (locale: "en" | "ar") => ({ one: aiText[locale].oneAnswer, unknown: aiText[locale].unknownAnswer });

describe("an answer that only one person gave", () => {
  it("does not reach the assistant from any analysis", () => {
    expect(NAMES.length).toBeGreaterThan(10);
    for (const name of NAMES) for (const locale of LOCALES) {
      const text = sent(results[name], locale);
      expect(text, name).not.toMatch(name === "regression_codes" ? /Imam|\b91\b/ : /Imam/);
      const hidden = results[name].saidByOne!.length > 0;
      expect(text.includes(aiText[locale].ownAnswersOut), name).toBe(hidden);
      if (hidden) expect(text, name).toMatch(locale === "en" ? /\[an answer of one person/ : /\[إجابة شخص واحد/);
      // It is known how many people gave the others.
      expect(text, name).not.toContain(aiText[locale].unknownAnswers);
    }
  });

  it("leaves the sentences as they are when the answer is a word of the language", () => {
    // Those where the imam is the only one, so that one word stands for all of them.
    const alone = NAMES.filter((name) => results[name].saidByOne!.length === 1 && results[name].saidByOne![0].names[0] === "Imam");
    expect(alone.length).toBeGreaterThan(6);
    for (const name of alone) for (const locale of LOCALES) for (const word of ["No", "Not", "significant", "one", "لا", "ليست"]) {
      const { result } = withoutRareAnswers(item(renamed(results[name], "Imam", word)), instead(locale));
      const same = renamed(results[name], "Imam", aiText[locale].oneAnswer(null));
      expect(buildReport(result, locale), `${name} ${word}`).toEqual(buildReport({ ...same, saidByOne: [] }, locale));
    }
  });

  it("keeps an answer of the same words that many people gave to another question", () => {
    const text = JSON.parse(sent(results.descriptives, "en")) as { tables: { title: string; rows: { label: string }[] }[] };
    const labels = (title: string) => text.tables.filter((t) => t.title.includes(title)).flatMap((t) => t.rows.map((r) => r.label));
    expect(labels("Member")).toContain("No");
    expect(labels("Smokes")).not.toContain("No");
  });

  it("stays where the person gave the answers numbers, because they are choices", () => {
    const made = { work: { columns: ["Job", "Smokes"], preparation: { codings: [{ columns: ["V1"], answers: [] }] } }, request: {} } as unknown as AnalysisItem["made"];
    expect(sent(results.regression, "en", made)).toContain("Imam");
  });

  it("is hidden in a result of an older version too, with every answer whose count it does not tell", () => {
    for (const locale of LOCALES) {
      const counted = sent(old(results.descriptives), locale);
      expect(counted).not.toContain("Imam");
      expect(counted).toContain("Nurse");
      expect(counted).not.toContain(aiText[locale].unknownAnswers);
      const silent = sent(old(results.regression), locale);
      expect(silent).not.toMatch(/Imam|Nurse/);
      expect(silent).toContain(aiText[locale].unknownAnswers);
      expect(sent(old(results.regression_plain), locale)).toContain("First");
    }
  });

  it("is hidden where its one person was left out of everything", () => {
    const { regression_plain: plain } = results;
    const result = { ...plain, preparation: { ...plain.preparation, excluded: { total: 3, rows: [], answers: [{ column: "Job", text: "Mayor", count: 1 }, { column: "Job", text: "Porter", count: 2 }] } } };
    for (const locale of LOCALES) {
      expect(sent(result, locale)).not.toContain("Mayor");
      expect(sent(result, locale)).toContain("Porter");
    }
  });

  it("leaves out the name of the file also where it holds the answer", () => {
    for (const locale of LOCALES) expect(sent({ ...results.regression, fileName: "Imam study.csv" }, locale)).not.toMatch(/Imam|study\.csv/);
  });
});
