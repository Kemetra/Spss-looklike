import type { Change, Reading } from "./dataAnalysis";

/** Mirrors `measurements.rs`: one file of several measurements of the same people. */
export interface Time {
  path: string;
  sheet: string | null;
  encoding: string | null;
  reading: Reading | null;
  /** What the person calls it, such as "before". */
  name: string;
  /** The column that says who the person is; null while nobody said. */
  by: string | null;
}

export interface Combining {
  times: Time[];
  /** People who are not in every measurement stay, with empty cells. */
  keepApart: boolean;
  repeated: "out" | "first" | "last";
  /** What the person decided about columns that the measurements share: once, or for each of them. */
  once: Record<string, boolean>;
  /** Two spellings of one person. */
  same: { time: number; text: string; knownAs: string }[];
}

/** `rows`: where the person stands in each file; null where they are missing. */
export interface Apart {
  text: string;
  rows: (number | null)[];
}

export interface SharedColumn {
  name: string;
  /** The question behind a short name of SPSS. */
  asked?: string | null;
  once: boolean;
  compared: number;
  differing: number;
  examples: { person: string; values: string[] }[];
  /** Something that does not change in a person, such as the gender. */
  fact: boolean;
}

/** A column of the new file. `from`: its name in each file that has it; `time`: null for one that all share. */
export interface Place {
  name: string;
  from: (string | null)[];
  time: number | null;
}

export interface TimeFacts {
  fileName: string;
  sheet: string | null;
  sheets: string[];
  sha256: string;
  contents: string;
  rows: number;
  columns: string[];
  by: string | null;
  /** The column only counts the rows. */
  countsRows: boolean;
  nameless: number[];
  namelessTotal: number;
  /** People of the other measurements who are not in this one. */
  missing: number;
  /** What is read in another way than it stands in the file. */
  changes?: Change[];
}

export interface Combined {
  times: TimeFacts[];
  /** Columns that could say who each person is, one for each measurement; the likeliest first. */
  keys: string[][];
  matched: number;
  apart: Apart[];
  apartTotal: number;
  repeated: { time: number; text: string; rows: number[] }[];
  repeatedTotal: number;
  near: { first: Apart; second: Apart }[];
  shared: SharedColumn[];
  people: number;
  columns: Place[];
  extension: "xlsx" | "sav";
}

/** How a file of the thesis came from several measurements, so that it can be made again. Two spellings of a person are not kept, because a thesis names nobody. */
export interface CombinedFrom extends Omit<Combining, "same"> {
  /** The files as they were then. */
  read: { sha256: string; contents: string }[];
  /** The new file as the app wrote it. */
  sha256: string;
}
