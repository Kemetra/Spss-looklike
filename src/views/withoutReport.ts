import { noAgreementInterval } from "./agreementInterval";
import { withoutEmptyIntervals } from "./emptyInterval";
import { sayLevelIn } from "./chosenSettings";
import { sixQuestionsText } from "../i18n/sixQuestions";
import type { AnalysisReport, DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { formatNumber, formatP, rowName } from "./analysisReport";
import { manovaTerms } from "./manovaReport";

/** Where the main numbers of each result are: the value, and what tells whether it is clear. */
const MAIN: { table: string; value: string; p?: string[]; interval?: [string, string]; only?: string[]; not?: string[] }[] = [
  { table: "t_test", value: "diff", p: ["p"], only: ["welch"] },
  { table: "games_howell", value: "diff", p: ["p"] },
  { table: "paired_test", value: "diff", p: ["p"] },
  { table: "repeated_pairs", value: "diff", p: ["p_holm", "p"] },
  { table: "correlation_pairs", value: "r", p: ["p_holm", "p"] },
  { table: "indirect", value: "b", interval: ["boot_low", "boot_high"] },
  { table: "mediation_index", value: "b", interval: ["boot_low", "boot_high"] },
  { table: "indirect_change", value: "b", interval: ["boot_low", "boot_high"] },
  { table: "interaction", value: "r2_change", p: ["p"] },
  { table: "agreement_lines", value: "b", p: ["p"] },
  { table: "turning_point", value: "value", p: ["p"] },
  { table: "pls_paths", value: "b", p: ["p"] },
  { table: "pls_moderation", value: "b", p: ["p"] },
  { table: "map_effect", value: "b", p: ["p"], only: ["held"] },
  { table: "importance", value: "share_percent", not: ["together"] },
  { table: "logit_coefficients", value: "b", p: ["p"], not: ["constant"] },
  { table: "between_effects", value: "f", p: ["p"], not: ["corrected_model", "intercept"] },
  { table: "outcome_tests", value: "diff", p: ["p_holm"] },
  { table: "outcome_tests", value: "f", p: ["p_holm"] },
  { table: "outcome_relations", value: "r", p: ["p_holm"] },
  { table: "pair_differences", value: "diff", p: ["p_holm"] },
  { table: "manova_tests", value: "f", p: ["p"] },
  { table: "mixed_differences", value: "diff", p: ["p_holm"] },
  { table: "mixed_tests", value: "f", p: ["p"], only: ["times_groups", "times_groups_greenhouse_geisser"] },
  { table: "block_steps", value: "r2_added", p: ["p_change"] },
  { table: "partial_pairs", value: "r_partial", p: ["p_holm", "p"] },
  { table: "known_tests", value: "diff", p: ["p_holm", "p"] },
  { table: "known_share", value: "share_percent", p: ["p"] },
  { table: "choice_tests", value: "chi2", p: ["p_holm"] },
  { table: "choice_counts", value: "people_percent", not: ["total"] },
  { table: "omega", value: "omega" },
  { table: "test_scale", value: "kr20", interval: ["ci_low", "ci_high"] },
  { table: "worths", value: "worth_percent" },
  { table: "prefer_pairs", value: "first_percent", p: ["p_holm"] },
  { table: "crossmap_test", value: "chi2", p: ["p"] },
  { table: "trend_coefficients", value: "b", p: ["p"] },
  { table: "cluster_check", value: "silhouette", p: ["p"] },
  { table: "must_effects", value: "steps_d", p: ["p_holm", "p"] },
  { table: "recipe_total", value: "coverage" },
  { table: "choice_effects", value: "b", p: ["p"] },
  { table: "lambdas", value: "value" },
  { table: "twice", value: "r", p: ["p"] },
  { table: "ordered_coefficients", value: "b", p: ["p"] },
  { table: "unordered_coefficients", value: "b", p: ["p"] },
  { table: "count_coefficients", value: "b", p: ["p"], not: ["constant"] },
  { table: "cox_coefficients", value: "b", p: ["p"] },
  { table: "logrank", value: "chi2", p: ["p"] },
  { table: "waiting_people", value: "median" },
  { table: "weighted_tests", value: "f", p: ["p"] },
  { table: "weighted_means", value: "weighted_mean" },
  { table: "gone_gaps", value: "diff", p: ["p_holm"] },
  { table: "gone_tests", value: "chi2", p: ["p_holm"] },
  { table: "asked_tests", value: "chi2", p: ["p_holm"] },
  { table: "asked_people", value: "rate_percent" },
  { table: "weighted_shares", value: "weighted_percent" },
  { table: "kappa", value: "kappa", interval: ["ci_low", "ci_high"] },
  { table: "fleiss", value: "kappa", interval: ["ci_low", "ci_high"] },
  { table: "kappa_pairs", value: "kappa_linear", only: ["average_pair"] },
  { table: "icc", value: "icc", interval: ["ci_low", "ci_high"], p: ["p"] },
  { table: "content_items", value: "accepted_percent" },
  { table: "coefficients", value: "b", p: ["p"], not: ["constant"] },
  { table: "reliability", value: "alpha" },
  { table: "descriptives", value: "mean" },
  { table: "axis_scores", value: "mean" },
];

interface Row {
  id: string;
  name: string;
  format: string;
  value: number;
  p: number | null;
  interval: [number, number] | null;
  /** null: this kind of number is not tested. */
  clear: boolean | null;
}

const column = (t: ResultTable, keys: string[]) => keys.map((k) => t.columns.findIndex((c) => c.key === k)).find((i) => i >= 0) ?? -1;

function mainRows(result: DataAnalysisResult, locale: "ar" | "en"): Row[] {
  const known = MAIN.filter((m) => result.tables.some((t) => t.id === m.table && column(t, [m.value]) >= 0));
  // Rank and category tests: the first number of the test and its p-value.
  const other = result.tables.find((t) => column(t, ["p"]) > 0);
  const main = known[0] ?? (other && { table: other.id, value: other.columns[0].key, p: ["p"] });
  // The change of an arrow is a conclusion of its own, beside the arrows.
  const beside = known.filter((m) => m.table === "pls_moderation" && m !== main);
  return [...(main ? [main] : []), ...beside].flatMap((m) => rowsOf(result, m, locale));
}

function rowsOf(result: DataAnalysisResult, main: (typeof MAIN)[number], locale: "ar" | "en"): Row[] {
  const t = result.tables.find((x) => x.id === main.table);
  if (!t) return [];
  const [at, p] = [column(t, [main.value]), main.p ? column(t, main.p) : -1];
  const ends = main.interval?.map((k) => column(t, [k])) ?? [];
  // Several tests stand for one question here, and the text follows one of them.
  const deciding = t.id === "manova_tests" ? new Set(manovaTerms(result).flatMap((x) => (x.held ? [] : [t.rows[x.lead].label.key]))) : null;
  return t.rows.flatMap((r) => {
    const value = r.cells[at];
    if (value === null || value === undefined || (main.only && !main.only.includes(r.label.key)) || main.not?.includes(r.label.key) || (deciding && !deciding.has(r.label.key))) return [];
    const [low, high] = ends.map((i) => r.cells[i] ?? null);
    const interval = typeof low === "number" && typeof high === "number" ? ([low, high] as [number, number]) : null;
    const chance = p >= 0 ? (r.cells[p] ?? null) : null;
    return [
      {
        // Codes of groups can change when a group has nobody left, but their names cannot.
        id: r.label.names.length > 0 ? r.label.names.join("|") : r.label.key,
        name: deciding ? r.label.names.join(" × ") : main.only && result.outcome ? result.outcome : rowName(result, r.label, locale, t.id),
        format: main.value, value, p: chance, interval,
        clear: interval ? interval[0] > 0 || interval[1] < 0 : chance === null ? null : chance < 0.05,
      },
    ];
  });
}

/** One analysis with everyone and without some people, side by side. */
export function withoutReport(everyone: DataAnalysisResult, others: DataAnalysisResult, locale: "ar" | "en"): AnalysisReport {
  const [all, rest] = [everyone, others].map(withoutEmptyIntervals);
  const t = sixQuestionsText[locale].without;
  const after = new Map(mainRows(rest, locale).map((r) => [r.id, r]));
  const rows = mainRows(all, locale).map((before) => ({ before, after: after.get(before.id) }));
  // Each side says for itself why it has no interval: the other one can have one.
  const missing = [all, rest].flatMap((r, i) => {
    const why = noAgreementInterval(r.tables.find((x) => x.id === "icc"), false);
    return why ? [`${i === 0 ? t.everyone(r.rowsUsed) : t.rest(r.rowsUsed)}: ${why[locale === "ar" ? 1 : 0]}`] : [];
  });
  const report = { locale, title: t.table, footnotes: missing, tables: [] };
  if (rows.length === 0) return { ...report, paragraphs: [t.nothing] };
  // The place of a turning point is not above or below zero, so only its test can change.
  const signs = rows[0].before.format !== "value";
  // A number that the page leaves out, because it cannot be, is no other conclusion.
  const saved = new Set(mainRows(others, locale).map((r) => r.id));
  const changed = rows.filter(
    ({ before: a, after: b }) => (!b ? !saved.has(a.id) : a.clear !== b.clear || (signs && a.clear === true && Math.sign(a.value) !== Math.sign(b.value))),
  );
  const tested = rows.some((r) => r.before.clear !== null);
  const verdict = (r?: Row) => (!r || r.clear === null ? "" : r.clear ? t.yes : t.no);
  // An interval that is not shown leaves the p of its row to stand in its place.
  const ranges = rows.some((r) => r.before.interval || r.after?.interval);
  const evidence = (r?: Row) =>
    !r ? "" : r.interval ? `[${r.interval.map((v) => formatNumber(r.format, v)).join(", ")}]` : r.p === null ? "" : ranges && !/^[<>]/.test(formatP(r.p)) ? `p = ${formatP(r.p)}` : ranges ? `p ${formatP(r.p)}` : formatP(r.p);
  const cells = (r?: Row) => [r ? formatNumber(r.format, r.value) : "", ...(tested ? [evidence(r), verdict(r)] : [])];
  const numbers = (r?: Row) => [r?.value ?? null, ...(tested ? [ranges ? null : (r?.p ?? null), null] : [])];
  const mixed = rows.some((r) => [r.before, r.after].some((x) => x && !x.interval && x.p !== null));
  const chance = ranges ? `${t.interval}${!mixed ? "" : locale === "ar" ? " أو القيمة الاحتمالية" : " or p"}` : locale === "ar" ? "القيمة الاحتمالية" : "p";
  const heads = (who: string) => [who, ...(tested ? [chance, t.verdict] : [])];
  const compared: AnalysisReport = {
    ...report,
    paragraphs: [
      ...(tested ? [changed.length === 0 ? t.same : t.changed(changed.map((r) => r.before.name).join(locale === "ar" ? "، " : ", "))] : []),
      t.both,
    ],
    tables: [
      {
        title: t.table,
        headers: ["", ...heads(t.everyone(all.rowsUsed)), ...heads(t.rest(rest.rowsUsed))],
        rows: rows.map((r) => [r.before.name, ...cells(r.before), ...cells(r.after)]),
        numbers: rows.map((r) => [...numbers(r.before), ...numbers(r.after)]),
      },
    ],
  };
  return sayLevelIn(compared, all);
}
