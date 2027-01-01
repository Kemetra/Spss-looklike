import { MAX_MAP_NODES, claimsOf, readMap, rolesOf, type CauseGraph, type MapArrow } from "./causeMap";
import { LEVELS } from "../look";
import type { AnalysisKind, AnalysisQuestion, Axis, CauseMapRecord, ChangeKind, Construct, CorrelationMethod, DataAnalysisRequest, DataAnalysisResult, DataColumn, DatasetSummary, Design, Details, Factoring, FollowUpKind, Mend, Preparation, RatingTask, Reading, RouteArrow, ShakeRecord, Structure } from "../types/dataAnalysis";
import { DEFAULT_SEED, readSeed } from "./chosenSettings";
import { mayBeCodes } from "./codedNumbers";
import { codebookOf } from "./codebook";
import { chosenWords, type ChosenWords } from "./followWords";
import { calledBeside, isMend } from "./mends";
import { isMore, readMore } from "./moreChoices";
import { takes, tasksOf } from "./register";
import { NEEDS } from "./studyDesign";
import { MAX_PARTS, NO_THEORY, groupTargets, moveTheories, readTheories, sameTheory, saysSomething, toTheory, type TheoryChoices } from "./theories";

/** The analyses to choose from. A follow-up is put to a result instead. */
export const KINDS: Exclude<AnalysisKind, FollowUpKind | "published" | "joined">[] = ["descriptives", "item_table", "compare_groups", "repeated", "mixed_design", "known_number", "association", "many_choices", "weighted", "who_missing", "answer_map", "preferences", "choices", "correlation", "partial", "outcomes", "manova", "pair_links", "regression", "blocks", "mediation", "moderation", "pls", "sem", "fairness", "method_bias", "theories", "cause_map", "nested", "growth", "trend_change", "missing_answers", "clusters", "profiles", "readers", "agreement", "importance", "turning", "must_have", "recipes", "logistic", "many_answers", "counts", "waiting", "factorial", "reliability", "steadiness", "test_items", "find_factors", "raters", "answer_signs"];
export type FurtherKind = "nested" | "growth" | "missing_answers" | "profiles" | "readers";
const FURTHER: readonly AnalysisKind[] = ["nested", "growth", "missing_answers", "profiles", "readers"] satisfies FurtherKind[];
export const isFurther = (kind: AnalysisKind): kind is FurtherKind => FURTHER.includes(kind);
/** Kinds that have one main factor, and columns held constant beside it. */
export const isModel = (kind: AnalysisKind): kind is "mediation" | "moderation" | "agreement" | "turning" =>
  kind === "mediation" || kind === "moderation" || kind === "agreement" || kind === "turning";
const isStructural = (kind: AnalysisKind) => kind === "pls" || kind === "sem" || kind === "fairness" || kind === "method_bias";
export const MAX_MEDIATORS = { parallel: takes("mediation", "mediators").most, serial: takes("mediation", "chain").most };
export const MAX_CONSTRUCTS = takes("pls", "axes").most;
/** Arrows of one model that change with an axis. */
export const MAX_MODERATIONS = takes("pls", "moderations").most;
export const MAX_SHARES = takes("importance", "columns").most;
export const MIN_SIGN_ITEMS = takes("answer_signs", "columns").least;
/** The most groups of one column where two columns are read together. */
const MAX_CELL_GROUPS = 10;
/** Fewer different values than this cannot show a turning point. */
const MIN_TURN_VALUES = 5;
export const MAX_HIDDEN_GROUPS = takes("profiles", "kinds").most;
export const MAX_COMPARED = 6;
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
export interface Choices extends TheoryChoices {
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
  /** Mediation: the column that may change the strength of the route, and the arrows that it changes. */
  changer: string;
  moderates: RouteArrow[];
  /** Columns held constant in a model. */
  covariates: string[];
  serial: boolean;
  /** HC3 standard errors. One choice for regression, mediation and moderation. */
  robust: boolean;
  /** People inside places: errors that take each place as one piece. A choice of its own, so that a tick for HC3 never asks for it. */
  byPlace: boolean;
  /** The parts of a PLS-SEM or CB-SEM model. */
  constructs: Construct[];
  paths: Structure["paths"];
  /** PLS-SEM only: the second construct changes the arrow from the first to the third. */
  moderations: NonNullable<Structure["moderations"]>;
  /** CB-SEM only: pairs of items whose errors may be correlated. */
  errors: [string, string][];
  /** CB-SEM only: pairs of axes whose unexplained parts may go together. */
  rests: NonNullable<Structure["rests"]>;
  /** `fairness` only: items that may differ between the groups. */
  released: string[];
  /** The groups of `fairness`, or two groups whose PLS-SEM models are compared; empty for one model of everybody. */
  modelGroup: string;
  /** CB-SEM with arrows only: groups whose relationships are compared after the model of everybody; empty for no comparison. */
  semGroup: string;
  /** Compare ranks instead of averages. */
  ranks: boolean;
  scheffe: boolean;
  /** Two columns of categories: whether they are one question asked twice of the same people. */
  askedTwice: boolean | null;
  /** People inside places: look at a factor within places and between them. */
  split: boolean;
  /** When each column was measured, as typed. Without an entry, the place in the order counts from 0. */
  times: Record<string, string>;
  /** The second list of `growth`, `missing_answers` and `profiles`. */
  others: string[];
  /** For `readers`: the second person's column beside each column of the first. */
  partners: Record<string, string>;
  /** How many hidden groups; null for as many as fit best. */
  count: number | null;
  map: MapChoice;
  /** The smallest difference, or correlation, that matters to the person, as typed. */
  matters: string;
  /** Logistic regression: the value of the answer that is asked about; empty for the last one. */
  event: string;
  /** The second grouping column; empty for one. */
  second: string;
  /** How many axes to look for, as typed; empty to let parallel analysis suggest it. */
  factorCount: string;
  extraction: Factoring["extraction"];
  rotation: Factoring["rotation"];
  /** What finds the number of axes when none is typed. */
  countRule: "parallel" | "eigenvalue";
  /** Loadings below this many hundredths are left blank in the table; 0 shows all. */
  hideBelow: number;
  /** 10,000 samples behind the intervals of a model instead of 5,000. */
  manySamples: boolean;
  /** How many words for the mean of an item or an axis; empty for as many as the scale has answers. */
  levels: "" | "3" | "5" | "7" | "none";
  /** Moderation: at the mean of the moderator and one standard deviation around it, instead of percentiles. */
  aroundMean: boolean;
  /** Mediation: the routes against each other. */
  contrasts: boolean;
  /** Descriptives: skewness, kurtosis and the tests of a normal shape. */
  shape: boolean;
  /** The models: how sure the intervals are, in percent. */
  level: (typeof LEVELS)[number];
  /** The models: bootstrap intervals corrected for bias. */
  corrected: boolean;
  /** The models: where the drawing of samples starts, as typed; empty for the start of the app. */
  seed: string;
  /** PLS-SEM: tests to one side. */
  oneSided: boolean;
  /** PLS-SEM: the factor weighting scheme. */
  factorScheme: boolean;
  /** PLS-SEM, regression and the search for axes: the mean of a column in the place of its missing answers. */
  fillMeans: boolean;
  /** The covariance model: the answers are an order, not numbers with equal steps. */
  ordered: boolean;
  /** The covariance model: everybody who answered at least one item counts. */
  everyone: boolean;
  /** What the judges gave to each thing they judged. */
  rating: RatingTask;
  /** The answers by which an expert accepts an item. */
  accepted: string[];
  /** Which form of an analysis in `moreChoices.ts`. */
  task: string;
  /** A number that is known already, as typed. */
  known: string;
  /** A regression in steps: the step of each factor. */
  steps: Record<string, string>;
  /** The answers of a result from the lowest to the highest, by their texts; empty for the usual order. */
  order: string[];
  /** Whether the person has looked at the order. */
  orderSure: boolean;
  /** The answer that the others are compared with. */
  against: string;
  /** The percentage of each group in the population, as typed, by `shareId`. */
  shares: Record<string, string>;
  /** A test: the value of the right answer of each item. */
  right: Record<string, string>;
  /** Recipes: the three marks of each amount as typed, kept as "V3:0" to "V3:2". */
  marks: Record<string, string>;
  /** Recipes: the value of the answer that belongs to the set of a category. */
  members: Record<string, string>;
  /** Recipes: whether the presence of a factor should help; missing means that it should. */
  expected: Record<string, boolean>;
  /** Recipes, as typed: how often a combination must lead to the result, in percent, and the fewest people. */
  cut: string;
  least: string;
}
export const RATING_TASKS = tasksOf("raters") as RatingTask[];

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
  changer: "",
  moderates: ["first"],
  covariates: [],
  serial: false,
  robust: false,
  byPlace: false,
  constructs: [],
  paths: [],
  moderations: [],
  errors: [],
  rests: [],
  released: [],
  modelGroup: "",
  semGroup: "",
  theoryAbout: "groups",
  theories: [NO_THEORY, NO_THEORY],
  ranks: false,
  scheffe: false,
  askedTwice: null,
  split: false,
  times: {},
  others: [],
  partners: {},
  count: null,
  map: NO_MAP,
  matters: "",
  event: "",
  second: "",
  factorCount: "",
  extraction: "axis",
  rotation: "promax",
  countRule: "parallel",
  hideBelow: 0,
  manySamples: false,
  levels: "",
  aroundMean: false,
  contrasts: false,
  shape: false,
  level: 95,
  corrected: false,
  seed: "",
  oneSided: false,
  factorScheme: false,
  fillMeans: false,
  ordered: false,
  everyone: false,
  rating: "names",
  accepted: [],
  task: "",
  known: "",
  steps: {},
  order: [],
  orderSure: false,
  against: "",
  shares: {},
  right: {},
  marks: {},
  members: {},
  expected: {},
  cut: "",
  least: "",
};

