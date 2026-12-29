import { studyTemplateText } from "../i18n/studyTemplate";
import { analysisStart } from "../look";
import type { DataColumn, DatasetSummary, Design } from "../types/dataAnalysis";
import { NO_CHOICES, halvesOf, readChoices, type Choices } from "./analysisChoices";
import { kindOf, type Hypothesis } from "./chapter";
import { describingFor, type Have } from "./chapterNeeds";
import { takes } from "./register";

/**
 * A ready plan for a study of pairs: two people in different roles, such as the mother and the father of one family, answered
 * the same questions. It proposes questions and analyses from the columns and from three answers of the person. It does not
 * know what the study asks, so nothing of it runs before the person has read and approved it.
 */

/** Something that both people have a number for. */
export interface PairMeasure {
  /** Its name without the role. */
  name: string;
  /** The columns of the first and of the second person. */
  keys: [string, string];
  /** A score of an axis or a total, and not a column of the file. */
  isScore: boolean;
  /** For a total: the first keys of the scores that it is made of. */
  parts: string[];
}

/** Whether a column of the file is an amount beyond doubt. What could be a code or an answer on a scale is no measure by itself. */
const isAmount = (c: DataColumn) => c.kind === "numeric" && c.origin === null && !c.categorical && !c.labelled && !c.aboutReply;
/** Fewer different values than this are no amount. */
const LEAST_VALUES = 3;

export function pairMeasures(data: Pick<DatasetSummary, "joined" | "columns">): PairMeasure[] {
  const { joined, columns } = data;
  if (!joined) return [];
  const of = (key: string) => columns.find((c) => c.key === key);
  const varies = (keys: [string, string]) => keys.every((k) => (of(k)?.distinct ?? 0) >= LEAST_VALUES);
  const scores = halvesOf(data).map(({ name, keys }): PairMeasure => {
    const origin = of(keys[0])!.origin;
    return { name, keys, isScore: true, parts: origin?.type === "score" && origin.total ? origin.items : [] };
  });
  // The items of an axis are in its score already.
  const items = new Set(columns.flatMap((c) => (c.origin?.type === "score" ? c.origin.items : [])));
  const role = ` (${joined.roles[0]})`;
  const amounts = columns.flatMap((c): PairMeasure[] => {
    const key = /^(V\d+)a$/.exec(c.key)?.[1];
    const other = key && of(`${key}b`);
    if (!other || ![c, other].every((x) => isAmount(x) && !items.has(x.key))) return [];
    return [{ name: c.name.endsWith(role) ? c.name.slice(0, -role.length) : c.name, keys: [c.key, other.key], isScore: false, parts: [] }];
  });
  return [...scores, ...amounts].filter((m) => varies(m.keys));
}

/** What the page of the template can say. "apart": each pair has to stand in one row first. */
export type PairsState = "none" | "nameless" | "apart" | "empty" | "ready";
export function pairsState(data: DatasetSummary, design: Design | undefined): PairsState {
  if (data.joined) return design?.rows === "times" ? "none" : pairMeasures(data).length > 0 ? "ready" : "empty";
  return design?.rows !== "pairs" ? "none" : design.unit ? "apart" : "nameless";
}

/** Whom the answers are about: each person about themselves, both about one thing such as their branch, or some of each. */
export type About = "own" | "same" | "mixed";
/** Measures by the key of the first person. */
export interface PairAnswers {
  chosen: string[];
  about: About | null;
  /** The ones about one thing, where only some are. */
  same: string[];
  /** The one to explain; empty for none. */
  outcome: string;
  /** The ones that may go with it. */
  by: string[];
}

/** The answers at the start: every score that is not made of others. What they are about is never guessed. */
export function startAnswers(measures: PairMeasure[]): PairAnswers {
  const scores = measures.filter((m) => m.isScore && m.parts.length === 0);
  const chosen = (scores.length > 0 ? scores : measures.filter((m) => m.parts.length === 0)).slice(0, MOST_MEASURES);
  return { chosen: chosen.map((m) => m.keys[0]), about: null, same: [], outcome: "", by: [] };
}

/** Both people's columns of every measure stand in one table of correlations, and in one table of levels. */
export const MOST_MEASURES = Math.floor(Math.min(takes("correlation", "columns").most, takes("item_table", "columns").most) / 2);

export interface TemplateStep {
  /** The place of its question, from 1; 0 for a description. */
  hypothesis: number;
  choices: Choices;
  reason: string;
}
export interface TemplatePlan {
  hypotheses: Pick<Hypothesis, "text" | "kind">[];
  steps: TemplateStep[];
}

