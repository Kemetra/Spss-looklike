import type { AnalysisKind } from "../types/dataAnalysis";

export type Slot = "outcome" | "group" | "chosen";
export type Word = { text: string } | { slot: Slot };

/** The simple analyses, each as the one question that it answers. */
export const SENTENCES: Partial<Record<AnalysisKind, readonly [en: string, ar: string]>> = {
  compare_groups: ["Does {outcome} differ by {group}?", "هل توجد فروق في {outcome} حسب {group}؟"],
  correlation: ["How are {chosen} related?", "ما العلاقة بين {chosen}؟"],
  regression: ["How well do {chosen} explain {outcome}?", "ما مدى تفسير {chosen} لنتائج {outcome}؟"],
  reliability: ["How reliable is the scale of {chosen}?", "ما ثبات مقياس {chosen}؟"],
  association: ["Is {outcome} related to {group}?", "هل توجد علاقة بين {outcome} و{group}؟"],
  descriptives: ["What do the answers to {chosen} look like?", "كيف تبدو إجابات {chosen}؟"],
};

/** The question in its parts: words that stay, and places for columns. Null: this analysis keeps its form. */
export function questionOf(kind: AnalysisKind, locale: "ar" | "en"): Word[] | null {
  const sentence = SENTENCES[kind]?.[locale === "ar" ? 1 : 0];
  if (!sentence) return null;
  return sentence
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((part) => (part.startsWith("{") ? { slot: part.slice(1, -1) as Slot } : { text: part }));
}

const MOST_NAMED = 3;
/** The names that a place in the sentence shows, and how many more it holds. */
export const namesShown = (names: string[]) => (names.length > MOST_NAMED ? { names: names.slice(0, 2), more: names.length - 2 } : { names, more: 0 });
