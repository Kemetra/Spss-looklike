import { describe, expect, it } from "vitest";
import { aiText } from "../i18n/ai";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { chapterForAi, chapterReport } from "./chapterFile";
import { withOtherNumbers } from "./oneAnswer";
import type { AnalysisItem } from "./outputs";
import { withoutRareAnswers } from "./ownWords";
import { questionsForAi } from "./questionsForAi";
import { paragraphsOf } from "./ReviewPanel";
import { resultForAi, resultsForAi, studyWithoutRare } from "./resultsForAi";
import one from "./testData/oneAnswer.json";
import lone from "./testData/loneValues.json";
import sample from "./testData/sampleResults.json";
import { vivaQuestions } from "./viva";

/** Real results of the app on invented people, in each of which one person stands alone with a number that nobody else has (`one_answer_tests.rs`). */
const results = lone as unknown as Record<string, DataAnalysisResult>;
const LONE = /17\.37|91\.93|\b543\b|88\.8|77\.7|63\.21/g;
const LOCALES = ["en", "ar"] as const;
const WORDS = { language: "screen", names: [], terms: [] } as never;
const BESIDE = { standing: () => null, stale: new Set<string>() };

const itemsOf = (all: Record<string, DataAnalysisResult>) => Object.entries(all).map(([id, result]) => ({ id, kind: "analysis", title: null, result, made: null, addedAt: "", aiDraft: null, earlier: [] })) as unknown as AnalysisItem[];
const chapterOf = (items: AnalysisItem[]) => ({ ...NEW_CHAPTER, hypotheses: items.map(({ id }) => ({ id, text: "It matters", kind: "research", comment: "", results: [{ itemId: id, findings: null, expected: null, skip: [] }] })) }) as unknown as Chapter;
const rowOf = (name: string, table: string, label: string) => resultForAi({ result: results[name], made: null }, "en").tables.find((t) => t.title === table)!.rows.find((r) => r.label === label)!.cells;
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
const sentences = (texts: string[]) => texts.flatMap((t) => plain(t).split(/(?<=[.!?؟])\s+/));

describe("a person who stands alone", () => {
  it("is in the results that these tests rest on", () => {
    for (const number of ["17.37", "91.93", "543", "88.8", "77.7", "63.21"]) expect(JSON.stringify(lone)).toContain(number);
  });

  it("is told with none of their numbers, in any request about a result or a study", () => {
    const items = itemsOf(results);
    const chapter = chapterOf(items);
    for (const locale of LOCALES) {
      const sent = resultsForAi(items, locale).map(({ item, text }) => {
        // The longest time of everybody is somebody's own, as the highest value of a column is.
        if (item.id === "waiting") for (const row of text.tables[0].rows) if (/^(Everyone|الكل|الجميع)/.test(row.label)) row.cells.pop();
        return text;
      });
      expect(JSON.stringify(sent).match(LONE)).toBeNull();
      expect(JSON.stringify(vivaQuestions(items, chapter, locale)).match(LONE)).not.toBeNull();
      expect(JSON.stringify(questionsForAi(chapter, items, locale)).match(LONE)).toBeNull();
      expect(paragraphsOf(chapterReport(chapter, items, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).not.toBeNull();
      expect(paragraphsOf(chapterForAi(chapter, items, WORDS, DEFAULT_LOOK, locale, BESIDE)).join("\n").match(LONE)).toBeNull();
    }
  });

  it("changes no sentence: it is the same, or it is left out", () => {
    // Also where the engine gives no such result today: each group in turn has one person.
    const planted = Object.entries(sample as unknown as Record<string, DataAnalysisResult>).flatMap(([id, result]) =>
      result.tables.flatMap((t, n) => {
        const at = t.columns.findIndex((c) => c.key === "n");
        return at < 0 ? [] : t.rows.slice(0, 3).map((_, row): [string, DataAnalysisResult] => [`${id} ${t.id} ${row}`, { ...result, saidByOne: [], tables: result.tables.map((x, i) => (i === n ? { ...x, rows: x.rows.map((r, j) => (j === row ? { ...r, cells: r.cells.map((v, c) => (c === at ? 1 : v)) } : r)) } : x)) }]);
      }),
    );
    const wrong: string[] = [];
    for (const [name, result] of [...Object.entries(results), ...planted]) for (const locale of LOCALES) {
      // The real numbers, with other words for an answer of one person.
      const t = aiText[locale];
      const report = buildReport(withoutRareAnswers({ result, made: null }, { one: t.oneAnswer, unknown: t.unknownAnswer, own: t.ownAnswer }).result, locale);
      const said = new Set(sentences([...report.paragraphs, ...report.footnotes]));
      const added = new Set(sentences([t.ownAnswersOut, t.unknownAnswers]));
      for (const s of sentences(resultForAi({ result, made: null }, locale).notes)) if (!said.has(s) && !added.has(s)) wrong.push(`${locale} ${name}: ${s}`);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("keeps the sentences about everybody else, and their numbers", () => {
    const { notes } = resultForAi({ result: results.waiting, made: null }, "en");
    expect(notes.filter((n) => n.startsWith("In “"))).toHaveLength(2);
    expect(notes.join()).not.toContain("fewer than half");
    expect(rowOf("two_factors", "Descriptive Statistics", "North - Man")).toEqual(["1", "", ""]);
    expect(rowOf("two_factors", "Estimated Marginal Means", "North - Man")).toEqual(["", "", "", ""]);
    expect(rowOf("two_factors", "Estimated Marginal Means", "North - Woman")[0]).toBe("6.938");
    expect(rowOf("two_factors", "Pairwise Comparisons", "East - South")[0]).toBe("-0.467");
    expect(rowOf("clusters", "The average of each group", "Far")).toEqual(["3.127", "9.708", "2.056", ""]);
  });

  it("cannot be worked out from an average in which each cell has the same weight, or from a difference", () => {
    // Twice the average of the north, less that of its women, is the score of its only man.
    expect(rowOf("two_factors", "Estimated Marginal Means", "North")[0]).toBe("");
    expect(rowOf("two_factors", "Pairwise Comparisons", "East - North").slice(0, 2)).toEqual(["", ""]);
    expect(rowOf("two_factors", "Pairwise Comparisons", "Man - Woman").slice(0, 2)).toEqual(["", ""]);
    expect(rowOf("ask", "The difference", "Difference")[0]).toBe("");
    expect(JSON.stringify(rowOf("regression", "Coefficients", "[an answer of one person, 1]"))).not.toMatch(/36\.7/);
  });

  it("changes neither the decisions nor the questions", () => {
    const items = itemsOf({ ...results, ...(one as unknown as Record<string, DataAnalysisResult>) });
    const chapter = chapterOf(items);
    for (const locale of LOCALES) {
      const study = studyWithoutRare(chapter, items, locale);
      expect(entriesOf(study.chapter!, study.items, locale).map((e) => e.decision)).toEqual(entriesOf(chapter, items, locale).map((e) => e.decision));
      expect(questionsForAi(chapter, items, locale).map((q) => q.id)).toEqual(vivaQuestions(items, chapter, locale).map((q) => q.id));
    }
  });

  it("costs nothing where nobody stands alone, and never changes what is saved", () => {
    const { welch } = sample as unknown as Record<string, DataAnalysisResult>;
    expect(withOtherNumbers(welch)).toBe(welch);
    const before = JSON.stringify(results);
    for (const result of Object.values(results)) withOtherNumbers(result);
    expect(JSON.stringify(results)).toBe(before);
  });
});