/** No analysis was chosen yet. */
export const isBlank = ({ kind, outcome, group, chosen }: Choices) => kind === NO_CHOICES.kind && !outcome && !group && chosen.length === 0;

export const groupOptions = (columns: DataColumn[], outcome: string) =>
  columns.filter((c) => c.key !== outcome && c.valid > 0 && c.distinct >= 2 && c.distinct <= 20);

/** Columns that can say where each person belongs: a class, a school, a company. Several people must share an answer. */
export const placeOptions = (columns: DataColumn[], outcome: string) =>
  columns.filter((c) => c.key !== outcome && c.distinct >= 2 && c.distinct <= c.valid / 1.5 && (!c.origin || c.origin.type === "coded"));

/** Columns that hold a judgement about each case: a category, not an amount. */
const judgedColumns = (columns: DataColumn[]) => columns.filter((c) => c.valid > 0 && c.categorical && c.distinct <= 20);

/** The second person's column: the chosen one, or the one that the app made for them. */
export const partnerOf = (partners: Choices["partners"], key: string, options: DataColumn[]) => {
  const own = partners[key] ?? (key.startsWith("T") ? `U${key.slice(1)}` : key.endsWith("a") ? `${key.slice(0, -1)}b` : "");
  return options.some((c) => c.key === own) ? own : "";
};

/** The time of a column that has none typed: 0, 1, 2... in the order chosen. */
export const timeOf = (times: Choices["times"], key: string, place: number) => times[key] ?? String(place);

/** What the form of a later analysis shows besides its first list of columns. */
function readFurther(columns: DataColumn[], choices: Choices, outcome: string, variables: string[]) {
  const { kind } = choices;
  if (kind === "readers") {
    const options = judgedColumns(columns).filter((c) => !variables.includes(c.key));
    const partners = variables.map((k) => partnerOf(choices.partners, k, options));
    return {
      options, others: partners.filter(Boolean), partners, times: [], timesWrong: false, split: false, count: null,
      tooMany: variables.length > takes(kind, "columns").most,
      unpaired: partners.includes(""),
      samePartner: new Set(partners.filter(Boolean)).size < partners.filter(Boolean).length,
    };
  }
  const options =
    kind === "nested" ? [] : columns.filter((c) => c.valid > 0 && c.distinct > 1 && (c.kind === "numeric" || c.distinct <= 20) && c.key !== outcome && !variables.includes(c.key));
  const others = choices.others.filter((k) => options.some((c) => c.key === k));
  const typed = kind === "growth" ? variables.map((k, i) => timeOf(choices.times, k, i)) : [];
  const times = typed.map((t) => (t.trim() === "" ? NaN : Number(t)));
  return {
    options, others, times, partners: [], unpaired: false, samePartner: false,
    timesWrong: times.some((t, i) => !Number.isFinite(t) || (i > 0 && t <= times[i - 1])),
    tooMany: variables.length + others.length > takes(kind, kind === "nested" ? "columns" : "together").most,
    /** Only an amount or a category that differs inside places can be looked at in both ways. */
    split: kind === "nested" && variables.length > 0 && choices.split,
    count: kind === "profiles" ? choices.count : null,
  };
}

/** Columns that sort people into a few categories. Scores and differences between two people are amounts. */
export const categoryColumns = (columns: DataColumn[]) =>
  groupOptions(columns, "").filter((c) => c.origin === null || ["coded", "reversed", "theme"].includes(c.origin.type));

export const ROUTE_ARROWS: readonly RouteArrow[] = ["first", "last", "direct"];
/** A direct relationship that changes alone leaves the mediation as it is. */
export const changesRoute = (arrows: readonly RouteArrow[]) => arrows.includes("first") || arrows.includes("last");

/** The model of the form: only columns that can take their place, none of them twice. */
function readModel(columns: DataColumn[], choices: Choices) {
  const usable = columns.filter((c) => c.valid > 0 && c.distinct > 1);
  const numeric = usable.filter((c) => c.kind === "numeric");
  const pick = (key: string, from: DataColumn[]) => (from.some((c) => c.key === key) ? key : "");
  const without = (list: DataColumn[], ...keys: string[]) => list.filter((c) => !keys.includes(c.key));
  const outcomes = numeric.filter((c) => c.distinct > 2);
  const outcome = pick(choices.outcome, outcomes);
  // A factor gives one number per path, so words fit only when there are two of them.
  const { kind } = choices;
  const focals = without(usable, outcome).filter((c) =>
    kind === "agreement" ? c.kind === "numeric" && c.distinct > 2 : kind === "turning" ? c.kind === "numeric" && c.distinct >= MIN_TURN_VALUES : c.kind === "numeric" || c.distinct === 2,
  );
  const focal = pick(choices.focal, focals);
  const mediation = kind === "mediation";
  const between = without(numeric, outcome, focal).filter((c) => c.distinct > 2);
  const mediators = mediation ? choices.mediators.filter((k) => between.some((c) => c.key === k)) : [];
  const moderators = without(usable, outcome, focal).filter((c) => (kind === "agreement" ? c.kind === "numeric" && c.distinct > 2 : c.kind === "numeric" || c.distinct <= 20));
  const moderator = mediation || kind === "turning" ? "" : pick(choices.moderator, moderators);
  const serial = choices.serial && mediators.length > 1;
  // One number says how much a route changes, so words fit only when there are two of them.
  const changers = mediation && !serial ? without(usable, outcome, focal, ...mediators).filter((c) => c.kind === "numeric" || c.distinct === 2) : [];
  const changer = pick(choices.changer, changers);
  const moderates = changer ? ROUTE_ARROWS.filter((a) => choices.moderates.includes(a)) : [];
  const others = without(usable, outcome, focal, moderator, changer, ...mediators).filter((c) => c.kind === "numeric" || c.distinct <= 20);
  const covariates = choices.covariates.filter((k) => others.some((c) => c.key === k));
  const tooMany = mediators.length > (serial ? MAX_MEDIATORS.serial : MAX_MEDIATORS.parallel);
  return {
    outcome, outcomes, focal, focals, mediators, between, moderator, moderators, changer, changers, moderates, covariates, others, serial, tooMany,
    complete: Boolean(outcome && focal && (mediation ? mediators.length > 0 && !tooMany && (!changer || changesRoute(moderates)) : kind === "turning" || moderator)),
  };
}

/** Whether arrows lead from one construct to another, directly or through others. */
export function leadsTo(paths: Structure["paths"], from: number, to: number): boolean {
  const seen = new Set([from]);
  for (const at of seen) for (const [a, b] of paths) if (a === at) seen.add(b);
  return from !== to && seen.has(to);
}

/** Pairs whose two items are both still in the model, beside another item of their construct. */
export const usablePairs = (errors: Choices["errors"], constructs: Construct[]) => {
  const inside = new Set(constructs.flatMap((c) => (c.items.length > 1 ? c.items : [])));
  return errors.filter((pair) => pair[0] !== pair[1] && pair.every((k) => inside.has(k)));
};

/** Pairs of axes that stand side by side: arrows end in both, and none leads from one to the other. */
export function sideBySide(paths: Structure["paths"], count: number): [number, number][] {
  const explained = Array.from({ length: count }, (_, i) => i).filter((i) => paths.some(([, to]) => to === i));
  return explained.flatMap((a, k) => explained.slice(k + 1).flatMap((b): [number, number][] => (leadsTo(paths, a, b) || leadsTo(paths, b, a) ? [] : [[a, b]])));
}
export const isPair = (pair: readonly number[], a: number, b: number) => pair.includes(a) && pair.includes(b);

