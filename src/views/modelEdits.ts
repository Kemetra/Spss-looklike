import type { Structure } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";

type Paths = Structure["paths"];

const at = (paths: Paths, from: number, to: number) => paths.findIndex(([a, b]) => a === from && b === to);

/** The axes that lead from one to another, both ends with them; null when no arrows do. The shortest way is the one that people see. */
export function wayBetween(paths: Paths, from: number, to: number): number[] | null {
  const ways = new Map([[from, [from]]]);
  for (const [axis, way] of ways) for (const [a, b] of paths) if (a === axis && !ways.has(b)) ways.set(b, [...way, b]);
  return from === to ? null : (ways.get(to) ?? null);
}

/** Why an arrow cannot be drawn. `way`: the axes that would close the circle with it. */
export type NoArrow = { why: "itself" | "there" | "back" } | { why: "circle"; way: number[] };

export function whyNoArrow(paths: Paths, from: number, to: number): NoArrow | null {
  if (from === to) return { why: "itself" };
  if (at(paths, from, to) >= 0) return { why: "there" };
  if (at(paths, to, from) >= 0) return { why: "back" };
  const way = wayBetween(paths, to, from);
  return way && { why: "circle", way };
}

export const withoutArrow = (paths: Paths, from: number, to: number): Paths => paths.filter(([a, b]) => a !== from || b !== to);

/** Why an arrow cannot point the other way: its two axes are joined by another way already. */
export const whyNoTurn = (paths: Paths, from: number, to: number): NoArrow | null => whyNoArrow(withoutArrow(paths, from, to), to, from);
/** The same arrow the other way round, in its place in the list. */
export const turned = (paths: Paths, from: number, to: number): Paths => paths.map((p) => (p[0] === from && p[1] === to ? [to, from] : p));

/** What the lists and the drawing change together. */
export type ModelState = Pick<Choices, "constructs" | "paths" | "moderations" | "errors" | "rests" | "released">;
export const modelOf = ({ constructs, paths, moderations, errors, rests, released }: ModelState): ModelState => ({ constructs, paths, moderations, errors, rests, released });
const sameModel = (a: ModelState, b: ModelState) => JSON.stringify(modelOf(a)) === JSON.stringify(modelOf(b));

/** The states of a model before its last changes, and the one that belongs to them. */
export interface ModelHistory {
  now: ModelState;
  past: ModelState[];
}
const MOST_STEPS = 50;

/** Another model came from elsewhere, such as an opened thesis: its history begins there. */
export const historyFor = (history: ModelHistory, now: ModelState): ModelHistory => (sameModel(history.now, now) ? history : { now: modelOf(now), past: [] });
export const changed = ({ now, past }: ModelHistory, patch: Partial<ModelState>): ModelHistory => {
  const next = modelOf({ ...now, ...patch });
  return sameModel(now, next) ? { now, past } : { now: next, past: [...past, now].slice(-MOST_STEPS) };
};
export const undone = ({ now, past }: ModelHistory): ModelHistory => (past.length > 0 ? { now: past[past.length - 1], past: past.slice(0, -1) } : { now, past });
