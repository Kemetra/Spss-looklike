/** Mirrors `planning.rs`, and what the app keeps for studies that have no answers yet. */

export interface ScaleItem {
  text: string;
  reversed: boolean;
}

/** A questionnaire scale, kept for any study. Holds no one's answers. */
export interface Scale {
  id: string;
  name: string;
  /** Where it comes from, as the thesis would cite it. */
  source: string;
  /** Lowest and highest answer it offers. */
  min: number;
  max: number;
  /** The words for its numbers; empty when people answer with numbers. */
  answers: { text: string; value: number }[];
  /** Share of the items of an axis that a person must answer to get a score. */
  minAnswered: number;
  axes: { name: string; items: ScaleItem[] }[];
  /** The name of the total score, when the scale has one. */
  total: string | null;
}

export type SampleQuestion = "describe" | "two_groups" | "paired" | "groups_twice" | "many_groups" | "relationship" | "regression" | "categories";

export interface SamplePlan {
  question: SampleQuestion;
  alpha: number;
  power: number;
  effect?: number;
  share?: number;
  /** The correlation of the two scores of one person. */
  alike?: number;
  /** The last scores with the first ones as a covariate, instead of the changes. */
  covariate?: boolean;
  groups?: number;
  predictors?: number;
  single?: boolean;
  rows?: number;
  cols?: number;
  population?: number;
  margin?: number;
  usable?: number;
  available?: number;
}

export type PlannedTest =
  | { type: "pair"; first: number; second: number; size: number }
  | { type: "groups"; axis: number; group: number; size: number }
  | { type: "factors"; outcome: number; factors: number[]; sizes: number[] };

/** One way to collect the answers. Shares are parts of 1. */
export interface PlannedDesign {
  /** Everybody who is asked, in all places together. */
  people: number;
  places: number | null;
  alike: number;
  leave: number;
  missing: number;
  alpha: number | null;
  whole: number[];
}

export interface RehearsalPlan {
  people: number;
  seed: number;
  axes: { items: number; points: number; alpha: number }[];
  groups: number[][];
  tests: PlannedTest[];
  designs?: PlannedDesign[];
}

export interface PlanResult {
  rows: { table: string; row: string; values: Record<string, number | null> }[];
  rVersion: string;
  appVersion: string;
}