/** The PLS-SEM or CB-SEM model of the form: only columns that can be items, each in one construct. */
function readStructure(columns: DataColumn[], { kind, constructs, paths: arrows, moderations: asked, errors, rests, released, modelGroup, semGroup, noAnswer, ordered, everyone }: Choices) {
  const fair = kind === "fairness";
  const bias = kind === "method_bias";
  // These are read from the covariances of the items; only `sem` may have arrows.
  const sem = kind === "sem" || fair || bias;
  /** Only these two can calculate an axis that is made of axes. */
  const ofAxes = kind === "pls" || kind === "sem";
  const options = columns.filter((c) => c.kind === "numeric" && c.valid > 0 && c.distinct > 1);
  const taken = new Set<string>();
  const inner = new Set<number>();
  const usable = constructs.map(({ parts, ...c }) => {
    const made = parts && ofAxes;
    const items = made ? [] : c.items.filter((k) => !taken.has(k) && options.some((o) => o.key === k));
    items.forEach((k) => taken.add(k));
    const own = made ? parts.filter((i) => constructs[i] && !constructs[i].parts && !inner.has(i)) : [];
    own.forEach((i) => inner.add(i));
    return { ...c, name: c.name.trim(), items, formative: c.formative && !sem, range: sem || made ? undefined : c.range, ...(made && { parts: own }) };
  });
  // The arrows of an axis inside another one belong to the axis that it is part of.
  const paths = (fair || bias ? [] : arrows).filter((p) => !p.some((i) => inner.has(i)));
  const layered = usable.some((c) => c.parts);
  /** Two axes have one correlation, which cannot give CB-SEM two loadings unless the axis is tied to another one. */
  const twoAlone = sem && inner.size === 2 && usable.length === 3 ? (usable.find((c) => c.parts)?.name ?? "") : "";
  /** The method for answers taken as an order knows no axis that is made of axes. */
  const noOrder = kind === "sem" && layered && ordered;
  const beside = kind === "sem" ? sideBySide(paths, usable.length) : [];
  const joins = (from: number, to: number) => paths.some(([a, b]) => a === from && b === to);
  const moderations = sem ? [] : asked.filter(([from, by, to]) => joins(from, to) && joins(by, to));
  // Two groups are compared by their arrows alone.
  const single = layered || moderations.length > 0;
  /** Why the relationships of a covariance model cannot be compared between groups; "no" where nobody would ask. */
  const noCompare = kind !== "sem" || paths.length === 0 ? "no" : layered ? "parts_with_groups" : ordered ? "groups_with_order" : everyone ? "groups_with_everyone" : null;
  // Columns with two answers, or a few for `fairness` and the covariance model, not counting codes that may stand for no answer.
  const groups = categoryColumns(columns).filter((c) => {
    const real = c.answers.filter((a) => !noAnswer[`${c.key}:${a.value}`] && !c.suspectCodes.includes(a.value));
    return real.length >= 2 && real.length <= (sem ? MAX_COMPARED : 2) && !taken.has(c.key);
  });
  const wanted = kind === "sem" ? (noCompare === null ? semGroup : "") : bias ? "" : modelGroup;
  const group = !single && groups.some((c) => c.key === wanted) ? wanted : "";
  const unfinished = usable.some((c) => (c.parts ? c.parts.length < 2 : c.items.length === 0) || c.name === "");
  const alone = usable.filter((_, i) => !inner.has(i) && !paths.some((p) => p.includes(i))).map((c) => c.name);
  const names = usable.map((c) => c.name);
  const sameName = new Set(names).size < names.length;
  // Without arrows CB-SEM is a confirmatory factor analysis, which also works for one construct.
  const free = fair ? released.filter((k) => taken.has(k)) : [];
  /** The groups are lined up by the items that are equal in them: two for each axis. */
  const fewEqual = fair ? usable.filter((c) => c.items.length > 0 && c.items.filter((k) => !free.includes(k)).length < 2).map((c) => c.name) : [];
  const enough = usable.length >= takes(kind, "axes").least && (bias ? taken.size > 2 : fair ? fewEqual.length === 0 && group !== "" : sem || alone.length === 0);
  return { sem, fair, bias, ofAxes, layered, twoAlone, noOrder, single, moderations, inner, released: free, fewEqual, constructs: usable, paths, errors: sem && !bias ? usablePairs(errors, usable) : [], beside, rests: beside.filter((p) => rests.some((r) => isPair(r, ...p))), options, unfinished, alone, sameName, groups, group, noCompare, complete: enough && !unfinished && !sameName && !twoAlone && !noOrder };
}

/** The choices without one construct. The arrows of the others keep their ends. */
export const withoutConstruct = ({ constructs, paths, moderations, rests }: Pick<Choices, "constructs" | "paths" | "moderations"> & Partial<Pick<Choices, "rests">>, gone: number) => ({
  constructs: constructs.filter((_, i) => i !== gone).map((c) => (c.parts ? { ...c, parts: c.parts.filter((i) => i !== gone).map((i) => (i > gone ? i - 1 : i)) } : c)),
  paths: paths.filter((p) => !p.includes(gone)).map((p) => p.map((i) => (i > gone ? i - 1 : i)) as [number, number]),
  moderations: moderations.filter((m) => !m.includes(gone)).map((m) => m.map((i) => (i > gone ? i - 1 : i)) as [number, number, number]),
  ...(rests && { rests: rests.filter((p) => !p.includes(gone)).map((p) => p.map((i) => (i > gone ? i - 1 : i)) as [number, number]) }),
});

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

/** The two people of a row, side by side, for each score that both have. */
export function halvesOf({ joined, columns }: Pick<DatasetSummary, "joined" | "columns">): { name: string; keys: [string, string] }[] {
  if (!joined) return [];
  const role = ` (${joined.roles[0]})`;
  return columns.flatMap((c) => {
    const key = /^(S\d+)a$/.exec(c.key)?.[1];
    const other = key && columns.find((o) => o.key === `${key}b`);
    return other && c.valid > 0 && other.valid > 0 ? [{ name: c.name.endsWith(role) ? c.name.slice(0, -role.length) : c.name, keys: [c.key, other.key] }] : [];
  });
}

/** The questions as people answered them. Where two people share a row, each question is listed once. */
export function signItems(data: DatasetSummary): DataColumn[] {
  const { joined, columns } = data;
  return columns.flatMap((c) => {
    if (c.kind !== "numeric") return [];
    if (!joined) return /^[VC]\d+$/.test(c.key) ? [c] : [];
    const key = /^([VC]\d+)a$/.exec(c.key)?.[1];
    const role = ` (${joined.roles[0]})`;
    return key ? [{ ...c, key, name: c.name.endsWith(role) ? c.name.slice(0, -role.length) : c.name }] : [];
  });
}

/** The question behind an item of an axis: a sentence that was reversed is read as it was answered. */
export function questionOf(item: string, items: DataColumn[]): string {
  const key = item.replace(/[abdg]$/, "");
  if (!key.startsWith("R")) return key;
  const coded = `C${key.slice(1)}`;
  return items.some((c) => c.key === coded) ? coded : `V${key.slice(1)}`;
}

/** Where a smallest difference that matters can be asked for: averages and correlations. */
export const asksWhatMatters = ({ kind, ranks }: Pick<Choices, "kind" | "ranks">) =>
  kind === "correlation" || ((kind === "compare_groups" || kind === "repeated") && !ranks);

/** null: nothing was typed. "wrong": it cannot be a smallest difference. */
export function readMatters(choices: Choices): number | null | "wrong" {
  if (!asksWhatMatters(choices) || choices.matters.trim() === "") return null;
  const value = Number(choices.matters);
  return value > 0 && value < (choices.kind === "correlation" ? 1 : Infinity) ? value : "wrong";
}

/** What many theses did in SPSS: the settings its menu offers first, with the rotation that most of them added. */
export const SPSS_WAY = { factorCount: "", countRule: "eigenvalue", extraction: "components", rotation: "varimax" } as const satisfies Partial<Choices>;

const DRAWN = ["mediation", "pls", "sem"];
/** Analyses whose intervals can have another level than 95%. The others have none, or a rule that is made for 95%. */
export const asksLevel = ({ kind, rating }: Pick<Choices, "kind"> & Partial<Pick<Choices, "rating">>) => NEEDS[kind].level && !(kind === "raters" && rating === "experts");

/** Analyses with small choices that most people leave alone. */
export const hasDetails = (choices: Parameters<typeof asksLevel>[0]) => ["descriptives", "item_table", "find_factors"].includes(choices.kind) || asksLevel(choices);

/** What is left of the picked columns once the model is read: a moderator that no longer fits is not in it. */
export type ModelInUse = Pick<Choices, "mediators" | "changer">;

/** Models whose intervals come from drawing the people again. Those of ordered answers, and of a model that keeps everybody, come from the formula. */
export const isDrawn = ({ kind, ordered, everyone }: Pick<Choices, "kind" | "ordered" | "everyone">) => DRAWN.includes(kind) && !(kind === "sem" && (ordered || everyone));

/** Analyses that can go on with the mean of a column in the place of its missing answers. */
export const canFill = ({ kind }: Pick<Choices, "kind">) => ["pls", "regression", "find_factors"].includes(kind);

/** Whether a start was typed that cannot be one. The analysis waits until it is changed. */
export const isSeedWrong = (choices: Choices) => isDrawn(choices) && readSeed(choices.seed) === "wrong";

/** The small choices that this analysis uses and that differ from what the app does by itself; null when there are none. */
export function readDetails(choices: Choices, model: ModelInUse = choices): Details | null {
  const { kind, manySamples, levels, aroundMean, contrasts, shape, level, corrected, oneSided, factorScheme, fillMeans, ordered, everyone } = choices;
  const [drawn, seed] = [isDrawn(choices), readSeed(choices.seed)];
  const found: Details = {
    ...(drawn && manySamples && { samples: 10000 }),
    ...(kind === "item_table" && levels !== "" && { levels: levels === "none" ? 0 : Number(levels) }),
    ...((kind === "moderation" || (kind === "mediation" && model.changer)) && aroundMean && { aroundMean }),
    ...(kind === "mediation" && contrasts && !model.changer && model.mediators.length > 1 && { contrasts }),
    ...(kind === "descriptives" && shape && { shape }),
    ...(asksLevel(choices) && level !== 95 && { level }),
    ...(drawn && corrected && { corrected }),
    ...(drawn && typeof seed === "number" && seed !== DEFAULT_SEED && { seed }),
    ...(["pls", "correlation", "compare_groups", "repeated"].includes(kind) && oneSided && { oneSided }),
    ...(kind === "pls" && factorScheme && { factorScheme }),
    ...(canFill(choices) && fillMeans && { fillMeans }),
    ...(kind === "sem" && ordered && { ordered }),
    // The order needs every answer of a person, and the page says so beside the choice.
    ...(kind === "sem" && everyone && !ordered && { everyone }),
  };
  return Object.keys(found).length > 0 ? found : null;
}

