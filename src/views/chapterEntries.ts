import { documentText } from "../i18n/chapter";
import { decide, resolve, type Chapter, type Decision, type Hypothesis, type Linked } from "./chapter";
import type { OutputItem } from "./outputs";

/** A hypothesis or a question of the chapter, with its results and what they decide. */
export interface ChapterEntry {
  h: Hypothesis;
  /** "The third hypothesis", counted among its own kind. */
  name: string;
  linked: Linked[];
  decision: Decision;
}

export function entriesOf(chapter: Chapter, items: OutputItem[], locale: "ar" | "en"): ChapterEntry[] {
  const d = documentText(locale, chapter.feminine);
  const count = { hypothesis: 0, question: 0 };
  return chapter.hypotheses.map((h) => {
    const kind = h.kind === "question" ? "question" : "hypothesis";
    const linked = resolve(h.results, items, h.text, locale);
    return { h, name: d[kind](++count[kind]), linked, decision: decide(h.kind, linked, h.text) };
  });
}
