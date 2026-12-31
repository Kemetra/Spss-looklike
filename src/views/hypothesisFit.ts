import type { AnalysisKind, DatasetSummary } from "../types/dataAnalysis";
import { isSameData, type Choices } from "./analysisChoices";
import type { Hypothesis, Linked } from "./chapter";
import { keysIn } from "./chapterNeeds";
import { olderScores } from "./foundScores";
import type { AnalysisItem } from "./outputs";
import { asStep, fitStep } from "./thesisMap";
import { plainText } from "./questionnaire";
import { readHypothesis, saysDirection, type ReadStep, type Why } from "./readHypothesis";

/**
 * Whether the results of a hypothesis answer what its words ask. It only points at them: no decision and no number rests on it.
 * It speaks only of a hypothesis that was understood as a whole, and of results that were made from the open data.
 */

/** An analysis that the words ask for. */
export interface AskedStep {
  read: ReadStep;
  choices: Choices;
  /** The words say what acts on what. */
  directed: boolean;
}

/** What the words of a hypothesis ask for; null when a part of them was not understood or does not fit the file. */
export function askedBy(data: DatasetSummary, { text, kind }: Pick<Hypothesis, "text" | "kind">): AskedStep[] | null {
  const { steps, guess, missing } = readHypothesis(data, text, kind);
  if (steps.length === 0 || guess || missing.length > 0) return null;
  const directed = saysDirection(data, text);
  const asked = steps.map((read) => ({ read, directed, choices: fitStep(data, asStep(read)) }));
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

/** What stands behind a column in the file: an axis is its items, and a coded or turned column is the one it was made from. */
function filesOf(data: DatasetSummary): (key: string) => Set<string> {
  const columns = new Map(data.columns.map((c) => [c.key, c]));
  const axes = new Map([...olderScores(data)].map(([axis, score]) => [score.key, axis]));
  const seen = new Map<string, Set<string>>();
  const files = (key: string): Set<string> => {
    const known = seen.get(key);
    if (known) return known;
    const own = new Set<string>();
    seen.set(key, own);
    const origin = columns.get(axes.get(key) ?? key)?.origin;
    const from = !origin ? [] : origin.type === "score" ? origin.items : "from" in origin ? [origin.from].flat() : [];
    if (from.length === 0) own.add(key);
    for (const k of from) for (const f of files(k)) own.add(f);
    return own;
  };
  return files;
}

/** Keys that the app gives to columns, also to those that are not there any more. */
const A_KEY = /"([VCRSPD]\d+[abdg]?|T\d+x[^"]*)"/g;