/** Whether someone changed a small choice of this analysis, so that the form shows it. */
export const detailsAsked = (choices: Choices, model?: ModelInUse) => readDetails(choices, model) !== null || isSeedWrong(choices) || (choices.kind === "find_factors" && choices.hideBelow > 0);

/** null: nothing was typed. "wrong": it cannot be a number of axes. */
export function readFactorCount({ factorCount }: Pick<Choices, "factorCount">, items: number): number | null | "wrong" {
  if (factorCount.trim() === "") return null;
  const count = Number(factorCount);
  return Number.isInteger(count) && count > 0 && count < items ? count : "wrong";
}

/**
 * Whoever said of a file that its rows are other people was not asked whether two groups are. Where that answer does not go along,
 * such as to other data, the question about the groups keeps it. After pairs or times it stays open, because then they are not.
 */
export const withGroupsAnswered = (choices: Choices, design: Design | undefined): Choices =>
  choices.paired === null && (design?.rows === "apart" || design?.rows === "places") ? { ...choices, paired: false } : choices;

/** What the form shows for these choices, and the request they make once nothing is left to answer. */
export function readChoices(data: DatasetSummary, choices: Choices) {
  const { kind, chosen, method, completeRows, roles, noAnswer } = choices;
  /** Whoever said of the whole file how its rows go together is not asked about two of its groups again. */
  const paired = data.design ? false : choices.paired;
  const { columns } = data;
  const model = isModel(kind) ? readModel(columns, choices) : null;
  const structure = isStructural(kind) ? readStructure(columns, choices) : null;
  const cause = kind === "cause_map" ? readCauseMap(columns, choices) : null;
  const signs = kind === "answer_signs" ? signItems(data) : null;
  const byKey = new Map([...columns, ...(signs ?? [])].map((c) => [c.key, c]));
  const real = (c: DataColumn) => c.answers.filter((a) => !noAnswer[`${c.key}:${a.value}`] && !c.suspectCodes.includes(a.value));
  const more = isMore(kind) ? readMore(columns, choices, real, (c) => c.answers.filter((a) => !noAnswer[`${c.key}:${a.value}`])) : null;
  const matters = readMatters(choices);
  // Theories about groups choose columns like a group comparison, and theories about factors like a regression.
  const theoretical = kind === "theories";
  const association = kind === "association";
  const logistic = kind === "logistic";
  const factorial = kind === "factorial";
  const finding = kind === "find_factors";
  const judging = kind === "raters";
  const experts = judging && choices.rating === "experts";
  const repeating = kind === "outcomes";
  const asGroups = kind === "compare_groups" || factorial || (theoretical && choices.theoryAbout === "groups");
  const nested = kind === "nested";
  const asRegression = kind === "regression" || kind === "importance" || logistic || nested || kind === "missing_answers" || (theoretical && !asGroups);
  const grouped = asGroups || association || nested;
  const single = grouped || asRegression;
  const many = more ? more.many : (!grouped || nested) && !model && !structure && !cause;
  const numeric = columns.filter((c) => c.kind === "numeric");
  // A column chosen for another analysis may not fit this one.
  const outcomes = more ? more.outcomes : association ? categoryColumns(columns) : logistic ? categoryColumns(columns).filter((c) => real(c).length === 2) : numeric;
  const outcome = model ? model.outcome : cause ? cause.outcome : outcomes.some((c) => c.key === choices.outcome) ? choices.outcome : "";
  const groups = more ? more.groups : repeating ? columns.filter((c) => c.valid > 0 && c.distinct >= 2 && (c.kind === "numeric" || c.distinct <= 20)) : association ? outcomes.filter((c) => c.key !== outcome) : nested ? placeOptions(columns, outcome) : groupOptions(columns, outcome).filter((c) => !factorial || c.distinct <= MAX_CELL_GROUPS);
  const group = groups.some((c) => c.key === choices.group) ? choices.group : "";
  /** The two answers of a logistic regression, and the one it is about. */
  const answers = more ? more.answers : logistic && outcome ? real(byKey.get(outcome)!) : [];
  const event = more ? more.event : answers.find((a) => String(a.value) === choices.event) ?? answers[answers.length - 1] ?? null;
  const seconds = factorial ? groups.filter((c) => c.key !== group) : [];
  const second = seconds.some((c) => c.key === choices.second) ? choices.second : "";
  /** Columns to hold constant while groups are compared: amounts only. */
  const constants = factorial ? numeric.filter((c) => c.valid > 0 && c.distinct > 2 && ![outcome, group, second].includes(c.key)) : [];
  const listed = more
    ? more.listed
    : signs
    ? signs
    : kind === "item_table"
      ? columns.filter((c) => c.origin?.type === "score")
      : judging
        ? (choices.rating === "names" || experts ? columns.filter((c) => c.answers.length > 0 && !c.key.startsWith("S")) : numeric)
        : repeating
        ? numeric.filter((c) => c.key !== group)
        : kind === "reliability" || finding
        ? numeric.filter((c) => !c.key.startsWith("S"))
        : kind === "correlation" || kind === "repeated" || kind === "growth" || kind === "profiles"
          ? numeric
          : kind === "readers"
            ? judgedColumns(columns)
            : columns;
  const options = listed.filter((c) => c.valid > 0 && !(asRegression && c.key === outcome) && !(nested && c.key === group));
  const variables = more ? more.variables : cause ? (cause.chosen?.hold ?? []) : model ? model.covariates : signs ? options.map((c) => c.key).filter((k) => chosen.includes(k)) : many ? chosen.filter((k) => options.some((c) => c.key === k)) : factorial ? choices.covariates.filter((k) => constants.some((c) => c.key === k)) : [];
  /** The answers that experts gave to the chosen items, the first item's first. */
  const opinions = more ? more.opinions : experts ? [...new Set(variables.flatMap((k) => real(byKey.get(k)!).map((a) => a.text)))] : [];
  const accepted = opinions.filter((text) => choices.accepted.includes(text));
  const factorCount = finding ? readFactorCount(choices, variables.length) : null;
  const further = isFurther(kind) ? readFurther(columns, choices, outcome, variables) : null;
  const used = [...new Set([...((single || model || more) && outcome ? [outcome] : []), ...(model ? [model.focal, ...model.mediators, model.moderator, model.changer] : []), ...((grouped || repeating || more) && group ? [group] : []), ...(second ? [second] : []), ...(structure ? [...structure.constructs.flatMap((c) => c.items), structure.group] : []), ...(cause ? cause.graph.nodes : more?.sent ?? variables), ...(further?.others ?? more?.others ?? [])])]
    .map((k) => byKey.get(k))
    .filter((c): c is DataColumn => c !== undefined);

  // Reliability items are scores by definition, and a grouping column is a category by definition.
  // Columns made during preparation are amounts: the person gave their numbers.
  const measured = kind === "growth" || kind === "profiles" ? variables : [];
  const askRole = kind === "reliability" || judging || kind === "readers" || finding || signs || structure || association ? [] : used.filter((c) => (!more || more.asked.includes(c.key)) && mayBeCodes(c) && !c.origin && !((asGroups || nested) && c.key === group) && c.key !== second && !(logistic && c.key === outcome) && !measured.includes(c.key));
  const suspects = used.flatMap((c) => c.suspectCodes.map((value) => ({ column: c, value, id: `${c.key}:${value}` })));
  const answersOf = (key: string) => (byKey.get(key)?.answers ?? []).filter((a) => !noAnswer[`${key}:${a.value}`]).map((a) => a.text).sort();
  const pair = association ? [outcome, group].flatMap((key) => byKey.get(key) ?? []) : [];
  const counts = (c: DataColumn, value: number) => !noAnswer[`${c.key}:${value}`];
  const alike = pair.length === 2 ? calledBeside(pair[0], pair[1], counts) : null;
  const [here, there] = pair.map((c) => c.answers.filter((a) => counts(c, a.value)).map((a) => alike?.(c, a) ?? a.text).sort());
  /** Male and Female beside Yes and No are no one question asked twice, unless the person said so before they had names. */
  const isApart = pair.length === 2 && pair.every((c) => c.named) && !pair[0].answers.some((a) => counts(pair[0], a.value) && pair[1].answers.some((b) => counts(pair[1], b.value) && b.text === a.text));
  /** Only two columns with the same two answers can be one question asked twice. */
  const maybeTwice = alike !== null && here.length === 2 && there.length === 2 && here.every((a, i) => a === there[i]) && (!isApart || choices.askedTwice === true);
  const threeGroups = answersOf(group).length > 2;
  const targets = asGroups
    ? groupTargets(byKey.get(group), noAnswer)
    : variables.flatMap((k) => (byKey.get(k)?.kind === "numeric" && roles[k] !== "code" ? [{ id: k, name: byKey.get(k)?.name ?? k }] : []));
  const both = theoretical ? choices.theories.map((t) => toTheory(t, targets, !asGroups)) : [];
  const said = both.every(saysSomething);
  const same = theoretical && said && sameTheory(both[0], both[1]);
  const theories = theoretical ? { targets, both, same } : null;
  /** How many columns the list of this analysis needs. */
  const { least, most } = takes(kind, "columns", judging ? choices.rating : "");
  const theoriesReady = !theoretical || (said && !same && targets.length <= MAX_PARTS);
  const enough = matters === "wrong"
    ? false
    : more
    ? more.complete
    : structure
    ? structure.complete
    : cause
      ? cause.complete
      : !theoriesReady
        ? false
        : model
          ? model.complete
          : asGroups
            ? Boolean(outcome && group) && paired === false && (!factorial || second !== "" || variables.length > 0)
            : association
              ? Boolean(outcome && group) && (!maybeTwice || choices.askedTwice !== null)
              : judging
                ? variables.length >= least && (!experts || accepted.length > 0)
              : repeating
                ? variables.length >= least && group !== ""
              : further
                ? !further.tooMany && !further.timesWrong && !further.unpaired && !further.samePartner && (!single || Boolean(outcome)) && (!nested || Boolean(group)) && variables.length >= least
              : factorCount !== "wrong" && variables.length >= least &&
                (kind !== "importance" || variables.length <= most) && (!asRegression || Boolean(outcome));

  /** Only a relationship, or the difference between two, has a direction that a test to one side can look to. */
  const hasSides = kind === "pls" || kind === "correlation" || (kind === "compare_groups" && answersOf(group).length === 2) || (kind === "repeated" && variables.length === 2);
  const details = readDetails(hasSides ? choices : { ...choices, oneSided: false }, model ?? undefined);
  const request: DataAnalysisRequest | null =
    enough && !isSeedWrong(choices) && askRole.every((c) => roles[c.key])
      ? {
          token: data.token,
          analysis: kind,
          outcome: single || model || cause || more?.hasOutcome ? outcome : null,
          group: more ? more.group || null : grouped || repeating ? group : structure?.group || null,
          variables: more?.sent ?? variables,
          method,
          completeRows: (kind === "correlation" || repeating) && completeRows,
          robust: (((Boolean(model) && kind !== "turning") || kind === "regression" || kind === "blocks" || factorial) && choices.robust) || (kind === "nested" && variables.length > 0 && choices.byPlace),
          ranks: (kind === "compare_groups" || kind === "repeated") && choices.ranks,
          scheffe: kind === "compare_groups" && !choices.ranks && threeGroups && choices.scheffe,
          paired: maybeTwice && choices.askedTwice === true,
          categories: askRole.filter((c) => roles[c.key] === "code").map((c) => c.key),
          missingCodes: suspects.filter((s) => noAnswer[s.id]).map((s) => ({ column: s.column.key, value: s.value })),
          model: model && { focal: model.focal, mediators: model.mediators, moderator: model.moderator || model.changer || null, serial: model.serial, ...(model.changer && { moderates: model.moderates }) },
          structure: structure && { constructs: structure.constructs, paths: structure.paths, ...(structure.moderations.length > 0 && { moderations: structure.moderations }), ...(structure.sem && { errors: structure.errors }), ...(structure.rests.length > 0 && { rests: structure.rests }), ...(structure.released.length > 0 && { released: structure.released }) },
          theories: both,
          map: cause && mapRecord(cause),
          further: { split: further?.split ?? false, times: further?.times ?? [], others: further?.others ?? more?.others ?? [], count: further?.count ?? more?.count ?? null },
          matters: matters === "wrong" ? null : matters,
          ...(logistic && { event: event?.value ?? null }),
          ...(more?.event && { event: more.event.value }),
          ...(more && { more: more.record }),
          ...(factorial && { second: second || null }),
          ...(judging && { rating: { task: choices.rating, accepted } }),
          ...(finding && {
            factoring: {
              count: factorCount === "wrong" ? null : factorCount,
              ...(factorCount === null && choices.countRule === "eigenvalue" && { rule: choices.countRule }),
              extraction: choices.extraction,
              rotation: choices.rotation,
              ...(choices.hideBelow > 0 && { hideBelow: choices.hideBelow }),
            },
          }),
          ...(details && { details }),
        }
      : null;

  return { more, single, many, model, structure, theories, asGroups, paired, asRegression, outcome, outcomes, group, groups, maybeTwice, threeGroups, cause, further, numeric, listed, options, variables, askRole, suspects, matters, answers, event, seconds, second, constants, factorCount, opinions, accepted, hasSides, request };
}

