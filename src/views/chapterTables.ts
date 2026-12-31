import type { AnalysisReport, DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";
import type { ChapterWords } from "../i18n/chapter";
import { isPrivate, tableKeys, type Linked } from "./chapter";
import { inSpssOrder } from "./spssOrder";
import { tableName } from "./tableFigures";

type Table = AnalysisReport["tables"][number];

/** Tables that support a result and do not say it: how a number was reached, the parts of a drawing, or the same people counted in another way. */
const DETAILS = new Set([
  "statistics", "cases", "item_stats", "item_total", "entered", "tukey", "scheffe", "correlation_descriptives", "correlation_pairs", "paired_correlation",
  "expected_counts", "residuals", "lines", "turning_fit", "theory_prior", "map_checks", "prediction_groups", "agreement_lines", "surface",
  "sem_variances", "sem_add_errors", "sem_add_loadings", "sem_add_rests", "sem_normality", "sem_total_indirect", "sem_people", "sem_group_sizes", "sem_group_steps", "sem_group_arrows",
  "logit_counts", "hosmer_groups", "factorial_fit", "factor_items", "factor_structure", "nested_ordinary", "nested_model",
  "growth_people", "growth_lines", "missing_left_out", "missing_filled", "profile_z", "fair_loadings", "fair_items_loadings", "fair_items_intercepts",
  "lambdas", "omega_items", "block_models", "choice_sizes", "answer_model", "answer_limits", "answer_guesses", "count_spread", "waiting_shares",
  "crossmap_rows", "crossmap_columns", "cluster_counts", "meta_without", "meta_common", "test_answers", "trend_points",
  "item_counts", "recipe_rows", "recipe_long", "recipe_short", "recipe_sets", "offer_counts", "choice_places", "joint_pooled",
  "manova_functions", "manova_structure", "manova_centroids", "manova_levene", "manova_box", "manova_slopes", "pair_rest",
  "missing_shift", "missing_if", "gone_together",
]);

/** Which tables of a result go to the end of the chapter, by their place in the report. */
export function detailsIn(result: DataAnalysisResult): boolean[] {
  const tables = inSpssOrder(result);
  const pairs = tables.find((t) => t.id === "correlation_pairs");
  const has = (id: string) => tables.some((t) => t.id === id);
  return tables.map((t) => {
    // Of one pair, its row says more than a square of two columns.
    if (pairs && pairs.rows.length === 1 && ["correlation_pairs", "correlation_matrix"].includes(t.id)) return t.id === "correlation_matrix";
    // A factor without categories has one row in the coefficients already.
    if (["factor_shares", "block_shares"].includes(t.id)) return t.rows.every((r) => r.cells[t.columns.findIndex((c) => c.label.key === "df1")] === 1);
    // The effects say in one table what the equations of a mediation lead to.
    if (result.analysis === "mediation" && (has("effects") || has("conditional_indirect"))) return ["model_fit", "coefficients"].includes(t.id);
    // The same coefficients stand in the table with the errors that were asked for.
    if (["nested_coefficients", "nested_tests"].includes(t.id)) return has("nested_by_place");
    return DETAILS.has(t.id);
  });
}

/** A table of the chapter with the drawings that belong to it. */
export interface Entry {
  id: string;
  table: Table;
  /** What the result is about, for the title of the table. */
  about: string;
  figures: Drawn[];
  /** It stands at the end of the chapter. */
  detail: boolean;
}
export interface Drawn {
  id: string;
  figure: ReportFigure;
  /** What the result is about, for the title of the drawing. */
  about: string;
}
export interface Shown {
  /** Drawings that belong to no table of their own, such as a model. */
  first: Drawn[];
  entries: Entry[];
}

/** Kinds of drawings that show a whole model, so they stand before its numbers. */
const MODELS: ReportFigure["type"][] = ["paths", "structure", "measurement", "map"];
/** More answers than this make the answers of several columns too long for one table. */
const MOST_ANSWERS = 12;

const cellsOf = (t: Table, columns: string[]) => columns.map((c) => t.of!.columns.indexOf(c));

/** The answers of several columns in one table. Every cell is a cell of the table of its own column. */
function answersTogether(tables: Table[], d: ChapterWords): Table | null {
  const columns = ["n", "valid_percent"];
  const counted = (t: Table) => t.rows.filter((_, i) => t.of!.rows[i] !== "total" && t.of!.rows[i] !== "valid_total");
  if (tables.length < 2 || tables.some((t) => !t.of || !t.about || cellsOf(t, columns).includes(-1) || counted(t).length > MOST_ANSWERS)) return null;
  const rows = tables.flatMap((t) => counted(t).map((r, i) => [i === 0 ? t.about! : "", r[0], ...cellsOf(t, columns).map((c) => r[c + 1])]));
  // With all their digits, for a file whose cells are numbers. The answer is a word, and comes before them.
  const numbers = tables.every((t) => t.numbers) ? tables.flatMap((t) => t.numbers!.filter((_, i) => t.of!.rows[i] !== "total" && t.of!.rows[i] !== "valid_total").map((r) => [null, ...cellsOf(t, columns).map((c) => r[c] ?? null)])) : undefined;
  return { ...(numbers ? { numbers } : {}), title: likeItems(tables) ? d.answersTable : d.sampleTable, headers: [d.column, d.answer, ...cellsOf(tables[0], columns).map((c) => tables[0].headers[c + 1])], rows };
}

/** Columns that share all their answers, such as two items of a scale, are no traits of the people. */
export const likeItems = (tables: Pick<Table, "rows" | "of">[]) => {
  const answers = tables.map((t) => t.rows.filter((_, i) => /=/.test(t.of?.rows[i] ?? "")).map((r) => r[0]).sort().join("|"));
  return new Set(answers).size < answers.length;
};

/** One row for each axis. */
function axesTogether(each: { table: Table; about: string }[], d: ChapterWords): Table | null {
  const names = each.map((e) => e.about);
  if (each.length < 2 || names.some((n) => !n) || new Set(names).size < names.length) return null;
  if (each.some((e) => e.table.rows.length !== 1 || e.table.headers.join("|") !== each[0].table.headers.join("|"))) return null;
  const tables = each.map((e) => e.table);
  const all = <T>(of: (t: Table) => T[][] | undefined) => (tables.every(of) ? tables.flatMap((t) => of(t)!) : undefined);
  const [numbers, marks] = [all((t) => t.numbers), all((t) => t.marks)];
  return {
    ...tables[0],
    title: d.reliabilityTable,
    term: undefined,
    of: undefined,
    headers: [d.axis, ...tables[0].headers.slice(1)],
    rows: tables.map((t, i) => [names[i], ...t.rows[0].slice(1)]),
    numbers,
    marks,
  };
}

/** The results that share one table in the chapter: those of the reliability of several axes. */
export const isReliability = (l: Linked) => l.item.result.analysis === "reliability";

/**
 * The tables of one result, or of several that share a table, each with its drawings. `appendix`: the supporting ones go to the end.
 * What the person took out stays out.
 */
export function shownOf(list: Linked[], reportOf: (r: DataAnalysisResult) => AnalysisReport, aboutOf: (r: DataAnalysisResult) => string, appendix: boolean, d: ChapterWords): Shown {
  const entries: (Entry & { covers: string[] })[] = [];
  const first: Drawn[] = [];
  const mains: { entry: Entry & { covers: string[] }; about: string }[] = [];
  for (const { link, item } of list) {
    const [report, details, about] = [reportOf(item.result), detailsIn(item.result), aboutOf(item.result)];
    const own = tableKeys(item.result).flatMap((key, i) => {
      if (link.skip.includes(key) || isPrivate(item.result, i)) return [];
      const table = report.tables[i];
      return [{ id: `${item.id}|${key}`, table, about, figures: [], detail: appendix && details[i], covers: [`${item.id}|${tableName(table.of?.id ?? "", table.about)}`] }];
    });
    if (appendix) {
      // How people answered each item is one drawing beside the means of the items; its table of percentages is a detail.
      for (const counts of own.filter((e) => e.detail && e.table.of?.id === "item_counts")) {
        const means = own.find((e) => !e.detail && e.table.of?.id === "item_scores" && e.table.about === counts.table.about);
        means?.covers.push(...counts.covers.splice(0));
      }
      const answers = own.filter((e) => e.table.of?.id === "frequencies");
      const table = answersTogether(answers.map((e) => e.table), d);
      if (table) {
        own.splice(own.indexOf(answers[0]), 0, { id: `${item.id}|together`, table, about: "", figures: [], detail: false, covers: answers.flatMap((e) => e.covers) });
        for (const e of answers) Object.assign(e, { detail: true, covers: [] });
      }
      if (own.every((e) => e.detail)) for (const e of own) e.detail = false;
    }
    entries.push(...own);
    mains.push(...own.filter((e) => e.table.of?.id === "reliability").map((entry) => ({ entry, about })));
  }
  const table = appendix && list.length > 1 ? axesTogether(mains.map((m) => ({ table: m.entry.table, about: m.about })), d) : null;
  if (table) {
    const covers = mains.flatMap((m) => m.entry.covers);
    const kept = entries.filter((e) => !mains.some((m) => m.entry === e));
    entries.splice(0, entries.length, { id: `${mains.map((m) => m.entry.id).join("+")}`, table, about: "", figures: [], detail: false, covers }, ...kept);
  }
  if (entries.length === 0) return { first, entries };
  for (const { item } of list) {
    const main = entries.find((e) => !e.detail && e.id.startsWith(`${item.id}|`)) ?? entries[0];
    (reportOf(item.result).figures ?? []).forEach((figure, i) => {
      // One that only repeats another stays out.
      if (figure.again) return;
      const drawn = { id: `${item.id}#${i}`, figure, about: aboutOf(item.result) };
      const from = figure.drawnFrom && entries.find((e) => e.covers.includes(`${item.id}|${figure.drawnFrom}`));
      if (from) from.figures.push(drawn);
      else if (MODELS.includes(figure.type)) first.push(drawn);
      else main.figures.push(drawn);
    });
  }
  return { first, entries: entries.map(({ covers: _, ...e }) => e) };
}
