import { MAX_MAP_NODES, claimsOf, readMap, rolesOf, type CauseGraph, type MapArrow } from "./causeMap";
import type { AnalysisKind, CauseMapRecord, CorrelationMethod, DataAnalysisRequest, DataColumn, DatasetSummary, Preparation } from "../types/dataAnalysis";

/** The analyses to choose from. A question ("ask") is put to a result instead. */
export const KINDS: Exclude<AnalysisKind, "ask">[] = ["descriptives", "item_table", "compare_groups", "correlation", "regression", "mediation", "moderation", "cause_map", "reliability"];
export const isModel = (kind: AnalysisKind): kind is "mediation" | "moderation" => kind === "mediation" || kind === "moderation";
/** Kinds that the optional AI cannot suggest, because they have parts that a suggestion cannot name yet. */
export const isBuilt = (kind: AnalysisKind): kind is "mediation" | "moderation" | "cause_map" => isModel(kind) || kind === "cause_map";
/** Mirrors the limits in `data_analysis.rs`. */
export const MAX_MEDIATORS = { parallel: 10, serial: 4 };
export type Role = "amount" | "code";

/** The person's drawing. The ids are column keys, or "H1", "H2"... for causes that are not in the file. */
export interface MapChoice {
  nodes: { id: string; x: number; y: number; name?: string }[];
  arrows: MapArrow[];
  /** The columns to hold constant, where the drawing leaves a choice. */
  hold: string[] | null;
}
export const NO_MAP: MapChoice = { nodes: [], arrows: [], hold: null };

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
  /** The factor whose relationship with `outcome` a model explains. */
  focal: string;
  /** In the order chosen, which matters when `serial`. */
  mediators: string[];
  moderator: string;
  /** Columns held constant in a model. */
  covariates: string[];
  serial: boolean;
  /** HC3 standard errors. One choice for regression, mediation and moderation. */
  robust: boolean;
  map: MapChoice;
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
  focal: "",
  mediators: [],
  moderator: "",
  covariates: [],
  serial: false,
  robust: false,
  map: NO_MAP,
};

export const groupOptions = (columns: DataColumn[], outcome: string) =>
  columns.filter((c) => c.key !== outcome && c.valid > 0 && c.distinct >= 2 && c.distinct <= 20);

/** The model of the form: only columns that can take their place, none of them twice. */
function readModel(columns: DataColumn[], choices: Choices) {
  const usable = columns.filter((c) => c.valid > 0 && c.distinct > 1);
  const numeric = usable.filter((c) => c.kind === "numeric");
  const pick = (key: string, from: DataColumn[]) => (from.some((c) => c.key === key) ? key : "");
  const without = (list: DataColumn[], ...keys: string[]) => list.filter((c) => !keys.includes(c.key));
  const outcomes = numeric.filter((c) => c.distinct > 2);
  const outcome = pick(choices.outcome, outcomes);
  // A factor gives one number per path, so words fit only when there are two of them.
  const focals = without(usable, outcome).filter((c) => c.kind === "numeric" || c.distinct === 2);
  const focal = pick(choices.focal, focals);
  const mediation = choices.kind === "mediation";
  const between = without(numeric, outcome, focal).filter((c) => c.distinct > 2);
  const mediators = mediation ? choices.mediators.filter((k) => between.some((c) => c.key === k)) : [];
  const moderators = without(usable, outcome, focal).filter((c) => c.kind === "numeric" || c.distinct <= 20);
  const moderator = mediation ? "" : pick(choices.moderator, moderators);
  const others = without(usable, outcome, focal, moderator, ...mediators).filter((c) => c.kind === "numeric" || c.distinct <= 20);
  const covariates = choices.covariates.filter((k) => others.some((c) => c.key === k));
  const serial = choices.serial && mediators.length > 1;
  const tooMany = mediators.length > (serial ? MAX_MEDIATORS.serial : MAX_MEDIATORS.parallel);
  return {
    outcome, outcomes, focal, focals, mediators, between, moderator, moderators, covariates, others, serial, tooMany,
    complete: Boolean(outcome && focal && (mediation ? mediators.length > 0 && !tooMany : moderator)),
  };
}

const isHidden = (id: string) => id.startsWith("H");

/** The drawing without the columns in `gone`. */
function cutMap(map: MapChoice, keep: (id: string) => boolean): MapChoice {
  return {
    nodes: map.nodes.filter((n) => keep(n.id)),
    arrows: map.arrows.filter((a) => keep(a.from) && keep(a.to)),
    hold: map.hold?.every(keep) ? map.hold : null,
  };
}