export type DataSource = { type: "file"; path: string } | { type: "sample"; locale: "ar" | "en" };

/** What is kept on this computer between two starts of the app. It holds no rows of the file. */
export interface SavedSession {
  v: 1;
  source: DataSource;
  fileName: string;
  sheet: string | null;
  encoding: string | null;
  /** Missing where the table is read in the ordinary way. */
  reading?: Reading;
  sha256: string;
  /** Tells another saving of the same table from new answers. Missing in older work. */
  contents?: string;
  /** Column names in order, so that choices can follow a column in a file that changed. */
  columns: string[];
  choices: Choices;
  /** The texts of the chosen answers, so that they are found in a file that changed. Missing in older work. */
  said?: ChosenWords;
  /** Missing in work saved before questionnaires could be prepared. */
  preparation?: Preparation;
  showResult: boolean;
  autoUpdate: boolean;
  savedAt: string;
  /** People in the data as prepared. Missing in work saved before there was a list of files. */
  rows?: number;
  /** How many pairs, people or places the rows belong to, how many rows share theirs, and which columns say the same about a whole place. Only where the person named the column by which the rows go together. */
  together?: { units: number; shared: number; same: string[] };
  /** The version of the codebook: what every column meant then. Missing in older work. */
  codebook?: string;
}

/** Everything that made one result, so that it can be made again. It holds no rows of the file. */
export interface Made {
  /** The data file, how it was prepared, and the choices, as they were when the analysis ran. */
  work: SavedSession;
  /** What R was asked, without the token of the file. A repeat must ask the same. */
  request: DataAnalysisRequest;
  /** Set for something that was asked about a result; `work` then describes that result. */
  followUp: { kind: FollowUpKind; question: AnalysisQuestion | null; shake?: ShakeRecord } | null;
  /** Rows of the file that this one result was calculated without. */
  leaveOut?: number[];
  /** The data file of the thesis, or the copy of one, that was open. Missing in older results. */
  entry?: { id: string };
}

/** The request that repeats a result on `data`, which must be prepared as `made.work` says. */
export function requestAgain(data: DatasetSummary, { work, followUp, leaveOut }: Omit<Made, "request">): DataAnalysisRequest | null {
  const { request } = readChoices(data, work.choices);
  if (request && leaveOut) return { ...request, leaveOut };
  return request && followUp ? { ...request, analysis: followUp.kind, question: followUp.question ?? undefined, ...(followUp.shake && { shake: followUp.shake }) } : request;
}

/** `LATEST` in `order.rs`. */
const ANSWER_ORDER = 2;
/** A file that was just chosen: the app looks for the first and the last row of the table itself, for names that say what was asked, and for the order of the answers. It keeps codes and times as they are written. */
export const NEW_FILE: Reading = { header: null, decimalComma: false, shortNames: true, labelNames: true, answerOrder: ANSWER_ORDER, asWritten: true, namesApart: true, propose: true };
/** The person decides something about a new file. Its codes and the numbers of its answers have no results behind them yet. */
export const asNew = (reading: Reading | null): Reading => ({ header: null, decimalComma: false, ...reading, answerOrder: ANSWER_ORDER, asWritten: true, namesApart: true });
/** Of what is read in another way than it stands in the file: this is gone for good, or was gone before. */
export const LOST: ChangeKind[] = ["shortened", "digits", "merged"];
/** Another table instead of the one that `reading` was chosen for. The names can stand in another row there, unless the person said that there are none. Its columns are called as they were, so that they are found again. */
export const proposed = (reading?: Reading | null): Reading => ({
  header: reading?.header === 0 ? 0 : null,
  decimalComma: reading?.decimalComma ?? false,
  ...(reading?.shortNames && { shortNames: true }),
  ...(reading?.turned && { turned: true }),
  ...(reading?.labelNames && { labelNames: true }),
  ...(reading?.answerOrder && { answerOrder: reading.answerOrder }),
  ...(reading?.asWritten && { asWritten: true }),
  ...(reading?.namesApart && { namesApart: true }),
  propose: true,
});

/** The same work with the columns of an SPSS file called as in `now`, by their questions or by their short names. */
export function namedLike(work: SavedSession, now: SavedSession | null): SavedSession {
  const labelNames = now?.reading?.labelNames ?? false;
  return !now || labelNames === (work.reading?.labelNames ?? false) ? work : { ...work, reading: { header: null, decimalComma: false, ...work.reading, labelNames } };
}

/** What the person made of the columns comes first in a list: it is what most questions are about, and it is added at the end of the file. What a survey program wrote about the reply comes last. */
export const isMade = ({ origin }: DataColumn) => origin?.type === "score" || origin?.type === "pair" || origin?.type === "difference";
export const madeFirst = (columns: DataColumn[]) => {
  const own = columns.filter((c) => !isMade(c));
  return [...columns.filter(isMade), ...own.filter((c) => !c.aboutReply), ...own.filter((c) => c.aboutReply)];
};

/** The open file and the choices, without any rows. */
export function sessionOf(data: DatasetSummary, source: DataSource, choices: Choices, preparation: Preparation, showResult: boolean, autoUpdate: boolean): SavedSession {
  const said = chosenWords(choices, data);
  return {
    v: 1,
    source,
    fileName: data.fileName,
    sheet: data.sheet,
    encoding: data.encoding,
    ...(data.reading && { reading: data.reading }),
    sha256: data.sha256,
    ...(data.contents && { contents: data.contents }),
    columns: fileColumnNames(data),
    choices,
    ...(Object.keys(said).length > 0 && { said }),
    preparation,
    showResult,
    autoUpdate,
    savedAt: new Date().toISOString(),
    rows: data.rows,
    ...(data.design?.unit && { together: { units: data.design.units, shared: data.design.shared, same: data.design.same ?? [] } }),
    codebook: codebookOf(data, preparation, choices.noAnswer).version,
  };
}

