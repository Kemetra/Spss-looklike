import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { getLook, type Look } from "../look";
import { formatNumber } from "./analysisReport";
import { withoutEmptyIntervals } from "./emptyInterval";
import { find, findingsOf } from "./findings";
import { manovaGroups, manovaTerms } from "./manovaReport";
import type { AnalysisItem } from "./outputs";
import { equationsIn, SIGNS, type Statistic } from "./equations";
import { scaleOf } from "./scaleName";
import { spelled } from "./thesisSentences";

/** Where the numbers of a saved result stand: what each one is, and whose it is. */

export interface Place {
  item: AnalysisItem;
  /** The same for this place in another version of the result. */
  key: string;
  /** The cell of the result that holds it. Without one, the number was read from a sentence of the result. */
  cell?: { table: string; subject: string; row: string; column: string };
  /** Numbers of one test or of one line of a table. */
  row: string;
  statistic: Statistic;
  value: number;
  df: number[];
  /** The names that this number belongs to; for two groups also the names of the groups instead of their column. */
  names: string[][];
  /** Names that a sentence may leave to the sentences before it, such as the outcome. */
  implied: string[];
  /** The column that the others have their effect on; null where a number has no direction. */
  to: string | null;
  /** Names that may stand beside it and change nothing, such as the factors of a whole model. */
  around: string[];
  /** Of one test of several results together: those results. A sentence about one of them is about another test. */
  together?: string[];
  /** The number as the app writes it, with the rest of its test. */
  shown: string;
  /** Of a correlation: whether it is one of ranks. */
  ranks: boolean | null;
  /** check: a test of an assumption. pair: two of several groups. The others tell the effects of one column on another apart. */
  kind: "check" | "pair" | "direct" | "indirect" | "total" | null;
}
/** The columns of a path stand in its order. */
const isPath = (at: string) => /^(?:finding\|(?:path|indirect):|pls_paths|pls_indirect|sem_paths|sem_indirect|sem_total|joint_paths)/.test(at);
const endOf = (at: string, { names, implied }: About) => implied[0] ?? (isPath(at) ? (names[0][names[0].length - 1] ?? null) : null);
/** By the name of the table and of the line. */
export const kindOf = (at: string): Place["kind"] => (/levene/.test(at) ? "check" : /^(?:games_howell|tukey|scheffe|dunn|repeated_pairs|signed_rank_pairs|adjusted_pairs)\|/.test(at) ? "pair" : /total_effect|sem_total(?!_ind)/.test(at) ? "total" : /indirect/.test(at) ? "indirect" : /direct_effect/.test(at) ? "direct" : null);

/** The columns of the tables, by their keys. */
const COLUMNS: Record<string, Statistic> = {
  r: "r", r_partial: "r", t: "t", f: "f", f_change: "f", b: "b", beta: "beta", std_effect: "beta", cohen_d: "d", d: "d", partial_eta2: "eta",
  p: "p", p_holm: "p", p_bonferroni: "p", p_exact: "p", p_change: "p", r2: "r2", adj_r2: "r2", r2_added: "added", r2_change: "added", mean: "mean", sd: "sd", alpha: "alpha", alpha_std: "alpha",
};
/** The rows of an effect size. */
const SIZES: Record<string, Statistic> = { cohen_d: "d", cohen_dz: "d", eta_squared: "eta", partial_eta_squared: "eta" };

/** Tables with one line for each name. What is not here, such as the checks of assumptions, is no number that a thesis reports by the name alone. */
const BY_NAME = new Set([
  "descriptives", "group_stats", "correlation_descriptives", "repeated_stats", "items", "known_stats", "twice_stats", "cell_stats", "mixed_stats", "item_scores", "axis_scores", "factor_items", "growth_means", "adjusted_means",
  "correlation_pairs", "paired_correlation", "partial_pairs", "coefficients", "block_coefficients", "between_effects", "simple_effects",
  "games_howell", "tukey", "scheffe", "dunn", "repeated_pairs", "signed_rank_pairs", "adjusted_pairs", "mixed_changes", "mixed_gaps", "mixed_differences", "paired_test", "known_tests",
  "pair_links", "manova_stats", "manova_tests", "manova_follow", "model_fit", "pls_quality", "pls_r2", "pls_paths", "pls_indirect", "sem_quality", "sem_r2", "sem_paths", "sem_indirect", "sem_total", "sem_total_indirect", "sem_joined", "joint_paths", "joint_explained",
]);
/** The other lines of a comparison, which some theses report instead of the one that leads. */
const OF_THE_GROUPS = new Set(["t_test", "welch_anova", "anova", "effect_size", "levene", "mann_whitney", "kruskal"]);
const OF_THE_MODEL = new Set(["model", "anova", "robust_test", "factorial_fit", "block_steps", "block_models"]);
/** In PLS-SEM every path is standardised. */
const isStandard = (table: string) => table.startsWith("pls_");

