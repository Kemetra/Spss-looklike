import type { Preparation } from "../types/dataAnalysis";
import type { Made, SavedSession } from "./analysisChoices";
import type { Chapter } from "./chapter";
import { changedSince, type Changed } from "./decisions";
import type { OutputItem } from "./outputs";
import { isStep, type Step } from "./repeat";

/** A result that was calculated before something it rests on was decided in another way, and what that is. */
export interface Touched {
  step: Step;
  changed: Changed[];
}

/** The results that a change of the data reaches. All others keep their numbers and are not called old. */
export const touchedBy = (items: OutputItem[], nowOf: (made: Made) => SavedSession | null): Touched[] =>
  items.filter(isStep).flatMap((step) => {
    const now = nowOf(step.made);
    const changed = now ? changedSince(step.made, now, step.result.notes) : [];
    return changed.length > 0 ? [{ step, changed }] : [];
  });

/** What a preparation would reach that nothing has reached before. `openOf`: the open data behind a result, or null when it came from others. */
export function wouldTouch(items: OutputItem[], openOf: (made: Made) => SavedSession | null, next: Preparation): Touched[] {
  const before = new Set(touchedBy(items, openOf).map((t) => t.step.id));
  const after = touchedBy(items, (made) => {
    const now = openOf(made);
    return now && { ...now, preparation: next };
  });
  return after.filter((t) => !before.has(t.step.id));
}

/** The hypotheses of the chapter, counted from 1, whose decision rests on one of these results. */
export const hypothesesOn = (touched: Touched[], chapter: Chapter | null): number[] =>
  (chapter?.hypotheses ?? []).flatMap((h, i) => (h.results.some((l) => touched.some((t) => t.step.id === l.itemId)) ? [i + 1] : []));

/** Everything that was decided in another way, each thing once. */
export const whatChanged = (touched: Touched[]): Changed[] =>
  touched.flatMap((t) => t.changed).filter((c, i, all) => all.findIndex((x) => x.what === c.what && x.name === c.name) === i);
