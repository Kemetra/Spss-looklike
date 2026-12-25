import type { AnalysisKind, CorrelationMethod, DataAnalysisRequest, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";

export const KINDS: AnalysisKind[] = ["descriptives", "item_table", "compare_groups", "correlation", "regression", "reliability"];
export type Role = "amount" | "code";

/** Everything the person chooses for one analysis. Columns are named by key ("V1"). */
export interface Choices {
  kind: AnalysisKind;
  outcome: string;
  group: string;
  chosen: string[];
  method: CorrelationMethod;
  completeRows: boolean;
  paired: boolean | null;
  roles: Record<string, Role>;
  /** Keys look like "V2:99": in column V2, 99 means no answer. */
  noAnswer: Record<string, boolean>;
}

export const NO_CHOICES: Choices = {
  kind: "descriptives",
  outcome: "",
  group: "",
  chosen: [],
  method: "pearson",
  completeRows: false,
  paired: null,
  roles: {},
  noAnswer: {},
};

export const groupOptions = (columns: DataColumn[], outcome: string) =>
  columns.filter((c) => c.key !== outcome && c.valid > 0 && c.distinct >= 2 && c.distinct <= 20);

/** What the form shows for these choices, and the request they make once nothing is left to answer. */
export function readChoices(data: DatasetSummary, choices: Choices) {
  const { kind, outcome, group, chosen, method, completeRows, paired, roles, noAnswer } = choices;
  const { columns } = data;
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const single = kind === "compare_groups" || kind === "regression";
  const many = kind !== "compare_groups";
  const numeric = columns.filter((c) => c.kind === "numeric");
  const listed =
    kind === "item_table"
      ? columns.filter((c) => c.origin?.type === "score")
      : kind === "reliability"
        ? numeric.filter((c) => c.origin?.type !== "score")
        : kind === "correlation"
          ? numeric
          : columns;
  const options = listed.filter((c) => c.valid > 0 && !(kind === "regression" && c.key === outcome));
  const variables = many ? chosen.filter((k) => options.some((c) => c.key === k)) : [];
  const used = [...(single && outcome ? [outcome] : []), ...(kind === "compare_groups" && group ? [group] : []), ...variables]
    .map((k) => byKey.get(k))
    .filter((c): c is DataColumn => c !== undefined);

  // Reliability items are scores by definition, and a grouping column is a category by definition.
  // Columns made during preparation are amounts: the person gave their numbers.
  const askRole = kind === "reliability" ? [] : used.filter((c) => c.kind === "numeric" && c.categorical && !c.origin && !(kind === "compare_groups" && c.key === group));
  const suspects = used.flatMap((c) => c.suspectCodes.map((value) => ({ column: c, value, id: `${c.key}:${value}` })));
  const enough =
    kind === "compare_groups"
      ? Boolean(outcome && group) && paired === false
      : variables.length >= (kind === "correlation" || kind === "reliability" ? 2 : 1) && (kind !== "regression" || Boolean(outcome));

  const request: DataAnalysisRequest | null =
    enough && askRole.every((c) => roles[c.key])
      ? {
          token: data.token,
          analysis: kind,
          outcome: single ? outcome : null,
          group: kind === "compare_groups" ? group : null,
          variables,
          method,
          completeRows: kind === "correlation" && completeRows,
          categories: askRole.filter((c) => roles[c.key] === "code").map((c) => c.key),
          missingCodes: suspects.filter((s) => noAnswer[s.id]).map((s) => ({ column: s.column.key, value: s.value })),
        }
      : null;

  return { single, many, numeric, listed, options, variables, askRole, suspects, request };
}

export type DataSource = { type: "file"; path: string } | { type: "sample"; locale: "ar" | "en" };

/** What is kept on this computer between two starts of the app. It holds no rows of the file. */
export interface SavedSession {
  v: 1;
  source: DataSource;
  fileName: string;
  sheet: string | null;
  encoding: string | null;
  sha256: string;
  /** Column names in order, so that choices can follow a column in a file that changed. */
  columns: string[];
  choices: Choices;
  /** Missing in work saved before questionnaires could be prepared. */
  preparation?: Preparation;
  showResult: boolean;
  autoUpdate: boolean;
  savedAt: string;
}

export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");

export const NO_PREPARATION: Preparation = { missing: [], codings: [], axes: [], words: { coded: "number", reversed: "reversed" } };

function readPreparation(raw: unknown): Preparation {
  if (!isObject(raw) || !Array.isArray(raw.missing) || !Array.isArray(raw.codings) || !Array.isArray(raw.axes)) return NO_PREPARATION;
  const usable =
    raw.missing.every((m) => isObject(m) && typeof m.column === "string" && typeof m.value === "number") &&
    raw.codings.every((c) => isObject(c) && isStrings(c.columns) && Array.isArray(c.answers)) &&
    raw.axes.every((a) => isObject(a) && typeof a.key === "string" && isStrings(a.items) && isStrings(a.reversed));
  return usable ? ({ ...NO_PREPARATION, ...raw } as Preparation) : NO_PREPARATION;
}

/** Saved work that this version of the app cannot read counts as no saved work. */
export function readSession(raw: unknown): SavedSession | null {
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.source) || !isObject(raw.choices) || !isStrings(raw.columns)) return null;
  const { source, choices } = raw;
  const known = source.type === "file" ? typeof source.path === "string" : source.type === "sample";
  const usable =
    KINDS.some((k) => k === choices.kind) && isStrings(choices.chosen) && isObject(choices.roles) && isObject(choices.noAnswer);
  if (!known || !usable || typeof raw.fileName !== "string" || typeof raw.savedAt !== "string") return null;
  return { ...raw, choices: { ...NO_CHOICES, ...choices }, preparation: readPreparation(raw.preparation) } as unknown as SavedSession;
}

