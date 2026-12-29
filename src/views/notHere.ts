import { dataAnalysisText } from "../i18n/dataAnalysis";
import { notHereText, whyAbsent } from "../i18n/notHere";
import { methodName } from "../i18n/plannedMethods";
import type { AnalysisKind } from "../types/dataAnalysis";
import type { Choices, KINDS } from "./analysisChoices";
import { BY_HAND } from "./assistantPlan";
import { askedFor, isAbsent, searchedFor, wants, type AbsentId, type MethodId } from "./plannedMethods";

/** What somebody asks for by its name, where the app has no such analysis, or has one that no plan can hold. Nothing is sent for this. */

type Kind = (typeof KINDS)[number];
/** What opens the form of an analysis. The person picks the columns. */
export interface Opened {
  kind: Kind;
  set?: Partial<Omit<Choices, "kind">>;
}

/**
 * The analysis that answers the same question as a method that the app lacks. A method without one here has none: what is only
 * close to it would answer another question under its name.
 */
export const SAME_QUESTION: Partial<Record<AbsentId, Opened>> = {
  cochran: { kind: "repeated", set: { ranks: true } },
  loose_pairs: { kind: "compare_groups" },
  dunnett: { kind: "compare_groups", set: { ranks: false } },
  before_after: { kind: "mixed_design" },
  matching: { kind: "factorial", set: { second: "" } },
  item_response: { kind: "test_items" },
  probit: { kind: "logistic" },
};

/** Methods that the app has, in an analysis with parts that a step of a plan cannot name. */
export const OPENED_FOR: Partial<Record<MethodId, Kind>> = {
  pls: "pls",
  sem: "sem",
  cfa: "sem",
  t_one: "known_number",
  pair_model: "pair_links",
  bias: "method_bias",
  missing: "who_missing",
};

/** Methods that are a choice in the form of an analysis. A step of a plan always takes the usual one. */
export const CHOSEN_IN: Partial<Record<MethodId, Opened>> = {
  spearman: { kind: "correlation", set: { method: "spearman" } },
  mann_whitney: { kind: "compare_groups", set: { ranks: true } },
  kruskal: { kind: "compare_groups", set: { ranks: true } },
  wilcoxon: { kind: "repeated", set: { ranks: true } },
  friedman: { kind: "repeated", set: { ranks: true } },
  ancova: { kind: "factorial", set: { second: "" } },
  omega: { kind: "steadiness", set: { task: "once" } },
  halves: { kind: "steadiness", set: { task: "once" } },
};

/** The same for two that no plan is read for. */
const FORMS: { id: "mancova" | "kendall"; words: RegExp; open: Opened; stays?: true }[] = [
  { id: "mancova", words: /\bmancovas?\b|(?:ال)?مانكوفا|\bmultivariate analys[ei]s of covariance\b|التباين (?:ال)?(?:مصاحب (?:ال)?متعدد|متعدد (?:ال)?مصاحب)/, open: { kind: "manova" }, stays: true },
  // His W is about the agreement of raters.
  { id: "kendall", words: /\bkendall\b(?!(?: s)? (?:w|coefficient of concordance)\b)|كندال(?! (?:w|للاتفاق|للتوافق)(?!\p{L}))/u, open: { kind: "correlation", set: { method: "kendall" } } },
];

export interface NotHere {
  id: string;
  /** The name of the method, or of the analysis. */
  name: string;
  /** Why it is not here, or why it is not in the plan. */
  why: string;
  /** What the person can open: the analysis itself, or the one that answers the same question. */
  open: Opened | null;
  /** The person must still choose what makes it this method, so a step of the same analysis does not take its place. */
  stays?: true;
}

export function absentIn(id: AbsentId, locale: "ar" | "en"): NotHere {
  return { id, name: methodName(id, locale), why: whyAbsent(id, locale), open: SAME_QUESTION[id] ?? null };
}

/** Only the methods that the app lacks, for words that ask for no plan: a comment of a supervisor, or (`isSearch`) a search. */
export const absentFrom = (text: string, locale: "ar" | "en", isSearch = false): NotHere[] => (isSearch ? searchedFor : askedFor)(text).filter(isAbsent).map((id) => absentIn(id, locale));

/** Whether a filled form is what would be opened, with the choices that make it that method. */
export const isOpened = ({ kind, set = {} }: Opened, choices: Choices) => choices.kind === kind && Object.entries(set).every(([name, value]) => choices[name as keyof Choices] === value);

/** The same in one paragraph, where nothing can be opened. */
export function sayAbsent(id: AbsentId, locale: "ar" | "en"): string {
  const { why, open } = absentIn(id, locale);
  return open ? `${why} ${notHereText[locale].at(dataAnalysisText[locale].kinds[open.kind][0])}` : why;
}

/** For the words of a request. `byHand`: analyses that the assistant itself says are needed. */
export function notHereIn(text: string, locale: "ar" | "en", byHand: readonly string[] = []): NotHere[] {
  const asked = askedFor(text);
  const opened = new Set<AnalysisKind>([...asked.flatMap((id) => OPENED_FOR[id] ?? []), ...byHand.filter((k): k is Kind => BY_HAND.some((b) => b === k))]);
  return [
    ...asked.filter(isAbsent).map((id) => absentIn(id, locale)),
    ...asked.flatMap((id) => (CHOSEN_IN[id] ? [{ id, name: methodName(id, locale), why: notHereText[locale].inForm, open: CHOSEN_IN[id] }] : [])),
    ...FORMS.filter((f) => wants(text, f.words)).map(({ words: _, ...form }) => ({ ...form, name: notHereText[locale][form.id], why: notHereText[locale].inForm })),
    ...BY_HAND.filter((k) => opened.has(k)).map((kind) => ({ id: kind, name: dataAnalysisText[locale].kinds[kind][0], why: notHereText[locale].byHand, open: { kind } })),
  ];
}
