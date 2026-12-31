import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import { isSameData, type Choices } from "./analysisChoices";
import type { Hypothesis, Linked } from "./chapter";
import { keysIn } from "./chapterNeeds";
import { olderScores } from "./foundScores";
import type { AnalysisItem } from "./outputs";
import { asStep, fitStep } from "./thesisMap";
import { readHypothesis, type ReadStep, type Why } from "./readHypothesis";

/**
 * Whether the results of a hypothesis answer what its words ask. It only points at them: no decision and no number rests on it.
 * It speaks only of a hypothesis that was understood as a whole, and of results that were made from the open data.
 */

/** An analysis that the words ask for. */
export interface AskedStep {
  read: ReadStep;
  choices: Choices;
}

/** What the words of a hypothesis ask for; null when a part of them was not understood or does not fit the file. */
export function askedBy(data: DatasetSummary, { text, kind }: Pick<Hypothesis, "text" | "kind">): AskedStep[] | null {
  const { steps, guess, missing } = readHypothesis(data, text, kind);
  if (steps.length === 0 || guess || missing.length > 0) return null;
  const asked = steps.map((read) => ({ read, choices: fitStep(data, asStep(read)) }));
  return asked.every((a): a is AskedStep => a.choices !== null) ? asked : null;
}

/** They describe answers, and test nothing between two columns. */
const DESCRIBE: AnalysisKind[] = ["descriptives", "item_table", "reliability", "steadiness", "find_factors"];
const PLAIN: AnalysisKind[] = [...DESCRIBE, "compare_groups", "correlation", "partial", "association", "repeated"];
/** Analyses that certainly do not test this, whatever columns they hold. Others may, so nothing is said about them. */
const NOT: Partial<Record<Why, AnalysisKind[]>> = {
  mediator: [...PLAIN, "regression", "blocks", "importance", "logistic", "moderation", "factorial"],
  moderator: [...PLAIN, "regression", "importance", "logistic"],
  together: PLAIN,
  level: [],
};
/** Analyses with one outcome, which is another question when the two sides change places. */
const ONE_WAY: AnalysisKind[] = ["regression", "blocks", "importance", "logistic", "mediation", "moderation"];

/** One key for a column, its copies in numbers or turned round, and the score of the file that an axis takes the place of. */
function plainKeys(data: DatasetSummary): (key: string) => string {
  const columns = new Map(data.columns.map((c) => [c.key, c]));
  const axes = new Map([...olderScores(data)].map(([axis, score]) => [score.key, axis]));
  const plain = (key: string): string => {
    const origin = columns.get(key)?.origin;
    if (origin?.type === "coded" || origin?.type === "reversed") return plain(origin.from);
    return axes.get(key) ?? key;
  };
  return plain;
}

/** The columns that a result is about; null when that cannot be said of the open data. */
function columnsOf({ made }: AnalysisItem, data: DatasetSummary, plain: (key: string) => string): Set<string> | null {
  if (!made || made.followUp || !isSameData(made.work, data)) return null;
  const { request, work } = made;
  const said = JSON.stringify(request);
  // An axis that was made again can have the key of another one.
  if ((work.preparation?.axes ?? []).some((a) => said.includes(`"${a.key}"`) && data.columns.find((c) => c.key === a.key)?.name !== a.name)) return null;
  const held = new Set<string>();
  const add = (key: string) => {
    held.add(plain(key));
    const origin = data.columns.find((c) => c.key === key)?.origin;
    if (origin?.type === "pair" || origin?.type === "difference") origin.from.forEach(add);
  };
  // An answer that means nothing, or the part of the people that was looked at, is no column that was tested.
  keysIn({ ...request, missingCodes: [], only: undefined }, data).forEach(add);
  const items = new Set((request.structure?.constructs ?? []).flatMap((c) => c.items.map(plain)));
  for (const { key, origin } of data.columns) {
    if (origin?.type !== "score" || origin.items.length === 0) continue;
    // A model holds the items of an axis, and a result about every part of a total is about the total.
    if (origin.items.every((k) => items.has(plain(k)) || (origin.total && held.has(plain(k))))) held.add(plain(key));
  }
  return held;
}

/** The columns of the step that this result is about; empty when it answers another question. */
function answers(item: AnalysisItem, held: Set<string>, { why, outcome, group, variables }: ReadStep, plain: (key: string) => string): string[] {
  const request = item.made!.request;
  const { analysis: kind, model } = request;
  if ((NOT[why] ?? DESCRIBE).includes(kind)) return [];
  const others = [...new Set([group, ...variables].filter(Boolean).map(plain))];
  const to = outcome && plain(outcome);
  if (to && !held.has(to)) return [];
  if (why !== "level" && to && request.outcome && ONE_WAY.includes(kind) && plain(request.outcome) !== to) return [];
  const found = others.filter((k) => held.has(k));
  const route = why === "mediator" || why === "moderator" || why === "together";
  if (route && found.length < others.length) return [];
  if (why === "mediator" && kind === "mediation" && model && (plain(model.focal) !== plain(group) || !variables.every((k) => model.mediators.map(plain).includes(plain(k))))) return [];
  if (found.length < (to ? Math.min(1, others.length) : Math.min(2, others.length))) return [];
  return [...(to ? [to] : []), ...found];
}

export interface Fit {
  /** What the words ask for and no linked result tests as a whole. `without`: the names of columns that a result which tests a part leaves out. */
  open: (AskedStep & { without: string[] })[];
  /** Linked results that answer another question. */
  strays: AnalysisItem[];
}

/** How the linked results fit what is asked. null: nothing to say, or one of them cannot be judged. */
export function fitOf(asked: AskedStep[] | null, linked: Linked[], data: DatasetSummary | null): Fit | null {
  if (!asked || !data) return null;
  const plain = plainKeys(data);
  const results = linked.map((l) => ({ l, held: columnsOf(l.item, data, plain) }));
  if (results.some((r) => r.held === null)) return null;
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const found = asked.map(({ read }) => results.map(({ l, held }) => answers(l.item, held!, read, plain)));
  const open = asked.flatMap((a, n) => {
    const tested = new Set(found[n].flat());
    const { outcome, group, variables } = a.read;
    const without = [...new Set([outcome, group, ...variables].filter(Boolean))].filter((k) => !tested.has(plain(k)));
    return without.length > 0 ? [{ ...a, without: tested.size > 0 ? without.map(nameOf) : [] }] : [];
  });
  // A result without a test in the decision, such as a description, does no harm beside one that answers.
  const strays = results.flatMap(({ l }, i) => (found.every((f) => f[i].length === 0) && (open.length > 0 || l.chosen.length > 0) ? [l.item] : []));
  return open.length + strays.length > 0 ? { open, strays } : null;
}

/** Saved results without those that certainly answer another question. */
export function onlyFitting(items: AnalysisItem[], asked: AskedStep[] | null, data: DatasetSummary | null): AnalysisItem[] {
  if (!asked || !data) return items;
  const plain = plainKeys(data);
  return items.filter((item) => {
    const held = columnsOf(item, data, plain);
    return held === null || asked.some(({ read }) => answers(item, held, read, plain).length > 0);
  });
}

/** Whether the person said of these very results that they stay. */
export const isKept = ({ kept, results }: Pick<Hypothesis, "kept" | "results">) => kept !== undefined && kept.length === results.length && results.every((l) => kept.includes(l.itemId));