/** What a cell of a table holds; undefined for numbers that no sentence is compared with. */
export function statisticIn(table: string, row: string, column: string): Statistic | undefined {
  const statistic = table === "effect_size" ? (column === "value" ? SIZES[row] : undefined) : COLUMNS[column];
  return statistic === "b" && isStandard(table) ? "beta" : statistic;
}

const DF: Partial<Record<Statistic, string[][]>> = { t: [["df"]], f: [["df1", "df2"]] };

/** The levels of the groups, as the tables name them. */
export const levelsOf = (r: DataAnalysisResult) => (find(r, "group_stats") ?? find(r, "group_ranks"))?.rows.flatMap((x) => x.label.names) ?? [];
const factorsOf = (r: DataAnalysisResult) => [...new Set(["coefficients", "block_coefficients"].flatMap((id) => find(r, id)?.rows.flatMap((x) => x.label.names) ?? []))];
const some = (...names: (string | null | undefined)[]) => names.filter((n): n is string => Boolean(n));

type About = Pick<Place, "names" | "implied" | "around" | "together">;

/** Whose number a line without a name is; null when the findings of the result have to say it. */
function unnamed(r: DataAnalysisResult, t: ResultTable, row: string): About | null {
  if (r.analysis === "compare_groups" && OF_THE_GROUPS.has(t.id) && !["within", "total"].includes(row)) {
    const levels = levelsOf(r);
    return { names: [some(r.group), ...(levels.length > 1 ? [levels] : [])], implied: some(r.outcome), around: some(r.group, ...levels) };
  }
  if (["regression", "blocks", "factorial"].includes(r.analysis) && OF_THE_MODEL.has(t.id) && row !== "residual") return { names: [[]], implied: some(r.outcome), around: some(...factorsOf(r), r.group, r.second) };
  if (r.analysis === "compare_groups" && t.id === "group_stats" && row === "total") return { names: [some(r.outcome)], implied: [], around: [] };
  if (t.id === "effects") return { names: [some(r.model?.focal)], implied: some(r.outcome), around: some(...(r.model?.mediators ?? [])) };
  if (t.id === "reliability" || t.id === "omega") {
    const name = scaleOf(r)?.name;
    return name ? { names: [[name]], implied: [], around: [] } : null;
  }
  return null;
}

function named(r: DataAnalysisResult, t: ResultTable, names: string[]): About {
  // One test of several results together: a sentence may name them, or call them the axes.
  if (t.id === "manova_tests") {
    const results = [...new Set(manovaTerms(r).flatMap((x) => x.follow.map((f) => f.name)))];
    return { names: [[...names, ...results], names], implied: [], around: [...names, ...manovaGroups(r), ...results], together: results };
  }
  // The result stands last, and has the place of an outcome.
  if (t.id === "manova_follow") return { names: [names.slice(0, -1)], implied: names.slice(-1), around: manovaGroups(r) };
  // Each link of a pair names its own result first.
  if (t.id === "pair_links") return { names: [names.slice(1)], implied: names.slice(0, 1), around: [] };
  // A model of several steps has a table for each result: "age on workload" is not "age on commitment".
  const others = some(...(t.subject && t.id === "coefficients" ? t.subject.names : [r.outcome, ...(t.subject?.names ?? [])])).filter((n) => !names.includes(n));
  const outcome = t.subject && t.id === "coefficients" ? t.subject.names : r.outcome ? [r.outcome] : [];
  // "Gender, Male": the line of one answer is told by the answer or by its question.
  const ways = t.id === "block_coefficients" && names.length > 1 ? [names, [names[names.length - 1]], [names[0]]] : [names];
  return { names: ways, implied: outcome.filter((n) => !names.includes(n)), around: some(r.group, r.second, ...(t.id === "model_fit" || t.id.endsWith("_r2") ? structureOf(r) : []), ...ways[0], ...others) };
}
const structureOf = (r: DataAnalysisResult) => [...(r.structure?.constructs.map((c) => c.name) ?? []), ...some(r.model?.focal, r.model?.moderator, ...(r.model?.mediators ?? []))];

/** In an analysis of variance the second degrees of freedom of an F stand in the row of what is left. */
function errorDf(t: DataAnalysisResult["tables"][number], own: number | null): number[] | null {
  const at = t.columns.findIndex((c) => c.key === "df");
  const left = t.rows.find((r) => /^(?:within|residual|error)$/.test(r.label.key))?.cells[at];
  return typeof own === "number" && typeof left === "number" ? [own, left] : null;
}

