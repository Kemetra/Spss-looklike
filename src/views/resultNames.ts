import type { AnalysisKind, DataAnalysisResult } from "../types/dataAnalysis";
import { missingGaps } from "./whoMissingReport";

type Locale = "ar" | "en";

/** The axes of a model in its title: all of a small one, and the first of a large one, whose title would else fill half a page. */
const MOST_IN_TITLE = 5;
export function axesNamed(names: string[], locale: Locale): string {
  const ar = locale === "ar";
  if (names.length <= MOST_IN_TITLE) return names.join(ar ? "، " : ", ");
  const [first, left] = [names.slice(0, 3), names.length - 3];
  return ar ? `${first.join("، ")} و${left} ${left > 10 ? "محورًا آخر" : "محاور أخرى"}` : `${first.join(", ")} and ${left} more axes`;
}

/** Where the names of the columns stand, in an analysis that has no result column and no groups. The first table that is there counts. */
const NAMED_IN: Partial<Record<AnalysisKind, string[]>> = {
  descriptives: ["descriptives", "frequencies"],
  item_table: ["axis_scores", "item_counts"],
  correlation: ["correlation_descriptives", "correlation_pairs"],
  partial: ["partial_pairs"],
  known_number: ["known_tests"],
  steadiness: ["twice_stats"],
  raters: ["judge_stats", "kappa_pairs", "content_items"],
  find_factors: ["factor_items"],
  clusters: ["cluster_means"],
  preferences: ["worths", "rank_summary"],
  choices: ["choice_importance"],
  weighted: ["weighted_means"],
};
/** A title is one line on a page, or two. */
const MOST_NAMES = 3;
export const LONGEST = 80;

/** All the columns of a result that has no result column and no groups. */
export function columnsIn(result: DataAnalysisResult): string[] {
  // Averages and groups stand in two tables here.
  if (result.analysis === "who_missing") return [...new Set(missingGaps(result).map((g) => g.name))];
  const id = NAMED_IN[result.analysis]?.find((x) => result.tables.some((t) => t.id === x));
  // A table of answers says in its subject which column they belong to.
  return id ? [...new Set(result.tables.filter((t) => t.id === id).flatMap((t) => (t.subject ? t.subject.names : t.rows.flatMap((r) => r.label.names))))] : [];
}

/** What a result is about when it has no result column: two correlations in a list are else two lines with the same words. */
export function columnsNamed(result: DataAnalysisResult, locale: Locale): string {
  const all = columnsIn(result);
  const comma = locale === "ar" ? "، " : ", ";
  for (const most of all.length <= MOST_NAMES ? [all.length, 2, 1] : [2, 1]) {
    const [some, left] = [all.slice(0, most).join(comma), all.length - most];
    if (some.length > LONGEST && most > 1) continue;
    if (left <= 0) return some;
    return locale === "ar" ? `${some} و${left} غيرها` : `${some} and ${left} more`;
  }
  return "";
}
