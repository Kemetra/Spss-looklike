import type { StepId } from "../i18n/nextSteps";
import type { AnalysisKind, DataAnalysisResult } from "../types/dataAnalysis";
import type { Kind } from "./catalogue";
import { fairSteps } from "./fairReport";
import { findingsOf } from "./findings";
import { isDoubted } from "./modelChecks";
import { hasImpossibleSolution } from "./semReport";
import { asksForLimit } from "./sixReport";
import { NEEDS, isWithheld } from "./studyDesign";
import { missingGaps } from "./whoMissingReport";

export type StepTab = "ask" | "checkup" | "shake" | "axes" | "without";
export type StepPage = "chapter" | "prior" | "papers";
export type StepGoal = { tab: StepTab } | { kind: Kind } | { page: StepPage };
export interface NextStep {
  id: StepId;
  /** Where its button leads. A step about reading has none. */
  go?: StepGoal;
}

export const MOST_STEPS = 3;

const GOALS: Partial<Record<StepId, StepGoal>> = {
  chapter: { page: "chapter" },
  prior: { page: "prior" },
  method: { page: "papers" },
  sample: { page: "papers" },
  shake: { tab: "shake" },
  checkup: { tab: "checkup" },
  ask: { tab: "ask" },
  axes: { tab: "axes" },
  without: { tab: "without" },
  reliability: { kind: "reliability" },
  together: { kind: "regression" },
  fairYes: { kind: "compare_groups" },
  whatIf: { kind: "missing_answers" },
  realShares: { kind: "weighted" },
};

interface Rule {
  /** In the order of the work. */
  steps: StepId[];
  /** It tests a hypothesis, so "not clear" and "how large" can be said about it. */
  tests?: true;
  /** It is about the tool of the study, not about a hypothesis. */
  tool?: true;
  /** It is about the people behind the numbers, not about a hypothesis. */
  sample?: true;
}

/** The usual way on from each analysis. A new kind does not compile until it has a rule here.
    A step that needs a clear result, or a table, is left out below where that is missing. */
export const RULES: Record<Kind, Rule> = {
  descriptives: { steps: ["reliability"] },
  item_table: { steps: ["ranks"] },
  reliability: { steps: ["items"], tool: true },
  steadiness: { steps: ["halves"], tool: true },
  find_factors: { steps: ["axes", "reliability"], tool: true },
  method_bias: { steps: ["reliability"], tool: true },
  fairness: { steps: ["fairYes", "fairNo"], tool: true },
  test_items: { steps: ["weak"], tool: true },
  answer_signs: { steps: ["without"], tool: true },
  raters: { steps: ["disputed"], tool: true },
  readers: { steps: ["disputed"], tool: true },
  compare_groups: { steps: ["pairs", "size", "shake"], tests: true },
  repeated: { steps: ["pairTimes", "size", "shake"], tests: true },
  mixed_design: { steps: ["changes", "size"], tests: true },
  known_number: { steps: ["known", "size"], tests: true },
  factorial: { steps: ["crossing", "size"], tests: true },
  outcomes: { steps: ["corrected", "size"], tests: true },
  manova: { steps: ["corrected", "size"], tests: true },
  association: { steps: ["cells", "size"], tests: true },
  correlation: { steps: ["notCause", "together", "size"], tests: true },
  pair_links: { steps: ["corrected", "notCause"], tests: true },
  partial: { steps: ["held", "notCause"], tests: true },
  regression: { steps: ["checkup", "ask", "shake"], tests: true },
  blocks: { steps: ["added", "size"], tests: true },
  mediation: { steps: ["route", "notCause", "shake"], tests: true },
  moderation: { steps: ["levels", "size"], tests: true },
  agreement: { steps: ["surface"], tests: true },
  turning: { steps: ["range"], tests: true },
  logistic: { steps: ["ratios"], tests: true },
  many_answers: { steps: ["ratios"], tests: true },
  counts: { steps: ["ratios"], tests: true },
  waiting: { steps: ["curve", "ratios"], tests: true },
  nested: { steps: ["places", "size"], tests: true },
  missing_answers: { steps: ["leftOut", "size"], tests: true },
  growth: { steps: ["who"] },
  trend_change: { steps: ["events"] },
  importance: { steps: ["order"] },
  must_have: { steps: ["needed"] },
  recipes: { steps: ["recipes"] },
  theories: { steps: ["support"] },
  cause_map: { steps: ["drawn"] },
  pls: { steps: ["measures"] },
  sem: { steps: ["fit", "measures"] },
  clusters: { steps: ["names"] },
  profiles: { steps: ["names"] },
  many_choices: { steps: ["ticks"] },
  weighted: { steps: ["weights"] },
  who_missing: { steps: ["unlike", "whatIf", "realShares"], sample: true },
  answer_map: { steps: ["map"] },
  preferences: { steps: ["gaps"] },
  choices: { steps: ["gaps"] },
};