function fromTables(item: AnalysisItem, r: DataAnalysisResult): Place[] {
  return r.tables.flatMap((t) =>
    t.rows.flatMap((row) => {
      const { key, names } = row.label;
      if (key.endsWith("constant")) return [];
      const about = names.length > 0 ? (BY_NAME.has(t.id) ? named(r, t, names) : null) : unnamed(r, t, key);
      if (!about) return [];
      const at = `${t.id}|${t.subject?.key ?? ""}|${key}`;
      const cell = (column: string) => row.cells[t.columns.findIndex((c) => c.key === column)] ?? null;
      return t.columns.flatMap((column, i): Place[] => {
        const value = row.cells[i];
        const own = statisticIn(t.id, key, column.key);
        if (typeof value !== "number" || !own) return [];
        const df = (DF[own] ?? []).map((keys) => keys.map(cell)).find((d) => d.every((x) => typeof x === "number")) as number[] | undefined;
        const ofError = own === "f" && !df ? errorDf(t, cell("df")) : null;
        return [{ item, key: `${at}|${column.key}`, cell: { table: t.id, subject: t.subject?.key ?? "", row: key, column: column.key }, row: at, statistic: own, value, df: df ?? ofError ?? [], ...about, to: endOf(at, about), shown: `${SIGNS[own]}${ofError ? `(${ofError.map((x) => formatNumber("df", x)).join(", ")})` : ""} ${withSign(formatNumber(column.key, value))}`, ranks: isOfRanks(r), kind: kindOf(at) }];
      });
    }),
  );
}
const withSign = (number: string) => (/^[<>]/.test(number) ? number : `= ${number}`);

/** "p < .001" stands for a number below it. */
const inLimit = ({ value, bound }: { value: number; bound: string | null }) => (bound === "<" ? value / 2 : bound === ">" ? (value + 1) / 2 : value);

/** The findings hold the numbers of every other analysis, each with its names. */
function fromFindings(item: AnalysisItem, r: DataAnalysisResult): Place[] {
  const { outcome, group } = r;
  return findingsOf(r, "en").flatMap((f) => {
    const whole = f.key === "model";
    const compared = r.analysis === "compare_groups" && outcome && group && f.names.includes(outcome) && f.names.includes(group);
    const levels = compared ? f.names.filter((n) => n !== outcome && n !== group) : [];
    const own = f.names.filter((n) => n !== outcome);
    const names = whole ? [[]] : compared ? [[group], ...(levels.length > 1 ? [levels] : [])] : [own];
    // One result of several has the place of an outcome here too: it stands first, and in the links of a pair last.
    const one = r.analysis === "manova" && f.key.startsWith("result:") ? 0 : r.analysis === "pair_links" && f.key.startsWith("link:") ? 1 : null;
    const about: About = one !== null ? { names: [f.names.filter((_, i) => i !== one)], implied: [f.names[one]], around: [] } : { names, implied: some(f.names.includes(outcome ?? "") ? outcome : null), around: whole || compared ? own : [] };
    const row = `finding|${f.key}`;
    return equationsIn(spelled([f.stat, f.size].filter(Boolean).join(", "))).map((e): Place => ({
      item, key: `${f.key}|${e.statistic}`, row, statistic: e.statistic, value: inLimit(e), df: e.df.map(Number), ...about, to: endOf(row, about), shown: f.stat, ranks: isOfRanks(r), kind: kindOf(f.key),
    }));
  });
}

const isOfRanks = ({ analysis, method }: DataAnalysisResult) => (analysis === "correlation" || analysis === "partial" ? method === "spearman" || method === "kendall" : null);

/** The numbers of all tables that the page shows, also those that a thesis does not report by a name alone. */
export const cellsOf = (r: DataAnalysisResult): { statistic: Statistic; value: number }[] =>
  withoutEmptyIntervals(r).tables.flatMap((t) => t.columns.flatMap((c, i) => (COLUMNS[c.key] ? t.rows.flatMap((x) => (typeof x.cells[i] === "number" ? [{ statistic: COLUMNS[c.key], value: x.cells[i] as number }] : [])) : [])));

/** A saved result never changes, and a text is checked again while someone writes it. The look of the thesis decides how a number is shown. */
const known = new WeakMap<DataAnalysisResult, { look: Look; places: Place[] }>();
/** Every number of a result that a sentence can speak of. */
export function placesOf(item: AnalysisItem, result: DataAnalysisResult): Place[] {
  const look = getLook();
  let kept = known.get(result);
  if (kept?.look !== look) known.set(result, (kept = { look, places: allPlaces(item, result) }));
  return kept.places.map((p) => ({ ...p, item }));
}
function allPlaces(item: AnalysisItem, result: DataAnalysisResult): Place[] {
  const told = findingsOf(result, "en");
  const byName = new Map<string, typeof told>();
  for (const f of told) for (const n of new Set(f.names)) byName.set(n, [...(byName.get(n) ?? []), f]);
  const full = (p: Place) => (p.names[0].length === 0 ? told : (byName.get(p.names[0][0]) ?? [])).find((f) => f.stat.includes(p.shown) && p.names[0].every((n) => f.names.includes(n)))?.stat ?? p.shown;
  return [...fromFindings(item, result), ...fromTables(item, withoutEmptyIntervals(result)).map((p) => ({ ...p, shown: full(p) }))];
}
