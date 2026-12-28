import type { Preparation } from "../types/dataAnalysis";
import type { Made, SavedSession } from "./analysisChoices";
import type { Chapter } from "./chapter";
import { changedSince, unsureAxes, type AxisUnsure, type Changed } from "./decisions";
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

/** A result with a part of its own that has questions of an axis which was changed or taken away. Nobody can tell whether it has to follow, so it is named and not called old. */
export interface Unsure {
  step: Step;
  axes: AxisUnsure[];
}
export const unsureOf = (items: OutputItem[], nowOf: (made: Made) => SavedSession | null): Unsure[] =>
  items.filter(isStep).flatMap((step) => {
    const now = nowOf(step.made);
    const axes = now ? unsureAxes(step.made, now) : [];
    return axes.length > 0 ? [{ step, axes }] : [];
  });

const prepared = (openOf: (made: Made) => SavedSession | null, next: Preparation) => (made: Made) => {
  const now = openOf(made);
  return now && { ...now, preparation: next };
};

/** What a preparation would reach that nothing has reached before. `openOf`: the open data behind a result, or null when it came from others. */
export function wouldTouch(items: OutputItem[], openOf: (made: Made) => SavedSession | null, next: Preparation): Touched[] {
  const before = new Set(touchedBy(items, openOf).map((t) => t.step.id));
  return touchedBy(items, prepared(openOf, next)).filter((t) => !before.has(t.step.id));
}
/** The results that a preparation would leave open in the same way. */
export function wouldBeUnsure(items: OutputItem[], openOf: (made: Made) => SavedSession | null, next: Preparation): Unsure[] {
  const before = new Set(unsureOf(items, openOf).map((u) => u.step.id));
  return unsureOf(items, prepared(openOf, next)).filter((u) => !before.has(u.step.id));
}

/** The hypotheses of the chapter, counted from 1, whose decision rests on one of these results. */
export const hypothesesOn = (touched: Touched[], chapter: Chapter | null): number[] =>
  (chapter?.hypotheses ?? []).flatMap((h, i) => (h.results.some((l) => touched.some((t) => t.step.id === l.itemId)) ? [i + 1] : []));

/** Everything that was decided in another way, each thing once. */
export const whatChanged = (touched: Touched[]): Changed[] =>
  touched.flatMap((t) => t.changed.map(({ what, name }): Changed => ({ what, name }))).filter((c, i, all) => all.findIndex((x) => x.what === c.what && x.name === c.name) === i);
