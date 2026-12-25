import type { dataAnalysisText } from "../i18n/dataAnalysis";
import type { Choices, readChoices } from "./analysisChoices";

type Form = Pick<ReturnType<typeof readChoices>, "request" | "single" | "asGroups" | "outcome" | "group" | "maybeTwice" | "askRole" | "matters">;

/** What the form still waits for, so that a grey Run button never stands without its reason. Null when nothing is missing, or when the page says it already. */
export function stillToDo(form: Form, choices: Pick<Choices, "kind" | "paired" | "askedTwice" | "roles">, names: { outcome: string; group: string }, t: (typeof dataAnalysisText)["en"]): string | null {
  if (form.request || form.matters === "wrong" || (form.asGroups && choices.paired)) return null;
  if (form.single && !form.outcome) return t.still.choose(names.outcome);
  if ((form.asGroups || ["association", "nested", "outcomes"].includes(choices.kind)) && !form.group) return t.still.choose(names.group);
  if (form.asGroups && choices.paired === null) return t.still.answer(t.pairedQuestion);
  if (form.maybeTwice && choices.askedTwice === null) return t.still.answer(t.twiceQuestion);
  if (form.askRole.some((c) => !choices.roles[c.key])) return t.still.answer(t.codeQuestion);
  return t.still.rest;
}