export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** For `JSON.stringify`: the same content gives the same text, also when it comes back from a file with its parts in another order. */
export const inOrder = (_: string, v: unknown) => (isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((v) => typeof v === "string");

export const NO_PREPARATION: Preparation = { missing: [], codings: [], axes: [], words: { coded: "number", reversed: "reversed" } };

const isReading = (x: unknown) => isObject(x) && Object.values(x).every((ids) => Array.isArray(ids) && ids.every((i) => Number.isInteger(i)));
const isThemeSet = (s: unknown) =>
  isObject(s) && typeof s.column === "string" && Array.isArray(s.codes) && s.codes.every((c) => isObject(c) && Number.isInteger(c.id) && typeof c.name === "string") &&
  isReading(s.answers) && isReading(s.second);

const isExclusion = (e: unknown) =>
  isObject(e) &&
  (e.type === "rows"
    ? Array.isArray(e.rows) && e.rows.every((r) => Number.isInteger(r))
    : typeof e.column === "string" && (e.type === "answer" ? typeof e.text === "string" : e.type === "range" && [e.below, e.above].every((x) => x === undefined || Number.isFinite(x))));

const ROWS = ["apart", "pairs", "times", "places"];
export const isChance = (c: unknown) => isObject(c) && typeof c.decided === "boolean" && (c.groups === null || isStrings(c.groups));
export const isDesign = (d: unknown) => isObject(d) && ROWS.some((r) => r === d.rows) && (d.unit === null || typeof d.unit === "string");

export function readPreparation(raw: unknown): Preparation {
  if (!isObject(raw) || !Array.isArray(raw.missing) || !Array.isArray(raw.codings) || !Array.isArray(raw.axes)) return NO_PREPARATION;
  const usable =
    raw.missing.every((m) => isObject(m) && typeof m.column === "string" && typeof m.value === "number") &&
    raw.codings.every((c) => isObject(c) && isStrings(c.columns) && Array.isArray(c.answers)) &&
    raw.axes.every((a) => isObject(a) && typeof a.key === "string" && isStrings(a.items) && isStrings(a.reversed)) &&
    (raw.themes === undefined || (Array.isArray(raw.themes) && raw.themes.every(isThemeSet))) &&
    (raw.mends === undefined || (Array.isArray(raw.mends) && raw.mends.every(isMend))) &&
    (raw.orders === undefined || (Array.isArray(raw.orders) && raw.orders.every((o) => isObject(o) && typeof o.column === "string" && isStrings(o.answers)))) &&
    (raw.excluded === undefined || (Array.isArray(raw.excluded) && raw.excluded.every(isExclusion))) &&
    (raw.design === undefined || isDesign(raw.design)) &&
    (!raw.joined || (isObject(raw.joined) && [raw.joined.unit, raw.joined.role, raw.joined.first, raw.joined.second].every((x) => typeof x === "string")));
  if (!usable) return NO_PREPARATION;
  const { meanings, design, ...rest } = raw;
  // What a column means changes no number, so one that cannot be read takes nothing else with it. Neither does what is said of chance.
  const read = Array.isArray(meanings) ? meanings.filter((m) => isObject(m) && [m.column, m.text, m.unit].every((x) => typeof x === "string")) : [];
  const { chance, ...rows } = (design ?? {}) as Partial<Design>;
  return { ...NO_PREPARATION, ...rest, ...(design !== undefined && { design: isChance(chance) ? design : rows }), ...(read.length > 0 && { meanings: read }) } as Preparation;
}

export const isShakeRecord = (x: unknown): x is ShakeRecord =>
  isObject(x) && ["compare_groups", "repeated", "correlation", "regression", "mediation"].some((b) => b === x.base) && isStrings(x.focal) && isStrings(x.debated) && typeof x.reason === "string";

const isRange = (x: unknown) => x === undefined || x === null || (Array.isArray(x) && x.length === 2 && x.every((v) => Number.isFinite(v)) && x[0] < x[1]);

/** Three places of constructs for each arrow that changes. */
export const isModerations = (x: unknown, count: number) => x === undefined || (Array.isArray(x) && x.every((m) => Array.isArray(m) && m.length === 3 && isParts(m, count)));

/** Pairs of two different constructs. */
export const isRests = (x: unknown, count: number) => x === undefined || (Array.isArray(x) && x.every((p) => Array.isArray(p) && p.length === 2 && p[0] !== p[1] && isParts(p, count)));

/** Places of other constructs. */
export const isParts = (x: unknown, count: number) => x === undefined || (Array.isArray(x) && x.every((i) => Number.isInteger(i) && i >= 0 && i < count));

const isStructure = ({ constructs, paths, moderations, errors, rests, released }: Record<string, unknown>) =>
  (released === undefined || isStrings(released)) &&
  (errors === undefined || (Array.isArray(errors) && errors.every((p) => isStrings(p) && p.length === 2))) &&
  ((constructs === undefined && paths === undefined) ||
  (Array.isArray(constructs) &&
    Array.isArray(paths) &&
    isModerations(moderations, constructs.length) &&
    isRests(rests, constructs.length) &&
    constructs.every((c) => isObject(c) && typeof c.name === "string" && isStrings(c.items) && typeof c.formative === "boolean" && isRange(c.range) && isParts(c.parts, constructs.length)) &&
    paths.every((p) => Array.isArray(p) && p.length === 2 && p.every((i) => Number.isInteger(i) && i >= 0 && i < constructs.length))));

export const isRouteArrows = (x: unknown): x is RouteArrow[] => Array.isArray(x) && x.every((a) => ROUTE_ARROWS.some((known) => known === a));

/** Saved work that this version of the app cannot read counts as no saved work. */
export function readSession(raw: unknown): SavedSession | null {
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.source) || !isObject(raw.choices) || !isStrings(raw.columns)) return null;
  const { source, choices } = raw;
  const known = source.type === "file" ? typeof source.path === "string" : source.type === "sample";
  const usable =
    KINDS.some((k) => k === choices.kind) && isStrings(choices.chosen) && isObject(choices.roles) && isObject(choices.noAnswer) &&
    [choices.mediators, choices.covariates, choices.others].every((list) => list === undefined || isStrings(list)) && isStructure(choices) &&
    (choices.moderates === undefined || isRouteArrows(choices.moderates)) &&
    [choices.changer, choices.event, choices.second, choices.factorCount, choices.task, choices.known, choices.against, choices.cut, choices.least, choices.semGroup].every((x) => x === undefined || typeof x === "string") &&
    [undefined, ...RATING_TASKS].some((x) => x === choices.rating) && [choices.accepted, choices.order].every((list) => list === undefined || isStrings(list)) && [undefined, true, false].includes(choices.orderSure as boolean | undefined) &&
    (choices.expected === undefined || (isObject(choices.expected) && Object.values(choices.expected).every((x) => typeof x === "boolean"))) &&
    [undefined, "axis", "components"].some((x) => x === choices.extraction) && [undefined, "promax", "oblimin", "varimax", "none"].some((x) => x === choices.rotation) &&
    [undefined, "parallel", "eigenvalue"].some((x) => x === choices.countRule) && [undefined, "", "3", "5", "7", "none"].some((x) => x === choices.levels) &&
    (choices.hideBelow === undefined || (Number.isInteger(choices.hideBelow) && Number(choices.hideBelow) >= 0 && Number(choices.hideBelow) < 100)) &&
    [undefined, ...LEVELS].some((x) => x === choices.level) && (choices.seed === undefined || typeof choices.seed === "string") &&
    [choices.manySamples, choices.aroundMean, choices.contrasts, choices.shape, choices.corrected, choices.oneSided, choices.factorScheme, choices.fillMeans, choices.ordered, choices.everyone, choices.byPlace].every((x) => x === undefined || typeof x === "boolean") &&
    [choices.times, choices.partners, choices.steps, choices.shares, choices.right, choices.marks, choices.members].every((texts) => texts === undefined || (isObject(texts) && Object.values(texts).every((t) => typeof t === "string"))) &&
    (choices.count === undefined || choices.count === null || (Number.isInteger(choices.count) && Number(choices.count) >= 2 && Number(choices.count) <= MAX_HIDDEN_GROUPS));
  const drawing = choices.map;
  const drawn =
    drawing === undefined ||
    (isObject(drawing) && Array.isArray(drawing.nodes) && Array.isArray(drawing.arrows) &&
      drawing.nodes.every((n) => isObject(n) && typeof n.id === "string" && typeof n.x === "number" && typeof n.y === "number") &&
      drawing.arrows.every((a) => isObject(a) && typeof a.from === "string" && typeof a.to === "string") &&
      (drawing.hold === null || isStrings(drawing.hold)));
  const { said } = raw;
  const worded = said === undefined || (isObject(said) && Object.values(said).every((t) => typeof t === "string"));
  if (!known || !usable || !drawn || !worded || typeof raw.fileName !== "string" || typeof raw.savedAt !== "string") return null;
  const { codebook } = raw;
  return { ...raw, codebook: typeof codebook === "string" ? codebook : undefined, choices: { ...NO_CHOICES, ...choices, ...readTheories(choices), matters: typeof choices.matters === "string" ? choices.matters : "" }, preparation: readPreparation(raw.preparation) } as unknown as SavedSession;
}

