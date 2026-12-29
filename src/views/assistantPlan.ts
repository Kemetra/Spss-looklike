import { analysisStart } from "../look";
import type { AiAnalysis, AiColumn, AiOther, AiStep } from "../types/ai";
import type { AnalysisKind, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { KINDS, NO_CHOICES, besideName, placeOptions, readChoices, type Choices } from "./analysisChoices";
import { stepOf, taskOf } from "./moreChoices";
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
  blocks: { about: "What one factor adds beyond others (hierarchical regression in two steps). The person can make more steps in the form.", outcome: "numeric.", group: `the one factor that enters last, ${NO_FACTOR}`, variables: "the factors that enter before it, without it." },
  partial: { about: "The relationship of two numeric columns with others held constant.", outcome: "the one of the two.", group: `the other of the two, numeric, ${NO_FACTOR}`, variables: "the columns to hold constant." },
  counts: { about: "Only for a result that counts how many times something happened, such as visits or days of absence.", outcome: "numeric, whole numbers from 0.", variables: "the factors." },
  turning: { about: "Whether the result rises up to a point and falls after it, or the other way round.", outcome: "numeric.", group: `the one factor, numeric, ${NO_FACTOR}` },
  many_answers: { about: "For one question whose answers go from low to high, such as a degree of agreement or a level. Answers without an order are a choice in its form, which the person makes.", outcome: "the column with the answers, three to ten of them.", variables: "the factors." },
  missing_answers: { about: "Whether the people with a gap change what a regression says.", outcome: "numeric.", variables: "the factors." },
  steadiness: { about: "For the same scale answered twice by the same people (test-retest). McDonald's omega and split halves are choices in its form, which the person makes.", variables: "exactly two numeric columns, the score of the first time and that of the second." },
} satisfies Partial<Record<AnalysisKind, Parts>>;
export type PlannedKind = keyof typeof PLANNED;
const isPlanned = (kind: string): kind is PlannedKind => Object.hasOwn(PLANNED, kind);

/** The analyses that a step can name. */
export const PLANNED_KINDS = Object.keys(PLANNED) as PlannedKind[];

/** How many columns stand under "variables": what the form calls its list, the mediators, or the one column more. */
function listOf(kind: PlannedKind): Limits {
  switch (kind) {
    case "mediation":
      return takes(kind, "mediators");
    case "moderation":
    case "factorial":
      return { least: 1, most: 1 };
    case "partial":
      return takes(kind, "others");
    case "steadiness":
      return takes(kind, "columns", "twice");
    case "blocks": {
      // One of its columns is the factor that enters last.
      const { least, most } = takes(kind, "columns");
      return { least: least - 1, most: most - 1 };
    }
    default:
      return takes(kind, "columns");
  }
}

interface Step {
  outcome: string;
  group: string;
  variables: string[];
}
/** Where the parts of a step stand in the form, and how they are read there again, for the analyses that have other places than the usual three. */
const PLACES: Partial<Record<AnalysisKind, { fill: (s: Step) => Partial<Choices>; read: (c: Choices) => Step }>> = {
  mediation: { fill: (s) => ({ outcome: s.outcome, focal: s.group, mediators: s.variables }), read: (c) => ({ outcome: c.outcome, group: c.focal, variables: c.mediators }) },
  moderation: { fill: (s) => ({ outcome: s.outcome, focal: s.group, moderator: s.variables[0] }), read: (c) => ({ outcome: c.outcome, group: c.focal, variables: [c.moderator] }) },
  turning: { fill: (s) => ({ outcome: s.outcome, focal: s.group }), read: (c) => ({ outcome: c.outcome, group: c.focal, variables: [] }) },
  factorial: { fill: (s) => ({ outcome: s.outcome, group: s.group, second: s.variables[0] }), read: (c) => ({ outcome: c.outcome, group: c.group, variables: [c.second] }) },
  // Its second list holds what stays constant.
  partial: { fill: (s) => ({ chosen: [s.outcome, s.group], others: s.variables }), read: (c) => ({ outcome: c.chosen[0] ?? "", group: c.chosen[1] ?? "", variables: c.others }) },
  blocks: {
    fill: (s) => ({ outcome: s.outcome, chosen: [...s.variables, s.group], steps: { ...Object.fromEntries(s.variables.map((k) => [k, "1"])), [s.group]: "2" } }),
    read: (c) => ({ outcome: c.outcome, group: c.chosen.find((k) => stepOf(c.steps, k) === 2) ?? "", variables: c.chosen.filter((k) => stepOf(c.steps, k) === 1) }),
  },
  many_answers: { fill: (s) => ({ outcome: s.outcome, chosen: s.variables, task: "ordered" }), read: (c) => ({ outcome: c.outcome, group: "", variables: c.chosen }) },
  steadiness: { fill: (s) => ({ chosen: s.variables, task: "twice" }), read: (c) => ({ outcome: "", group: "", variables: c.chosen }) },
};

