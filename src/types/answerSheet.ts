/** Mirrors `answer_sheet.rs`: the empty sheet for the answers of a study, and what a filled one says beside it. */

export interface Meaning {
  name: string;
  holds: "person" | "pair" | "place" | "role" | "group" | "item";
  /** Empty: anything can stand there. `value`: the number that may stand for the answer. */
  answers: { value?: number; text: string }[];
  scale?: string;
  axis?: string;
  reversed?: boolean;
}

/** What every column of the sheet means, for this app and for any other program. No answers are in it. */
export interface Dictionary {
  format: "thesis-studio-dictionary";
  v: 1;
  /** For someone who opens the file elsewhere. */
  about: Record<"ar" | "en", string>;
  noAnswer: number | null;
  scales: { name: string; source: string; min: number; max: number; minAnswered: number; total: string | null }[];
  columns: Meaning[];
}

export interface AnswerSheet {
  dictionary: Dictionary;
  titles: [string, string];
  rtl: boolean;
  rows: string[][];
  meanings: string[][];
}

interface Found {
  text: string;
  rows: number[];
  count: number;
}

export interface SheetCheck {
  fileName: string;
  sheet: string | null;
  sheets: string[];
  /** With an answer to at least one question. The others only have their codes. */
  rows: number;
  waiting: number;
  /** The file has no column of the study at all. */
  isOther: boolean;
  missing: string[];
  extra: string[];
  doubled: string[];
  columns: { name: string; empty: number; noAnswer: number; unknown: Found[]; unknownTotal: number; spelled: [string, string][]; mixed: boolean }[];
  peopleTwice: Found[];
  peopleTwiceTotal: number;
  peopleUnnamed: number[];
  pairs: number | null;
  /** `pairs` lists the first ones only. */
  pairProblems: { problem: "half" | "twice" | "no_role" | "two_places"; total: number; pairs: Found[] }[];
  pairsUnnamed: number[];
  placesUnnamed: number[];
  noResult: string[];
  noResultTotal: number;
  /** Rows where merged cells begin. */
  merged: number[];
  alike: { column: string; names: string[] }[];
}
