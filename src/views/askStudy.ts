import { documentText } from "../i18n/chapter";
import { assistantText } from "../i18n/assistant";
import type { AiSentence, AiTask } from "../types/ai";
import type { DatasetSummary } from "../types/dataAnalysis";
import { isTold, type Chapter, type Decision } from "./chapter";
import { entriesOf } from "./chapterEntries";
import { changeInWords } from "./chapterReport";
import { beforeLast } from "./mapChange";
import { analysesForAi, columnsForAi, type PlannedKind } from "./assistantPlan";
import type { OutputItem } from "./outputs";
import { changeForAi, type resultsForAi } from "./resultsForAi";

type Locale = "ar" | "en";

export interface ResultsAnswer {
  id: string;
  question: string;
  sentences: AiSentence[];
  /** The entries in the order in which they were sent. */
  sources: string[];
  /** What the person can ask for next, when the results do not hold the answer. */
  suggestion: string;
  /** When it came, to see whether the numbers changed since. */
  at: string;
}

/** Kept in the app, so that a look at a result does not lose the answers. */
export interface ResultsTalk {
  question: string;
  /** The question is written, and what is sent for it is shown. */
  ready: boolean;
  /** Entries that the person does not want to ask about. */
  left: string[];
  answers: ResultsAnswer[];
}
export const NO_TALK: ResultsTalk = { question: "", ready: false, left: [], answers: [] };

/** The decision on a hypothesis outside the chapter, where no line waits to be filled in. */
export const decisionSaid = (decision: Decision, feminine: boolean, locale: Locale) => (decision.kind === "undecided" ? assistantText[locale].ask.undecided : documentText(locale, feminine).decision(decision));

/** What a service gets to read for a question: the results, and what the study made of them. No row of the file. */
export function answerTask(
  question: string,
  results: ReturnType<typeof resultsForAi>,
  chapter: Chapter | null,
  items: OutputItem[],
  /** Null when no request can be made now. */
  data: DatasetSummary | null,
  kinds: Record<PlannedKind, readonly [string, string]>,
  locale: Locale,
): Extract<AiTask, { task: "answer" }> {
  const place = (id: string) => results.findIndex((r) => r.item.id === id) + 1;
  const d = documentText(locale, chapter?.feminine ?? false);
  const said = (decision: Decision) => decisionSaid(decision, chapter?.feminine ?? false, locale).replace(/[\u200e\u200f]/g, "");
  const past = chapter && beforeLast(chapter, items);
  const was = new Map(past ? entriesOf(past.chapter, past.items, locale).filter((e) => e.linked.length > 0).map((e) => [e.h.id, said(e.decision)]) : []);
  const hypotheses = (chapter ? entriesOf(chapter, items, locale) : []).map(({ h, linked, decision }) => {
    const [now, before] = [said(decision), was.get(h.id)];
    return { text: h.text.trim(), decision: now, before: before && before !== now ? before : "", results: [...new Set(linked.map((l) => place(l.item.id)))].filter((n) => n > 0) };
  });
  return {
    task: "answer",
    language: locale,
    question: question.trim(),
    hypotheses,
    changes: (chapter?.changes ?? []).filter(isTold).flatMap((c) => [...changeInWords(changeForAi(c, locale), chapter!.feminine, locale), ...(c.why.trim() ? [d.changedWhy(c.why.trim())] : [])]),
    results: results.map((r) => r.text),
    columns: data ? columnsForAi(data).map((c) => c.name) : [],
    analyses: data ? analysesForAi(data, kinds).map(({ id }) => kinds[id as PlannedKind][0]) : [],
  };
}

/** Whether a result that an answer rests on is gone, or was calculated again since. */
export const isOld = (answer: ResultsAnswer, items: OutputItem[]) =>
  [...new Set(answer.sentences.flatMap((s) => s.results))].some((n) => {
    const item = items.find((i) => i.id === answer.sources[n - 1]);
    return !item || (item.kind === "analysis" && (item.earlier ?? []).some((e) => e.replacedAt > answer.at));
  });

/** Questions about this very study, for a person who does not know what can be asked. */
export function questionsFor(chapter: Chapter | null, items: OutputItem[], locale: Locale): string[] {
  const t = assistantText[locale].ask.offers;
  const tested = chapter ? entriesOf(chapter, items, locale).filter((e) => e.linked.length > 0) : [];
  const open = tested.find((e) => ["unsupported", "opposite", "not_rejected", "partly", "partly_rejected"].includes(e.decision.kind));
  return [
    ...(open ? [t.why(open.name, open.decision.kind.startsWith("partly"))] : []),
    ...(tested.length > 1 ? [t.strongest] : []),
    ...((chapter?.changes ?? []).some(isTold) ? [t.changed] : []),
    t.main,
  ].slice(0, 3);
}
