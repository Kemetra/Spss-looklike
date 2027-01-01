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
  | "pls"
  | "sem"
  | "fairness"
  | "method_bias"
  | "theories"
  | "repeated"
  | "association"
  | "cause_map"
  | "nested"
  | "growth"
  | "missing_answers"
  | "profiles"
  | "readers"
  | "agreement"
  | "importance"
  | "turning"
  | "answer_signs"
  | "logistic"
  | "factorial"
  | "find_factors"
  | "raters"
  | "outcomes"
  | "steadiness"
  | "mixed_design"
  | "manova"
  | "pair_links"
  | "blocks"
  | "partial"
  | "known_number"
  | "many_choices"
  | "many_answers"
  | "counts"
  | "waiting"
  | "weighted"
  | "who_missing"
  | "test_items"
  | "preferences"
  | "answer_map"
  | "trend_change"
  | "clusters"
  | "must_have"
  | "recipes"
  | "choices"
  | "published"
  /** One table that is put together from results of the list. */
  | "joined"
  | "ask"
  | "prediction"
  | "checkup"
  | "shake";
/** Asked about a result on the page rather than chosen from the list. */
export type FollowUpKind = "ask" | "prediction" | "checkup" | "shake";
/** What judges gave: answers without an order, with one, amounts, or opinions of experts on items. */
export type RatingTask = "names" | "ordered" | "amounts" | "experts";
export interface Rating {
  task: RatingTask;
  /** Experts only: the answers that accept an item, as people read them. */
  accepted: string[];
}
/** Choices that only the analyses of `moreChoices.ts` have. Mirrors `more.rs`. */
export interface More {
  task: string;
  /** The number that is known already. */
  number: number | null;
  /** Who is missing: the day on which late answers begin, as 2026-03-07, where the times are written dates. */
  day?: string;
  /** A regression in steps: the step of each factor, counting from 1. */
  steps: number[];
  /** The answers that mean "chosen", as people read them. */
  accepted: string[];
  /** Codes of the answers from the lowest; without an order, the one that the others are compared with comes first. */
  order?: number[];
  /** What the population looks like, in percent, or how many people of each group were asked. In a result, `column` is a
      name. `nobody` stands for the groups that have nobody in the file, taken together. */
  shares?: { column: string; value: number; percent: number; nobody?: true }[];
  /** A test: the code of the right answer of each item. */
  right?: number[];
  /** Recipes: who belongs to the set of each column. In a result, `column` is a name. */
  sets?: { column: string; marks?: number[]; member?: number | null }[];
  /** Recipes: the factors whose presence should help. */
  expected?: string[];
  /** Recipes: how often a combination must lead to the result, from 0 to 1. */
  cut?: number;
  /** Recipes: the fewest people that make a combination count. */
  least?: number;
}
export type CorrelationMethod = "pearson" | "spearman" | "kendall";

/** One number, all numbers or days from one to another (null: no end on that side), or a code among words with its name. Mirrors `dataset.rs`. */
export type NoAnswer = number | { from: string | null; to: string | null } | { text: string; name: string | null };

export interface DataColumn {
  key: string;
  name: string;
  description: string | null;
  /** The question of a form that several columns stand under, once it is no part of their names. */
  question?: string;
  /** What an SPSS file calls the column, such as `a1`, while its question stands as the name here. */
  code?: string;
  /** What its numbers are counted in, such as years, where the person said it. */
  unit?: string;
  kind: "numeric" | "text";
  valid: number;
  missing: number;
  distinct: number;
  /** The words in a column that is mostly numbers, and the cells that have each. A long list is cut. */
  strayText: { text: string; count: number; /** The number in it, such as 35 in "35 years". A proposal. */ number?: number }[];
  /** All cells with such a word. Missing in the tests of older parts. */
  strayCells?: number;
  /** A number such as "1,200" whose mark could stand for thousands or for decimals, as it was read. Missing in the tests of older parts. */
  doubtfulNumber?: { text: string; value: number } | null;
  categorical: boolean;
  labelled: boolean;
  /** The person gave the numbers their names, and no group was made of them. */
  named?: boolean;
  suspectCodes: number[];
  /** The lowest and the highest number. Missing in the tests of older parts. */
  low?: number | null;
  high?: number | null;
  /** A tenth, a half and nine tenths of the people lie at or below these. */
  usual?: [number, number, number] | null;
  /** Every different answer with its count; empty when there are many. */
  answers: { value: number; text: string; count: number }[];
  /** Every name that the file gives to a number of this column, also of the ones that nobody chose. */
  allNames?: { value: number; text: string }[];
  /** What its SPSS file declares as no answer. Such cells are empty here. */
  noAnswer?: NoAnswer[];
  /** How the app made this column; null for the columns of the file. */
  origin: ColumnOrigin | null;
  /** A survey program wrote it about the reply itself, such as its number or its time. */
  aboutReply?: boolean;
  /** One of its cells, such as "007": codes that would lose digits as numbers, so the column holds words. */
  codes?: string;
}

export interface CodedAnswer {
  text: string;
  /** null: this answer counts as no answer. */
  value: number | null;
}

export type ColumnOrigin =
  | { type: "coded"; from: string; answers: CodedAnswer[] }
  /** A person read a written answer (`from`) and said whether it mentions something. */
  | { type: "theme"; from: string; second: boolean; read: number; unread: number }
  | { type: "reversed"; from: string; min: number; max: number }
  | { type: "score"; items: string[]; min: number; max: number; minAnswered: number; total: boolean; partial: number; unscored: number }
  /** The mean of the two people of a unit. `items`: for a score, what is behind it. */
  | { type: "pair"; from: [string, string]; items: string[] }
  /** The first person of a unit minus the second. */
  | { type: "difference"; from: [string, string]; absolute: boolean };

/** Whole people left out: rows of the file, everyone who gave one answer, or everyone past a limit. */
export type Exclusion = { type: "rows"; rows: number[] } | { type: "answer"; column: string; text: string } | { type: "range"; column: string; below?: number; above?: number };

