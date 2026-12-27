import { commentsText } from "../i18n/comments";
import type { Chapter, ChapterChange } from "./chapter";
import { changeInWords } from "./chapterReport";
import type { CommentCard } from "./comments";
import { findingsFor, findingsOf, saidWithNumbers } from "./findings";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";

/** What a change did, for the reply to the comment that asked for it: the chapter's own sentences, and what R calculated. Why, and what it means, is the person's. `again`: how many results have new numbers. */
export function replyTo(change: ChapterChange, chapter: Chapter, items: OutputItem[], again: number, locale: "ar" | "en"): { text: string; links: string[] } {
  const t = commentsText[locale];
  const before = new Set(change.replaced.flatMap((r) => r.results.map((l) => l.itemId)));
  const tested = [...change.added, ...change.replaced.map((r) => r.hypothesis)].flatMap((id) => chapter.hypotheses.find((h) => h.id === id)?.results.filter((l) => !before.has(l.itemId)) ?? []);
  const links = [...new Set([...change.described, ...tested.map((l) => l.itemId)])];
  const lines = links.flatMap((id) => {
    const item = items.find((i): i is AnalysisItem => i.id === id && i.kind === "analysis");
    if (!item) return [];
    const numbers = findingsFor(findingsOf(item.result, locale), change.request).map((f) => saidWithNumbers(f, locale));
    return [t.newResult(titleOf(item, locale), numbers.join(locale === "ar" ? "؛ " : "; "))];
  });
  return { text: [...changeInWords(change, chapter.feminine, locale), ...lines, ...(again > 0 ? [t.madeAgain(again)] : [])].join("\n"), links };
}

/** The card after its change was made. What the person wrote stays. `whole`: nothing that it asks for is left. */
export function answered(card: CommentCard, id: string, { text, links }: ReturnType<typeof replyTo>, whole: boolean): CommentCard {
  return {
    ...card,
    reply: [card.reply.trimEnd(), text].filter(Boolean).join("\n"),
    links: [...new Set([...card.links, ...links])],
    state: whole ? "done" : card.state,
    answers: [...(card.answers ?? []), { id, text, links: links.filter((l) => !card.links.includes(l)) }],
  };
}

/** The card after the way back from a change: open again, without what the app had added. A reply that the person changed is theirs. */
export function reopened(card: CommentCard, id: string): CommentCard {
  const answer = card.answers?.find((a) => a.id === id);
  if (!answer) return card;
  const { answers, ...rest } = card;
  const left = answers!.filter((a) => a !== answer);
  return {
    ...rest,
    reply: answer.text && card.reply.endsWith(answer.text) ? card.reply.slice(0, -answer.text.length).trimEnd() : card.reply,
    links: card.links.filter((l) => !answer.links.includes(l)),
    state: card.state === "done" ? "todo" : card.state,
    ...(left.length > 0 && { answers: left }),
  };
}
