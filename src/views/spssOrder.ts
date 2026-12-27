import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { PLS_DRAWN_ONLY, isDetail } from "./plsDetailReport";
import { DRAWN_ONLY, inStrongerOrder, isStrongerResult } from "./strongerReport";

/** A number, or names from the data to print as text. */
type Cell = number | null | ResultLabel[];

export interface ShownTable {
  id: string;
  subject: ResultLabel | null;
  /** `format` is the kind of number in the column; the visible name can be another word. `id` tells apart two columns of one kind. */
  columns: { label: ResultLabel; format: string; id?: string }[];
  /** `about` stands before the label. `format` replaces the column's, where one row holds one kind of number. */
  rows: { label: ResultLabel; about?: ResultLabel; format?: string; cells: Cell[] }[];
}

const word = (key: string): ResultLabel => ({ key, names: [] });

/** A column of the result, or [column, the word to show above it]. */
type Pick = string | readonly [from: string, shown: string];

const ORDER: Record<string, Pick[]> = {
  descriptives: ["n", "missing", "min", "max", "mean", "sd", "median", "q1", "q3"],
  frequencies: [["n", "frequency"], "percent", "valid_percent", "cum_percent"],
  group_stats: ["n", "mean", "sd", ["se", "se_mean"]],
  t_test: ["t", "df", ["p", "p_two"], "diff", "se_diff", "ci_low", "ci_high"],
  effect_size: ["value", "ci_low", "ci_high"],
  levene: [["f", "levene_statistic"], "df1", "df2", "p"],
  anova: ["ss", "df", "ms", "f", "p"],
  welch_anova: [["f", "welch_statistic"], "df1", "df2", "p"],
  tukey: ["diff", ["se_diff", "se"], "p", "ci_low", "ci_high"],
  scheffe: ["diff", ["se_diff", "se"], "p", "ci_low", "ci_high"],
  games_howell: ["diff", ["se_diff", "se"], "p", "ci_low", "ci_high"],
  correlation_descriptives: ["mean", "sd", "n"],
  correlation_pairs: ["r", "ci_low", "ci_high", ["p", "p_two"], "p_holm", "n"],
  model: [["r", "model_r"], "r2", "adj_r2", "see", "n"],
  robust_test: ["f", "df1", "df2", "p"],
  coefficients: ["b", "se", "beta", "t", "p", "ci_low", "ci_high", "tolerance", "vif"],
  reliability: ["alpha", "alpha_std", "items", "ci_low", "ci_high"],
};

/** The chosen columns that the result has. One saved by an older version may lack some. */
function pick(table: ResultTable, columns: Pick[], id = table.id): ShownTable {
  const found = columns.flatMap((c) => {
    const [from, shown] = typeof c === "string" ? [c, c] : c;
    const at = table.columns.findIndex((x) => x.key === from);
    return at < 0 ? [] : [{ at, column: { label: word(shown), format: from } }];
  });
  return {
    id,
    subject: table.subject,
    columns: found.map((f) => f.column),
    rows: table.rows.map((r) => ({ label: r.label, cells: found.map((f) => r.cells[f.at] ?? null) })),
  };
}

export const asItIs = (t: ResultTable): ShownTable => ({
  ...t,
  columns: t.columns.map((c) => ({ label: c, format: c.key })),
});

/** Equal variances first, with Levene's test in the same table. The order says nothing about which row to use. */
function independentSamples(t: ResultTable, levene: ResultTable | undefined): ShownTable {
  const shown = pick(t, ORDER.t_test);
  const rows = ["equal", "welch"].flatMap((key) => shown.rows.filter((r) => r.label.key === key));
  const test = levene && pick(levene, [["f", "levene_f"], ["p", "levene_p"]]);
  return {
    ...shown,
    columns: [...(test?.columns ?? []).map((c) => ({ ...c, id: c.label.key })), ...shown.columns],
    rows: rows.map((r) => ({
      label: r.label.key === "welch" ? word("unequal") : r.label,
      cells: [...(test?.columns.map((_, i) => (r.label.key === "equal" ? test.rows[0].cells[i] : null)) ?? []), ...r.cells],
    })),
  };
}

/** SPSS's square table: r, its p-value and N for each pair of columns. */
function correlations(result: DataAnalysisResult, pairs: ResultTable, about: ResultTable | undefined): ShownTable | null {
  const variables: ResultLabel[] = [];
  const values = new Map<string, ResultTable["rows"][number]["cells"]>();
  for (const { label, cells } of pairs.rows) {
    const keys = label.key.split("|");
    if (keys.length !== 2 || label.names.length !== 2) return null;
    keys.forEach((key, i) => {
      if (!variables.some((v) => v.key === key)) variables.push({ key, names: [label.names[i]] });
    });
    values.set(keys.join("|"), cells).set(keys.reverse().join("|"), cells);
  }
  const value = (a: string, b: string, col: string): Cell => {
    if (a !== b) return values.get(`${a}|${b}`)?.[pairs.columns.findIndex((c) => c.key === col)] ?? null;
    if (col === "r") return [word("1")];
    if (col === "p") return null;
    return about?.rows.find((r) => r.label.key === a)?.cells[about.columns.findIndex((c) => c.key === "n")] ?? null;
  };
  const row = (v: ResultLabel, col: string) => variables.map((other) => value(v.key, other.key, col));
  return {
    id: "correlation_matrix",
    subject: null,
    columns: variables.map((label) => ({ label, format: "r" })),
    rows: variables.flatMap((v) => [
      { about: v, label: word(result.method), format: "r", cells: row(v, "r") },
      { label: word("p_two"), format: "p", cells: row(v, "p") },
      { label: word("n"), format: "n", cells: row(v, "n") },
    ]),
  };
}

