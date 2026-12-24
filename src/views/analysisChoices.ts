import type { AnalysisKind, CorrelationMethod, DataAnalysisRequest, DataColumn, DatasetSummary } from "../types/dataAnalysis";

export const KINDS: AnalysisKind[] = ["descriptives", "compare_groups", "correlation", "regression", "reliability"];
export type Role = "amount" | "code";

/** Everything the person chooses for one analysis. Columns are named by key ("V1"). */
export interface Choices {
  kind: AnalysisKind;
  outcome: string;
  group: string;
  chosen: string[];
  method: CorrelationMethod;
  completeRows: boolean;
  /** Regression with HC3 standard errors. */
  robust: boolean;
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
  robust: false,
  paired: null,
  roles: {},
  noAnswer: {},
};

export const groupOptions = (columns: DataColumn[], outcome: string) =>
  columns.filter((c) => c.key !== outcome && c.valid > 0 && c.distinct >= 2 && c.distinct <= 20);

/** What the form shows for these choices, and the request they make once nothing is left to answer. */
export function readChoices(data: DatasetSummary, choices: Choices) {
  const { kind, outcome, group, chosen, method, completeRows, robust, paired, roles, noAnswer } = choices;
  const { columns } = data;
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const single = kind === "compare_groups" || kind === "regression";
  const many = kind !== "compare_groups";
  const numeric = columns.filter((c) => c.kind === "numeric");
  const listed = kind === "correlation" || kind === "reliability" ? numeric : columns;
  const options = listed.filter((c) => c.valid > 0 && !(kind === "regression" && c.key === outcome));
  const variables = many ? chosen.filter((k) => options.some((c) => c.key === k)) : [];
  const used = [...(single && outcome ? [outcome] : []), ...(kind === "compare_groups" && group ? [group] : []), ...variables]
    .map((k) => byKey.get(k))
    .filter((c): c is DataColumn => c !== undefined);

  // Reliability items are scores by definition, and a grouping column is a category by definition.
  const askRole = kind === "reliability" ? [] : used.filter((c) => c.kind === "numeric" && c.categorical && !(kind === "compare_groups" && c.key === group));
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
          robust: kind === "regression" && robust,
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
  showResult: boolean;
  autoUpdate: boolean;
  savedAt: string;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");

/** Saved work that this version of the app cannot read counts as no saved work. */
export function readSession(raw: unknown): SavedSession | null {
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.source) || !isObject(raw.choices) || !isStrings(raw.columns)) return null;
  const { source, choices } = raw;
  const known = source.type === "file" ? typeof source.path === "string" : source.type === "sample";
  const usable =
    KINDS.some((k) => k === choices.kind) && isStrings(choices.chosen) && isObject(choices.roles) && isObject(choices.noAnswer);
  if (!known || !usable || typeof raw.fileName !== "string" || typeof raw.savedAt !== "string") return null;
  return { ...raw, choices: { ...NO_CHOICES, ...choices } } as unknown as SavedSession;
}

export const isSameData = (saved: SavedSession, data: DatasetSummary) =>
  saved.sha256 === data.sha256 && saved.columns.length === data.columns.length && saved.columns.every((n, i) => n === data.columns[i].name);

/** Moves choices to a changed file by column name. A column that is gone, or whose kind of answer changed, is asked again. */
export function moveChoices(saved: SavedSession, data: DatasetSummary): Choices {
  const newKey = (old: string): string => {
    const name = saved.columns[Number(old.slice(1)) - 1];
    return data.columns.find((c) => c.name === name)?.key ?? "";
  };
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

const amounts = (...keys: string[]): Record<string, Role> => Object.fromEntries(keys.map((k) => [k, "amount" as const]));

/** Questions to try on the sample questionnaire. Its columns never change, so keys are safe here. */
export const EXAMPLES: { id: "gender" | "year" | "reliability" | "relationship" | "describe"; choices: Choices }[] = [
  { id: "describe", choices: { ...NO_CHOICES, chosen: ["V1", "V2", "V3", "V19"], roles: amounts("V2", "V19"), noAnswer: { "V2:99": true } } },
  { id: "gender", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V1", paired: false, roles: amounts("V19") } },
  { id: "year", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V3", paired: false, roles: amounts("V19") } },
  { id: "relationship", choices: { ...NO_CHOICES, kind: "correlation", chosen: ["V17", "V19"], roles: amounts("V17", "V19") } },
  { id: "reliability", choices: { ...NO_CHOICES, kind: "reliability", chosen: ["V9", "V10", "V11", "V12"] } },
];