/** The columns of the file itself, without those added during preparation. */
export const fileColumns = (data: DatasetSummary) => data.columns.filter((c) => !c.origin);

export const isSameData = (saved: SavedSession, data: DatasetSummary) => {
  const columns = fileColumns(data);
  return saved.sha256 === data.sha256 && saved.columns.length === columns.length && saved.columns.every((n, i) => n === columns[i].name);
};

/**
 * Finds the new key of a column by its name in the file; "" if the column is gone. "C4" and "R4" belong to the
 * file's column "V4" and move with it. Axis scores ("S1") are not tied to one column.
 */
const keyMover = (saved: SavedSession, data: DatasetSummary) => (old: string): string => {
  if (old.startsWith("S")) return old;
  const name = saved.columns[Number(old.slice(1)) - 1];
  const now = fileColumns(data).find((c) => c.name === name)?.key;
  return now ? old[0] + now.slice(1) : "";
};

/** Moves the preparation to a changed file. Columns that are gone drop out; an axis needs two items to stay. */
export function movePreparation(saved: SavedSession, data: DatasetSummary): Preparation {
  const newKey = keyMover(saved, data);
  const all = (keys: string[]) => keys.map(newKey).filter(Boolean);
  const before = saved.preparation ?? NO_PREPARATION;
  return {
    ...before,
    missing: before.missing.map((m) => ({ ...m, column: newKey(m.column) })).filter((m) => m.column),
    codings: before.codings.map((c) => ({ ...c, columns: all(c.columns) })).filter((c) => c.columns.length > 0),
    axes: before.axes.map((a) => ({ ...a, items: all(a.items), reversed: all(a.reversed) })).filter((a) => a.items.length > 1),
  };
}

/** Moves choices to a changed file by column name. A column that is gone, or whose kind of answer changed, is asked again. */
export function moveChoices(saved: SavedSession, data: DatasetSummary): Choices {
  const newKey = keyMover(saved, data);
  const { choices } = saved;
  const moved = <T,>(entries: Record<string, T>, rename: (k: string) => string) =>
    Object.fromEntries(Object.entries(entries).map(([k, v]) => [rename(k), v]).filter(([k]) => k !== "")) as Record<string, T>;
  return {
    ...choices,
    outcome: newKey(choices.outcome),
    group: newKey(choices.group),
    chosen: choices.chosen.map(newKey).filter(Boolean),
    roles: moved(choices.roles, newKey),
    noAnswer: moved(choices.noAnswer, (id) => {
      const [key, value] = id.split(":");
      return newKey(key) && `${newKey(key)}:${value}`;
    }),
  };
}

/** Drops choices of columns that no longer exist, such as an axis the person deleted. */
export function keepKnown(choices: Choices, data: DatasetSummary): Choices {
  const known = new Set(data.columns.map((c) => c.key));
  const keep = (key: string) => (known.has(key) ? key : "");
  return { ...choices, outcome: keep(choices.outcome), group: keep(choices.group), chosen: choices.chosen.filter((k) => known.has(k)) };
}

const amounts = (...keys: string[]): Record<string, Role> => Object.fromEntries(keys.map((k) => [k, "amount" as const]));

/** Questions to try on the sample questionnaire. Its columns never change, so keys are safe here. */
export const EXAMPLES: { id: "gender" | "year" | "reliability" | "relationship" | "describe"; choices: Choices }[] = [
  { id: "describe", choices: { ...NO_CHOICES, chosen: ["V1", "V2", "V3", "V19"], roles: amounts("V2", "V19"), noAnswer: { "V2:99": true } } },
  { id: "gender", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V1", paired: false, roles: amounts("V19") } },
  { id: "year", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V3", paired: false, roles: amounts("V19") } },
  { id: "relationship", choices: { ...NO_CHOICES, kind: "correlation", chosen: ["V17", "V19"], roles: amounts("V17", "V19") } },
  { id: "reliability", choices: { ...NO_CHOICES, kind: "reliability", chosen: ["V9", "V10", "V11", "V12"] } },
];