function casesUsed({ rowsUsed, rowsTotal }: DataAnalysisResult): ShownTable {
  const row = (key: string, n: number) => ({ label: word(key), cells: [n, rowsTotal > 0 ? (100 * n) / rowsTotal : null] });
  return {
    id: "cases",
    subject: null,
    columns: ["n", "percent"].map((key) => ({ label: word(key), format: key })),
    rows: [row("valid", rowsUsed), row("excluded", rowsTotal - rowsUsed), row("total", rowsTotal)],
  };
}

function factorsEntered(coefficients: ResultTable): ShownTable {
  const factors = coefficients.rows.map((r) => r.label).filter((l) => l.key !== "constant");
  return {
    id: "entered",
    subject: null,
    columns: ["entered", "removed", "method"].map((key) => ({ label: word(key), format: key })),
    rows: [{ label: word("1"), cells: [factors, [], [word("enter")]] }],
  };
}

/**
 * The tables of a result in the order, and with the columns, that SPSS prints. Only the presentation
 * changes: every statistic comes from R, and the written sentences read the result itself.
 */
export function inSpssOrder(result: DataAnalysisResult): ShownTable[] {
  const left = new Map(result.tables.map((t, i) => [`${t.id}#${i}`, t]));
  const take = (id: string): ResultTable | undefined => {
    for (const [key, t] of left) {
      if (t.id === id) {
        left.delete(key);
        return t;
      }
    }
  };
  const shown: ShownTable[] = [];
  const add = (id: string, as = id) => {
    const t = take(id);
    if (t) shown.push(pick(t, ORDER[id], as));
  };

  if (result.tables.some((t) => t.id === "effect_size") && !result.tables.some((t) => t.id === "group_stats")) {
    // Ranks, the same people, or categories: the tables are already in order, and this effect size is not of a t-test or an ANOVA.
    return result.tables.map((t) => ({ ...asItIs(t), id: t.id === "effect_size" ? "test_effect_size" : t.id }));
  }
  if (result.analysis === "compare_groups") {
    const two = result.tables.some((t) => t.id === "t_test");
    if (two) {
      add("group_stats");
      const test = take("t_test");
      if (test) shown.push(independentSamples(test, take("levene")));
      add("effect_size");
    } else {
      const groups = take("group_stats");
      if (groups) shown.push(pick(groups, ["n", "mean", "sd", "se", "ci_low", "ci_high", "min", "max"], "group_descriptives"));
      add("levene");
      add("anova");
      add("effect_size", "anova_effect_size");
      ["welch_anova", "tukey", "scheffe", "games_howell"].forEach((id) => add(id));
    }
  } else if (result.analysis === "correlation") {
    const about = take("correlation_descriptives");
    const pairs = take("correlation_pairs");
    if (about) shown.push(pick(about, ORDER.correlation_descriptives));
    const square = pairs && correlations(result, pairs, about);
    if (square) {
      take("correlation_matrix");
      shown.push(square);
    }
    if (pairs) shown.push(pick(pairs, ORDER.correlation_pairs));
  } else if (result.analysis === "regression") {
    const coefficients = result.tables.find((t) => t.id === "coefficients");
    if (coefficients) shown.push(factorsEntered(coefficients));
    ["model", "anova", "robust_test", "coefficients"].forEach((id) => add(id));
  } else if (result.analysis === "reliability") {
    shown.push(casesUsed(result));
    add("reliability");
    const items = take("items");
    if (items) {
      shown.push(pick(items, ["mean", "sd", "n"], "item_stats"));
      shown.push(pick(items, ["scale_mean", "scale_var", "item_total_r", "alpha_if_deleted"], "item_total"));
    }
  } else {
    add("descriptives");
    const counts = take("statistics");
    if (counts) {
      const all = asItIs(counts);
      shown.push({ ...all, columns: all.columns.map((c) => ({ ...c, format: "n" })) });
    }
    while ([...left.values()].some((t) => t.id === "frequencies")) add("frequencies");
  }
  if (isStrongerResult(result)) return inStrongerOrder(result.tables).filter((t) => !DRAWN_ONLY.includes(t.id)).map(asItIs);
  // A table this version does not know is still shown. The steps of a curve, the ranges of two groups and the people behind a dot are only drawn.
  return [...shown, ...[...left.values()].filter((t) => t.id !== "waiting_curve" && t.id !== "group_ranges" && t.id !== "group_dots" && !PLS_DRAWN_ONLY.includes(t.id) && !isDetail(t.id)).map(asItIs)];
}

/** What a reader finds only when asking for more. */
export const detailsOf = (result: DataAnalysisResult): ShownTable[] => result.tables.filter((t) => isDetail(t.id)).map(asItIs);
