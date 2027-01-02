import type { DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { partsOf, stepChoices } from "./assistantPlan";
import { cutAround, headingOf, saysHow, sentencesOf, type PlanSection } from "./planText";
import { sameChoices, type MapAxis, type MapRow, type MapStep } from "./thesisMap";

/** Hypotheses about one outcome: each factor alone, or all of them together in one regression. The person decides, before any result. */

export interface SharedOutcome {
  /** The column of the outcome. */
  outcome: string;
  /** The hypotheses whose factors can stand together, by the ids of their rows. */
  rows: string[];
  factors: string[];
  /** Factors that stay alone, because they share items with the others: a total cannot stand beside its own parts. */
  apart: string[];
  /** The one analysis of them all. */
  choices: Choices;
}

const isRegression = (s: MapStep) => s.choices.kind === "regression" && !s.apart;
const factorsOf = (s: MapStep) => partsOf(s.choices).variables;
/** The step of a row that tests one outcome by regression. Of two such steps, neither can give way to one for all. */
const testOf = (row: MapRow, outcome: string): MapStep | null => {
  const own = row.steps.filter((s) => isRegression(s) && s.choices.outcome === outcome);
  return own.length === 1 ? own[0] : null;
};

/** The rows as they are when each hypothesis is tested alone. */
export const eachAlone = (rows: MapRow[]): MapRow[] =>
  rows.map((r) => (r.steps.some((s) => s.alone) ? { ...r, steps: r.steps.map(({ alone, ...s }) => (alone ? { state: s.state, itemId: s.itemId, error: s.error, ...alone } : s)) } : r));

/** The columns that a factor is made of. */
function itemsOf(key: string, data: DatasetSummary, axes: MapAxis[]): string[] {
  const { origin } = data.columns.find((c) => c.key === key) ?? {};
  return axes.find((a) => a.key === key)?.items ?? (origin?.type === "score" ? origin.items : [key]);
}

/** Every outcome of the map that several hypotheses explain with different factors. */
export function sharedOutcomes({ data, axes, rows }: { data: DatasetSummary; axes: MapAxis[]; rows: MapRow[] }): SharedOutcome[] {
  const plain = eachAlone(rows);
  const outcomes = [...new Set(plain.flatMap((r) => r.steps.filter(isRegression).map((s) => s.choices.outcome)))];
  return outcomes.flatMap((outcome) => {
    const tests = plain.flatMap((row) => {
      const step = testOf(row, outcome);
      return step ? [{ row: row.id, factors: factorsOf(step) }] : [];
    });
    const all = [...new Set(tests.flatMap((t) => t.factors))];
    // The parts come first, so that a total of the same items is what stays alone.
    const taken = new Set<string>();
    const free = new Set<string>();
    for (const { key, items } of all.map((key) => ({ key, items: itemsOf(key, data, axes) })).sort((a, b) => a.items.length - b.items.length)) {
      if (items.some((k) => taken.has(k))) continue;
      items.forEach((k) => taken.add(k));
      free.add(key);
    }
    const together = tests.filter((t) => t.factors.every((k) => free.has(k)));
    const factors = all.filter((k) => together.some((t) => t.factors.includes(k)));
    // Where every hypothesis has all the factors already, there is nothing to choose.
    if (together.length < 2 || together.every((t) => t.factors.length === factors.length)) return [];
    const choices = stepChoices(data, { analysis: "regression", outcome, group: null, variables: factors });
    return choices ? [{ outcome, rows: together.map((t) => t.row), factors, apart: all.filter((k) => !factors.includes(k)), choices }] : [];
  });
}

/** The rows with one analysis for the hypotheses of each outcome that the person wants so. What each had alone is kept, for the way back. */
export function withShared(map: { data: DatasetSummary; axes: MapAxis[]; rows: MapRow[] }, together: Record<string, boolean>): MapRow[] {
  const plain = eachAlone(map.rows);
  const shared = Object.values(together).includes(true) ? sharedOutcomes({ ...map, rows: plain }).filter((s) => together[s.outcome]) : [];
  if (shared.length === 0) return plain;
  return plain.map((row) => {
    const own = shared.filter((s) => s.rows.includes(row.id)).map((s) => ({ step: testOf(row, s.outcome), choices: s.choices }));
    const steps = row.steps.map((s) => {
      const one = own.find((o) => o.step === s);
      return one ? { ...s, choices: one.choices, reason: "", why: "held" as const, alone: { choices: s.choices, reason: s.reason, ...(s.why && { why: s.why }) } } : s;
    });
    return own.length > 0 ? { ...row, steps } : row;
  });
}

/** For each of these rows, the factors of one analysis that it alone asks about. What all of them hold constant belongs to none of them. */
export function ownFactors(rows: MapRow[], step: MapStep): string[][] {
  const asked = rows.map((r) => {
    const mine = r.steps.find((s) => sameChoices(s.choices, step.choices));
    return mine?.alone ? factorsOf({ ...mine, ...mine.alone }) : [];
  });
  const apart = asked.map((keys) => keys.filter((k) => !asked.every((others) => others.includes(k))));
  // A factor that one of them has alone is its own question, so it is none that the others only hold constant.
  return asked.some((keys, i) => keys.length > 0 && apart[i].length === 0) ? asked : apart;
}

const TOGETHER = new RegExp(
  [
    String.raw`(?:ال)?انحدار (?:ال)?(?:خطي )?(?:ال)?متعدد`,
    String.raw`(?:ب|مع )تثبيت (?:باقي|بقي[ةه]|سائر)`,
    String.raw`\b(?:multiple|multivariable) (?:linear )?regressions?\b`,
    String.raw`\b(?:others?|other \w+|predictors|factors|dimensions) (?:are |were |being )?held constant\b`,
    String.raw`\b(?:controlling|adjusting|adjusted) for the other\b`,
    String.raw`\b(?:entered|included|tested) (?:together|simultaneously|jointly)\b`,
  ].join("|"),
  "i",
);

/** Where the plan itself says that the factors are tested together: its own words, and the heading above them. */
export function saysTogether(sections: PlanSection[]): { text: string; section: string } | null {
  for (const s of sections) {
    for (const [i, line] of s.lines.entries()) {
      if (!saysHow(s, i)) continue;
      const said = sentencesOf(line).find((x) => TOGETHER.test(x));
      if (!said) continue;
      return { text: cutAround(said, said.search(TOGETHER), 200), section: headingOf(s, i) };
    }
  }
  return null;
}