export interface ExcludedPeople {
  total: number;
  rows: number[];
  /** With `side`, the text is the limit that these people are past. */
  answers: { column: string; text: string; count: number; side?: "below" | "above" }[];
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
  /** All columns as they were with one person in each row. Missing in the tests of older parts. */
  before?: DataColumn[];
}

/** What a column of the file asks or measures, and what its numbers are counted in, in the person's words. An empty one was not said. */
export interface Meaning {
  column: string;
  text: string;
  unit: string;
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

/** Codes for the written answers of one column. Mirrors `themes.rs`. */
export interface ThemeSet {
  column: string;
  codes: { id: number; name: string }[];
  /** The codes of each answer that was read, by the id of the answer; an empty list: none of them fits. */
  answers: Record<string, number[]>;
  /** The same for a second reader. */
  second: Record<string, number[]>;
}

export interface WrittenAnswer {
  /** Stands for the words, which are never saved. */
  id: string;
  text: string;
  count: number;
  /** The first row of the file with this answer. */
  row: number;
}

/** A decision about single answers. Mirrors `mend.rs`. */
export type Mend =
  /** What the words in a column of numbers mean; null: no answer. */
  | { type: "numbers"; column: string; answers: { text: string; value: number | null }[] }
  /** All of `texts` are the answer `to`, which is one of them. `grouped`: they are different answers, and `to` is the name of their group. */
  | { type: "same"; column: string; texts: string[]; to: string; grouped?: boolean }
  /** What the numbers of a column stand for, such as 1 = Male. The numbers stay as they are. */
  | { type: "names"; column: string; answers: { text: string; value: number }[] };
/** The same in a result, where `column` is a name. */
export type MendRecord = { type: "numbers"; column: string; given: { text: string; value: number }[]; none: string[]; cells: number } | { type: "names"; column: string; given: { text: string; value: number }[] } | { type: "same"; column: string; texts: string[]; to: string; grouped?: boolean };

/** The answers of a column of words, from the first to the last, as the person put them. */
export interface AnswerOrder {
  column: string;
  answers: string[];
}

/** What the rows of a file have to do with each other. Mirrors `design.rs`. */
export type Rows =
  /** Every row is another person. */
  | "apart"
  /** Two people or more who answered about one thing. */
  | "pairs"
  /** The same people again at another time. */
  | "times"
  /** Many people of each school, class or company. */
  | "places";
/** The answer of the person. `unit`: the column that names what rows share; null when the file does not say it. */
export interface Design {
  rows: Rows;
  unit: string | null;
  /** Missing as long as nobody said it. It changes no number. */
  chance?: Chance;
}
/** Whether chance decided who came into which group. */
export interface Chance {
  decided: boolean;
  /** The columns with the groups that chance formed; null when no column holds them, or when chance did not decide. */
  groups: string[] | null;
}
/** The same for one result, as the pages read it today. `groups` are names; `here`: what this result calls those columns, and `keys` the same by their keys in it. No file holds it. */
export interface ChanceRecord extends Chance {
  here: string[];
  keys?: Record<string, string>;
}
/** The same beside what it means for the rows. `unit` is a name; `units`: how many it names; `shared`: rows that share theirs with another row. */
export interface DesignRecord {
  rows: Rows;
  unit: string | null;
  units: number;
  shared: number;
  /** Of the data only: the columns that say the same about everybody in a place, such as the type of a school. */
  same?: string[];
  /** Set where a result is read by an answer that the person gave after it was calculated. No file holds it. */
  later?: true;
}

/** What the person decided about the answers. Mirrors `prepare.rs`. */
export interface Preparation {
  /** Missing as long as nobody said how the answers were collected. What the file shows is never put here. */
  design?: Design;
  /** What the person wrote about columns. It changes no value. */
  meanings?: Meaning[];
  /** Applied first, so that everything else is about the answers as they are now. */
  mends?: Mend[];
  orders?: AnswerOrder[];
  excluded?: Exclusion[];
  missing: { column: string; value: number }[];
  codings: { columns: string[]; answers: CodedAnswer[] }[];
  themes?: ThemeSet[];
  axes: Axis[];
  /** Applied last. */
  joined?: Join | null;
  words: { coded: string; reversed: string; difference?: string; distance?: string; mentioned?: string; notMentioned?: string; secondReader?: string };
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
  /** How many columns the rows in `repeated` are equal in, where these are all that could tell people apart; 0 when they were compared in the columns of choices. */
  repeatedIn: number;
  /** Rows that seem to be one person, apart from those in `repeated`; `mail`: the column with the same address, or null when all cells are the same. */
  twice: { rows: number[]; mail: string | null }[];
  /** Columns of words where some cells hold several choices from one list. */
  several: { column: string; example: string }[];
  /** Rows at the end that do not look like people. */
  below: number[];
  /** Rows that the spreadsheet does not show, often because of a filter. */
  hidden: number[];
  sameAnswer: { row: number; answer: string }[];
  sameAnswerTotal: number;
  items: number;
  odd: { column: string; value: number; reason: "code" | "scale" | "far"; rows: number[]; count: number }[];
  spellings: { column: string; texts: string[]; counts: number[] }[];
  smallGroups: { column: string; text: string; count: number }[];
}

/** Mirrors `table_file.rs`: how a table is read where the ordinary way does not fit. */
export interface Reading {
  /** The row with the names of the columns, as the spreadsheet counts; 0: the file has none; null: the first filled row. */
  header: number | null;
  /** 60,5 is sixty and a half. */
  decimalComma: boolean;
  /** Rows under the table, such as a sum or a note, are left out. */
  withoutEnd?: boolean;
  /** "Rate these [The site is clear]" is called "The site is clear" where that says enough. */
  shortNames?: boolean;
  /** Answers in words are numbered in the order that they have by themselves, as the app with this number knew it. Without it: by the alphabet. */
  answerOrder?: number;
  /** Each question of the file stands in a row and each person in a column, so the table is turned round. */
  turned?: boolean;
  /** The names stand in two rows, the first of which is `header`: a question, and under it what each of its columns asks. */
  twoRows?: boolean;
  /** An old SPSS file that does not say which letters it uses has Arabic ones. */
  arabicLetters?: boolean;
  /** The columns of an SPSS file are called by their questions, and not `a1` or `sex`. */
  labelNames?: boolean;
  /** Codes such as 007 stay words, times stay beside their days, and answers of an SPSS file with one name stay apart. Without it: as the earlier versions read them. */
  asWritten?: boolean;
  /** Two numbers of an SPSS file with one name stay two answers. Without it: as the earlier versions read them. */
  namesApart?: boolean;
  /** The app looks for the first and the last row of the table itself. Never comes back. */
  propose?: boolean;
}
/** Which table of a file, and how it is read. */
export interface ReadAs {
  sheet?: string | null;
  encoding?: string | null;
  reading?: Reading | null;
}

/** What the app noticed about the table of a file that is looked at. */
export interface Noticed {
  /** The first filled rows with their first words. Empty for SPSS files. */
  top: { number: number; cells: string[] }[];
  /** The row that the names were taken from; 0 for none. */
  namesRow: number | null;
  /** The first row looks like the answers of a person. */
  startsWithPerson: boolean;
  /** A column of numbers that are written with a comma, and one of them. */
  withComma: { column: string; example: string } | null;
  /** The rows at the end that do not look like people, whether they are left out or not. */
  below: { number: number; cells: string[] }[];
  /** How many columns stand under a question that they share, whether their names are short or not. */
  underOneQuestion: number;
  /** The questions seem to stand in the rows and the people in the columns. */
  onItsSide?: boolean;
  /** Cells with a formula and no result, by column. They count as empty. */
  withoutResult?: WithoutResult[];
}
/** Mirrors `as_written.rs`. */
export type ChangeKind = "codes" | "zeros" | "digits" | "shortened" | "empty" | "days" | "merged" | "missing" | "same_name" | "decimals" | "numbers" | "one_answer" | "one_name" | "old_times";
export interface Change {
  what: ChangeKind;
  column: string;
  example: string;
  cells: number;
}
export interface WithoutResult {
  column: string;
  /** What Excel wrote instead, such as "#DIV/0!". Empty when the formulas were never calculated. */
  error: string;
  cells: number;
  /** The first rows of them. */
  rows: number[];
}
/** What a file for SPSS could not take, by the names of the columns. Mirrors `spss_file.rs`. */
export interface SpssSaved {
  questions: string[];
  answers: string[];
  texts: string[];
  missing: string[];
  /** The codes of their answers, or the names of these, are not all in the new file. */
  left: string[];
  sets: string[];
  weightedBy: string | null;
  /** The file before counted people by this column, and the new one does not. */
  weightLeft: string | null;
}
export type DatasetLook = DatasetSummary & { noticed: Noticed };

/** A column that is the mean or the sum of others. Mirrors `file_scores.rs`. Columns are named by key. */
export interface FoundScore {
  column: string;
  /** The items, or the scores when `ofScores`. An item with a turned copy stands as people answered it. */
  items: string[];
  reversed: string[];
  ofScores: boolean;
  sum: boolean;
  min: number;
  max: number;
  minAnswered: number;
  /** People with empty answers whose sum was made without them. */
  short: number;
  /** People in whose score a number such as 99 counts as an answer. */
  codesCounted: number;
  /** Items that count as they are, although the file has a turned copy of them. */
  unturned: string[];
  /** Rows where the items give another number than the file. */
  differing: number[];
  differingTotal: number;
}
/** What the file already holds of earlier work. */
export interface FoundWork {
  /** Columns with the answers of another one, turned round or as they are. */
  copies: { column: string; of: string; turned: boolean }[];
  scores: FoundScore[];
}

export interface DatasetSummary {
  token: string;
  fileName: string;
  sheet: string | null;
  sheets: string[];
  /** How the letters of a CSV file were read; null for other files. */
  encoding: string | null;
  /** The column that SPSS counted people by when it saved the file. The app does not apply it. */
  weightedBy?: string;
  found?: FoundWork;
  /** Set when the ordinary way to read the table did not fit. */
  reading?: Reading | null;
  /** What is read in another way than it stands in the file. */
  changes?: Change[];
  /** Rows under the table that are not people, and that were left out. */
  leftBelow?: number[];
  sha256: string;
  /** The same for two savings of one table, although their files differ. */
  contents?: string;
  rows: number;
  columns: DataColumn[];
  /** Set when a row stands for a unit with two people. */
  joined?: Joined | null;
  design?: DesignRecord;
  /** Columns by which the rows seem to go together. Only a sign, never an answer: `design` holds what the person said. */
  designSign?: { unit: string; role?: string };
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
  /** Mediation with a moderator: the arrows that it may change. */
  moderates?: RouteArrow[];
}

/** Arrows of a mediation model: from the factor to the mediators, from them to the result, and straight to the result. */
export type RouteArrow = "first" | "last" | "direct";

/** Constructs measured by several items, and the arrows between them (PLS-SEM or CB-SEM): items by key in a request, by name in a result. */
export interface Construct {
  name: string;
  items: string[];
  /** The items make up the construct instead of reflecting it. */
  formative: boolean;
  /** The lowest and highest answer that the items allow. Without it, those that were given. */
  range?: [low: number, high: number] | null;
  /** PLS-SEM and CB-SEM: the places of the constructs that this one is made of. It then has no items of its own. */
  parts?: number[];
}

export interface Structure {
  constructs: Construct[];
  /** Places in `constructs`: from, to. */
  paths: [from: number, to: number][];
  /** PLS-SEM only: the second construct changes the arrow from the first to the third. */
  moderations?: [from: number, by: number, to: number][];
  /** CB-SEM only: pairs of items that share something beside their constructs. */
  errors?: [string, string][];
  /** CB-SEM only: places of two constructs that stand side by side. What stays unexplained in the two goes together. */
  rests?: [number, number][];
  /** Fairness only: items that may differ between the groups. */
  released?: string[];
}

/** `by` changes the arrow from `from` to `to`. `clear`: there is evidence of it. */
export interface Moderation {
  from: number;
  by: number;
  to: number;
  text: string;
  clear: boolean;
}

/** How axes are looked for behind a set of items. */
export interface Factoring {
  /** null: `rule` finds a number. */
  count: number | null;
  /** Missing: parallel analysis. */
  rule?: "eigenvalue";
  extraction: "axis" | "components";
  rotation: "promax" | "oblimin" | "varimax" | "none";
  /** Loadings below this many hundredths are left blank in the table. Changes no number. */
  hideBelow?: number;
}

/** Small choices that most people leave alone. What is left out stays as the app does it by itself. Mirrors `Details` in the Rust core. */
export interface Details {
  /** How often people are drawn again for an interval, when it is not 5,000. */
  samples?: number;
  /** Words for 3, 5 or 7 levels of a mean, or 0 for none. Missing: as many as the scale has answers. */
  levels?: number;
  /** Moderation: one standard deviation around the mean of the moderator instead of percentiles. */
  aroundMean?: boolean;
  /** Mediation: the routes against each other. */
  contrasts?: boolean;
  /** Descriptives: skewness, kurtosis and the tests of a normal shape. */
  shape?: boolean;
  /** The models: how sure the intervals are, in percent, when it is not 95. */
  level?: number;
  /** The models: bootstrap intervals corrected for bias, not those of the percentiles. */
  corrected?: boolean;
  /** The models: where the drawing of samples starts, when it is not the start of the app. */
  seed?: number;
  /** PLS-SEM: tests to one side, with the intervals that go with them. */
  oneSided?: boolean;
  /** PLS-SEM: the factor weighting scheme, not the path weighting scheme. */
  factorScheme?: boolean;
  /** PLS-SEM, regression and the search for axes: the mean of a column in the place of its missing answers. */
  fillMeans?: boolean;
  /** The covariance model: the answers are an order (WLSMV), not numbers with equal steps. No samples are drawn then. */
  ordered?: boolean;
  /** The covariance model: everybody who answered at least one item counts (FIML), not only those without a gap. No samples are drawn then. */
  everyone?: boolean;
}

/** What one of two theories says. Its targets are "V3=2" or "V17" in a request, and names in a result. */
export interface Theory {
  name: string;
  claims: { target: string; sign: number | null; place: number | null }[];
  tiedEqual: boolean;
}

/** A drawing of what affects what. Numbers are places in `nodes`. Mirrors `CauseMap` in the Rust core. */
export interface CauseMapRecord {
  /** `name`: a column key in a request and its name in a result; the person's own words when `hidden`. */
  nodes: { name: string; hidden: boolean; x: number; y: number }[];
  arrows: [number, number][];
  focal: number;
  outcome: number;
  held: number[];
  /** Causes that are not in the file, although they should be held constant. */
  lacking: number[];
  /** Pairs that the drawing says are unrelated once the columns after them are held constant. */
  claims: number[][];
}

/** Choices of the later analyses: `others` by key in a request, by name in a result. */
export interface Further {
  /** Places: separate the average of a place from the distance of a person from it. */
  split: boolean;
  /** Change over time: when each column was measured. */
  times: number[];
  /** What may explain the change; the columns that help to fill gaps; or the columns to compare hidden groups on. */
  others: string[];
  /** How many hidden groups; null for as many as fit best. */
  count: number | null;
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
  /** Compare ranks instead of averages. */
  ranks: boolean;
  scheffe: boolean;
  /** Association: the same question asked twice of the same people. */
  paired: boolean;
  categories: string[];
  missingCodes: { column: string; value: number }[];
  model: AnalysisModel | null;
  structure: Structure | null;
  theories: Theory[];
  map: CauseMapRecord | null;
  further: Further;
  /** Only when `analysis` is "ask". */
  question?: AnalysisQuestion;
  /** Only when `analysis` is "shake". */
  shake?: ShakeRecord;
  /** The smallest difference, or correlation, that matters to the person. Changes no number. */
  matters: number | null;
  /** Logistic regression: the answer whose chances are asked about. */
  event?: number | null;
  /** Two groupings together: the second one. */
  second?: string | null;
  factoring?: Factoring | null;
  /** Several people who judged the same things. */
  rating?: Rating | null;
  more?: More;
  /** Rows of the file that this run alone does without. */
  leaveOut?: number[];
  /** This run looks at one group of the people alone. */
  only?: OnlyGroup;
  details?: Details;
}

/** The people who gave this answer in this column. Mirrors `apart.rs`. */
export interface OnlyGroup {
  /** The key of the column in a request, and its name in a result. */
  column: string;
  text: string;
  /** For how many groups the same analysis was asked, one after another. */
  groups: number;
}

/** One group before anything is calculated. */
export interface GroupApart {
  text: string;
  people: number;
  /** Those who answered every column of the analysis. */
  answered: number;
}

/** Numbers typed from the tables of a published study. Mirrors `published.rs`. */
export interface PublishedRequest {
  source: string;
  matters: number | null;
  numbers:
    | { type: "groups"; measure: string; groups: { name: string; mean: number; sd: number; people: number }[] }
    | { type: "matrix"; names: string[]; correlations: number[][]; sds: number[]; people: number }
    | { type: "checks"; checks: PublishedCheck[] }
    | { type: "studies"; measure: string; kind: StudyKind; studies: { name: string; numbers: number[] }[] }
    /** Several correlation tables, null where a study left a pair out, and arrows by the place of the measures. */
    | { type: "model"; names: string[]; tables: { name: string; people: number; correlations: (number | null)[][] }[]; arrows: [from: number, to: number][] };
}

/** What was taken from each study. Mirrors `StudyKind` in `published.rs`. */
export type StudyKind = "means" | "correlations" | "events" | "differences" | "ratios";

/** `half` is half a unit of the last printed digit. */
export interface Printed {
  value: number;
  half: number;
}

export type PublishedCheck =
  | {
      type: "test";
      text: string;
      statistic: "t" | "f" | "r" | "chi_square" | "z";
      value: Printed;
      df1: number | null;
      df2: number | null;
      p: Printed;
      /** -1 for "p < .05", 1 for "p > .05", 0 for an exact one. */
      relation: -1 | 0 | 1;
    }
  | { type: "mean"; text: string; value: Printed; people: number; items: number };

/** Two values of one factor of a regression; `matters` is the smallest difference the person cares about. */
export interface AnalysisQuestion {
  factor: string;
  from: number;
  to: number;
  matters: number | null;
}

/** The main analysis that is tried in other ways, and why it was chosen. Column keys in a request, names in a result. */
export interface ShakeRecord {
  base: "compare_groups" | "repeated" | "correlation" | "regression" | "mediation";
  /** A correlation: its two columns. A regression: a factor; in a result, a group stands after its column.
      A mediation: the columns of one route from the factor to the result, or none for all routes together. */
  focal: string[];
  /** Factors that could be in the model or not. */
  debated: string[];
  /** Written before the other ways were calculated. */
  reason: string;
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

/** One table out of several results, as the person arranged it. */
export interface JoinedRecord {
  /** The results as they were when the table was made: newer numbers wait for the word of the person. `id`: their entry in the list. `name`: what the table calls them, when the person gave them a name. */
  sources: { id: string; name: string | null; result: DataAnalysisResult; /** Missing where the app does not know what the axes were made of. */ axes?: AxisMade[] }[];
  picked: JoinedPick;
  /** Null: as many as the rest of the thesis has. */
  digits: 2 | 3 | null;
  /** The person's own words, over the table and under it. */
  title: string;
  note: string;
  /** Entries that hold other numbers now than this table. */
  changed?: string[];
}
/** The items of an axis by their names in the file. */
export interface AxisMade {
  name: string;
  items: string[];
  reversed: string[];
}
/** What stands in such a table. `lines`: one row for each result. Otherwise the same `table` of each: `under` one another, or `beside` one another. Columns and rows by their keys. */
export interface JoinedPick {
  layout: "lines" | "under" | "beside";
  table: string;
  columns: string[];
  rows: string[];
}

export interface DataAnalysisResult {
  /** The person's name for the data, such as a copy with another preparation. Missing when it goes by the name of its file. */
  dataName?: string;
  analysis: AnalysisKind;
  method: CorrelationMethod;
  outcome: string | null;
  group: string | null;
  /** Missing in results of an older version. */
  model?: AnalysisModel | null;
  /** Missing in results of an older version. */
  structure?: Structure | null;
  /** Missing in results of an older version. */
  theories?: Theory[];
  map?: CauseMapRecord | null;
  /** Missing in results of an older version. */
  further?: Further;
  /** The question as people read it. */
  question?: { factor: string; from: string; to: string; matters: number | null; groups: boolean; others: string[] } | null;
  /** Missing in results of an older version. */
  shake?: ShakeRecord | null;
  /** Only of a table that is put together from other results. */
  joined?: JoinedRecord | null;
  /** Missing in results of an older version. */
  matters?: number | null;
  /** The second grouping column. Missing in results of an older version, as is the next one. */
  second?: string | null;
  factoring?: Factoring | null;
  rating?: Rating | null;
  more?: More | null;
  /** The rows of the file that only this run does without. Missing in results of an older version. */
  leftOut?: number[];
  /** The one group that this result is about, with the name of its column. `leftOut` then has the rows of everybody else. */
  only?: OnlyGroup;
  /** Missing in results of an older version. */
  details?: Details;
  /** Regression only; missing in results of an older version. */
  factors?: Factor[];
  tables: ResultTable[];
  /** Everything behind a PLS-SEM model, also the scores and answers of each person. Only the report page reads it. */
  printout?: ResultTable[];
  notes: { code: string; detail: ResultLabel }[];
  completeRows: boolean;
  /** Missing in results of an older version. */
  robust?: boolean;
  missingCodes: { column: string; value: number }[];
  preparation: {
    codings: CodedAnswer[][];
    themes?: { question: string; second: boolean; read: number; unread: number }[];
    reversed: { name: string; min: number; max: number }[];
    scores: { name: string; items: number; min: number; max: number; minAnswered: number; total?: boolean; partial: number; unscored: number }[];
    joined?: { unit: string; roles: string[]; units: number; leftOut: number; otherRows: number } | null;
    excluded?: ExcludedPeople | null;
    differences?: { name: string; absolute: boolean }[];
    mended?: MendRecord[];
    /** Missing when nobody had said it. */
    design?: DesignRecord;
    chance?: ChanceRecord;
  };
  rowsUsed: number;
  rowsTotal: number;
  fileName: string;
  sheet: string | null;
  fileSha256: string;
  rVersion: string;
  appVersion: string;
  /** The rules by which the numbers were calculated. Missing in results from before there was a second set of rules. */
  engine?: number;
  ranAt: string;
  /** The answers named here that only one person of this run gave, by the key of their column. An entry with the key "V1|V2" has no names: one person alone ties the groups of these columns together in the model, and "|" says that such people were looked for. Missing in results of an older version, where it is not known. */
  saidByOne?: ResultLabel[];
}

/** A finished result in words and formatted numbers. The screen and Word both show exactly this. */
export interface AnalysisReport {
  locale: "ar" | "en";
  title: string;
  paragraphs: string[];
  /** `numbers` has the full number behind each cell after the row's name, for Excel. */
  tables: {
    title: string;
    /** The English name in brackets inside an Arabic title. A page or a file may write it on a line of its own. */
    term?: string;
    headers: string[];
    rows: string[][];
    numbers?: (number | null)[][];
    /** Each row is one person of the file, so the table is never sent to the optional AI. */
    onePerRow?: boolean;
    /** The rows say something about single people, so the table goes into a file only when the researcher allows it. */
    people?: boolean;
    /** Where the table stands in the report that opens in a browser, and what it is about when several tables say the same about different things. */
    place?: Place;
    about?: string;
    /** A matrix of many small numbers, drawn lightly. */
    grid?: boolean;
    /** For each cell of `numbers`: what is special about it. `legend` says it in words. */
    marks?: (CellMark | null)[][];
    legend?: string;
    /** Words right under the table on paper: what its numbered columns stand for. */
    note?: string;
    /** Which table of the result this is, with the names of its columns and rows, and which number each cell holds, so that a page can show one of its cells elsewhere. For the screen only: files do not get it. */
    of?: { id: string; columns: string[]; rows: string[]; kinds?: string[][] };
    /** In a table that is put together: where each cell of `numbers` stands in its own result. For the screen only, too. */
    from?: (CellSource | null)[][];
  }[];
  footnotes: string[];
  /** Those of the footnotes that repeat the words of single cells, which the optional AI does not get. */
  ofCells?: string[];
  /** Those of `paragraphs` that warn about something. */
  cautions?: string[];
  /** The title in two lines, for the top of a page: what was done, and what it is about. */
  heading?: { name: string; about: string };
  /** What the file is and who is in it, for the top of a report. */
  facts?: [name: string, value: string][];
  /** What the numbers rest on, for the person who has to say it: the level, the intervals, the file and the programs. On the screen it takes the place of the last footnote. */
  how?: [name: string, value: string][];
  /** The copy of the data that the result rests on, for a reader who does not open `how`. */
  from?: string;
  /** Tables and drawings for the reader who asks for more. They have no numbers of their own, and stay out of Word, PDF and the chapter. */
  more?: { tables: AnalysisReport["tables"]; figures: ReportFigure[]; notes: string[] };
  /** Everything else that a printed report of a model has. Only the page for a browser has room for it. */
  printout?: { tables: AnalysisReport["tables"]; figures: ReportFigure[]; notes: string[] };
  /** Where the sentences stand in the page for a browser, when they do not come first. */
  explained?: Place;
  /** What to cite, for the end of the page. Always English; the part between two asterisks is in italics. */
  sources?: string[];
  /** What a script showed, or the parts of a chapter, in their own order. Stands after the tables. */
  blocks?: ReportBlock[];
  /** Every number in them is also in a table. Files get them as pictures. */
  figures?: ReportFigure[];
}

/** The place of a number in the result that it came from. `item`: the entry of the list. */
export interface CellSource {
  item: string;
  table: string;
  row: string;
  column: string;
}

/** A part of the report, a card in it, and a tab of the card. What has no tab stands under the tabs. `at` puts them in order. */
export interface Place {
  part: string;
  card: string;
  /** The English name of the card in an Arabic report. */
  term?: string;
  tab?: string;
  at: number;
}
/** A p-value below 0.05; one that is not, where that is about a relationship; a number that is as wished; and one below or above its usual guide. */
export type CellMark = "clear" | "unclear" | "good" | "low" | "high";

export type ReportTable = AnalysisReport["tables"][number];
export type ReportBlock =
  | { type: "code"; text: string }
  /** `tone`: a decision stands out, and a note is smaller. */
  | { type: "text"; text: string; tone?: "strong" | "note" }
  | { type: "heading"; level: 2 | 3; text: string }
  /** `own`: a table of the app, which follows the direction of the document. The others are R's. */
  | ({ type: "table"; own?: boolean } & ReportTable)
  | { type: "image"; data: string; alt: string }
  /** A drawing of a result, inside a chapter. `name`: what it is called there, such as "Figure 4-1". */
  | { type: "figure"; figure: ReportFigure; name: string }
  /** One published source. Always English, read from left to right; the part between two asterisks is in italics. */
  | { type: "source"; text: string }
  /** Lengths beside one another, drawn from zero to `max`. */
  | ({ type: "bars" } & Bars);

export interface Bars {
  caption: string;
  max: number;
  bars: { name: string; value: number; text: string }[];
}

export interface PathModel {
  focal: string;
  mediators: string[];
  outcome: string;
  serial: boolean;
  /** What changes the strength of some arrows. */
  moderator?: { name: string; arrows: RouteArrow[] };
}

/** Every drawing of a report. `place`: where it stands in the report that opens in a browser. `title`: where its kind alone does not say what it is about. */
export type ReportFigure = Drawing & {
  place?: Place;
  title?: string;
  /** It shows once more what another drawing of the result says already. A chapter leaves it out. */
  again?: boolean;
  /** The table that it was drawn from, by `tableName`. */
  drawnFrom?: string;
  /** Single people can be seen in it, so it stays on the screen and is not saved as a picture. */
  people?: boolean;
};

/** A number of a drawing with its text, as the table writes it. */
export interface Written {
  value: number;
  text: string;
}

type Drawing =
  | {
      type: "paths";
      caption: string;
      model: PathModel;
      /** Places count from the factor (0) through the mediators to the result. */
      paths: { from: number; to: number; text: string; clear: boolean }[];
      /** How much the moderator changes the arrow between these two places. */
      changes?: { from: number; to: number; text: string; clear: boolean }[];
    }
  | {
      type: "structure";
      caption: string;
      /** `note` is a second line, such as the share explained. */
      constructs: { name: string; note: string; /** Beside another version of the model: only that one has this axis. */ gone?: boolean }[];
      /** `only`: beside another version of the model, an arrow that this version alone has, or one that only the other has. */
      paths: { from: number; to: number; text: string; clear: boolean; only?: "here" | "there" }[];
      /** The arrows that decide where everything stands, so that two versions have the same places. Without it, those of `paths`. */
      places?: { from: number; to: number }[];
      /** Constructs that change an arrow: drawn from `by` to the middle of that arrow. */
      moderations?: Moderation[];
      /** Pairs whose unexplained parts go together, each with its correlation: a curve with two heads. */
      rests?: { from: number; to: number; text: string; clear: boolean }[];
      /** The items of each construct with their loadings or weights, when the drawing shows the whole model. `makes`: the items make up the axis, so their arrows point to it. */
      items?: { makes: boolean; list: { name: string; text: string }[] }[];
      /** Drawn from side to side however many steps it has: a slide is wide, and a page is not. */
      wide?: boolean;
      /** Drawn the way that needs less width: two of them stand side by side on the screen. */
      narrow?: boolean;
    }
  | {
      type: "measurement";
      caption: string;
      /** `axes`: it is made of axes, which stand in the place of its items. */
      constructs: { name: string; axes?: true; items: { name: string; text: string }[] }[];
      /** Correlations, by places in `constructs`. */
      joined: { from: number; to: number; text: string; clear: boolean }[];
      /** For a printed page, where many axes stand in two columns. */
      onPage?: boolean;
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
      type: "profiles";
      caption: string;
      y: string;
      /** The chosen columns, from the start side. */
      columns: string[];
      /** One line for each group: how far its average lies from everyone's, in standard deviations. */
      lines: { name: string; values: number[] }[];
    }
  | {
      type: "shares";
      caption: string;
      /** Percentages that add up to 100. The last one may stand for "neither". */
      bars: { name: string; percent: number; text: string; other: boolean }[];
    }
  | {
      type: "change";
      caption: string;
      x: string;
      y: string;
      points: { name: string; value: number; low: number; high: number }[];
    }
  | {
      /** One analysis done in several ways, in the order given. */
      type: "ways";
      caption: string;
      x: string;
      /** The word beside the first way, which is the main analysis. */
      main: string;
      /** The word for a way that could not be calculated. */
      lost: string;
      /** `group` is a heading above the way. */
      ways: { name: string; group: string | null; estimate: number | null; low: number | null; high: number | null; clear: boolean }[];
    }
  | {
      type: "means";
      caption: string;
      x: string;
      y: string;
      /** The groups along the bottom. */
      groups: string[];
      /** One line for each group of the second column, or a single one without a name. */
      lines: { name: string; points: { value: number; low: number; high: number }[] }[];
    }
  | {
      /** One number for each name, from zero, beside the usual guides. */
      type: "levels";
      caption: string;
      x: string;
      guides: { value: number; name: string }[];
      rows: { name: string; value: number; text: string; low: boolean }[];
    }
  | {
      /** How one number came out in the bootstrap samples: how many of them fell in each step. */
      type: "spread";
      caption: string;
      of: { name: string; value: number; text: string; start: number; step: number; bars: number[] }[];
    }
  | {
      type: "forest";
      caption: string;
      x: string;
      /** How sure the intervals are, in percent, when it is not 95. "mixed": the names of the rows say it. */
      percent?: number | "mixed";
      /** The value that means no difference or no relationship; null for averages, which have none. */
      none: number | null;
      /** `none` is a usual guide, and this is what it says. */
      guide?: string;
      /** Ratios are drawn so that 0.5 and 2 lie equally far from 1. */
      ratio?: boolean;
      /** The names of `cells`, which are the numbers of each row in columns beside the drawing, as its table writes them. */
      heads?: string[];
      /** `weight`: the share of a study, shown by the size of its mark. `total`: all of them together, with the range of a new one. */
      rows: { name: string; value: number; low: number | null; high: number | null; text: string; clear: boolean; cells?: string[]; weight?: number; total?: { low: number | null; high: number | null } }[];
    }
  | {
      /** Numbers in rows and columns, each on a shade that says how large it is. */
      type: "matrix";
      caption: string;
      columns: string[];
      rows: { name: string; cells: (Written | null)[] }[];
      /** The numbers at the two ends of the shades. Where the first is below zero, each side of zero has a colour of its own. */
      ends: [low: number, high: number];
    }
  | {
      /** Parts of 100%: one bar for each row. */
      type: "stacked";
      caption: string;
      keys: string[];
      /** Whether the parts follow an order, such as answers from low to high. */
      ordered: boolean;
      rows: { name: string; parts: (Written | null)[] }[];
    }
  | {
      /** The middle half of the people as a box, with the median as a line in it. */
      type: "boxes";
      caption: string;
      x: string;
      rows: { name: string; low: number | null; q1: number; median: number; q3: number; high: number | null; mean: number | null; text: string }[];
      /** The name of the numbers beside the boxes. */
      head: string;
    }
  | {
      /** The same number of two groups or more, on one line for each name. */
      type: "dots";
      caption: string;
      x: string;
      keys: string[];
      /** A number that the line of the drawing marks, such as zero. */
      guide?: number;
      /** The ends of the scale, where they are known: percentages run from 0 to 100. */
      ends?: [low: number, high: number];
      rows: { name: string; values: (Written | null)[] }[];
    }
  | {
      /** Answers of two columns on one map. */
      type: "places";
      caption: string;
      x: string;
      y: string;
      /** The names of the two columns. */
      keys: [first: string, second: string];
      points: { name: string; x: number; y: number; second: boolean; clear: boolean }[];
    }
  | {
      /** How many people gave numbers of each size: bars that touch, from `start` in steps of one width. */
      type: "histogram";
      caption: string;
      x: string;
      y: string;
      start: number;
      step: number;
      bars: number[];
      /** The middle half of the people under the bars, on the same scale. */
      box: { low: number; q1: number; median: number; q3: number; high: number };
    }
  | {
      /** People by two columns of numbers. A larger circle stands for more people. */
      type: "cloud";
      caption: string;
      x: string;
      y: string;
      xRange: [number, number];
      yRange: [number, number];
      cells: { x: number; y: number; n: number }[];
    }
  | {
      /** A trend before and after a change. `change`: how many periods lie before it. */
      type: "trend";
      caption: string;
      x: string;
      y: string;
      keys: [real: string, line: string, old: string];
      change: number;
      points: { time: string; value: number; fitted: number; expected: number | null }[];
    }
  | {
      /** How many are still waiting, going down in steps. */
      type: "waiting";
      caption: string;
      x: string;
      y: string;
      /** `points` hold a time and the percentage from then on. */
      lines: { name: string; points: [time: number, percent: number][] }[];
    }
  | {
      /** People by a factor and the result, with the border that nobody stands above. */
      type: "corner";
      caption: string;
      x: string;
      y: string;
      /** Names of the staircase and the straight line. */
      keys: [steps: string, line: string];
      xRange: [number, number];
      yRange: [number, number];
      /** Whether the empty corner is on the side of high values. */
      turned: boolean;
      cells: { x: number; y: number; n: number }[];
      steps: [x: number, y: number][];
      line: { slope: number; intercept: number } | null;
    }
  | {
      type: "scree";
      caption: string;
      x: string;
      y: string;
      /** Names of the two lines. */
      keys: [found: string, random: string];
      points: { found: number; random: number }[];
    }
  | {
      type: "guesses";
      caption: string;
      x: string;
      y: string;
      /** Words for the line where the guess equals the real value. */
      perfect: string;
      /** Averages of groups of people; `low` to `high` holds the middle 80% of a group. */
      groups: { guess: number; real: number; low: number | null; high: number | null; text: string }[];
    }
  | {
      type: "surface";
      caption: string;
      x: string;
      y: string;
      /** The values of both sides, from low to high. */
      marks: string[];
      /** `cells[row][column]`: the row is the value of `y`; null where nobody is near. */
      cells: ({ value: number; text: string } | null)[][];
    }
  | {
      type: "priorities";
      caption: string;
      x: string;
      y: string;
      /** The averages of the points, which divide the drawing in four. */
      middle: { importance: number; performance: number };
      points: { name: string; importance: number; performance: number; clear: boolean }[];
    }
  | { type: "map"; caption: string; nodes: DiagramNode[]; arrows: DiagramArrow[] };

/** A box of a drawing. Places are read from the start side: Arabic shows them from the right. */
export interface DiagramNode {
  id: string;
  label: string;
  /** A second, smaller line. */
  note?: string;
  x: number;
  y: number;
  tone?: "plain" | "strong" | "accent" | "warn";
  dashed?: boolean;
}
export interface DiagramArrow {
  from: string;
  to: string;
  text?: string;
  faint?: boolean;
}

/** One example from `checks.json`, repeated on this computer. */
export interface NumberCheckResult {
  values: { got: number | null; ok: boolean }[];
  rVersion: string;
  appVersion: string;
}

/** The tables of a Word file. Mirrors `thesis_file.rs`. */
export interface ThesisFile {
  fileName: string;
  /** Names these exact contents. */
  sha256: string;
  tables: ThesisTable[];
  /** The text outside the tables. */
  paragraphs: { text: string }[];
}
/** A research plan or a questionnaire, in the order of the text. Mirrors `plan_file.rs`. */
export interface PlanFile {
  fileName: string;
  words: number;
  lines: PlanLine[];
}
export interface PlanLine {
  text: string;
  /** The level of a heading from 1; null for ordinary text. */
  level: number | null;
  bold: boolean;
  /** A row of a table, with " | " between its cells. */
  table: boolean;
}
/** One number to replace in a copy of the thesis. */
export interface ThesisEdit {
  place: { kind: "cell"; table: number; row: number; cell: number } | { kind: "paragraph"; paragraph: number };
  start: number;
  end: number;
  old: string;
  new: string;
}
export interface ThesisTable {
  /** Its place in the file, where empty tables count too. */
  index: number;
  /** The last paragraphs before the table, where its title usually is. */
  before: string[];
  after: string | null;
  rows: ThesisCell[][];
}
export interface ThesisCell {
  /** Raised text follows a "^". */
  text: string;
  column: number;
  span: number;
  /** Belongs to the cell above it. */
  merged: boolean;
}

/** The comments of a Word file. Mirrors `comments_file.rs`. */
export interface CommentsFile {
  fileName: string;
  sha256: string;
  comments: WordComment[];
  /** Text was added or deleted with "Track changes" on; such changes are not comments. */
  trackedChanges: boolean;
}
export interface WordComment {
  author: string;
  date: string | null;
  text: string;
  resolved: boolean;
  /** The words that the comment stands on. */
  quote: string;
  /** The paragraph where it starts. */
  passage: string;
  heading: string;
  /** The `index` of the table it stands in. */
  table: number | null;
  replies: { author: string; date: string | null; text: string }[];
}

/** A saved result: its file, the preparation, and what R was asked. */
export interface RCodeRequest {
  /** Null for the sample questionnaire. */
  path: string | null;
  sampleLocale: "ar" | "en";
  sheet: string | null;
  encoding: string | null;
  reading: Reading | null;
  sha256: string;
  contents?: string;
  preparation: Preparation;
  request: DataAnalysisRequest;
  /** The language of the comments and headings in the script. */
  locale: "ar" | "en";
  /** For a pack of evidence: whether the answers of people may be in it. */
  answers?: boolean;
}

export interface RCode {
  code: string;
  /** The app's numbers in this result, and how many of them the script gave when the app ran it. */
  numbers: number;
  same: number;
  /** Written to be read; otherwise it carries the app's own functions. */
  readable: boolean;
  /** What the app calculates now. */
  result: DataAnalysisResult;
  /** For a pack of evidence. `data`: the data file of the script, null when the answers stay out. `written`: columns, by key, where people wrote freely and whose words stand in the script. `columns`: all of them as this result had them, with one person in each row. */
  pack?: { data: string | null; dataSha256: string; written: string[]; columns?: DataColumn[] };
}

/** Mirrors `file_now.rs`: how a file stands on the disk. `table` is missing for contents that were named as known, and where the table is no longer there. */
export interface FileOnDisk {
  sha256: string;
  table: { contents: string; rows: number } | null;
}

/** Mirrors `versions.rs`. A file without a path is the sample. */
export interface FileVersion {
  path: string | null;
  sheet: string | null;
  encoding: string | null;
  reading: Reading | null;
}
interface VersionFacts {
  fileName: string;
  sheet: string | null;
  sheets: string[];
  sha256: string;
  rows: number;
}
export interface VersionChanges {
  old: VersionFacts;
  new: VersionFacts;
  /** Columns that name each row in both files. */
  keys: string[];
  /** The column that matched the rows; null: their contents did. */
  key: string | null;
  matched: number;
  reordered: boolean;
  /** The first rows by their number in the file; the totals count all of them. */
  rowsAdded: number[];
  rowsAddedTotal: number;
  rowsRemoved: number[];
  rowsRemovedTotal: number;
  columnsAdded: string[];
  columnsRemoved: string[];
  columnsRenamed: { from: string; to: string }[];
  changed: {
    name: string;
    cells: number;
    filled: number;
    emptied: number;
    examples: { oldRow: number; newRow: number; before: string; after: string }[];
  }[];
}
