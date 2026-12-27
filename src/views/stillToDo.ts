import type { dataAnalysisText } from "../i18n/dataAnalysis";
import type { AnalysisKind } from "../types/dataAnalysis";
import { MIN_FACTOR_ITEMS, type Choices, type readChoices } from "./analysisChoices";

type Form = Pick<ReturnType<typeof readChoices>, "request" | "single" | "asGroups" | "paired" | "outcome" | "group" | "maybeTwice" | "askRole" | "matters" | "many" | "variables" | "structure">;

/** How many columns an analysis with a list of them needs at least, where that is all that the list asks. */
export const LEAST: Partial<Record<AnalysisKind, number>> = {
  descriptives: 1, item_table: 1, regression: 1, logistic: 1, missing_answers: 1,
  correlation: 2, repeated: 2, reliability: 2, importance: 2, outcomes: 2, profiles: 2,
  growth: 3, find_factors: MIN_FACTOR_ITEMS,
};

/** What the form still waits for, so that a grey Run button never stands without its reason. Null when nothing is missing, or when the page says it already. */
export function stillToDo(form: Form, choices: Pick<Choices, "kind" | "askedTwice" | "roles">, names: { outcome: string; group: string }, t: (typeof dataAnalysisText)["en"]): string | null {
  if (form.request || form.matters === "wrong" || (form.asGroups && form.paired)) return null;
  if (form.single && !form.outcome) return t.still.choose(names.outcome);
  if ((form.asGroups || ["association", "nested", "outcomes"].includes(choices.kind)) && !form.group) return t.still.choose(names.group);
  if (form.asGroups && form.paired === null) return t.still.answer(t.pairedQuestion);
  if (form.maybeTwice && choices.askedTwice === null) return t.still.answer(t.twiceQuestion);
  const left = (LEAST[choices.kind] ?? 0) - form.variables.length;
  if (form.many && left > 0) return t.still.columns(left, form.variables.length > 0);
  if (form.structure && !form.structure.fair && !form.structure.bias) {
    const { sem, constructs, inner, unfinished, sameName, alone } = form.structure;
    if (unfinished) return constructs.some((c) => c.parts && (c.parts.length < 2 || c.name === "")) ? t.structure.partsUnfinished : t.structure.unfinished;
    // An axis inside another one has no arrows of its own, so it does not count here.
    const [own, needed] = [constructs.length - inner.size, sem ? 1 : 2];
    if (own < needed) return t.still.axes(needed - own, own > 0);
    if (!sem && !sameName && alone.length > 0) return alone.length === own ? t.still.arrows : t.still.arrowFor(alone);
  }
  if (form.askRole.some((c) => !choices.roles[c.key])) return t.still.answer(t.codeQuestion);
  return t.still.rest;
}