/** What a result is about; null when that cannot be said of the open data. */
interface About {
  item: AnalysisItem;
  /** Whether it has something to do with this column: the column, its items, some of them, or another form of it, such as "Age group" for "Age". */
  has: (key: string) => boolean;
  /** Whether these are the same column, in the same wide sense. */
  same: (key: string, of: string) => boolean;
  /** It was made for one group of this column. */
  only: string | null;
}
function aboutOf(item: AnalysisItem, data: DatasetSummary, files: (key: string) => Set<string>): About | null {
  const { made } = item;
  if (!made || made.followUp || !isSameData(made.work, data)) return null;
  // An answer that means nothing is no column that was tested.
  const request = { ...made.request, missingCodes: [], ...(made.request.only && { only: { ...made.request.only, text: "" } }) };
  const said = JSON.stringify(request);
  // An axis that was made again can have the key of another one, and a column that is gone cannot be told.
  if ((made.work.preparation?.axes ?? []).some((a) => said.includes(`"${a.key}"`) && data.columns.find((c) => c.key === a.key)?.name !== a.name)) return null;
  const columns = new Map(data.columns.map((c) => [c.key, c]));
  if ([...said.matchAll(A_KEY)].some(([, key]) => !columns.has(key))) return null;
  const constructs = request.structure?.constructs ?? [];
  const keys = [...keysIn(request, data), ...constructs.flatMap((c) => c.items)];
  const held = new Set(keys.flatMap((k) => [...files(k)]));
  const items = new Set(data.columns.flatMap((c) => (c.origin?.type === "score" ? c.origin.items : [])));
  const nameOf = (key: string) => plainText(columns.get(key)?.name ?? "");
  // The text of an item says many words, and is the name of nothing.
  const names = [...keys.filter((k) => !items.has(k)).map(nameOf), ...constructs.map((c) => plainText(c.name))].filter(Boolean);
  const within = (a: string, b: string) => a !== "" && b !== "" && (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `));
  const overlap = (key: string, all: Set<string>) => [...files(key)].some((f) => all.has(f));
  return {
    item,
    has: (key) => overlap(key, held) || names.some((n) => within(n, nameOf(key))),
    same: (key, of) => overlap(key, files(of)) || within(nameOf(key), nameOf(of)),
    only: request.only?.column ?? null,
  };
}

/** The columns of the step that this result is about; empty when it answers another question. */
function answers({ item, has, same, only }: About, { read: { why, outcome, group, variables }, directed }: AskedStep): string[] {
  const { analysis: kind, model, ...request } = item.made!.request;
  const others = [...new Set([group, ...variables].filter(Boolean))];
  // The same analysis for each group by itself is a way to see what differs between them.
  const perGroup = only !== null && others.some((k) => same(k, only));
  if (!perGroup && (NOT[why] ?? DESCRIBE).includes(kind)) return [];
  if (outcome && !has(outcome)) return [];
  if (directed && outcome && request.outcome && ONE_WAY.includes(kind) && ![request.outcome, ...(kind === "mediation" ? (model?.mediators ?? []) : [])].some((k) => same(outcome, k))) return [];
  const found = others.filter(has);
  if ((why === "mediator" || why === "moderator" || why === "together") && found.length < others.length) return [];
  if (why === "mediator" && kind === "mediation" && model) {
    const { focal, mediators } = model;
    if (!variables.every((k) => mediators.some((m) => same(k, m)))) return [];
    if (directed && focal && !same(group, focal)) return [];
  }
  if (found.length < Math.min(outcome ? 1 : 2, others.length)) return [];
  return [...(outcome ? [outcome] : []), ...found];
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
  const files = filesOf(data);
  const results = linked.map((l) => ({ l, about: aboutOf(l.item, data, files) }));
  if (results.some((r) => r.about === null)) return null;
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const found = asked.map((a) => results.map(({ about }) => answers(about!, a)));
  const open = asked.flatMap((a, n) => {
    const tested = new Set(found[n].flat());
    const { outcome, group, variables } = a.read;
    const without = [...new Set([outcome, group, ...variables].filter(Boolean))].filter((k) => !tested.has(k));
    return without.length > 0 ? [{ ...a, without: tested.size > 0 ? without.map(nameOf) : [] }] : [];
  });
  // A result without a test in the decision, such as a description, does no harm beside one that answers.
  const strays = results.flatMap(({ l }, i) => (found.every((f) => f[i].length === 0) && (open.length > 0 || l.chosen.length > 0) ? [l.item] : []));
  return open.length + strays.length > 0 ? { open, strays } : null;
}

/** Whether it can be said of the open data what each of these results is about. */
export function canJudge(linked: Linked[], data: DatasetSummary): boolean {
  const files = filesOf(data);
  return linked.every((l) => aboutOf(l.item, data, files) !== null);
}

/** Saved results without those that certainly answer another question. */
export function onlyFitting(items: AnalysisItem[], asked: AskedStep[] | null, data: DatasetSummary | null): AnalysisItem[] {
  if (!asked || !data) return items;
  const files = filesOf(data);
  return items.filter((item) => {
    const about = aboutOf(item, data, files);
    return about === null || asked.some((a) => answers(about, a).length > 0);
  });
}

/** Whether the person said of these very results that they stay. */
export const isKept = ({ kept, results }: Pick<Hypothesis, "kept" | "results">) => kept !== undefined && kept.length === results.length && results.every((l) => kept.includes(l.itemId));
