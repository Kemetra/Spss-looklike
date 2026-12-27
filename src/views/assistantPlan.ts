import { analysisStart } from "../look";
import type { AiAnalysis, AiColumn, AiStep } from "../types/ai";
import type { AnalysisKind, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, besideName, readChoices, type Choices } from "./analysisChoices";
import { fitOf } from "./studyDesign";

/** A proposed step becomes the same choices that a person makes in the form, and must fit the form like theirs. */

type Needs = Omit<AiAnalysis, "id" | "purpose">;
const needs = (needsOutcome: boolean, needsGroup: boolean, minVariables: number, fields?: string): Needs => ({ needsOutcome, needsGroup, minVariables, ...(fields && { fields }) });
const NUMERIC = "variables: numeric columns only.";

/** The analyses that can be proposed. The others have parts that a step cannot name. */
const PLANNED = {
  descriptives: needs(false, false, 1),
  compare_groups: needs(true, true, 0, "outcome: numeric. group: the column with the groups. For different people in each group."),
  repeated: needs(false, false, 2, `For the same people measured two or more times, with one numeric column for each time. ${NUMERIC}`),
  association: needs(true, true, 0, "outcome and group: two columns of categories."),
  correlation: needs(false, false, 2, NUMERIC),
  regression: needs(true, false, 1, "outcome: numeric. variables: the factors."),
  logistic: needs(true, false, 1, "outcome: a column with exactly two answers. variables: the factors."),
  factorial: needs(true, true, 1, "outcome: numeric. group: the first grouping column. variables: exactly one more grouping column."),
  mediation: needs(true, true, 1, "outcome: numeric. group: the main factor, alone and never empty. variables: only the mediators, numeric, without the main factor."),
  moderation: needs(true, true, 1, "outcome: numeric. group: the main factor, alone and never empty. variables: only the one moderator, without the main factor."),
  outcomes: needs(false, true, 2, "The same question about several numeric columns at once. group: the grouping column or the one factor. variables: the numeric columns."),
  importance: needs(true, false, 2, "outcome: numeric. variables: the factors."),
  reliability: needs(false, false, 2, "variables: the items of one scale, numeric only."),
  find_factors: needs(false, false, 3, "variables: the items of a questionnaire, numeric only."),
  // Its variables are axis scores.
  item_table: needs(false, false, 1, "variables: only columns whose key begins with S."),
} satisfies Partial<Record<AnalysisKind, Needs>>;
export type PlannedKind = keyof typeof PLANNED;
const isPlanned = (kind: string): kind is PlannedKind => Object.hasOwn(PLANNED, kind);

/** The analyses that a step can name, and what each of them needs. */
export const PLANNED_KINDS = Object.keys(PLANNED) as PlannedKind[];
export const needsOf = (kind: string): Needs | null => (isPlanned(kind) ? PLANNED[kind] : null);

const usable = (data: DatasetSummary) => data.columns.filter((c) => c.valid > 0);

/** What a model may know about the columns. Named one by one, so that a new field is never sent by accident. */
export const columnsForAi = (data: DatasetSummary): AiColumn[] =>
  usable(data).map((c) => ({ key: c.key, name: c.name, ...(besideName(c) || c.question ? { description: besideName(c) || c.question } : {}), kind: c.kind, distinct: c.distinct }));

/** What the person said about the rows of the file, where the tests of an analysis do not allow for it. */
function limitOf(data: DatasetSummary, kind: AnalysisKind): string {
  const fit = fitOf(data, data.design ?? undefined, { kind });
  const by = data.design?.unit ? ` by the column “${data.design.unit}”` : "";
  if (fit === "unfit") return ` NOT SUITED TO THIS FILE: rows go together${by} (${data.design!.rows === "times" ? "the same people at several times" : "pairs"}), and its tests need rows that have nothing to do with each other. Its result will not count for or against a hypothesis.`;
  if (fit === "places") return ` LIMIT IN THIS FILE: people come from places${by}, and its tests do not allow for people of one place being alike.`;
  return "";
}

/** The analyses that make sense for this file, with the names that the app gives them. */
export const analysesForAi = (data: DatasetSummary, names: Record<PlannedKind, readonly [string, string]>): AiAnalysis[] =>
  PLANNED_KINDS
    .filter((k) => k !== "item_table" || data.columns.some((c) => c.origin?.type === "score"))
    .map((id) => ({ id, purpose: `${names[id][0]}. ${names[id][1]}${limitOf(data, id)}`, ...PLANNED[id] }));

/** The filled form for a step; null when a choice is not one that the person could make there. */
export function stepChoices(data: DatasetSummary, step: Pick<AiStep, "analysis" | "outcome" | "group" | "variables">): Choices | null {
  const { analysis: kind, variables } = step;
  if (!isPlanned(kind)) return null;
  const { needsOutcome, needsGroup, minVariables } = PLANNED[kind];
  const outcome = needsOutcome ? (step.outcome ?? "") : "";
  const group = needsGroup ? (step.group ?? "") : "";
  if ((needsOutcome && !outcome) || (needsGroup && !group) || variables.length < minVariables) return null;
  const one = variables.length === 1;
  const start = { ...NO_CHOICES, ...analysisStart() };
  const choices: Choices =
    kind === "mediation"
      ? { ...start, kind, outcome, focal: group, mediators: variables }
      : kind === "moderation"
        ? { ...start, kind, outcome, focal: group, moderator: variables[0] }
        : kind === "factorial"
          ? { ...start, kind, outcome, group, second: variables[0] }
          : { ...start, kind, outcome, group, chosen: minVariables > 0 ? variables : [] };
  if ((kind === "moderation" || kind === "factorial") && !one) return null;
  // The form drops what does not fit it, so a step fits when nothing was dropped.
  const form = readChoices(data, choices);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  const kept =
    form.model !== null
      ? form.model.outcome === outcome && form.model.focal === group && (kind === "mediation" ? same(form.model.mediators, variables) : form.model.moderator === variables[0])
      : form.outcome === outcome && form.group === group && (kind === "factorial" ? form.second === variables[0] : same(form.variables, choices.chosen));
  return kept ? choices : null;
}

/** The columns of a step by key, each in its place in the form. Places that the analysis does not have can still hold columns of the one before it. */
export function partsOf(choices: Choices): { outcome: string[]; group: string[]; variables: string[] } {
  const model = choices.kind === "mediation" || choices.kind === "moderation";
  const { needsOutcome, needsGroup, minVariables } = needsOf(choices.kind) ?? needs(true, true, 1);
  const list = (has: boolean, keys: string[]) => (has ? keys.filter(Boolean) : []);
  return {
    outcome: list(needsOutcome, [choices.outcome]),
    group: list(needsGroup, [model ? choices.focal : choices.group]),
    variables: list(minVariables > 0, choices.kind === "mediation" ? choices.mediators : choices.kind === "moderation" ? [choices.moderator] : choices.kind === "factorial" ? [choices.second] : choices.chosen),
  };
}

/** The columns of a step by name, in the order of the form. */
export function namesOf(data: DatasetSummary, choices: Choices): { outcome: string[]; group: string[]; variables: string[] } {
  const { outcome, group, variables } = partsOf(choices);
  const names = (keys: string[]) => keys.flatMap((key) => data.columns.filter((c) => c.key === key).map((c: DataColumn) => c.name));
  return { outcome: names(outcome), group: names(group), variables: names(variables) };
}
