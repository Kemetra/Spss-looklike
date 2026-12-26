/** What the core counts for one look at a column, or at two side by side, as the data are prepared today. */
export interface ColumnsLook {
  token: string;
  people: number;
  leftOut: number;
  columns: OneColumn[];
  pair: ColumnPair | null;
}

export interface LookNumbers {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
  sd: number | null;
}

export interface OneColumn {
  key: string;
  answered: number;
  missing: number;
  /** null for words. */
  numbers: LookNumbers | null;
  /** In their order. In a column of words only those that several people gave. */
  answers: { text: string; count: number }[];
  /** Answers in words that one person gave each: counted, and not told. */
  others: { answers: number; people: number } | null;
  /** `whole`: only whole numbers, so that a bar from 20 in steps of 5 holds 20 to 24. */
  steps: { start: number; step: number; whole: boolean; bars: number[] } | null;
}

/** `numbers` is null for a small group. */
export interface LookGroup {
  text: string | null;
  people: number;
  numbers: LookNumbers | null;
}

/** Groups that are too small to be drawn, and the people in them. */
export interface SmallGroups {
  groups: number;
  people: number;
}

export type ColumnPair =
  /** `along`: the second column in each step of the first one. */
  | { type: "cloud"; people: number; cells: { x: number; y: number; n: number }[]; gathered: boolean; along: LookGroup[] }
  /** `by`: the place of the column with the groups. */
  | { type: "boxes"; people: number; by: number; groups: LookGroup[]; small: SmallGroups }
  /** `others`: the last count of each row stands for the other answers in words. */
  | { type: "answers"; people: number; keys: string[]; others: boolean; rows: { text: string; people: number; counts: number[] }[]; small: SmallGroups }
  /** A column whose answers are too many or all different. */
  | { type: "none"; column: string };