/** What made a result; null when it is not there or this version cannot repeat it. The result itself can still be shown. */
export function readMade(raw: unknown): Made | null {
  if (!isObject(raw)) return null;
  const work = readSession(raw.work);
  const { followUp } = raw;
  if (!work || followUp === undefined || !isObject(raw.request) || typeof raw.request.analysis !== "string" || !Array.isArray(raw.request.variables)) return null;
  const request = raw.request as unknown as DataAnalysisRequest;
  const rows = raw.leaveOut;
  const entry = isObject(raw.entry) && typeof raw.entry.id === "string" ? { entry: { id: raw.entry.id } } : {};
  if (rows !== undefined && !(followUp === null && Array.isArray(rows) && rows.length > 0 && rows.every((r) => Number.isInteger(r)))) return null;
  if (followUp === null) return { work, request, followUp, ...(rows !== undefined && { leaveOut: rows as number[] }), ...entry };
  if (!isObject(followUp)) return null;
  const q = followUp.question;
  const asked = isObject(q) && typeof q.factor === "string" && typeof q.from === "number" && typeof q.to === "number" && (q.matters === null || typeof q.matters === "number");
  const { shake } = followUp;
  const shaken = followUp.kind === "shake" && q === null && isShakeRecord(shake);
  return (followUp.kind === "ask" && asked) || ((followUp.kind === "prediction" || followUp.kind === "checkup") && q === null) || shaken ? { work, request, followUp: followUp as unknown as Made["followUp"], ...entry } : null;
}

/** A total averages the scores of axes instead of items. */
export const isTotal = (axis: Axis) => axis.items.some((k) => k.startsWith("S"));

/** The columns of the file itself, without those added during preparation. */
export const fileColumns = (data: DatasetSummary) => data.columns.filter((c) => !c.origin);

/** The name of a column in the file. Saved work finds its columns by it, whatever the page calls them. */
export const ownName = (c: Pick<DataColumn, "name" | "code">) => c.code ?? c.name;
/** What stands beside the name: the question, or the short name in an SPSS file when the question is the name. */
export const besideName = (c: Pick<DataColumn, "description" | "code">) => c.description ?? c.code ?? null;

/** The names of the file's own columns, also when two people were joined into one row. */
export const fileColumnNames = (data: DatasetSummary) => data.joined?.fileColumns ?? fileColumns(data).map(ownName);
/** What the page calls the columns that work on the same file knows by their names in it. */
export const calledIn = (data: DatasetSummary | null | undefined) => (name: string) => (data && fileColumns(data).find((c) => ownName(c) === name)?.name) || name;

/**
 * Reads a file as it was read before. When its contents are others now, the names can stand in another row, so the app
 * looks for them again, unless one of the names is still where it was.
 */
export async function readAsBefore<T extends DatasetSummary>(read: (reading: Reading | null) => Promise<T>, before: Pick<SavedSession, "reading" | "sha256" | "columns">): Promise<T> {
  const reading = before.reading ?? null;
  const found = await read(reading).catch((e) => {
    // The file ends above the row that held the names.
    if (reading?.header && String(e).includes("|file_empty|")) return null;
    throw e;
  });
  const stands = found && (reading?.header === 0 || found.sha256 === before.sha256 || fileColumnNames(found).some((name) => before.columns.includes(name)));
  return stands ? found : read(proposed(reading));
}

export type Contents = { sha256: string; contents?: string | null };
/** Whether two files hold the same table: the very same file, or one that was only saved again. */
export const sameContents = (a: Contents, b: Contents) => a.sha256 === b.sha256 || (Boolean(a.contents) && a.contents === b.contents);

/** Where data are, and how they are read. */
export type Read = { source: DataSource; reading?: Reading | null };
/** How the answers in words of the made-up data are put in order: as in work from before that was decided, by the alphabet (0), or by their meaning. In English both are the same. */
export const orderOfSample = ({ source, reading }: Read) => (source.type === "sample" && source.locale === "ar" ? (reading?.answerOrder ?? 0) : 0);
/** Whether both are the made-up answers, which are another file in each language, with their answers in the same order. */
export const isSameSample = (a: Read, b: Read) => a.source.type === "sample" && b.source.type === "sample" && a.source.locale === b.source.locale && orderOfSample(a) === orderOfSample(b);

/** What a result was calculated from. */
export const contentsOf = ({ result, made }: { result: Pick<DataAnalysisResult, "fileSha256">; made?: Made | null }): Contents => ({ sha256: result.fileSha256, contents: made?.work.contents });

export const isSameData = (saved: SavedSession, data: DatasetSummary) => {
  const columns = fileColumnNames(data);
  return sameContents(saved, data) && saved.columns.length === columns.length && saved.columns.every((n, i) => n === columns[i]);
};

/**
 * Finds the new key of a column by its name in the file; "" if the column is gone. "C4" and "R4" belong to the
 * file's column "V4" and move with it, like "T4x1", a code of its written answers. Axis scores ("S1") are not tied to one column.
 */
export const moverBy = (columns: string[], keyNow: (name: string) => string | undefined) => (old: string): string => {
  // "V3a" and "V3b" are the two people of a unit.
  const side = /(?:x\d+)?[abdg]?$/.exec(old)?.[0] ?? "";
  if (old.startsWith("S")) return old;
  const name = columns[Number(old.slice(1, old.length - side.length)) - 1];
  const now = name === undefined ? undefined : keyNow(name);
  return now ? old[0] + now.slice(1) + side : "";
};
export const keyMover = (saved: SavedSession, data: DatasetSummary) => moverBy(saved.columns, (name) => fileColumns(data).find((c) => ownName(c) === name)?.key);

/** Moves the preparation to a changed file. Columns that are gone drop out; an axis needs two items to stay. */
export const movePreparation = (saved: SavedSession, data: DatasetSummary): Preparation => preparationBy(saved.preparation ?? NO_PREPARATION, keyMover(saved, data), data);

function moveDesign({ rows, unit, chance }: Design, newKey: (old: string) => string): Design | undefined {
  if (unit !== null && !newKey(unit)) return undefined;
  const groups = chance?.groups && chance.groups.map(newKey).filter(Boolean);
  return { rows, unit: unit && newKey(unit), ...(chance && groups?.length !== 0 && { chance: { ...chance, groups: groups ?? null } }) };
}

