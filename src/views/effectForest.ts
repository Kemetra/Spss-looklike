import { withoutEmptyIntervals } from "./emptyInterval";
import type { DataAnalysisResult, ReportFigure } from "../types/dataAnalysis";
import { formatNumber } from "./analysisReport";
import { intervalPercent, isClear } from "./chosenSettings";
import { cell, find } from "./findings";
import { titleOf } from "./outputExport";
import type { OutputItem } from "./outputs";

type Forest = Extract<ReportFigure, { type: "forest" }>;
type Pair = readonly [en: string, ar: string];

/** Kinds of effect sizes. Two kinds never stand on one drawing, and none is changed into another. */
const FAMILIES = {
  groups: ["Difference between two groups (Cohen's d)", "الفرق بين مجموعتين (d كوهين)"],
  paired: ["Difference between two measurements of the same people (Cohen's dz)", "الفرق بين قياسين لنفس الأشخاص (dz كوهين)"],
  known: ["Difference from a known number (Cohen's d)", "الفرق عن رقم معروف (d كوهين)"],
  shares: ["Share explained by the groups (eta squared)", "النسبة التي تفسرها المجموعات (مربع إيتا)"],
  pearson: ["Correlation (r)", "الارتباط (r)"],
  spearman: ["Rank correlation (Spearman's rho)", "ارتباط الرتب (rho سبيرمان)"],
  kendall: ["Rank correlation (Kendall's tau-b)", "ارتباط الرتب (tau-b كندال)"],
  partial: ["Correlation with something held constant (partial r)", "الارتباط مع تثبيت شيء آخر (r الجزئي)"],
  odds: ["Odds ratio", "نسبة الأرجحية (Odds ratio)"],
  pls: ["Paths of the PLS model (standardised)", "مسارات نموذج PLS (معيارية)"],
  sem: ["Paths of the structural model (standardised)", "مسارات النموذج البنائي (معيارية)"],
} as const satisfies Record<string, Pair>;
type Family = keyof typeof FAMILIES;

/** Where the saved effect sizes with an interval stand. `only`: the row that holds it. `test`: the table whose first row holds its p, as in the report. */
const SOURCES: { table: string; family: Family; value: string; low: string; high: string; only?: string; test?: string }[] = [
  { table: "effect_size", family: "groups", value: "value", low: "ci_low", high: "ci_high", only: "cohen_d", test: "t_test" },
  { table: "effect_size", family: "paired", value: "value", low: "ci_low", high: "ci_high", only: "cohen_dz", test: "paired_test" },
  { table: "effect_size", family: "shares", value: "value", low: "ci_low", high: "ci_high", only: "eta_squared", test: "welch_anova" },
  { table: "outcome_tests", family: "groups", value: "cohen_d", low: "effect_low", high: "effect_high" },
  { table: "known_tests", family: "known", value: "cohen_d", low: "effect_low", high: "effect_high" },
  { table: "correlation_pairs", family: "pearson", value: "r", low: "ci_low", high: "ci_high" },
  { table: "outcome_relations", family: "pearson", value: "r", low: "ci_low", high: "ci_high" },
  { table: "partial_pairs", family: "partial", value: "r_partial", low: "ci_low", high: "ci_high" },
  { table: "logit_coefficients", family: "odds", value: "odds", low: "odds_low", high: "odds_high" },
  { table: "pls_paths", family: "pls", value: "b", low: "boot_low", high: "boot_high" },
  { table: "sem_paths", family: "sem", value: "beta", low: "boot_low", high: "boot_high" },
  // Answers taken as an order have the interval of the formula.
  { table: "sem_paths", family: "sem", value: "beta", low: "ci_low", high: "ci_high" },
];

export interface EffectForests {
  figures: Forest[];
  /** Saved analyses of the person's own data that have no effect size with an interval. */
  without: string[];
}

/** Every effect size of the saved results with its interval, one drawing for each kind. Nothing is calculated again. */
export function effectForests(items: OutputItem[], locale: "ar" | "en"): EffectForests {
  const ar = locale === "ar";
  const quote = (s: string) => (ar ? `«${s}»` : `"${s}"`);
  const found = new Map<Family, Forest["rows"]>();
  const without: string[] = [];
  /** Drawings where an interval has another level than 95%. */
  const mixed = new Set<Family>();

  const nameOf = (result: DataAnalysisResult, family: Family, names: string[]) => {
    const [outcome, group] = [result.outcome ?? "", result.group ?? ""];
    const by = (what: string) => (ar ? `${quote(what)} حسب ${quote(group)}` : `${quote(what)} by ${quote(group)}`);
    if (family === "shares") return by(outcome);
    if (family === "groups") {
      const two = find(result, "group_stats")?.rows.flatMap((r) => r.label.names) ?? [];
      return names.length > 0 ? by(names[0]) : two.length === 2 ? `${quote(outcome)}${ar ? "، " : ", "}${two.map(quote).join(ar ? " ناقص " : " minus ")}` : by(outcome);
    }
    if (family === "paired") return (find(result, "paired_test")?.rows[0]?.label.names ?? []).map(quote).join(ar ? " ناقص " : " minus ");
    if (family === "odds") return ar ? `${quote(names.join(" - "))} مع ${quote(outcome)}` : `${quote(names.join(" - "))} on ${quote(outcome)}`;
    const ends = find(result, "outcome_relations") && group ? [names[0], group] : names;
    return ends.map(quote).join(family === "pls" || family === "sem" ? (ar ? " إلى " : " to ") : ar ? " مع " : " with ");
  };

  for (const item of items) {
    // Numbers of other studies are not results of this one.
    if (item.kind !== "analysis" || item.result.analysis === "published" || item.result.joined) continue;
    const result = withoutEmptyIntervals(item.result);
    let any = false;
    for (const s of SOURCES) {
      const t = find(result, s.table);
      t?.rows.forEach((r, i) => {
        const [value, low, high] = [s.value, s.low, s.high].map((k) => cell(t, i, k));
        if (value === null || low === null || high === null || (s.only ? r.label.key !== s.only : r.label.names.length === 0)) return;
        any = true;
        const family = s.family === "pearson" && result.method !== "pearson" && s.table === "correlation_pairs" ? result.method : s.family;
        const none = family === "odds" ? 1 : 0;
        // An interval of another level would look like the others, so its name says it.
        const percent = intervalPercent(result);
        const name = `${nameOf(result, family, r.label.names)}${percent === 95 ? "" : ` (${percent}%)`}`;
        if (percent !== 95) mixed.add(family);
        const rows = found.get(family) ?? [];
        // The same analysis saved twice stands here once.
        if (rows.some((x) => x.name === name && x.value === value && x.low === low && x.high === high)) return;
        const [size, from, to] = [value, low, high].map((v) => formatNumber(family === "odds" ? "odds" : "r", v));
        const text = `${name}: ${size} [${from}, ${to}]`;
        found.set(family, [...rows, { name, value, low, high, text, clear: isClear(result, low - none, high - none, s.test ? cell(find(result, s.test), 0, "p") : cell(t, i, "p")) }]);
      });
    }
    if (!any) without.push(titleOf(item, locale));
  }

  const figures = (Object.keys(FAMILIES) as Family[]).flatMap((family): Forest[] => {
    const rows = found.get(family);
    if (!rows) return [];
    const about = FAMILIES[family][ar ? 1 : 0];
    return [{ type: "forest", caption: about, x: about, none: family === "odds" ? 1 : 0, ratio: family === "odds", ...(mixed.has(family) && { percent: "mixed" as const }), rows }];
  });
  return { figures, without: [...new Set(without)] };
}
