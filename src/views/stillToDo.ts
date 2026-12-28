import type { dataAnalysisText } from "../i18n/dataAnalysis";
import type { AnalysisKind } from "../types/dataAnalysis";
import type { Choices, readChoices } from "./analysisChoices";
import { takes } from "./register";

type Form = Pick<ReturnType<typeof readChoices>, "request" | "single" | "asGroups" | "paired" | "outcome" | "group" | "maybeTwice" | "askRole" | "matters" | "many" | "variables" | "structure">;

/** The analyses whose list of columns asks for nothing but enough of them. */
export const COUNTED: readonly AnalysisKind[] = ["descriptives", "item_table", "regression", "logistic", "missing_answers", "correlation", "repeated", "reliability", "importance", "outcomes", "profiles", "growth", "find_factors"];

/** What the form still waits for, so that a grey Run button never stands without its reason. Null when nothing is missing, or when the page says it already. */
export function stillToDo(form: Form, choices: Pick<Choices, "kind" | "askedTwice" | "roles">, names: { outcome: string; group: string }, t: (typeof dataAnalysisText)["en"]): string | null {
  if (form.request || form.matters === "wrong" || (form.asGroups && form.paired)) return null;
  if (form.single && !form.outcome) return t.still.choose(names.outcome);
  if ((form.asGroups || ["association", "nested", "outcomes"].includes(choices.kind)) && !form.group) return t.still.choose(names.group);
  if (form.asGroups && form.paired === null) return t.still.answer(t.pairedQuestion);
  if (form.maybeTwice && choices.askedTwice === null) return t.still.answer(t.twiceQuestion);
  const left = COUNTED.includes(choices.kind) ? takes(choices.kind, "columns").least - form.variables.length : 0;
  if (form.many && left > 0) return t.still.columns(left, form.variables.length > 0);
  if (form.structure && !form.structure.fair && !form.structure.bias) {
    const { constructs, sem, inner, unfinished, sameName, alone } = form.structure;
    if (unfinished) return constructs.some((c) => c.parts && (c.parts.length < 2 || c.name === "")) ? t.structure.partsUnfinished : t.structure.unfinished;
    // An axis inside another one has no arrows of its own, so it does not count here.
    const [own, needed] = [constructs.length - inner.size, takes(choices.kind, "axes").least];
    if (own < needed) return t.still.axes(needed - own, own > 0);
    if (!sem && !sameName && alone.length > 0) return alone.length === own ? t.still.arrows : t.still.arrowFor(alone);
  }
  if (form.askRole.some((c) => !choices.roles[c.key])) return t.still.answer(t.codeQuestion);
  return t.still.rest;
}
