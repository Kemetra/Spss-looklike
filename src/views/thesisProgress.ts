import { chapterText } from "../i18n/chapter";
import { commentsText } from "../i18n/comments";
import { toReportText } from "../i18n/toReport";
import { vivaText } from "../i18n/viva";
import { wordsText } from "../i18n/words";
import type { Chapter } from "./chapter";
import { CLOSED } from "./comments";
import type { PlanLine } from "../types/dataAnalysis";
import type { AnalysisItem, OutputItem } from "./outputs";
import { chosenIn, onSlides } from "./papers";
import { testedIn } from "./slides";
import { openPoints, reportPoints, type Study } from "./toReport";
import { chapterIn, itemsIn, missingIn, type FoundName, type Locale } from "./thesisWords";
import type { useOutputs } from "./useOutputs";
import { vivaQuestions } from "./viva";
import { wideClaimsIn } from "./wideClaims";

export type ThesisPart = "chapter" | "papers" | "prior" | "words" | "comments" | "viva" | "slides" | "reporting";
type Work = Pick<ReturnType<typeof useOutputs>, "items" | "chapter" | "papers" | "prior" | "words" | "comments" | "viva" | "reported"> & Pick<Study, "data" | "plans">;

/** Hypotheses with a result that is still in the list. */
export const testedCount = (chapter: Chapter | null, items: OutputItem[]) =>
  chapter?.hypotheses.filter((h) => h.results.some((l) => items.some((i) => i.id === l.itemId))).length ?? 0;

/** How far each part of the thesis is, in the words of its own page. A part that nobody has begun says nothing. `lines`: the written thesis, while it is open. */
export function thesisProgress({ items, chapter, papers, prior, words, comments, viva, reported, data, plans }: Work, found: FoundName[], locale: Locale, lines: PlanLine[] | null = null): Partial<Record<ThesisPart, string>> {
  const say = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const chosen = chosenIn(items, papers);
  const slides = onSlides(chosen, papers, testedIn(chapter)).length;
  const missing = ([locale === "ar" ? "en" : "ar", locale] as const).flatMap((l) => {
    const n = missingIn(found, words, l).length;
    return n > 0 ? [wordsText[locale].missing[l](n)] : [];
  });
  const claims = wideClaimsIn(lines, chapter, items.filter((i): i is AnalysisItem => i.kind === "analysis"));
  const questions = chosen.length > 0 ? vivaQuestions(itemsIn(items, words, locale), chapter && chapterIn(chapter, items, words, locale), locale, claims) : [];
  const open = Object.keys(reported).length > 0 ? openPoints(reportPoints({ items, words, chapter, prior, data, plans }, reported, locale)).length : null;
  const all: Record<ThesisPart, string | false> = {
    chapter: chapter !== null && chapter.hypotheses.length > 0 && chapterText[locale].progress(testedCount(chapter, items), chapter.hypotheses.length),
    papers: chosen.length > 0 && say(`From your results: ${chosen.length}`, `من نتائجك: ${chosen.length}`),
    prior: prior.studies.length > 0 && say(`Studies: ${prior.studies.length}`, `الدراسات: ${prior.studies.length}`),
    // Whoever writes in one language has nothing to translate.
    words: words.names.length > 0 && (missing[0] ?? wordsText[locale].allDone),
    comments: comments.length > 0 && commentsText[locale].progress(comments.filter((c) => CLOSED.includes(c.state)).length, comments.length),
    viva: questions.length > 0 && vivaText[locale].readyCount(questions.filter((q) => viva[q.id]?.ready === true).length, questions.length),
    // With nothing open it says who ticked, and not that the thesis is ready.
    reporting: open !== null && (open > 0 ? toReportText[locale].open_(open) : toReportText[locale].allTicked),
    slides: slides > 0 && say(`Results on slides: ${slides}`, `نتائج لها شرائح: ${slides}`),
  };
  return Object.fromEntries(Object.entries(all).filter(([, text]) => text)) as Partial<Record<ThesisPart, string>>;
}
