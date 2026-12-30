import type { DatasetSummary, DataAnalysisRequest } from "../types/dataAnalysis";
import { rulesOf } from "./engineRules";
import { isOutOfDate, type OutputItem } from "./outputs";
import { isStep } from "./repeat";

/**
 * Scores that came with the file were not known as such at first, so an older result does not say that the same answers stand in a score and
 * in what it is held against. Only the open file knows its scores, and nothing is said of the results of another file.
 */

/** The questions behind some columns: a score stands on its items, and a total on those of its axes. `questions_behind` in data_analysis.rs. */
function questionsBehind(data: DatasetSummary, keys: string[]): Set<string> {
  const [open, seen, found] = [[...keys], new Set<string>(), new Set<string>()];
  while (open.length > 0) {
    const key = open.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const origin = data.columns.find((c) => c.key === key)?.origin;
    const own = origin?.type === "score" ? origin.items : origin?.type === "pair" || origin?.type === "difference" ? [...origin.from] : origin ? [origin.from] : (data.found?.scores.find((s) => s.column === key)?.items ?? data.found?.copies.filter((c) => c.column === key).map((c) => c.of) ?? []);
    if (own.length === 0) found.add(key);
    open.push(...own);
  }
  return found;
}

/** The columns that a request holds against each other; an axis of a model stands for all its items. `overlapping_columns` in data_analysis.rs. */
function heldTogether({ analysis, variables, outcome, group, model, further, structure }: DataAnalysisRequest): [string[], string[]][] {
  const each = (some: (string | null | undefined)[], others: string[]) => some.flatMap((a) => (a ? others.filter((b) => b !== a).map((b): [string[], string[]] => [[a], [b]]) : []));
  const itemsOf = (place: number) => [place, ...(structure?.constructs[place]?.parts ?? [])].flatMap((i) => structure?.constructs[i]?.items ?? []);
  const others = further?.others ?? [];
  switch (analysis) {
    case "correlation":
    case "partial":
      return variables.flatMap((a, i) => each([a], variables.slice(i + 1)));
    case "outcomes":
      return each([group], variables);
    case "manova":
      return each([group, ...others], variables);
    case "pair_links":
      return each([outcome, ...others], variables);
    case "regression":
    case "blocks":
    case "mediation":
    case "moderation":
    case "cause_map":
    case "turning":
    case "ask":
    case "factorial":
    case "nested":
    case "must_have":
    case "counts":
    case "many_answers":
    case "logistic":
      return [...each([outcome], [...variables, ...(model ? [model.focal, ...model.mediators, ...(model.moderator ? [model.moderator] : [])] : []), ...others]), ...each([model?.focal], model?.mediators ?? [])];
    case "pls":
    case "sem":
      return (structure?.paths ?? []).map(([from, to]) => [itemsOf(from), itemsOf(to)]);
    default:
      return [];
  }
}

/** Whether an older result holds a score of the open file against its own answers without a word about it. */
export function sharesUnsaid(item: OutputItem, data: DatasetSummary | null): boolean {
  if (!data?.found?.scores.length || !isStep(item) || rulesOf(item.result) >= 15) return false;
  const { result, made } = item;
  if (result.fileName !== data.fileName || result.sheet !== data.sheet || isOutOfDate(result, data) || result.notes.some((n) => n.code === "part_of_whole" || n.code === "same_answers")) return false;
  const isFound = (keys: string[]) => keys.some((k) => data.found!.scores.some((s) => s.column === k));
  return heldTogether(made.request).some(([a, b]) => {
    if (!isFound([...a, ...b])) return false;
    const other = questionsBehind(data, b);
    return [...questionsBehind(data, a)].some((q) => other.has(q));
  });
}
