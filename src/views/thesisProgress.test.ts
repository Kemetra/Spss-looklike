import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink, type Hypothesis } from "./chapter";
import { typedCards } from "./comments";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { NO_PLANS } from "./plansNow";
import { NO_BOARD } from "./priorStudies";
import sample from "./testData/sampleResults.json";
import { thesisProgress } from "./thesisProgress";
import { NO_WORDS, type FoundName } from "./thesisWords";
import { vivaQuestions } from "./viva";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const item = (id: string): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result: results[id] });
const hypothesis = (id: string, linked: string[]): Hypothesis => ({ id, text: `Hypothesis ${id}`, kind: "research", results: linked.map(newLink), comment: "" });
const nothing = { items: [], chapter: null, papers: NO_PAPERS, prior: NO_BOARD, words: NO_WORDS, comments: [], viva: {}, reported: {}, data: null, plans: NO_PLANS };
const column: FoundName = { name: "الرضا", group: "columns", written: "ar" };

describe("how far each part of the thesis is", () => {
  it("says nothing of what nobody has begun", () => {
    expect(thesisProgress(nothing, [], "en")).toEqual({});
    // A name that is not translated is no work left for a person who writes in one language.
    expect(thesisProgress({ ...nothing, items: [item("welch")] }, [column], "ar").words).toBeUndefined();
  });

  it("counts what is there, in the words of each page", () => {
    const items = [item("welch"), item("anova")];
    const [first, second] = typedCards("Add the effect size\nWhy were people left out?", "en");
    const work = {
      ...nothing,
      items,
      // The result of the second one was taken out of the list.
      chapter: { ...NEW_CHAPTER, hypotheses: [hypothesis("a", ["welch"]), hypothesis("b", ["gone"]), hypothesis("c", [])] },
      words: { ...NO_WORDS, names: [{ name: "x", ar: "س", en: "" }] },
      comments: [{ ...first, state: "kept" as const }, second],
    };
    const questions = vivaQuestions(items, work.chapter, "en");
    const said = thesisProgress({ ...work, viva: { [questions[0].id]: { text: "", ready: true } } }, [column], "en");
    expect(said).toEqual({
      chapter: "1 of 3 have a result",
      papers: "From your results: 2",
      words: "Not translated into English: 1",
      comments: "Settled: 1 of 2",
      viva: `Ready: 1 of ${questions.length}`,
      slides: "Results on slides: 1",
    });
    expect(thesisProgress(work, [], "ar").words).toBe("كل ما هنا مترجم.");
  });
});