export function preparationBy(before: Preparation, newKey: (old: string) => string, data: DatasetSummary): Preparation {
  const all = (keys: string[]) => keys.map(newKey).filter(Boolean);
  const hasWords = (m: Mend) => {
    const column = data.columns.find((c) => c.key === m.column);
    return column !== undefined && ((m.type === "names" ? column.kind === "numeric" : column.kind === "text") || (m.type === "same" && m.grouped === true && column.labelled));
  };
  return {
    ...before,
    // A column that holds only numbers there has no words left to say anything about.
    ...(before.mends && { mends: before.mends.map((m) => ({ ...m, column: newKey(m.column) })).filter(hasWords) }),
    ...(before.orders && { orders: before.orders.map((o) => ({ ...o, column: newKey(o.column) })).filter((o) => data.columns.find((c) => c.key === o.column)?.kind === "text") }),
    // Row numbers say nothing about another file. Empty rows fail to replay, so the person is told.
    excluded: (before.excluded ?? []).map((e) => (e.type === "rows" ? { ...e, rows: [] } : { ...e, column: newKey(e.column) })),
    missing: before.missing.map((m) => ({ ...m, column: newKey(m.column) })).filter((m) => m.column),
    codings: before.codings.map((c) => ({ ...c, columns: all(c.columns) })).filter((c) => c.columns.length > 0),
    themes: (before.themes ?? []).map((s) => ({ ...s, column: newKey(s.column) })).filter((s) => s.column),
    axes: before.axes.map((a) => ({ ...a, items: all(a.items), reversed: all(a.reversed) })).filter((a) => a.items.length > 1),
    ...(before.meanings && { meanings: before.meanings.map((m) => ({ ...m, column: newKey(m.column) })).filter((m) => m.column) }),
    // An answer about a column that is gone is asked again.
    ...(before.design && { design: moveDesign(before.design, newKey) }),
    joined: before.joined && newKey(before.joined.unit) && newKey(before.joined.role) ? { ...before.joined, unit: newKey(before.joined.unit), role: newKey(before.joined.role) } : null,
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
const movePairs = (pairs: Choices["errors"], rename: (k: string) => string) =>
  pairs.map(([a, b]): [string, string] => [rename(a), rename(b)]).filter((p) => p.every(Boolean));

export const moveChoices = (saved: SavedSession, data: DatasetSummary): Choices => choicesBy(saved.choices, keyMover(saved, data));

/** An answer about the same people belongs to its columns. When one of them is gone, it says nothing about those that come next. */
function peopleAsked(choices: Choices, now: (key: string) => string): Pick<Choices, "paired" | "askedTwice"> {
  const isGone = (...keys: string[]) => keys.some((k) => k !== "" && now(k) === "");
  const { group, second, outcome, paired, askedTwice } = choices;
  return { paired: isGone(group, second) ? null : paired, askedTwice: isGone(group, second, outcome) ? null : askedTwice };
}

export function choicesBy(choices: Choices, newKey: (old: string) => string): Choices {
  const moved = <T,>(entries: Record<string, T>, rename: (k: string) => string) =>
    Object.fromEntries(Object.entries(entries).map(([k, v]) => [rename(k), v]).filter(([k]) => k !== "")) as Record<string, T>;
  return {
    ...choices,
    ...peopleAsked(choices, newKey),
    outcome: newKey(choices.outcome),
    group: newKey(choices.group),
    second: newKey(choices.second),
    modelGroup: newKey(choices.modelGroup),
    semGroup: newKey(choices.semGroup),
    chosen: choices.chosen.map(newKey).filter(Boolean),
    focal: newKey(choices.focal),
    mediators: choices.mediators.map(newKey).filter(Boolean),
    moderator: newKey(choices.moderator),
    changer: newKey(choices.changer),
    covariates: choices.covariates.map(newKey).filter(Boolean),
    others: choices.others.map(newKey).filter(Boolean),
    times: moved(choices.times, newKey),
    steps: moved(choices.steps, newKey),
    shares: moved(choices.shares, (id) => {
      const key = newKey(id.split(":")[0]);
      return key && key + id.slice(id.indexOf(":"));
    }),
    right: moved(choices.right, newKey),
    marks: moved(choices.marks, (id) => {
      const [key, place] = id.split(":");
      return newKey(key) && `${newKey(key)}:${place}`;
    }),
    members: moved(choices.members, newKey),
    expected: moved(choices.expected, newKey),
    partners: moved(Object.fromEntries(Object.entries(choices.partners).map(([k, v]) => [k, newKey(v)])), newKey),
    constructs: choices.constructs.map((c) => ({ ...c, items: c.items.map(newKey).filter(Boolean) })),
    errors: movePairs(choices.errors, newKey),
    released: choices.released.map(newKey).filter(Boolean),
    theories: moveTheories(choices.theories, newKey),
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
  const known = new Set([...data.columns, ...signItems(data)].map((c) => c.key));
  const keep = (key: string) => (known.has(key) ? key : "");
  const all = (keys: string[]) => keys.filter((k) => known.has(k));
  return {
    ...choices,
    ...peopleAsked(choices, keep),
    outcome: keep(choices.outcome),
    group: keep(choices.group),
    second: keep(choices.second),
    modelGroup: keep(choices.modelGroup),
    semGroup: keep(choices.semGroup),
    chosen: all(choices.chosen),
    focal: keep(choices.focal),
    mediators: all(choices.mediators),
    moderator: keep(choices.moderator),
    changer: keep(choices.changer),
    covariates: all(choices.covariates),
    others: all(choices.others),
    constructs: choices.constructs.map((c) => ({ ...c, items: all(c.items) })),
    errors: movePairs(choices.errors, keep),
    released: all(choices.released),
    theories: moveTheories(choices.theories, keep),
    map: cutMap(choices.map, (id) => isHidden(id) || known.has(id)),
  };
}

const amounts = (...keys: string[]): Record<string, Role> => Object.fromEntries(keys.map((k) => [k, "amount" as const]));

/** Questions to try on the sample questionnaire. Its columns never change, so keys are safe here. */
export const EXAMPLES: { id: "gender" | "year" | "reliability" | "relationship" | "describe" | "mediation" | "moderation" | "pls" | "sem" | "fairness" | "method_bias" | "theories" | "repeated" | "association" | "cause_map" | "importance" | "turning" | "answer_signs" | "logistic" | "factorial" | "find_factors" | "outcomes" | "manova" | "profiles" | "blocks" | "partial" | "one_item" | "clusters" | "must_have" | "recipes"; choices: Choices }[] = [
  { id: "describe", choices: { ...NO_CHOICES, chosen: ["V1", "V2", "V3", "V19"], roles: amounts("V2", "V19"), noAnswer: { "V2:99": true } } },
  { id: "gender", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V1", paired: false, roles: amounts("V19") } },
  { id: "year", choices: { ...NO_CHOICES, kind: "compare_groups", outcome: "V19", group: "V3", paired: false, roles: amounts("V19") } },
  { id: "relationship", choices: { ...NO_CHOICES, kind: "correlation", chosen: ["V17", "V19"], roles: amounts("V17", "V19") } },
  { id: "repeated", choices: { ...NO_CHOICES, kind: "repeated", chosen: ["V17", "V18"], roles: amounts("V17", "V18") } },
  { id: "association", choices: { ...NO_CHOICES, kind: "association", outcome: "V1", group: "V3" } },
  {
    id: "mediation",
    choices: { ...NO_CHOICES, kind: "mediation", outcome: "V19", focal: "V17", mediators: ["V18"], roles: amounts("V17", "V18", "V19") },
  },
  {
    id: "moderation",
    choices: { ...NO_CHOICES, kind: "moderation", outcome: "V19", focal: "V17", moderator: "V1", roles: amounts("V17", "V19") },
  },
  {
    id: "pls",
    choices: {
      ...NO_CHOICES,
      kind: "pls",
      constructs: [["V4", "V5", "V6", "V8"], ["V9", "V10", "V11", "V12"], ["V13", "V14", "V15", "V16"]].map((items) => ({ name: "", items, formative: false })),
      paths: [[0, 1], [1, 2], [0, 2]],
    },
  },
  {
    id: "sem",
    choices: {
      ...NO_CHOICES,
      kind: "sem",
      constructs: [["V4", "V5", "V6", "V8"], ["V9", "V10", "V11", "V12"], ["V13", "V14", "V15", "V16"]].map((items) => ({ name: "", items, formative: false })),
    },
  },
  {
    id: "fairness",
    choices: {
      ...NO_CHOICES,
      kind: "fairness",
      modelGroup: "V1",
      constructs: [["V4", "V5", "V6", "V8"], ["V9", "V10", "V11", "V12"], ["V13", "V14", "V15", "V16"]].map((items) => ({ name: "", items, formative: false })),
    },
  },
  {
    id: "method_bias",
    choices: {
      ...NO_CHOICES,
      kind: "method_bias",
      constructs: [["V4", "V5", "V6", "V8"], ["V9", "V10", "V11", "V12"], ["V13", "V14", "V15", "V16"]].map((items) => ({ name: "", items, formative: false })),
    },
  },
  {
    id: "theories",
    choices: {
      ...NO_CHOICES, kind: "theories", theoryAbout: "factors", outcome: "V19", chosen: ["V17", "V18"], roles: amounts("V17", "V18", "V19"),
      theories: [
        { ...NO_THEORY, signs: { V17: 1, V18: 1 }, places: { V17: 1, V18: 2 } },
        { ...NO_THEORY, signs: { V17: 1, V18: 1 }, places: { V17: 2, V18: 1 } },
      ],
    },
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
  { id: "profiles", choices: { ...NO_CHOICES, kind: "profiles", chosen: ["V17", "V18", "V19"], others: ["V1"] } },
  {
    id: "importance",
    choices: { ...NO_CHOICES, kind: "importance", outcome: "V19", chosen: ["V17", "V18", "V3"], roles: amounts("V17", "V18", "V19") },
  },
  { id: "turning", choices: { ...NO_CHOICES, kind: "turning", outcome: "V19", focal: "V17", roles: amounts("V17", "V19") } },
  { id: "logistic", choices: { ...NO_CHOICES, kind: "logistic", outcome: "V1", chosen: ["V17", "V19"], roles: amounts("V17", "V19") } },
  { id: "factorial", choices: { ...NO_CHOICES, kind: "factorial", outcome: "V19", group: "V3", second: "V1", paired: false, roles: amounts("V19") } },
  { id: "outcomes", choices: { ...NO_CHOICES, kind: "outcomes", group: "V1", chosen: ["V17", "V18", "V19"], roles: amounts("V17", "V18", "V19") } },
  { id: "manova", choices: { ...NO_CHOICES, kind: "manova", group: "V3", chosen: ["V17", "V18", "V19"], roles: amounts("V17", "V18", "V19") } },
  { id: "blocks", choices: { ...NO_CHOICES, kind: "blocks", outcome: "V19", chosen: ["V1", "V3", "V17", "V18"], steps: { V17: "2", V18: "2" }, roles: amounts("V3", "V17", "V18", "V19") } },
  { id: "partial", choices: { ...NO_CHOICES, kind: "partial", chosen: ["V17", "V19"], others: ["V18"], roles: amounts("V17", "V18", "V19") } },
  { id: "one_item", choices: { ...NO_CHOICES, kind: "many_answers", outcome: "V13", chosen: ["V17", "V18"], roles: amounts("V17", "V18") } },
  { id: "clusters", choices: { ...NO_CHOICES, kind: "clusters", chosen: ["V17", "V18", "V19"] } },
  { id: "must_have", choices: { ...NO_CHOICES, kind: "must_have", outcome: "V19", chosen: ["V17", "V18"] } },
  { id: "recipes", choices: { ...NO_CHOICES, kind: "recipes", outcome: "V19", chosen: ["V17", "V18", "V1"], roles: amounts("V17", "V18"), members: { V1: "1" }, expected: { V1: false } } },
  { id: "find_factors", choices: { ...NO_CHOICES, kind: "find_factors", chosen: Array.from({ length: 13 }, (_, i) => `V${i + 4}`) } },
  { id: "answer_signs", choices: { ...NO_CHOICES, kind: "answer_signs", chosen: Array.from({ length: 13 }, (_, i) => `V${i + 4}`) } },
  { id: "reliability", choices: { ...NO_CHOICES, kind: "reliability", chosen: ["V9", "V10", "V11", "V12"] } },
];
