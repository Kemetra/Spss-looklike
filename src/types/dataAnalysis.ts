/** Mirrors `dataset.rs`, `data_analysis.rs` and `SimpleDoc` in the Rust core. */
export type AnalysisKind =
  | "descriptives"
  | "compare_groups"
  | "correlation"
  | "regression"
  | "reliability";
export type CorrelationMethod = "pearson" | "spearman";

export interface DataColumn {
  key: string;
  name: string;
  description: string | null;
  kind: "numeric" | "text";
  valid: number;
  missing: number;
  distinct: number;
  strayText: string[];
  categorical: boolean;
  labelled: boolean;
  suspectCodes: number[];
}

export interface DatasetSummary {
  token: string;
  fileName: string;
  sheet: string | null;
  sheets: string[];
  /** How the letters of a CSV file were read; null for other files. */
  encoding: string | null;
  sha256: string;
  rows: number;
  columns: DataColumn[];
  preview: string[][];
}

export interface DataAnalysisRequest {
  token: string;
  analysis: AnalysisKind;
  outcome: string | null;
  group: string | null;
  variables: string[];
  method: CorrelationMethod;
  completeRows: boolean;
  categories: string[];
  missingCodes: { column: string; value: number }[];
}

export interface ResultLabel {
  key: string;
  names: string[];
}

export interface ResultTable {
  id: string;
  subject: ResultLabel | null;
  columns: ResultLabel[];
  rows: { label: ResultLabel; cells: (number | null)[] }[];
}

export interface DataAnalysisResult {
  analysis: AnalysisKind;
  method: CorrelationMethod;
  outcome: string | null;
  group: string | null;
  tables: ResultTable[];
  notes: { code: string; detail: ResultLabel }[];
  completeRows: boolean;
  missingCodes: { column: string; value: number }[];
  rowsUsed: number;
  rowsTotal: number;
  fileName: string;
  sheet: string | null;
  fileSha256: string;
  rVersion: string;
  appVersion: string;
  ranAt: string;
}

/** A finished result in words and formatted numbers. The screen and Word both show exactly this. */
export interface AnalysisReport {
  locale: "ar" | "en";
  title: string;
  paragraphs: string[];
  /** `numbers` has the full number behind each cell after the row's name, for Excel. */
  tables: { title: string; headers: string[]; rows: string[][]; numbers?: (number | null)[][] }[];
  footnotes: string[];
}

/** One example from `checks.json`, repeated on this computer. */
export interface NumberCheckResult {
  values: { got: number | null; ok: boolean }[];
  rVersion: string;
  appVersion: string;
}
