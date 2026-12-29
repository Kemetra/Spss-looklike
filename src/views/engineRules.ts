import type { AnalysisKind, DataAnalysisResult } from "../types/dataAnalysis";

type Ruled = Pick<DataAnalysisResult, "engine" | "analysis" | "joined" | "structure" | "details"> & Partial<Pick<DataAnalysisResult, "preparation" | "notes" | "tables">>;

/** The rules by which this version calculates: `ENGINE` in data_analysis.rs, which says when it goes up. */
export const ENGINE = 14;

/** For each number of the rules, the analyses that can give another number for a request from before it. Numbers and words that only came beside the others do not count. */
export const CHANGED_BY: Record<number, readonly AnalysisKind[] | "all"> = {
  // Results from before the first number: nobody can tell which rules they had.
  2: "all",
  // The limits of the intervals, in small samples.
  3: ["sem"],
  // Omega, which some good scales did not get, and a better split of the hidden groups.
  // No chi-square, NFI or d_G any more for a PLS model with fewer people than items, where they were only rounding.
  4: ["steadiness", "profiles", "pls"],
  // Intervals beside effect sizes that stayed as they were.
  5: [],
  // Tests and intervals by the number of people, and the robust errors.
  6: ["choices", "sem"],
  // One more interval for the ICC.
  7: [],
  // Words for the means of more scales.
  8: [],
  // The average and the limits by chance of d_G where a sample can hold fewer different people than items.
  9: ["pls"],
  // A way that could not be calculated is no longer counted as another result. An axis of the map that holds nothing has no parts.
  // The table that asks whether the axes are apart always rests on the best solution that is known.
  // The options of a question that was asked twice are the same options.
  10: ["shake", "answer_map", "sem", "choices"],
  // The samples behind the errors are not turned to agree with the whole file any more. The errors and P-values of weak
  // arrows were too small, and their intervals too short. Where the items of an axis hardly go together, the error of a
  // strong arrow can grow too. The model itself, its arrows and its weights stay the same.
  11: ["pls"],
  // An axis made of axes in the covariance model is found whichever part runs the other way. The search begins elsewhere, so the
  // last digits can differ, and with few people the limits from the samples. A model without such an axis has the same numbers.
  12: ["sem"],
  // A limit for the people to leave out no longer takes the ones whose number means no answer. People who did not name their
  // group are no longer counted as if they had not answered. People inside places are refused where the factors leave nothing to compare.
  13: "all",
  // Whether the numbers of a solution can be right together is asked of every solution that is shown. The numbers are the same, but
  // a decision that rested on such a solution is none any more.
  14: ["sem", "fairness"],
};

/** The rules that the numbers of a result follow. A table that is put together only repeats numbers, so it has the rules of its oldest result. */
export const rulesOf = ({ engine, joined }: Pick<Ruled, "engine" | "joined">): number => (joined ? Math.min(...joined.sources.map((s) => s.result.engine ?? 1)) : (engine ?? 1));

/** The number of the rules of a result, when it is not the present one. A newer version may have calculated it. */
export const olderRules = (result: Pick<Ruled, "engine" | "joined">): number | null => (rulesOf(result) < ENGINE ? rulesOf(result) : null);

const isMadeOfAxes = ({ structure }: Ruled) => structure?.constructs.some((c) => c.parts?.length) === true;

/** Whether the factors of people inside places used up every comparison inside the places. */
const isFull = ({ tables }: Ruled) => {
  const table = (id: string) => tables?.find((t) => t.id === id);
  const places = table("places");
  const count = (key: string) => places?.rows[0]?.cells[places.columns.findIndex((c) => c.key === key)] ?? null;
  const [people, all] = [count("n"), count("places")];
  return people !== null && all !== null && (table("nested_coefficients")?.rows.length ?? 0) - 1 >= people - all;
};

/**
 * Whether the older check could miss that the numbers cannot be right together. With two axes it saw everything, because only their one
 * correlation can be wrong, and answers taken as an order had their axes looked at already. A result that said so already stays as it is.
 */
const wasHalfChecked = ({ analysis, structure, details, notes }: Ruled) =>
  !(notes ?? []).some((n) => ["negative_variance", "constructs_not_apart", "axes_impossible_together"].includes(n.code)) && (analysis === "fairness" || ((structure?.constructs.length ?? 0) > 2 && details?.ordered !== true) || (structure?.errors?.length ?? 0) > 0);

/** Rules that changed the numbers of some requests only. */
const ONLY_FOR: Record<number, (result: Ruled) => boolean> = {
  12: isMadeOfAxes,
  13: (r) => (r.preparation?.excluded?.answers ?? []).some((a) => a.side) || (r.analysis === "who_missing" && r.tables?.some((t) => t.id === "asked_people") === true && (r.notes ?? []).some((n) => n.code === "group_unknown")) || (r.analysis === "nested" && isFull(r)),
  14: wasHalfChecked,
};

/** Rules that left every number as it was, and changed only what the numbers may be used for. */
const SAME_NUMBERS = [14];

/** Whether the same request can give another answer by the rules of today, or by those of `until`, only because the rules changed. */
export const canDiffer = (result: Ruled, until = ENGINE): boolean => differs(result, until, false);
/** The same for the numbers alone. */
export const numbersCanDiffer = (result: Ruled, until = ENGINE): boolean => differs(result, until, true);

function differs(result: Ruled, until: number, numbers: boolean): boolean {
  if (result.joined) return result.joined.sources.some((s) => differs(s.result, until, numbers));
  const had = olderRules(result);
  // The numbers of published studies are typed, and what is calculated from them never changed.
  return had !== null && result.analysis !== "published" && Object.entries(CHANGED_BY).some(([number, kinds]) => Number(number) > had && Number(number) <= until && !(numbers && SAME_NUMBERS.includes(Number(number))) && (kinds === "all" || (kinds as readonly string[]).includes(result.analysis)) && (ONLY_FOR[Number(number)]?.(result) ?? true));
}

/** What a new calculation can bring besides, or instead of, other numbers: that the model came to an impossible solution. */
export const canProveImpossible = (result: Ruled): boolean => (result.joined ? result.joined.sources.some((s) => canProveImpossible(s.result)) : rulesOf(result) < 14 && ["sem", "fairness"].includes(result.analysis) && wasHalfChecked(result));

/**
 * True when the numbers were calculated by the present rules. A saved result keeps the numbers of its own day,
 * so words that name a rule which changed since then are only for results with the new number.
 */
export const byNewRules = (result: Pick<DataAnalysisResult, "engine">) => (result.engine ?? 1) >= 2;

/** Whether means on scales of four, six and seven answers got words. Earlier tables have none. */
export const byScaleRules = (result: Pick<DataAnalysisResult, "engine">) => (result.engine ?? 1) >= 8;