/** The cause map of the form: what is drawn, what may be added, and what the drawing says. */
function readCauseMap(columns: DataColumn[], choices: Choices) {
  const usable = columns.filter((c) => c.valid > 0 && c.distinct > 1 && (c.kind === "numeric" || c.distinct <= 20));
  const map = cutMap(choices.map, (id) => isHidden(id) || usable.some((c) => c.key === id));
  const drawn = (key: string, from: DataColumn[]) => (from.some((c) => c.key === key) && map.nodes.some((n) => n.id === key) ? key : "");
  const outcomes = usable.filter((c) => c.kind === "numeric" && c.distinct > 2);
  const outcome = drawn(choices.outcome, outcomes);
  const focals = usable.filter((c) => c.key !== outcome && (c.kind === "numeric" || c.distinct === 2));
  const focal = drawn(choices.focal, focals);
  const graph: CauseGraph = { nodes: map.nodes.map((n) => n.id), arrows: map.arrows, hidden: map.nodes.map((n) => n.id).filter(isHidden) };
  const answer = focal && outcome ? readMap(graph, focal, outcome) : null;
  const chosen = answer?.sets.find((s) => s.hold.join() === map.hold?.join()) ?? answer?.sets[0] ?? null;
  return {
    map, graph, outcomes, outcome, focals, focal, answer, chosen,
    others: usable.filter((c) => !map.nodes.some((n) => n.id === c.key)),
    full: map.nodes.length >= MAX_MAP_NODES,
    roles: chosen ? rolesOf(graph, focal, outcome, chosen) : {},
    complete: chosen !== null,
  };
}

function mapRecord({ map, graph, focal, outcome, chosen }: ReturnType<typeof readCauseMap>): CauseMapRecord | null {
  if (!chosen) return null;
  const place = (id: string) => graph.nodes.indexOf(id);
  return {
    nodes: map.nodes.map((n) => ({ name: n.name ?? n.id, hidden: isHidden(n.id), x: n.x, y: n.y })),
    arrows: map.arrows.map((a) => [place(a.from), place(a.to)]),
    focal: place(focal),
    outcome: place(outcome),
    held: chosen.hold.map(place),
    lacking: chosen.lacking.map(place),
    claims: claimsOf(graph).map((c) => [c.a, c.b, ...c.given].map(place)),
  };
}

