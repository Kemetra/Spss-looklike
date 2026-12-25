/** Output files of SPSS. Mirrors `spv_file.rs`. */
export interface SpssOutput {
  fileName: string;
  /** Such as "20.0"; empty when the file does not say. */
  version: string;
  parts: SpssPart[];
}
export type SpssPart =
  | { type: "heading"; text: string }
  /** `log`: commands that ran, not a text of the person. */
  | { type: "text"; text: string; log: boolean }
  | ({ type: "table" } & SpssTable)
  | { type: "missing"; what: "chart" | "old_table" | "model" | "damaged"; title: string };
export interface SpssTable {
  title: string;
  command: string;
  subType: string;
  kind: "table" | "note" | "warning";
  hidden: boolean;
  /** So many columns at the start name the row. */
  labelColumns: number;
  headers: string[];
  rows: string[][];
  /** The full number behind each cell after the names. */
  numbers: (number | null)[][];
  footnotes: string[];
}

/** The invented people of `trial.json` in the person's own SPSS. Mirrors `spss_trial.rs`. */
export interface TrialFile {
  fileName: string;
  spssVersion: string;
  answered: string[];
  unanswered: string[];
}
export type TrialVerdict = "agrees" | "differs" | "unclear";
export interface TrialValue {
  ours: number | null;
  /** For an unclear one, the nearest number in the tables of the question. */
  spss: number | null;
  verdict: TrialVerdict;
}
export interface TrialResult {
  values: TrialValue[];
  rVersion: string;
  appVersion: string;
}
