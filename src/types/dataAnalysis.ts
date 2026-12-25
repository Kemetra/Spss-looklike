/** Mirrors `dataset.rs`, `data_analysis.rs` and `SimpleDoc` in the Rust core. */
export type AnalysisKind =
  | "descriptives"
  | "compare_groups"
  | "correlation"
  | "regression"
  | "reliability"
  | "item_table"
  | "mediation"
  | "moderation"
  | "ask";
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
  | { type: "score"; items: string[]; min: number; max: number; minAnswered: number; total: boolean; partial: number; unscored: number }
  /** The mean of the two people of a unit. `items`: for a score, what is behind it. */
  | { type: "pair"; from: [string, string]; items: string[] }
  /** The first person of a unit minus the second. */
  | { type: "difference"; from: [string, string]; absolute: boolean };

/** Whole people left out: rows of the file, or everyone who gave one answer. */
export type Exclusion = { type: "rows"; rows: number[] } | { type: "answer"; column: string; text: string };

export interface ExcludedPeople {
  total: number;
  rows: number[];
  answers: { column: string; text: string; count: number }[];
}

/** Two people who answered about one unit, in one row. Mirrors `join.rs`. */
export interface Join {
  unit: string;
  role: string;
  first: string;
  second: string;
}

export interface Joined {
  unit: string;
  role: string;
  roles: [string, string];
  units: number;
  leftOut: { unit: string; rows: number[] }[];
  leftOutTotal: number;
  otherRows: number;
  fileColumns: string[];
}

export interface Axis {
  /** "S1", "S2"...: also the key of the score column. */
  key: string;
  name: string;
  /** Columns of the file or their numbers; for a total, the scores of axes. */
  items: string[];
  reversed: string[];
  min: number;
  max: number;
  minAnswered: number;
}

/** What the person decided about the answers. Mirrors `prepare.rs`. */
export interface Preparation {
  /** Applied first. */
  excluded?: Exclusion[];
  missing: { column: string; value: number }[];
  codings: { columns: string[]; answers: CodedAnswer[] }[];
  axes: Axis[];
  /** Applied last. */
  joined?: Join | null;
  words: { coded: string; reversed: string; difference?: string; distance?: string };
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
  /** Set when a row stands for a unit with two people. */
  joined?: Joined | null;
  excluded?: ExcludedPeople | null;
  preview: string[][];
}

/** The parts of a mediation or moderation model: column keys in a request, names in a result. */
export interface AnalysisModel {
  focal: string;
  mediators: string[];
  moderator: string | null;
  /** Each mediator may lead to the next one. */
  serial: boolean;
}

export interface DataAnalysisRequest {
  token: string;
  analysis: AnalysisKind;
  outcome: string | null;
  group: string | null;
  variables: string[];
  method: CorrelationMethod;
  completeRows: boolean;
  /** Standard errors that allow uneven spread (HC3). */
  robust: boolean;
  categories: string[];
  missingCodes: { column: string; value: number }[];
  model: AnalysisModel | null;
  /** Only when `analysis` is "ask". */
  question?: AnalysisQuestion;
}

/** Two values of one factor of a regression; `matters` is the smallest difference the person cares about. */
export interface AnalysisQuestion {
  factor: string;
  from: number;
  to: number;
  matters: number | null;
}

/** The values of one factor among the people in a regression. */
export interface Factor {
  key: string;
  name: string;
  /** Lowest, first quartile, third quartile and highest; null for groups. */
  range: [number, number, number, number] | null;
  groups: { value: number; text: string }[];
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
  /** Missing in results of an older version. */
  model?: AnalysisModel | null;
  /** The question as people read it. */
  question?: { factor: string; from: string; to: string; matters: number | null; groups: boolean; others: string[] } | null;
  /** Regression only; missing in results of an older version. */
  factors?: Factor[];
  tables: ResultTable[];
  notes: { code: string; detail: ResultLabel }[];
  completeRows: boolean;
  /** Missing in results of an older version. */
  robust?: boolean;
  missingCodes: { column: string; value: number }[];
  preparation: {
    codings: CodedAnswer[][];
    reversed: { name: string; min: number; max: number }[];
    scores: { name: string; items: number; min: number; max: number; minAnswered: number; total?: boolean; partial: number; unscored: number }[];
    joined?: { unit: string; roles: string[]; units: number; leftOut: number; otherRows: number } | null;
    excluded?: ExcludedPeople | null;
    differences?: { name: string; absolute: boolean }[];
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
  /** Drawn on the screen only; every number in them is also in a table. */
  figures?: ReportFigure[];
}

type ReportTable = AnalysisReport["tables"][number];
export type ReportBlock =
  | { type: "text" | "code"; text: string }
  | ({ type: "table" } & ReportTable)
  | { type: "image"; data: string; alt: string };

export interface PathModel {
  focal: string;
  mediators: string[];
  outcome: string;
  serial: boolean;
}

export type ReportFigure =
  | {
      type: "paths";
      caption: string;
      model: PathModel;
      /** Places count from the factor (0) through the mediators to the result. */
      paths: { from: number; to: number; text: string; clear: boolean }[];
    }
  | {
      type: "lines";
      caption: string;
      x: string;
      y: string;
      /** Whether the lines stand for low, middle and high values or for separate groups. */
      ordered: boolean;
      lines: { name: string; from: [number, number]; to: [number, number] }[];
    }
  | {
      type: "change";
      caption: string;
      x: string;
      y: string;
      points: { name: string; value: number; low: number; high: number }[];
    };

/** One example from `checks.json`, repeated on this computer. */
export interface NumberCheckResult {
  values: { got: number | null; ok: boolean }[];
  rVersion: string;
  appVersion: string;
}