/** What the form shows for these choices, and the request they make once nothing is left to answer. */
export function readChoices(data: DatasetSummary, choices: Choices) {
  const { kind, group, chosen, method, completeRows, paired, roles, noAnswer } = choices;
  const { columns } = data;
  const model = isModel(kind) ? readModel(columns, choices) : null;
  const cause = kind === "cause_map" ? readCauseMap(columns, choices) : null;
  const outcome = model ? model.outcome : cause ? cause.outcome : choices.outcome;
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const single = kind === "compare_groups" || kind === "regression";
  const many = kind !== "compare_groups" && !model && !cause;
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
  const variables = cause ? (cause.chosen?.hold ?? []) : model ? model.covariates : many ? chosen.filter((k) => options.some((c) => c.key === k)) : [];
  const used = [...((single || model) && outcome ? [outcome] : []), ...(model ? [model.focal, ...model.mediators, model.moderator] : []), ...(kind === "compare_groups" && group ? [group] : []), ...(cause ? cause.graph.nodes : variables)]
    .map((k) => byKey.get(k))
    .filter((c): c is DataColumn => c !== undefined);

  // Reliability items are scores by definition, and a grouping column is a category by definition.
  // Columns made during preparation are amounts: the person gave their numbers.
  const askRole = kind === "reliability" ? [] : used.filter((c) => c.kind === "numeric" && c.categorical && !c.origin && !(kind === "compare_groups" && c.key === group));
  const suspects = used.flatMap((c) => c.suspectCodes.map((value) => ({ column: c, value, id: `${c.key}:${value}` })));
  const enough = cause
    ? cause.complete
    : model
      ? model.complete
      : kind === "compare_groups"
        ? Boolean(outcome && group) && paired === false
        : variables.length >= (kind === "correlation" || kind === "reliability" ? 2 : 1) && (kind !== "regression" || Boolean(outcome));

  const request: DataAnalysisRequest | null =
    enough && askRole.every((c) => roles[c.key])
      ? {
          token: data.token,
          analysis: kind,
          outcome: single || model || cause ? outcome : null,
          group: kind === "compare_groups" ? group : null,
          variables,
          method,
          completeRows: kind === "correlation" && completeRows,
          robust: (Boolean(model) || kind === "regression") && choices.robust,
          categories: askRole.filter((c) => roles[c.key] === "code").map((c) => c.key),
          missingCodes: suspects.filter((s) => noAnswer[s.id]).map((s) => ({ column: s.column.key, value: s.value })),
          model: model && { focal: model.focal, mediators: model.mediators, moderator: model.moderator || null, serial: model.serial },
          map: cause && mapRecord(cause),
        }
      : null;

  return { single, many, model, cause, numeric, listed, options, variables, askRole, suspects, request };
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
    KINDS.some((k) => k === choices.kind) && isStrings(choices.chosen) && isObject(choices.roles) && isObject(choices.noAnswer) &&
    [choices.mediators, choices.covariates].every((list) => list === undefined || isStrings(list));
  const drawing = choices.map;
  const drawn =
    drawing === undefined ||
    (isObject(drawing) && Array.isArray(drawing.nodes) && Array.isArray(drawing.arrows) &&
      drawing.nodes.every((n) => isObject(n) && typeof n.id === "string" && typeof n.x === "number" && typeof n.y === "number") &&
      drawing.arrows.every((a) => isObject(a) && typeof a.from === "string" && typeof a.to === "string") &&
      (drawing.hold === null || isStrings(drawing.hold)));
  if (!known || !usable || !drawn || typeof raw.fileName !== "string" || typeof raw.savedAt !== "string") return null;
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

function moveMap(map: MapChoice, newKey: (old: string) => string): MapChoice {
  const move = (id: string) => (isHidden(id) ? id : newKey(id));
  const moved = {
    nodes: map.nodes.map((n) => ({ ...n, id: move(n.id) })),
    arrows: map.arrows.map((a) => ({ from: move(a.from), to: move(a.to) })),
    hold: map.hold && map.hold.map(move),
  };
  return cutMap(moved, Boolean);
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
    focal: newKey(choices.focal),
    mediators: choices.mediators.map(newKey).filter(Boolean),
    moderator: newKey(choices.moderator),
    covariates: choices.covariates.map(newKey).filter(Boolean),
    map: moveMap(choices.map, newKey),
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
  const all = (keys: string[]) => keys.filter((k) => known.has(k));
  return {
    ...choices,
    outcome: keep(choices.outcome),
    group: keep(choices.group),
    chosen: all(choices.chosen),
    focal: keep(choices.focal),
    mediators: all(choices.mediators),
    moderator: keep(choices.moderator),
    covariates: all(choices.covariates),
    map: cutMap(choices.map, (id) => isHidden(id) || known.has(id)),
  };
}

const amounts = (...keys: string[]): Record<string, Role> => Object.fromEntries(keys.map((k) => [k, "amount" as const]));

/** Questions to try on the sample questionnaire. Its columns never change, so keys are safe here. */
export const EXAMPLES: { id: "gender" | "year" | "reliability" | "relationship" | "describe" | "mediation" | "moderation" | "cause_map"; choices: Choices }[] = [
  { id: "describe", choices: { ...NO_CHOICES, chosen: ["V1", "V2", "V3", "V19"], roles: amounts("V2", "V19"), noAnswer: { "V2:99": true } } },
  { id: "gender", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V1", paired: false, roles: amounts("V19") } },
  { id: "year", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V3", paired: false, roles: amounts("V19") } },
  { id: "relationship", choices: { ...NO_CHOICES, kind: "correlation", chosen: ["V17", "V19"], roles: amounts("V17", "V19") } },
  {
    id: "mediation",
    choices: { ...NO_CHOICES, kind: "mediation", outcome: "V19", focal: "V17", mediators: ["V18"], roles: amounts("V17", "V18", "V19") },
  },
  {
    id: "moderation",
    choices: { ...NO_CHOICES, kind: "moderation", outcome: "V19", focal: "V17", moderator: "V1", roles: amounts("V17", "V19") },
  },
  {
    id: "cause_map",
    choices: {
      ...NO_CHOICES,
      kind: "cause_map",
      outcome: "V19",
      focal: "V17",
      roles: amounts("V17", "V18", "V19"),
      map: {
        nodes: [
          { id: "V17", x: 90, y: 220 },
          { id: "V19", x: 670, y: 220 },
          { id: "V3", x: 380, y: 60 },
          { id: "V18", x: 380, y: 370 },
          { id: "V1", x: 650, y: 60 },
        ],
        arrows: [
          { from: "V17", to: "V19" },
          { from: "V3", to: "V17" },
          { from: "V3", to: "V19" },
          { from: "V17", to: "V18" },
          { from: "V18", to: "V19" },
          { from: "V1", to: "V19" },
        ],
        hold: null,
      },
    },
  },
  { id: "reliability", choices: { ...NO_CHOICES, kind: "reliability", chosen: ["V9", "V10", "V11", "V12"] } },
];
