import type { DatasetSummary } from "../types/dataAnalysis";
import { NO_PREPARATION, choicesBy, inOrder, isSameData, keepKnown, keyMover, moveChoices, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { entryFor, type DataShelf } from "./dataShelf";
import { axesNotSame, axesToday, changedSince, choicesToday, madeOtherwise } from "./decisions";
import { followWords, moveWords } from "./followWords";

/** Whether the data are prepared today exactly as they were for this result. */
export const isPreparedAlike = (made: Made, now: SavedSession): boolean => {
  const said = (work: SavedSession) => JSON.stringify(work.preparation ?? NO_PREPARATION, inOrder);
  return said(made.work) === said(now) && changedSince(made, now).length === 0;
};

/**
 * The choices of a result for its data as they are prepared now. What means something else today is left empty, so that
 * nothing is calculated from another axis or another answer without a word. The older preparation never comes back.
 */
export function choicesAgain(made: Made, now: SavedSession, data: DatasetSummary): Choices {
  const { work } = made;
  const same = isSameData(work, data);
  // Which numbers mean no answer is a fact about the data, and what the person said last counts.
  const withSaid = (choices: Choices): Choices => ({ ...choices, noAnswer: { ...choices.noAnswer, ...now.choices.noAnswer } });
  if (same && isPreparedAlike(made, now)) return withSaid(work.choices);
  const other = axesNotSame(work, now);
  const isOther = madeOtherwise(work, now);
  const start = choicesToday(work.choices, same ? axesToday(made, now) : []);
  const own = choicesBy(start, (key) => (other.has(/^S\d+/.exec(key)?.[0] ?? "") || isOther(key) ? "" : key));
  const moved = same ? own : moveChoices({ ...work, choices: own }, data);
  const words = same ? (work.said ?? {}) : moveWords(work.said ?? {}, keyMover(work, data));
  return withSaid(keepKnown(followWords(moved, words, data), data));
}

/** Whether the data of a result are the ones that are open now. */
export const isOpenData = (made: Made, now: SavedSession, shelf: DataShelf, data: DatasetSummary): boolean =>
  isSameData(now, data) && (now.source.type === "sample" || (shelf.all.find((e) => e.id === made.entry?.id) ?? entryFor(shelf, made.work))?.id === shelf.open);

/** An answer about a result, a run without some people and one group of a column have no choices of their own. */
export const hasChoices = (made: Made | null | undefined): made is Made => Boolean(made && made.followUp === null && !made.leaveOut && !made.request.only);
