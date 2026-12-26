/** Mirrors `r_jobs.rs` in the Rust core. */
export type LibraryAction = "install" | "update";

export type ScriptBlock =
  | { type: "text"; text: string; leftOut: number }
  | { type: "table"; headers: string[]; rows: string[][]; totalRows: number; totalColumns: number }
  | { type: "plot"; file: string; image: string }
  | { type: "error"; line: number | null; missingLibrary: string | null; text: string };

export interface ScriptResult {
  status: "finished" | "error" | "stopped" | "too_much_output" | "crashed";
  blocks: ScriptBlock[];
  shortened: boolean;
  files: string[];
  scriptSha256: string;
  fileName: string | null;
  sheet: string | null;
  fileSha256: string | null;
  rVersion: string;
  libraries: string[];
  ranAt: string;
}

export interface LibraryResult {
  installed: { name: string; version: string }[];
  failed: string[];
  unknown: string[];
  stopped: boolean;
  log: string;
}

export type JobOutcome =
  | { type: "script"; value: ScriptResult }
  | { type: "libraries"; value: LibraryResult }
  | { type: "failed"; value: string };

export interface RJob {
  id: string;
  kind: "script" | "libraries";
  seconds: number;
  output: string;
  /** null while it runs. */
  outcome: JobOutcome | null;
}

export interface RLibrary {
  name: string;
  version: string;
  /** In the app's own folder for libraries, where the person put it. */
  own: boolean;
  /** Part of the R that came with the app. */
  withApp: boolean;
}
