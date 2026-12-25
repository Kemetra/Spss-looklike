/** Mirrors `dataset.rs`, `data_analysis.rs` and `SimpleDoc` in the Rust core. */
export type AnalysisKind =
  | "descriptives"
  | "compare_groups"
  | "correlation"
  | "regression"
  | "reliability"
  | "item_table";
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
  /** Every different answer with its count; empty when there are many. */
  answers: { value: number; text: string; count: number }[];
  /** How the app made this column; null for the columns of the file. */
  origin: ColumnOrigin | null;
}

export interface CodedAnswer {
  text: string;
  /** null: this answer counts as no answer. */
  value: number | null;
}

export type ColumnOrigin =
  | { type: "coded"; from: string; answers: CodedAnswer[] }
  | { type: "reversed"; from: string; min: number; max: number }
  | { type: "score"; items: string[]; min: number; max: number; minAnswered: number; partial: number; unscored: number };

export interface Axis {
  /** "S1", "S2"...: also the key of the score column. */
  key: string;
  name: string;
  items: string[];
  reversed: string[];
  min: number;
  max: number;
  minAnswered: number;
}

/** What the person decided about the answers. Mirrors `prepare.rs`. */
export interface Preparation {
  missing: { column: string; value: number }[];
  codings: { columns: string[]; answers: CodedAnswer[] }[];
  axes: Axis[];
  words: { coded: string; reversed: string };
}

/** Mirrors `data_check.rs`. */
export interface DataCheck {
  token: string;
  incomplete: { row: number; missing: number }[];
  incompleteTotal: number;
  countedColumns: number;
  repeated: number[][];
  repeatedTotal: number;
  comparedColumns: number;
  sameAnswer: { row: number; answer: string }[];
  sameAnswerTotal: number;
  items: number;
  odd: { column: string; value: number; reason: "code" | "scale" | "far"; rows: number[]; count: number }[];
  spellings: { column: string; texts: string[] }[];
  smallGroups: { column: string; text: string; count: number }[];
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
  preparation: {
    codings: CodedAnswer[][];
    reversed: { name: string; min: number; max: number }[];
    scores: { name: string; items: number; min: number; max: number; minAnswered: number; partial: number; unscored: number }[];
  };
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
  /** What a script showed, in its own order. Stands after the tables. */
  blocks?: ReportBlock[];
}

type ReportTable = AnalysisReport["tables"][number];
export type ReportBlock =
  | { type: "text" | "code"; text: string }
  | ({ type: "table" } & ReportTable)
  | { type: "image"; data: string; alt: string };

/** One example from `checks.json`, repeated on this computer. */
export interface NumberCheckResult {
  values: { got: number | null; ok: boolean }[];
  rVersion: string;
  appVersion: string;
}
