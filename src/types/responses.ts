/** Mirrors `responses.rs`, and what the app keeps about a questionnaire that is open. */

import type { CoverageForm } from "./coverage";

export type Person = { type: "auto" } | { type: "nobody" } | { type: "column"; name: string } | { type: "answers" };

export interface Addition {
  path: string;
  start: boolean;
  file: string;
  sheet: string | null;
  person: Person;
  keep: "first" | "last";
  edited: "old" | "new";
}

export interface Added {
  look: { base: string | null; file: string };
  fileName: string;
  sheet: string | null;
  sheets: string[];
  fileRows: number;
  before: number;
  after: number;
  known: number;
  repeated: number;
  edited: number;
  editedCells: { row: number; column: string; before: string; after: string }[];
  gone: number;
  goneRows: number[];
  samePerson: number;
  twins: number;
  timeColumn: string | null;
  clockMinutes: number;
  personColumn: string | null;
  personColumns: string[];
  columnsAdded: string[];
  columnsMissing: string[];
  columnsRenamed: { from: string; to: string }[];
}

export interface Counted {
  text: string;
  count: number;
}

export interface Progress {
  fileName: string;
  sha256: string;
  rows: number;
  halfEmpty: number;
  days: Counted[];
  groupColumns: string[];
  groups: Counted[];
}

/** One questionnaire. Its answers are only in the file at `path`. */
export interface Following {
  id: string;
  name: string;
  path: string;
  /** The file as the app last wrote it. */
  sha256: string;
  /** As the person wrote it. */
  target: string;
  person: Person;
  keep: Addition["keep"];
  group: string;
  groupTarget: string;
  /** Who belongs together and how many were asked. Not there until the person says something about it. */
  coverage?: CoverageForm;
  log: { at: string; fileName: string; before: number; after: number }[];
}