/** What the form of these has beside the parts that a step names, so that no step stands for another analysis of the same columns. */
const BESIDE: Partial<Record<AnalysisKind, (c: Choices) => unknown>> = {
  blocks: (c) => c.chosen.map((k) => [k, stepOf(c.steps, k)]).sort(),
  partial: (c) => c.chosen.slice(2).sort(),
  counts: (c) => c.others,
  turning: (c) => [...c.covariates].sort(),
  many_answers: (c) => taskOf("many_answers", c.task),
  missing_answers: (c) => [...c.others].sort(),
  steadiness: (c) => taskOf("steadiness", c.task),
};
export const besideStep = (c: Choices): string => JSON.stringify(BESIDE[c.kind]?.(c) ?? null);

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
  const parts = { outcome, group, variables: minVariables > 0 ? variables : [] };
  // No analysis takes a column twice.
  const named = [outcome, group, ...parts.variables].filter(Boolean);
  if ((PLACES[kind] || BESIDE[kind]) && new Set(named).size < named.length) return null;
  const choices: Choices = { ...NO_CHOICES, ...analysisStart(), kind, ...(PLACES[kind]?.fill(parts) ?? { outcome, group, chosen: parts.variables }) };
  // The form drops what does not fit it, so a step fits when nothing was dropped.
  const form = readChoices(data, choices);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
  if (form.model !== null) {
    const { model } = form;
    return model.outcome === outcome && model.focal === group && (kind === "mediation" ? same(model.mediators, variables) : kind === "turning" || model.moderator === variables[0]) ? choices : null;
  }
  const kept = form.outcome === choices.outcome && form.group === choices.group && (kind === "factorial" ? form.second === variables[0] : same(form.variables, choices.chosen));
  // An order that only the alphabet gives has to be put right by the person, who finds that question in the form alone.
  return kept && same(form.more?.others ?? [], choices.others) && (form.more?.order?.known ?? true) && !form.more?.wrongNumber ? choices : null;
}

/** The same for a step that somebody else proposes: what it takes for the place must be one, and a column that the analysis has no part for is not left out without a word. */
export function proposedChoices(data: DatasetSummary, step: Parameters<typeof stepChoices>[1]): Choices | null {
  const { analysis: kind, outcome, group, variables } = step;
  if (kind === "nested" && !placesIn(data).includes(group ?? "")) return null;
  if (isPlanned(kind) && BESIDE[kind]) {
    const { needsOutcome, needsGroup, minVariables } = NEEDED[kind];
    if ((outcome && !needsOutcome) || (group && !needsGroup) || (variables.length > 0 && minVariables === 0)) return null;
  }
  return stepChoices(data, step);
}

/** The columns of a step by key, each in its place in the form. Places that the analysis does not have can still hold columns of the one before it. */
export function partsOf(choices: Choices): { outcome: string[]; group: string[]; variables: string[] } {
  const { needsOutcome, needsGroup, minVariables } = needsOf(choices.kind) ?? { needsOutcome: true, needsGroup: true, minVariables: 1 };
  const step = PLACES[choices.kind]?.read(choices) ?? { outcome: choices.outcome, group: choices.group, variables: choices.chosen };
  const list = (has: boolean, keys: string[]) => (has ? keys.filter(Boolean) : []);
  return {
    outcome: list(needsOutcome, [step.outcome]),
    group: list(needsGroup, [step.group]),
    variables: list(minVariables > 0, step.variables),
  };
}

/** Whether the parts of a step tell all of an analysis: with a third step, or omega, it is made in the form alone, and only its result tells it. */
export function isToldByParts(choices: Choices): boolean {
  if (!isPlanned(choices.kind)) return false;
  if (!BESIDE[choices.kind]) return true;
  const { outcome, group, variables } = partsOf(choices);
  const parts = { outcome: outcome[0] ?? "", group: group[0] ?? "", variables };
  return besideStep(choices) === besideStep({ ...NO_CHOICES, kind: choices.kind, ...(PLACES[choices.kind]?.fill(parts) ?? {}) });
}

/** The columns of a step by name, in the order of the form. */
export function namesOf(data: DatasetSummary, choices: Choices): { outcome: string[]; group: string[]; variables: string[] } {
  const { outcome, group, variables } = partsOf(choices);
  const names = (keys: string[]) => keys.flatMap((key) => data.columns.filter((c) => c.key === key).map((c: DataColumn) => c.name));
  return { outcome: names(outcome), group: names(group), variables: names(variables) };
}