/** What is still open before the plan can be written. "overlap": a total beside a score that is part of it. */
export type Open = "nothing" | "overlap" | "many" | "about" | "same" | "by" | null;
export function stillOpen(measures: PairMeasure[], a: PairAnswers): Open {
  const chosen = measures.filter((m) => a.chosen.includes(m.keys[0]));
  if (chosen.length === 0) return "nothing";
  if (chosen.length > MOST_MEASURES) return "many";
  if (chosen.some((m) => m.parts.some((p) => a.chosen.includes(p)))) return "overlap";
  // One measure alone cannot be some of each.
  if (a.about === null || (a.about === "mixed" && chosen.length < 2)) return "about";
  if (a.about === "mixed" && !a.same.some((k) => a.chosen.includes(k))) return "same";
  if (a.chosen.includes(a.outcome) && explaining(chosen, a).length === 0) return "by";
  return null;
}
/** Whether so many answers may go with the result that no one table holds the comparison of the two people, so that its question is not proposed. */
export const isTooWideToCompare = (measures: PairMeasure[], a: PairAnswers) =>
  a.chosen.includes(a.outcome) && 2 * explaining(measures.filter((m) => a.chosen.includes(m.keys[0])), a).length > takes("pair_links", "columns").most!;
const explaining = (chosen: PairMeasure[], { outcome, by }: PairAnswers) => chosen.filter((m) => m.keys[0] !== outcome && by.includes(m.keys[0]));

/** The proposed questions and analyses; null while something is open. `have`: what the chapter tells already, so that it is not calculated twice. */
export function pairsPlan(data: DatasetSummary, a: PairAnswers, locale: "ar" | "en", have: Have[] = []): TemplatePlan | null {
  const measures = pairMeasures(data);
  if (!data.joined || stillOpen(measures, a) !== null) return null;
  const t = studyTemplateText[locale];
  const roles = data.joined.roles;
  const start: Choices = { ...NO_CHOICES, ...analysisStart() };
  const chosen = measures.filter((m) => a.chosen.includes(m.keys[0]));
  const isSame = (m: PairMeasure) => a.about === "same" || (a.about === "mixed" && a.same.includes(m.keys[0]));
  const sides = chosen.flatMap((m) => m.keys);

  const describing = describingFor(data, sides, have).map(({ kind, choices }): TemplateStep => ({ hypothesis: 0, choices, reason: kind === "sample" || kind === "axes" || kind === "reliability" ? t.why[kind] : "" }));
  const asked: { text: string; choices: Choices; reason: string }[] = [
    ...chosen.flatMap((m) => [
      ...(isSame(m) ? [{ text: t.ask.agree(m.name, roles), choices: { ...start, kind: "raters" as const, rating: "amounts" as const, chosen: m.keys }, reason: t.why.agree }] : []),
      { text: t.ask.differ(m.name, roles), choices: { ...start, kind: "repeated" as const, chosen: m.keys }, reason: isSame(m) ? t.why.differSame : t.why.differ },
    ]),
    { text: t.ask.related(roles, chosen.length === 1 ? chosen[0].name : null), choices: { ...start, kind: "correlation", chosen: sides }, reason: chosen.length === 1 ? t.why.relatedOne : t.why.related },
  ];
  const outcome = chosen.find((m) => m.keys[0] === a.outcome);
  if (outcome) {
    const by = explaining(chosen, a);
    for (const side of [0, 1] as const) {
      const own = by.map((m) => m.keys[side]);
      const others = by.map((m) => m.keys[1 - side]);
      asked.push({ text: t.ask.goesWith(outcome.name, by.map((m) => m.name), roles[side], roles[1 - side]), choices: { ...start, kind: "regression", outcome: outcome.keys[side], chosen: [...own, ...others] }, reason: t.why.goesWith(roles[side]) });
    }
    asked.push({ text: t.ask.stronger(outcome.name, by.map((m) => m.name), roles), choices: { ...start, kind: "pair_links", outcome: outcome.keys[0], chosen: by.map((m) => m.keys[0]) }, reason: t.why.stronger });
  }
  // What the form would not take, such as a column without numbers left, is not proposed.
  const fits = ({ choices }: { choices: Choices }) => {
    const form = readChoices(data, choices);
    return form.request !== null || form.askRole.length + form.suspects.length > 0;
  };
  const questions = asked.filter(fits);
  return {
    hypotheses: questions.map(({ text }) => ({ text, kind: kindOf(text) })),
    steps: [...describing.filter(fits), ...questions.map(({ choices, reason }, n) => ({ hypothesis: n + 1, choices, reason }))],
  };
}