const PAIR_TABLES = ["games_howell", "dunn", "repeated_pairs", "signed_rank_pairs"];

export interface Around {
  /** The result is in the results chapter already. */
  inChapter: boolean;
  /** The analyses that the person has a result of. */
  done: ReadonlySet<AnalysisKind>;
  /** The tabs beside the result; null on a page that shows the result alone. */
  tabs: ReadonlySet<string> | null;
}

/** At most three steps. They read, check and write; none of them looks for a better p. */
export function nextSteps(result: DataAnalysisResult, { inChapter, done, tabs }: Around): NextStep[] {
  const rule: Rule = (RULES as Partial<Record<AnalysisKind, Rule>>)[result.analysis] ?? { steps: [] };
  const main = rule.tests ? findingsOf(result, "en").filter((f) => f.main) : [];
  // Nothing about a result that is no evidence is worth reading further. Another analysis answers the question.
  if (isWithheld(result) || (main.length > 0 && main.every((f) => f.withheld && f.withheld !== "unsettled"))) {
    const inside = NEEDS[result.analysis].nested && result.preparation.design?.rows === "places";
    return [{ id: "rows", ...(inside && tabs && !done.has("nested") && { go: { kind: "nested" } }) }];
  }
  // Its fit and its measures come from the same solution, and no decision can rest on it.
  if (hasImpossibleSolution(result)) return [{ id: "doubt" }];
  // The result names itself why it leaves its question open, and what would settle it.
  if (main.length > 0 && main.every((f) => f.withheld)) return [{ id: "unsettled" }];
  const clear = main.some((f) => f.clear);
  const unclear = main.length > 0 && !clear;
  const fair = result.analysis === "fairness" && fairSteps(result).averages;

  const fits = (id: StepId): boolean => {
    const go = GOALS[id];
    if (go && "tab" in go && !tabs?.has(go.tab)) return false;
    if (go && "kind" in go && (!tabs || done.has(go.kind))) return false;
    switch (id) {
      case "pairs":
      case "pairTimes":
        return clear && result.tables.some((t) => PAIR_TABLES.includes(t.id));
      case "size":
      case "cells":
      case "ask":
        return clear;
      case "levels":
        return clear && result.tables.some((t) => t.id === "conditional");
      case "together":
        return result.tables.some((t) => t.id === "correlation_matrix");
      case "ratios":
        // The curves alone have no ratios.
        return result.analysis !== "waiting" || result.tables.some((t) => t.id === "cox_coefficients");
      case "disputed":
        return result.tables.some((t) => ["disputed_rows", "content_items"].includes(t.id)) || result.analysis === "readers";
      case "measures":
        return result.tables.some((t) => ["pls_quality", "pls_invariance", "sem_quality"].includes(t.id));
      case "crossing":
        // With only one column of groups there is nothing to cross.
        return Boolean(result.second);
      case "whatIf":
        return result.more?.task === "left";
      case "realShares":
        // Nobody can stand for a group that has nobody here, and the correction needs every group of its columns.
        return missingGaps(result).some((g) => g.table === "asked_tests" && g.clear) && !result.tables.some((t) => t.id === "asked_groups" && t.rows.some((r) => r.label.key.endsWith("|nobody")));
      case "fairYes":
        return fair;
      case "fairNo":
        return !fair;
      default:
        return true;
    }
  };
  const last: StepId = rule.tool ? "method" : rule.sample ? "sample" : inChapter ? "prior" : "chapter";
  const limit = asksForLimit(result) ? (["limit"] as const) : [];
  // Where nothing is clear, it is the one thing that can still tell. Elsewhere the clear part comes first.
  // What the model does not hold for changes how everything after it is read.
  const doubt = isDoubted(result) ? (["doubt"] as const) : [];
  const own = [...doubt, ...(unclear ? (["unclear", ...limit] as const) : []), ...rule.steps.filter(fits), ...(unclear ? [] : limit)].slice(0, MOST_STEPS - 1);
  return [...own, last].map((id) => ({ id, ...(GOALS[id] && { go: GOALS[id] }) }));
}
