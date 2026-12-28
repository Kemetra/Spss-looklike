import { analysisStart } from "../look";
import type { AiAnalysis, AiColumn, AiOther, AiStep } from "../types/ai";
import type { AnalysisKind, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { KINDS, NO_CHOICES, besideName, placeOptions, readChoices, type Choices } from "./analysisChoices";
import { takes, type Limits } from "./register";
import { NEEDS, fitOf } from "./studyDesign";

/** A proposed step becomes the same choices that a person makes in the form, and must fit the form like theirs. */

/** What stands in each part of a step. An analysis needs the parts that are named here; how many columns it takes stands in the register. */
interface Parts {
  about?: string;
  outcome?: string;
  group?: string;
  variables?: string;
}
type Needs = Omit<AiAnalysis, "id" | "purpose">;
const NUMERIC = "numeric columns only.";
const NO_FACTOR = "alone and never empty.";

/** The analyses that can be proposed. The others have parts that a step cannot name. */
const PLANNED = {
  descriptives: { variables: "the columns to describe." },
  compare_groups: { outcome: "numeric.", group: "the column with the groups. For different people in each group." },
  repeated: { about: "For the same people measured two or more times, with one numeric column for each time.", variables: NUMERIC },
  association: { outcome: "a column of categories.", group: "another column of categories." },
  correlation: { variables: NUMERIC },
  regression: { outcome: "numeric.", variables: "the factors." },
  logistic: { outcome: "a column with exactly two answers.", variables: "the factors." },
  factorial: { outcome: "numeric.", group: "the first grouping column.", variables: "exactly one more grouping column." },
  mediation: { outcome: "numeric.", group: `the main factor, ${NO_FACTOR}`, variables: "only the mediators, numeric, without the main factor." },
  moderation: { outcome: "numeric.", group: `the main factor, ${NO_FACTOR}`, variables: "only the one moderator, without the main factor." },
  outcomes: { about: "The same question about several numeric columns at once.", group: "the grouping column or the one factor.", variables: "the numeric columns." },
  importance: { outcome: "numeric.", variables: "the factors." },
  reliability: { variables: "the items of one scale, numeric only." },
  find_factors: { variables: "the items of a questionnaire, numeric only." },
  // Its variables are axis scores.
  item_table: { variables: "only columns whose key begins with S." },
  manova: { about: "Only for results that are sides of one thing and are asked about together.", group: "the column with the groups. For different people in each group.", variables: `the results, ${NUMERIC}` },
  mixed_design: { about: "For groups of different people who were all measured two or more times, such as a taught group and a control group before and after.", group: "the column with the groups.", variables: "the same measure at each time, one numeric column for each time, in the order of time." },
  nested: { about: "For people who stand in places such as schools, classes or companies, with many people of each place in the file.", outcome: "numeric.", group: "the column that names the place of each person, and never a factor.", variables: "the factors." },
} satisfies Partial<Record<AnalysisKind, Parts>>;
export type PlannedKind = keyof typeof PLANNED;
const isPlanned = (kind: string): kind is PlannedKind => Object.hasOwn(PLANNED, kind);

/** The analyses that a step can name. */
export const PLANNED_KINDS = Object.keys(PLANNED) as PlannedKind[];

/** How many columns stand under "variables": what the form calls its list, the mediators, or the one column more. */
const listOf = (kind: PlannedKind): Limits => (kind === "mediation" ? takes(kind, "mediators") : kind === "moderation" || kind === "factorial" ? { least: 1, most: 1 } : takes(kind, "columns"));

function needed(kind: PlannedKind): Needs {
  const { about, ...parts }: Parts = PLANNED[kind];
  const { least, most } = listOf(kind);
  const fields = [about, ...Object.entries(parts).map(([part, holds]) => `${part}: ${holds}`)].filter(Boolean).join(" ");
  return {
    needsOutcome: parts.outcome !== undefined,
    needsGroup: parts.group !== undefined,
    // A model of places can stand without a factor, but no question is asked by it then.
    minVariables: parts.variables ? Math.max(1, least) : 0,
    ...(parts.variables && Number.isFinite(most) && { maxVariables: most }),
    fields,
  };
}
const NEEDED = Object.fromEntries(PLANNED_KINDS.map((k) => [k, needed(k)])) as Record<PlannedKind, Needs>;
/** What a step of this analysis must name. */
export const needsOf = (kind: string): Needs | null => (isPlanned(kind) ? NEEDED[kind] : null);

const usable = (data: DatasetSummary) => data.columns.filter((c) => c.valid > 0);

/** What a model may know about the columns. Named one by one, so that a new field is never sent by accident. */
export const columnsForAi = (data: DatasetSummary): AiColumn[] =>
  usable(data).map((c) => ({ key: c.key, name: c.name, ...(besideName(c) || c.question ? { description: besideName(c) || c.question } : {}), kind: c.kind, distinct: c.distinct }));

/** What the person said about the rows of the file, where the tests of an analysis do not allow for it. */
function limitOf(data: DatasetSummary, kind: AnalysisKind): string {
  const fit = fitOf(data, data.design ?? undefined, { kind });
  const by = data.design?.unit ? ` by the column “${data.design.unit}”` : "";
  if (fit === "unfit") return ` NOT SUITED TO THIS FILE: rows go together${by} (${data.design!.rows === "times" ? "the same people at several times" : "pairs"}), and its tests need rows that have nothing to do with each other. Its result will not count for or against a hypothesis.`;
  const instead = !NEEDS[kind].nested || !hasPlaces(data) ? "" : kind === "compare_groups" || kind === "regression" ? " The analysis “nested” answers the same question and allows for it." : " The analysis “nested” allows for it, but it is about one result and its factors, so it does not take the place of this one.";
  if (fit === "places") return ` LIMIT IN THIS FILE: people come from places${by}, and its tests do not allow for people of one place being alike.${instead}`;
  return "";
}

/** The calculation refuses fewer places than this. */
const LEAST_PLACES = 5;
/** More answers than a scale has. */
const MORE_THAN_A_SCALE = 8;
/**
 * The columns that a proposed step may take for the place of each person; the person can take any that the form offers. Where nobody said that people come from places, only names of
 * more things than a scale has answers: a sex or an opinion is no place, however many people share it.
 */
function placesIn(data: DatasetSummary): string[] {
  const { rows, unit } = data.design ?? {};
  if (rows && rows !== "places") return [];
  const isPlace = (c: DataColumn) => (!rows ? c.distinct >= MORE_THAN_A_SCALE && (c.kind === "text" || c.labelled) : c.distinct >= LEAST_PLACES && (!unit || c.name === unit));
  return placeOptions(data.columns, "").filter(isPlace).map((c) => c.key);
}
const hasPlaces = (data: DatasetSummary) => placesIn(data).length > 0;

/** The analyses that make sense for this file, with the names that the app gives them. */
export const analysesForAi = (data: DatasetSummary, names: Record<PlannedKind, readonly [string, string]>): AiAnalysis[] =>
  PLANNED_KINDS
    .filter((k) => (k === "item_table" ? data.columns.some((c) => c.origin?.type === "score") : k !== "nested" || hasPlaces(data)))
    .map((id) => ({ id, purpose: `${names[id][0]}. ${names[id][1]}${limitOf(data, id)}`, ...NEEDED[id] }));

/** The analyses that the app has and a step cannot name, so that no model says that they are missing. */
export const BY_HAND = KINDS.filter((k) => !isPlanned(k));
export const byHandForAi = (names: Record<AnalysisKind, readonly [string, string]>): AiOther[] => BY_HAND.map((id) => ({ id, name: names[id][0] }));

/** The filled form for a step; null when a choice is not one that the person could make there. */
export function stepChoices(data: DatasetSummary, step: Pick<AiStep, "analysis" | "outcome" | "group" | "variables">): Choices | null {
  const { analysis: kind, variables } = step;
  if (!isPlanned(kind)) return null;
  const { needsOutcome, needsGroup, minVariables, maxVariables = Infinity } = NEEDED[kind];
  const outcome = needsOutcome ? (step.outcome ?? "") : "";
  const group = needsGroup ? (step.group ?? "") : "";
  if ((needsOutcome && !outcome) || (needsGroup && !group) || variables.length < minVariables || variables.length > maxVariables) return null;
  const start = { ...NO_CHOICES, ...analysisStart() };
  const choices: Choices =
    kind === "mediation"
      ? { ...start, kind, outcome, focal: group, mediators: variables }
      : kind === "moderation"
        ? { ...start, kind, outcome, focal: group, moderator: variables[0] }
        : kind === "factorial"
          ? { ...start, kind, outcome, group, second: variables[0] }
          : { ...start, kind, outcome, group, chosen: minVariables > 0 ? variables : [] };
  // The form drops what does not fit it, so a step fits when nothing was dropped.
  const form = readChoices(data, choices);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  const kept =
    form.model !== null
      ? form.model.outcome === outcome && form.model.focal === group && (kind === "mediation" ? same(form.model.mediators, variables) : form.model.moderator === variables[0])
      : form.outcome === outcome && form.group === group && (kind === "factorial" ? form.second === variables[0] : same(form.variables, choices.chosen));
  return kept ? choices : null;
}

/** The same for a step that somebody else proposes: what it takes for the place must be one. */
export const proposedChoices = (data: DatasetSummary, step: Parameters<typeof stepChoices>[1]): Choices | null =>
  step.analysis === "nested" && !placesIn(data).includes(step.group ?? "") ? null : stepChoices(data, step);

/** The columns of a step by key, each in its place in the form. Places that the analysis does not have can still hold columns of the one before it. */
export function partsOf(choices: Choices): { outcome: string[]; group: string[]; variables: string[] } {
  const model = choices.kind === "mediation" || choices.kind === "moderation";
  const { needsOutcome, needsGroup, minVariables } = needsOf(choices.kind) ?? { needsOutcome: true, needsGroup: true, minVariables: 1 };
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
