import type { DataAnalysisResult, FileVersion, ResultLabel, ResultTable, VersionChanges } from "../types/dataAnalysis";
import { NO_PREPARATION, contentsOf, inOrder, sameContents, type Made, type SavedSession } from "./analysisChoices";
import type { Chapter, Decision } from "./chapter";
import { entriesOf } from "./chapterEntries";
import type { Changed } from "./decisions";
import { canProveImpossible, numbersCanDiffer, rowsUnsaid, rulesOf } from "./engineRules";
import type { AnalysisItem, OutputItem } from "./outputs";
import { columnsToday, differencesOf, labelIn, withAxesOf, withoutToken, type Difference, type LockedPlan } from "./planRecord";
import { followUpBy, isStep, keysOf, numberOf, renamed, type Renames, type Step } from "./repeat";
import { hasImpossibleSolution, impossiblePart, withCheckOf } from "./semReport";
import { evidenceIn } from "./textEvidence";
import { touchedBy } from "./versions";

/*
 * One study that was run twice, each time saved as a thesis. What decides about the numbers is named: codes, missing
 * answers, axes, people, answers, and how it was calculated. What only looks different is told apart and counts as no difference.
 */

/** Two numbers are the same when they agree to so many parts of themselves. Results keep seven digits, and another computer can round the last one in another way. */
export const TOLERANCE = 1e-6;
const NEAR_ZERO = 1e-9;

/** What makes a result another one than before. */
export type Cause =
  | Exclude<Difference, { what: "prepared" | "answers" }>
  | { what: "decided"; changed: Changed }
  /** The numbers that answers stand for; null: no answer, undefined: this run says nothing about it. */
  | { what: "codes"; names: string[]; answers: { text: string; was: number | null | undefined; is: number | null | undefined }[] }
  /** The numbers that mean no answer. The same ones in both runs: they were taken out at another step. */
  | { what: "missing"; names: string[]; was: number[]; is: number[] }
  | { what: "axis"; name: string; added: string[]; gone: string[]; turned: string[]; range: [string, string] | null; least: [number, number] | null }
  /** The same column as numbers, as words or turned. */
  | { what: "form"; names: string[] }
  | { what: "data"; added: number; removed: number; columns: string[]; isOrder: boolean }
  /** The rows stand in another order, which moves what is drawn by chance. */
  | { what: "order" }
  /** The question names its columns in another order, and some numbers of this analysis go by it. */
  | { what: "places" }
  /** The data files differ, and nobody could look at both. */
  | { what: "files"; was: number; is: number }
  | { what: "rules"; was: number; is: number }
  | { what: "shake" }
  /** A table that is put together: a result in it has other numbers. */
  | { what: "sources" }
  /** A table that is put together: it holds other results. */
  | { what: "inside" }
  /** A script that read another data file. */
  | { what: "read" }
  /** Numbers that a person typed from a study. */
  | { what: "typed" }
  | { what: "code" }
  /** The numbers are the same, and only the version that calculated one of them noticed that they cannot be right together. */
  /** `part`: only of the measures, or of the step with equal errors. */
  | { what: "check"; part?: "measures" | "errors" }
  /** The numbers are the same, and only by the newer rules is a relationship in them not settled. */
  | { what: "open" }
  /** What only the words of a result say, such as the name of a group. */
  | { what: "names"; pairs: [string, string][] };

export interface Pair {
  before: OutputItem;
  after: OutputItem;
  causes: Cause[];
  /** "digits": only the last digits differ. */
  numbers: "same" | "digits" | "other";
  /** The numbers differ, and nothing that the app knows of says why. */
  isUnexplained: boolean;
  /** An older version kept nothing of the choices behind one of them. */
  isUnknown: boolean;
  /** Tables, and columns of tables, that only one of them has. They are not compared. */
  isMore: boolean;
  /** The data files differ, nobody could look at both, and the numbers are the same all the same. */
  isUnseen: boolean;
  /** The numbers differ, and the answers in words of the one file were put in order by another way. Nothing says whether this result uses such a column, or whether the two orders are one, so it is no cause. */
  isReordered: boolean;
  /** Columns, axes and the like that have another name now. */
  names: Renames;
  /** The versions of R, where they differ. */
  r: [string, string] | null;
}
/** Differences that change no result. */
export type Form = "order" | "titles" | "notes" | "columns" | "names" | "saved" | "rows" | "moved" | "digits" | "rules" | "r" | "drafts" | "wordOrder";
export interface HypothesisPair {
  /** The words of the hypothesis as they are now. */
  text: string;
  what: "decision" | "words" | "added" | "gone";
  was?: Decision;
  is?: Decision;
  /** Without that new check the decision would be the same in both runs: how far the numbers of the model are the same. */
  byCheck?: "same" | "digits";
  /** The same without the newer rule for what a result leaves open. */
  byRule?: "same" | "digits";
}
export interface TwoRuns {
  pairs: Pair[];
  /** Results that only one run has. */
  gone: OutputItem[];
  added: OutputItem[];
  hypotheses: HypothesisPair[];
  form: Form[];
}
export interface Run {
  items: OutputItem[];
  chapter: Chapter | null;
}

const text = (x: unknown) => JSON.stringify(x, inOrder);
const same = (a: unknown, b: unknown) => text(a ?? null) === text(b ?? null);
const isAnalysis = (item: OutputItem): item is AnalysisItem => item.kind === "analysis";

/* ---- the numbers ---- */

const isNear = (a: number | null, b: number | null) => a === b || (a !== null && b !== null && Math.abs(a - b) <= Math.max(NEAR_ZERO, TOLERANCE * Math.max(Math.abs(a), Math.abs(b))));
/** Drawn from the answers beside numbers that are compared anyway. Older results do not have them. */
const DRAWN_ONLY = ["group_ranges", "group_dots"];

type Say = (label: ResultLabel) => string[];
/** What a row or a column is about: its names, and never the place of its column in the file or the number of an answer. */
function sayer(item: AnalysisItem, renames: Renames): Say {
  const { columns = [], preparation = NO_PREPARATION } = item.made?.work ?? {};
  // A made column carries a word of the page's language: "Trust (reversed)", «الثقة (معكوس)».
  const words = Object.entries({ ...NO_PREPARATION.words, ...preparation.words }).filter(([, w]) => w);
  const called = (name: string) => {
    const now = renamed(name, renames);
    const [kind, word] = words.find(([, w]) => now === w || now.endsWith(` (${w})`)) ?? [];
    return kind && word ? `${now.slice(0, now === word ? 0 : -word.length - 3)}<${kind}>` : now;
  };
  const columnOf = (part: string) => called(columns[Number(numberOf(part.split("=")[0])) - 1] ?? "");
  return ({ key, names }) => {
    const parts = key.split("|");
    const about = parts.filter((p) => /^(?:[A-Z]+\d|\d+(?:\.\d+)?$)/.test(p));
    if (names.length === 0) return parts.map((p) => (about.includes(p) && numberOf(p) ? columnOf(p) || p : p));
    if (about.length !== names.length) return [...parts.filter((p) => !about.includes(p)), ...names.map(called)];
    let at = 0;
    return parts.map((p) => (about.includes(p) ? `${p.includes("=") ? `${columnOf(p)}: ` : ""}${called(names[at++])}` : p));
  };
}

/** Pairs what has the same name; the second of two with one name is the second there too. */
function match<T>(before: T[], after: T[], nameOf: (x: T, isAfter: boolean) => string): { both: [T, T][]; gone: T[]; added: T[] } {
  const left = [...before];
  const added: T[] = [];
  const both = after.flatMap((a): [T, T][] => {
    const at = left.findIndex((b) => nameOf(b, false) === nameOf(a, true));
    if (at < 0) added.push(a);
    return at < 0 ? [] : [[left.splice(at, 1)[0], a]];
  });
  return { both, gone: left, added };
}

/** A number that differs. `far`: by how much of itself. */
interface Moved {
  table: string;
  row: string;
  /** Null: rows, columns or tables that only one of them has. */
  column: string | null;
  far: number;
}
interface Numbers {
  state: Pair["numbers"];
  names: [string, string][];
  isMore: boolean;
  moved: Moved[];
}
type Row = ResultTable["rows"][number];

/** Rows about two things in one direction: the way from A to B is not the way from B to A. */
const ONE_WAY = /path|indirect|total|loading|simple|through|^effects$/;
/** A table of differences: "A and B" is "B and A" with the other sign. */
const LEADS = ["diff", "rank_diff", "difference", "difference_percent"];
const isSigned = (t: ResultTable) => ["signed_rank_pairs", "route_contrasts", "prefer_pairs"].includes(t.id) || t.columns.some((c) => LEADS.includes(c.key));
const WITH_SIGN = [...LEADS, "t", "z", "rank_r", "cohen_d", "d"];
/** Where the cell of a turned row stands, and its sign there. */
function turnedCell(row: Row, { id, columns }: ResultTable, at: number): number | null {
  const { key } = columns[at];
  // How many took the first of two: the others took the second.
  const of = (name: string) => row.cells[columns.findIndex((c) => c.key === name)] ?? null;
  if (id === "prefer_pairs") {
    const [all, first] = [key === "first_percent" ? 100 : of("n"), of(key)];
    return !key.startsWith("first_") ? of(key) : all === null || first === null ? null : all - first;
  }
  const other = /low/.test(key) ? key.replace("low", "high") : /high/.test(key) ? key.replace("high", "low") : null;
  const from = other === null ? at : columns.findIndex((c) => c.key === other && same(c.names, columns[at].names));
  const cell = row.cells[from < 0 ? at : from];
  return cell !== null && cell !== undefined && (other !== null || WITH_SIGN.includes(key) || (id === "route_contrasts" && key === "b")) ? -cell : (cell ?? null);
}

/** Half of a table that says each thing about two axes once: the other half is the same, and which half is shown goes by the order of the axes. */
function filled(t: ResultTable): ResultTable {
  const at = (key: string) => t.columns.findIndex((c) => c.key === key);
  const cells = (r: Row) => r.cells.map((c, i) => c ?? t.rows.find((x) => x.label.key === t.columns[i].key)?.cells[at(r.label.key)] ?? null);
  const pairs = t.rows.flatMap((r) => t.columns.flatMap((c, i) => (r.label.key !== c.key && at(r.label.key) >= 0 ? [[r.cells[i], t.rows.find((x) => x.label.key === c.key)?.cells[at(r.label.key)] ?? null]] : [])));
  // A number that is gone from a whole table is gone.
  return pairs.length > 0 && pairs.every(([x, y]) => x === null || y === null) ? { ...t, rows: t.rows.map((r) => ({ ...r, cells: cells(r) })) } : t;
}
/** Tables that name people by their row in the file. */
const PEOPLE = ["disputed_rows", "pulling_people", "signed_people"];
/** In a file whose rows changed places, people are told by their numbers, the last column first. */
function withoutPlaces(t: ResultTable): ResultTable {
  const far = (a: Row, b: Row) => a.cells.reduceRight<number>((found, x, i) => found || (x ?? -Infinity) - (b.cells[i] ?? -Infinity) || 0, 0);
  return PEOPLE.includes(t.id) ? { ...t, rows: [...t.rows].sort(far).map((r, i) => ({ ...r, label: { key: `person${i + 1}`, names: [] } })) } : t;
}

function compareNumbers(before: DataAnalysisResult, after: DataAnalysisResult, was: Say, is: Say, isShuffled = false): Numbers {
  const say = (label: ResultLabel, isAfter: boolean) => (isAfter ? is : was)(label);
  const nameOf = (label: ResultLabel, isAfter: boolean) => text(say(label, isAfter));
  const names: [string, string][] = [];
  const moved: Moved[] = [];
  let [isDigits, isMore] = [false, false];
  const other = (table: string, row = "", column: string | null = null, far = Infinity) => void moved.push({ table, row, column, far });
  if (before.rowsUsed !== after.rowsUsed) other("");
  // "route1-route2" goes by the order of the columns between. The routes themselves do not.
  const withRoutes = (t: ResultTable, r: DataAnalysisResult, isAfter: boolean): ResultTable => {
    if (t.id !== "route_contrasts") return t;
    const routes = (r.tables.find((x) => x.id === "indirect")?.rows ?? []).filter((x) => x.label.names.length > 0).map((x) => nameOf(x.label, isAfter));
    const names = (key: string) => key.split("-").map((k) => routes[Number(k.replace("route", "")) - 1] ?? k);
    return { ...t, rows: t.rows.map((x) => ({ ...x, label: { key: "routes", names: names(x.label.key) } })) };
  };
  const tables = (r: DataAnalysisResult, isAfter: boolean) =>
    r.tables.filter((t) => !DRAWN_ONLY.includes(t.id)).map((t) => withRoutes(filled(isShuffled ? withoutPlaces(t) : t), r, isAfter));
  const found = match(tables(before, false), tables(after, true), (t, isAfter) => text([t.id, t.subject && say(t.subject, isAfter)]));
  const isWhole = (t: ResultTable, others: ResultTable[]) => !others.some((o) => o.id === t.id);
  // A kind of table that one of them does not have at all comes from another version or another choice. One axis more is another result.
  if (found.gone.length + found.added.length > 0) {
    if (found.gone.every((t) => isWhole(t, after.tables)) && found.added.every((t) => isWhole(t, before.tables))) isMore = true;
    else other([...found.gone, ...found.added][0].id);
  }
  for (const [b, a] of found.both) {
    const cell = (row: Row, column: string, x: number | null, y: number | null) => {
      if (x === y) return;
      if (isNear(x, y)) isDigits = true;
      else other(b.id, row.label.key, column, x === null || y === null ? Infinity : Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y)));
    };
    const columns = match(b.columns.map((c, at) => ({ c, at })), a.columns.map((c, at) => ({ c, at })), ({ c }, isAfter) => nameOf(c, isAfter));
    for (const { c } of [...columns.gone, ...columns.added]) if (c.names.length > 0) other(b.id); else isMore = true;
    const rows = match(b.rows, a.rows, (r, isAfter) => nameOf(r.label, isAfter));
    const each = (r: Row, x: Row) => columns.both.forEach(([p, q]) => cell(r, p.c.key, r.cells[p.at], x.cells[q.at]));
    rows.both.forEach(([r, x]) => each(r, x));
    // "A and B" is "B and A": the same row, where a difference has the other sign and its limits change places.
    const turned = ONE_WAY.test(b.id) ? { both: [], gone: rows.gone, added: rows.added } : match(rows.gone, rows.added, (r, isAfter) => text([...say(r.label, isAfter)].sort()));
    for (const [r, x] of turned.both) {
      if (isSigned(b)) columns.both.forEach(([p, q]) => cell(r, p.c.key, r.cells[p.at], turnedCell(x, a, q.at)));
      else each(r, x);
    }
    // The same rows under other names, such as a group that is called something else now.
    if (turned.gone.length !== turned.added.length) other(b.id);
    else
      turned.gone.forEach((r, i) => {
        const x = turned.added[i];
        each(r, x);
        // A row without a name is another test.
        if (r.label.names.length + x.label.names.length === 0 && !/\d/.test(r.label.key + x.label.key)) other(b.id, r.label.key);
        const [from, to] = [say(r.label, false), say(x.label, true)];
        // The same names the other way round, which is another arrow.
        if (r.label.names.length > 0 && same([...from].sort(), [...to].sort())) other(b.id, r.label.key);
        r.label.names.forEach((n, k) => {
          const pair: [string, string] = [n, x.label.names[k] ?? ""];
          if (n !== pair[1] && from.some((s) => !to.includes(s)) && !names.some((known) => same(known, pair))) names.push(pair);
        });
      });
  }
  return { state: moved.length > 0 ? "other" : isDigits ? "digits" : "same", names, isMore, moved };
}

/**
 * A table that counts answers has shares of each row, which are other numbers once its two columns change places. They
 * follow from the counts, so they are held against those and left out.
 */
function withoutShares(result: DataAnalysisResult): { result: DataAnalysisResult; wrong: Moved[] } {
  const wrong: Moved[] = [];
  // The two shares that a small table sets beside each other are of other people then. They cannot be compared.
  const tables = result.tables.filter((t) => t.id !== "share_difference").map((t) => {
    if (t.id === "judge_table") {
      // Both sides are named after one judge.
      const level = (kind: string, { names }: ResultLabel): ResultLabel => ({ key: kind, names });
      return { ...t, columns: t.columns.map((c) => level("count", c)), rows: t.rows.map((r) => ({ ...r, label: level("judge", r.label) })) };
    }
    if (t.id !== "crosstab") return t;
    const total = t.columns.findIndex((c) => c.key === "n");
    const kept = t.columns.map((c, at) => ({ c, at })).filter(({ c }) => !c.key.startsWith("percent|"));
    t.columns.forEach((c, at) => {
      const count = t.columns.findIndex((x) => x.key === c.key.replace("percent|", "count|"));
      if (!c.key.startsWith("percent|")) return;
      for (const r of t.rows) {
        const [n, all, share] = [r.cells[count], r.cells[total], r.cells[at]];
        if (!isNear(share, n == null || !all ? null : (100 * n) / all)) wrong.push({ table: t.id, row: r.label.key, column: c.key, far: Infinity });
      }
    });
    return { ...t, columns: kept.map(({ c }) => c), rows: t.rows.map((r) => ({ ...r, cells: kept.map(({ at }) => r.cells[at]) })) };
  });
  return { result: { ...result, tables }, wrong };
}
/** The same counts with rows as columns and columns as rows. */
function flipped(result: DataAnalysisResult): DataAnalysisResult {
  const tables = result.tables.map((t): ResultTable => {
    if (t.id === "judge_table") return { ...t, columns: t.rows.map((r) => ({ ...r.label, key: "count" })), rows: t.columns.map((c, at) => ({ label: { ...c, key: "judge" }, cells: t.rows.map((r) => r.cells[at]) })) };
    if (!["crosstab", "expected_counts", "residuals"].includes(t.id)) return t;
    const isCounts = t.id === "crosstab";
    const asRow = ({ key, names }: ResultLabel): ResultLabel => (key === "n" ? { key: "total", names } : { key: key.replace(/^count\|/, ""), names });
    const asColumn = ({ key, names }: ResultLabel): ResultLabel => (key === "total" ? { key: "n", names } : { key: isCounts ? `count|${key}` : key, names });
    return { ...t, columns: t.rows.map((r) => asColumn(r.label)), rows: t.columns.map((c, at) => ({ label: asRow(c), cells: t.rows.map((r) => r.cells[at]) })) };
  });
  return { ...result, tables };
}

/** The numbers that can differ when only an order does: [analysis, table and row, columns]. Taken from what the scripts of the app draw and from runs with R. */
type Loose = [analysis: RegExp, place: RegExp, column: RegExp];
const FILLED: Loose = [/^missing_answers$/, /^missing_(model\/filled$|coefficients\/|filled\/)/, /^(?!n$|mean_seen$)/];
const SHUFFLED: Loose = [/^must_have$/, /^must_effects\//, /^(line_)?p(_holm)?$/];
/** The order of the rows in the file: whom a random sample takes. */
const BY_ROWS: Loose[] = [
  FILLED, SHUFFLED,
  [/./, /./, /^(boot|bc)_|^bias$/],
  [/^pls$/, /^pls_(spread|predict|cvpat)/, /./],
  [/^pls$/, /^pls_/, /^(t|p|p_holm|limit|same_p|mean_p|spread_p)$/],
  [/^importance$/, /^importance/, /^(ci_|leads_)/],
  [/^steadiness$/, /^omega\//, /^ci_/],
  [/^choices$/, /^choice_importance\//, /^ci_/],
  // Who is listed among people with the same gap.
  [/^raters$/, /^disputed_rows\//, /^(lowest|highest)$/],
  [/^turning$/, /^turning_point\//, /^p$/],
  [/^recipes$/, /^recipe_chance\//, /^(chance_|p$)/],
  [/^profiles$/, /^profile_test\//, /^p$/],
];
/** The order of the columns in the question: which halves, who is hidden with whom. */
const BY_PLACES: Loose[] = [
  FILLED, SHUFFLED,
  [/^steadiness$/, /^(halves\/|lambdas\/lambda4$)/, /./],
  [/^prediction$/, /^prediction\/new_tenths$/, /./],
  [/^clusters$/, /^(cluster_counts|cluster_check)\//, /^(?!clouds$)/],
  [/^clusters$/, /^cluster_sizes\//, /^kept_percent$/],
  [/^profiles$/, /^profile_test\//, /^p$/],
  [/^association$/, /^chi_square\/fisher_simulated$/, /^p$/],
];
/** The first item of an axis sets the scale of a model. Its fit and its standardised numbers do not go by it. */
const BY_SCALE: Loose[] = [
  [/^sem$/, /^sem_(loadings|paths|indirect|total|total_indirect|variances|joined|rests|add_errors|add_loadings|add_paths|add_rests)\//, /^(b|se|z|p|change)$/],
  [/^fairness$/, /^fair_(items|means)/, /^(change|diff|se|z|p|p_holm|ci_low|ci_high)$/],
];
/** Models that are fitted step by step end at a point that is only so sharp. */
const STEPWISE = /^(profiles|sem|fairness|method_bias|find_factors)$/;
const isLoose = (analysis: string, { table, row, column, far }: Moved, all: Loose[]) =>
  column !== null && ((STEPWISE.test(analysis) && far < 1e-4) || all.some(([a, place, c]) => a.test(analysis) && place.test(`${table}/${row}`) && c.test(column)));

/* ---- the choices behind them ---- */

const APART = { rows: "apart", unit: null } as const;
/** An earlier result as a plan that the later one is held against. */
function asPlan({ made, result }: Step, columns: string[]): LockedPlan {
  const { preparation = NO_PREPARATION } = made.work;
  return {
    format: "thesis-studio-plan", v: 1, at: result.ranAt, from: "change", by: null, request: "", hypotheses: [], analyses: [], columns, seen: 0,
    // Whoever did not say how the answers were collected got the numbers of rows that stand alone.
    preparation: { ...preparation, design: preparation.design ?? APART },
    data: { sha256: result.fileSha256, contents: made.work.contents ?? null, rows: result.rowsTotal, sample: made.work.source.type === "sample" },
  };
}

const columnName = (label: string) => label.split("\t")[1] ?? label;
/** The columns that a result rests on, by name, whichever way they are read. */
const usedIn = ({ request, work }: Made) => new Set([...keysOf(request, work.preparation ?? NO_PREPARATION)].map((k) => work.columns[Number(numberOf(k)) - 1]).filter(Boolean));

/** The numbers that mean no answer in a column: said once for the whole file, or for this analysis. */
function missingIn({ request, work }: Made, name: string): number[] {
  const own = (m: { column: string }) => work.columns[Number(numberOf(m.column)) - 1] === name;
  return [...new Set([...(work.preparation?.missing ?? []), ...request.missingCodes].filter(own).map((m) => m.value))].sort((a, b) => a - b);
}
const codesIn = ({ work }: Made, name: string) =>
  new Map((work.preparation?.codings ?? []).filter((c) => c.columns.some((k) => work.columns[Number(numberOf(k)) - 1] === name)).flatMap((c) => c.answers.map((a) => [a.text, a.value] as const)));

/** The same cause in several columns is said once. */
function together(causes: Cause[]): Cause[] {
  const all: Cause[] = [];
  for (const cause of causes) {
    const { names, ...rest } = cause as { names?: string[] };
    const known = (cause.what === "codes" || cause.what === "missing") && all.find((c) => c.what === cause.what && same({ ...c, names: 0 }, { ...rest, names: 0 }));
    if (known && "names" in known && names) (known.names as string[]).push(...names);
    else all.push(cause);
  }
  return all;
}

interface Choices {
  causes: Cause[];
  renames: Renames;
  /** The question names its columns in another order. */
  isMoved: boolean;
  /** Another item comes first in an axis of a model. */
  isScaled: boolean;
  /** The two columns of a table that counts answers, or the two judges, changed places. */
  isFlipped: boolean;
  /** Numbers that mean no answer in both runs, and were taken out once for the whole file and once for this analysis. */
  steps: Cause[];
}
/** Why two results of one question can have other numbers, by the choices behind them; null when they answer different questions. */
function choicesOf(before: Step, after: Step, renames: Renames): Choices | null {
  const { kind } = before.made.followUp ?? {};
  if (kind !== after.made.followUp?.kind) return null;
  const alone = <T extends Step>(item: T): T => ({ ...item, made: { ...item.made, followUp: null } });
  const [was, is] = [alone(before), alone(after)];
  const columns = columnsToday(was.made.work.columns.map((n) => renames[n] || n), is);
  const made: Made = { ...was.made, work: { ...was.made.work, columns } };
  const found = differencesOf(asPlan(was, columns), { request: withoutToken(made.request) }, is);
  if (!found) return null;
  const now = withAxesOf(made.work, is.made);
  const isSameModel = !found.some((d) => d.what === "columns" || d.what === "model" || d.what === "analysis");
  const isSameFile = sameContents(contentsOf(before), contentsOf(after));
  const [mine, theirs] = [usedIn(made), usedIn(now)];
  const shared = [...mine].filter((n) => theirs.has(n));
  const axes = made.work.preparation?.axes ?? [];
  const nowAxes = now.work.preparation?.axes ?? [];
  const keys = keysOf(made.request, made.work.preparation ?? NO_PREPARATION);
  const names = (list: string[], work: SavedSession) => list.map((k) => (k.startsWith("S") ? (work.preparation?.axes.find((a) => a.key === k)?.name ?? k) : columnName(labelIn(work)(k))));

  const axisCause = (name: string): Cause | null => {
    const axis = nowAxes.find((a) => a.name === name);
    const old = axes.find((a) => a.key === axis?.key) ?? axes.find((a) => a.name === name);
    if (!axis || !old) return { what: "decided", changed: { what: "axis_gone", name } };
    // A model that kept the items it had does not feel what became of the axis.
    if (isSameModel && !keys.has(old.key)) return null;
    const [a, b] = [names(old.items, made.work), names(axis.items, now.work)];
    const [x, y] = [names(old.reversed, made.work), names(axis.reversed, now.work)];
    const range = (o: typeof old) => `${o.min}-${o.max}`;
    const cause = {
      what: "axis" as const, name, added: b.filter((n) => !a.includes(n)), gone: a.filter((n) => !b.includes(n)), turned: a.filter((n) => b.includes(n) && x.includes(n) !== y.includes(n)),
      range: range(old) === range(axis) ? null : ([range(old), range(axis)] as [string, string]), least: old.minAnswered === axis.minAnswered ? null : ([old.minAnswered, axis.minAnswered] as [number, number]),
    };
    // The same items in another order give the same score.
    return cause.added.length + cause.gone.length + cause.turned.length === 0 && !cause.range && !cause.least ? null : cause;
  };
  const decided = (c: Changed): Cause[] => {
    if (c.what === "missing") return [];
    if (c.what === "axis" || c.what === "axis_gone") return [axisCause(c.name)].filter((x) => x !== null);
    if (c.what !== "numbers") return [{ what: "decided", changed: c }];
    const [a, b] = [codesIn(made, c.name), codesIn(now, c.name)];
    const answers = [...new Set([...a.keys(), ...b.keys()])].map((t) => ({ text: t, was: a.get(t), is: b.get(t) })).filter((t) => t.was !== t.is);
    return answers.length > 0 ? [{ what: "codes", names: [c.name], answers }] : [];
  };
  const causes = found.flatMap((d): Cause[] => {
    switch (d.what) {
      case "prepared": return d.changed.flatMap(decided);
      case "answers": return [];
      case "setting": return d.setting === "missingCodes" ? [] : [d];
      // In another copy of the file the same people stand in other rows, and only their number can be compared.
      case "without": return !isSameFile && (made.request.leaveOut ?? []).length === d.count ? [] : [d];
      case "columns": {
        const both = d.added.filter((n) => d.gone.includes(n));
        const [added, gone] = [d.added, d.gone].map((list) => list.filter((n) => !both.includes(n)));
        return [...(added.length + gone.length > 0 ? [{ ...d, added, gone }] : []), ...(both.length > 0 ? [{ what: "form" as const, names: both }] : [])];
      }
      default: return [d];
    }
  });
  const steps: Cause[] = [];
  const forAll = ({ request, work }: Made, name: string) => missingIn({ work, request: { ...request, missingCodes: [] }, followUp: null }, name);
  for (const name of shared) {
    const [a, b] = [missingIn(made, name), missingIn(now, name)];
    if (!same(a, b)) causes.push({ what: "missing", names: [name], was: a, is: b });
    else if (!same(forAll(made, name), forAll(now, name))) steps.push({ what: "missing", names: [name], was: a, is: b });
  }
  const leftOut = ({ work }: Made) => (work.preparation?.excluded ?? []).reduce((n, e) => n + (e.type === "rows" ? e.rows.length : 0), 0);
  if (!isSameFile && leftOut(made) !== leftOut(now) && !causes.some((c) => c.what === "decided" && c.changed.what === "people")) causes.push({ what: "decided", changed: { what: "people", name: "" } });
  const shake = ({ made: m }: Step, work: SavedSession) => ({ ...followUpBy(m.followUp, labelIn(work))?.shake, reason: "" });
  if (kind === "shake" && !same(shake({ ...before, made }, made.work), shake(after, now.work))) causes.push({ what: "shake" });

  const called: Renames = Object.fromEntries(was.made.work.columns.map((n, i) => [n, columns[i]] as const).filter(([a, b]) => a !== b));
  const inModel = ({ request, work }: Made) => (request.structure?.constructs ?? []).map((c) => ({ name: c.name, items: text(c.items.map(labelIn(work)).sort()) }));
  const drawn = inModel(now);
  for (const a of axes) for (const b of nowAxes) if (a.key === b.key && a.name !== b.name) called[a.name] = b.name;
  for (const c of inModel(made)) {
    const own = drawn.filter((x) => x.items === c.items);
    if (own.length === 1 && own[0].name !== c.name) called[c.name] = own[0].name;
  }
  // Which axis comes first does not matter to a model. Which item comes first in an axis can.
  const orderOf = ({ request, work }: Made) => {
    const label = labelIn(work);
    return [request.variables.map(label), (request.structure?.constructs ?? []).map((c) => text(c.items.map(label))).sort(), (request.model?.mediators ?? []).map(label)];
  };
  const sides = ({ request, work }: Made) => (request.analysis === "raters" ? request.variables : [request.outcome, request.group]).map((k) => k && labelIn(work)(k));
  const [mySides, itsSides] = [sides(made), sides(now)];
  const isFlipped = ["association", "raters"].includes(now.request.analysis) && mySides.length === 2 && !same(mySides, itsSides) && same(mySides, [...itsSides].reverse());
  const firstOf = ({ request, work }: Made) => (request.structure?.constructs ?? []).map((c) => c.items.slice(0, 1).map(labelIn(work))).sort();
  return { causes: together(causes), renames: called, isMoved: isFlipped || !same(orderOf(made), orderOf(now)), isScaled: !same(firstOf(made), firstOf(now)), isFlipped, steps: together(steps) };
}

/* ---- one result beside the other ---- */

const NOTHING = { isUnexplained: false, isUnknown: false, isMore: false, isUnseen: false, isReordered: false, names: {}, r: null } as const;
const changesFor = (before: AnalysisItem, after: AnalysisItem, all: VersionChanges[]) =>
  all.find((c) => c.old.sha256 === before.result.fileSha256 && c.old.sheet === before.result.sheet && c.new.sha256 === after.result.fileSha256 && c.new.sheet === after.result.sheet);
const renamesIn = (changes: VersionChanges | undefined): Renames => Object.fromEntries((changes?.columnsRenamed ?? []).map((r) => [r.from, r.to]));

/** Whether the older rules let a solution pass that the newer ones call impossible. */
function isNewlyImpossible(a: DataAnalysisResult, b: DataAnalysisResult): boolean {
  const [older, newer] = [a, b].sort((x, y) => rulesOf(x) - rulesOf(y));
  return rulesOf(newer) >= 14 && canProveImpossible(older) && !hasImpossibleSolution(older) && hasImpossibleSolution(newer);
}
/** The same of a part of a model, whose other numbers still hold. */
function partNewlyImpossible(a: DataAnalysisResult, b: DataAnalysisResult): "measures" | "errors" | null {
  const [older, newer] = [a, b].sort((x, y) => rulesOf(x) - rulesOf(y));
  return rulesOf(newer) >= 14 && canProveImpossible(older) && !hasImpossibleSolution(older) && impossiblePart(older) === null ? impossiblePart(newer) : null;
}
/** Whether the answers in words of one file were put in order by another way. Two ways can still give one order, such as that of ages in bands. */
const isOtherOrder = (a: AnalysisItem, b: AnalysisItem) => {
  const [x, y] = [a.made?.work.reading, b.made?.work.reading].map((r) => r?.answerOrder ?? 0);
  return Boolean(a.made && b.made) && x !== y && sameContents(contentsOf(a), contentsOf(b));
};
/** Whether only the newer rules leave open what the older result still answers. */
function isNewlyOpen(a: DataAnalysisResult, b: DataAnalysisResult): boolean {
  const [older, newer] = [a, b].sort((x, y) => rulesOf(x) - rulesOf(y));
  // The older one need not have the note: some were first looked for later.
  const isNew = (rules: number) => rulesOf(older) < rules && rulesOf(newer) >= rules;
  return (isNew(15) || (isNew(16) && rowsUnsaid(newer))) && evidenceIn(newer).startsWith("unsettled");
}
/** What a result says of itself, also where nothing was kept of the choices behind it. */
function recorded(a: DataAnalysisResult, b: DataAnalysisResult): Cause[] {
  const kept = [
    ...(["correlation", "partial"].includes(a.analysis) ? [["method", a.method, b.method] as const] : []),
    [a.analysis === "nested" ? "byPlace" : "robust", a.robust ?? false, b.robust ?? false] as const,
    ["completeRows", a.completeRows ?? false, b.completeRows ?? false] as const,
  ];
  return kept.filter(([, x, y]) => x !== y).map(([setting, planned, done]) => ({ what: "setting", setting, planned, done }));
}
/** Whether two results without the choices behind them can be about the same question. */
function isAkin(a: DataAnalysisResult, b: DataAnalysisResult, renames: Renames): boolean {
  const sides = (r: DataAnalysisResult, names: Renames) => [r.outcome, r.group, r.second].map((n) => (n ? renamed(n, names) : null));
  const [x, y] = [sides(a, renames), sides(b, {})];
  if (a.analysis !== b.analysis) return false;
  if (!same(x, y) && !(a.analysis === "association" && same([x[1], x[0]], [y[0], y[1]]))) return false;
  if (a.group && a.outcome) return true;
  // Otherwise the columns are told by the rows of the tables.
  const about = (r: DataAnalysisResult, names: Renames) => new Set(r.tables.filter((t) => !DRAWN_ONLY.includes(t.id)).flatMap((t) => t.rows.flatMap(({ label }) => label.names.map((n) => renamed(n, names)))));
  const [mine, theirs] = [about(a, renames), about(b, {})];
  return Math.min(mine.size, theirs.size) === 0 || [...mine].filter((n) => theirs.has(n)).length * 2 >= Math.min(mine.size, theirs.size);
}

/** Pairs of results that were compared already, by the entries of both. */
type Links = ReadonlyMap<string, Pair>;
const linkOf = (before: string, after: string) => text([before, after]);

/** A table that is put together from results, which it holds as they were when it was made. */
function pairJoined(before: AnalysisItem, after: AnalysisItem, links: Links): Pair | null {
  const [x, y] = [before.result.joined!, after.result.joined!];
  type Source = (typeof x.sources)[number];
  const say = sayer(before, {});
  const near = x.sources.flatMap((s, i) => y.sources.flatMap((t, k) => {
    const link = links.get(linkOf(s.id, t.id));
    if (s.result.analysis !== t.result.analysis || (!link && !isAkin(s.result, t.result, {}))) return [];
    const numbers = compareNumbers(s.result, t.result, sayer(before, link?.names ?? {}), say);
    const own = recorded(s.result, t.result);
    return [{ s, t, i, k, link, numbers, own, far: (numbers.state === "other" ? 2 : 0) + own.length + (s.id === t.id ? 0 : 0.5) }];
  }));
  near.sort((p, q) => p.far - q.far || Math.abs(p.i - p.k) - Math.abs(q.i - q.k));
  const [taken, given] = [new Set<number>(), new Set<number>()];
  const kept = near.filter(({ i, k }) => !taken.has(i) && !given.has(k) && (taken.add(i), given.add(k), true));
  if (kept.length === 0) return null;
  // The reason stands with the result itself, as long as the table holds the numbers of that result.
  const isOwn = (s: Source, item: OutputItem, changed: string[] | undefined) => changed?.includes(s.id) || (isAnalysis(item) && compareNumbers(s.result, item.result, say, say).state !== "other");
  const isKnown = ({ s, t, link, own }: (typeof kept)[number]) =>
    own.length > 0 || (link !== undefined && !link.isUnexplained && link.causes.some((c) => c.what !== "names") && isOwn(s, link.before, x.changed) && isOwn(t, link.after, y.changed));
  const moved = kept.filter(({ numbers }) => numbers.state === "other");
  const own = kept.flatMap((p) => p.own).filter((c, i, all) => all.findIndex((o) => same(o, c)) === i);
  const isInside = kept.length < Math.max(x.sources.length, y.sources.length);
  return {
    ...NOTHING, before, after, numbers: moved.length > 0 || isInside ? "other" : kept.some(({ numbers }) => numbers.state === "digits") ? "digits" : "same",
    causes: [...own, ...(isInside ? [{ what: "inside" } as const] : []), ...(moved.length > 0 ? [{ what: "sources" } as const] : [])],
    isMore: kept.some(({ numbers }) => numbers.isMore), isUnexplained: !moved.every(isKnown),
  };
}

/**
 * Where a number shows that a person typed another one: the number itself, or the first that is calculated from it. The
 * tables behind it move with it, so one of these numbers alone was not typed.
 */
const TYPED: Record<string, string[]> = {
  group_stats: ["n", "mean", "sd"], correlation_pairs: ["r", "n"], meta_studies: ["effect", "ci_low", "ci_high"], joint_studies: ["n", "given"], joint_pooled: ["r"], published_means: ["reported", "answers"], published_tests: ["reported_p"],
};

function pairAnalyses(before: AnalysisItem, after: AnalysisItem, all: VersionChanges[], links: Links): Pair | null {
  const [a, b] = [before.result, after.result];
  const r: Pair["r"] = a.rVersion === b.rVersion ? null : [a.rVersion, b.rVersion];
  const base = { ...NOTHING, before, after, r };
  if (a.joined || b.joined) return a.joined && b.joined ? pairJoined(before, after, links) : null;
  if (a.analysis === "published" || b.analysis === "published") {
    if (a.analysis !== b.analysis) return null;
    const { state, names, isMore, moved } = compareNumbers(a, b, sayer(before, {}), sayer(after, {}));
    const follow = (id: string) => !(id in TYPED);
    const isAlone = [a, b].some((x) => x.tables.some((t) => follow(t.id))) && !moved.some((m) => follow(m.table));
    const isTyped = !isAlone && moved.some((m) => m.column === null || TYPED[m.table]?.includes(m.column));
    const causes: Cause[] = [...(isTyped ? [{ what: "typed" } as const] : []), ...(names.length > 0 ? [{ what: "names", pairs: names } as const] : [])];
    return { ...base, numbers: state, causes, isMore, isUnexplained: state === "other" && !isTyped };
  }
  const changes = changesFor(before, after, all);
  const isKnown = isStep(before) && isStep(after);
  if (!isKnown && !isAkin(a, b, renamesIn(changes))) return null;
  const alone = { causes: [], renames: renamesIn(changes), isMoved: false, isScaled: false, isFlipped: a.analysis === "association" && a.outcome !== a.group && renamed(a.outcome ?? "", renamesIn(changes)) === b.group, steps: [] };
  const choices: Choices | null = isKnown ? choicesOf(before, after, renamesIn(changes)) : alone;
  if (!choices) return null;
  const [mine, theirs] = choices.isFlipped ? [withoutShares(a), withoutShares(b)] : [{ result: a, wrong: [] }, { result: b, wrong: [] }];
  const { state, names, isMore, moved } = compareNumbers(choices.isFlipped ? flipped(mine.result) : a, theirs.result, sayer(before, choices.renames), sayer(after, {}), changes?.reordered);
  moved.push(...mine.wrong, ...theirs.wrong);
  const numbers = moved.length > 0 ? "other" : state;
  const causes = [...choices.causes];
  for (const c of recorded(a, b)) if (!causes.some((o) => o.what === "analysis" || (o.what === "setting" && c.what === "setting" && o.setting === c.setting))) causes.push(c);
  const isSameFile = sameContents(contentsOf(before), contentsOf(after));
  if (!isSameFile && changes && isKnown) {
    const touched = touchedBy([before], changes).touched[0];
    if (touched) {
      const { reasons, columns } = touched;
      causes.push({ what: "data", added: reasons.includes("people") ? changes.rowsAddedTotal : 0, removed: reasons.includes("people") ? changes.rowsRemovedTotal : 0, columns, isOrder: reasons.includes("order") });
    }
  }
  const isUnseen = !isSameFile && !(changes && isKnown);
  if (numbers === "other") {
    const [older, newer] = [a, b].sort((x, y) => rulesOf(x) - rulesOf(y));
    if (numbersCanDiffer(older, rulesOf(newer))) causes.push({ what: "rules", was: rulesOf(a), is: rulesOf(b) });
    if (isUnseen) causes.push({ what: "files", was: a.rowsTotal, is: b.rowsTotal });
    if (causes.length === 0) causes.push(...choices.steps);
    // An order explains only the numbers that go by it. One other number, and nothing is explained.
    if (causes.length === 0) {
      const rows = changes?.reordered ? moved.filter((m) => isLoose(a.analysis, m, BY_ROWS)) : [];
      const places = choices.isMoved ? moved.filter((m) => isLoose(a.analysis, m, choices.isScaled ? [...BY_PLACES, ...BY_SCALE] : BY_PLACES) && !rows.includes(m)) : [];
      // What is drawn from the rows of the changed scale moves in its last digits.
      if (moved.every((m) => rows.includes(m) || places.includes(m) || (choices.isMoved && m.column !== null && /^(boot|bc)_/.test(m.column) && m.far < 1e-3))) {
        if (rows.length > 0) causes.push({ what: "order" });
        if (places.length > 0) causes.push({ what: "places" });
      }
    }
  }
  // Another word for the same people is no other number, and still not the same result.
  if (causes.length === 0 && names.length > 0) causes.push({ what: "names", pairs: names });
  if (numbers !== "other" && isNewlyImpossible(a, b)) causes.push({ what: "check" });
  const part = numbers === "other" ? null : partNewlyImpossible(a, b);
  if (part) causes.push({ what: "check", part });
  if (numbers !== "other" && isNewlyOpen(a, b)) causes.push({ what: "open" });
  const isUnexplained = numbers === "other" && causes.every((c) => c.what === "names");
  const isLeft = choices.isFlipped && [a, b].some((x) => x.tables.some((t) => t.id === "share_difference"));
  return { ...base, causes, numbers, isMore: isMore || isLeft, names: choices.renames, isUnknown: !isKnown, isUnseen: isUnseen && numbers !== "other", isReordered: numbers === "other" && isOtherOrder(before, after), isUnexplained };
}

function pairItems(before: OutputItem, after: OutputItem, changes: VersionChanges[], links: Links): Pair | null {
  if (isAnalysis(before) && isAnalysis(after)) return pairAnalyses(before, after, changes, links);
  const base = { ...NOTHING, before, after };
  if (before.kind === "script" && after.kind === "script") {
    if (before.id !== after.id && before.code !== after.code && (!before.title || before.title !== after.title)) return null;
    const isSame = same(before.result.blocks, after.result.blocks);
    const isRead = before.result.fileSha256 !== after.result.fileSha256;
    const causes: Cause[] = [...(before.code === after.code ? [] : [{ what: "code" } as const]), ...(isRead && !isSame ? [{ what: "read" } as const] : [])];
    return { ...base, numbers: isSame ? "same" : "other", causes, isUnseen: isRead && isSame, isUnexplained: !isSame && causes.length === 0, r: before.result.rVersion === after.result.rVersion ? null : [before.result.rVersion, after.result.rVersion] };
  }
  if (before.kind === "spss" && after.kind === "spss") {
    if (before.id !== after.id && before.output.fileName !== after.output.fileName) return null;
    const isSame = same(before.output.parts, after.output.parts);
    return { ...base, numbers: isSame ? "same" : "other", causes: [], isUnexplained: !isSame };
  }
  return null;
}

/** How far two results are from each other. Another analysis of the same columns is the last thing to take. */
const farness = ({ causes, numbers, before, after }: Pair) =>
  causes.reduce((n, c) => n + (c.what === "analysis" ? 100 : c.what === "columns" ? 10 : c.what === "check" || c.what === "open" ? 0 : 1), 0) + (before.id === after.id ? 0 : 0.5) + (numbers === "other" ? 0.25 : 0);

/* ---- the two runs ---- */

const plain = (words: string) => words.normalize("NFKC").replace(/\s+/g, " ").trim();
function hypothesesOf(before: Run, after: Run, pairs: Pair[], locale: "ar" | "en"): HypothesisPair[] {
  const [was, is] = [before, after].map(({ chapter, items }) => (chapter ? entriesOf(chapter, items, locale) : []));
  // What the open thesis would decide if the check had found in its models what it found in those of the earlier run, and by the rules of then.
  const having = (what: "check" | "open") => new Map(pairs.flatMap(({ before: b, after: a, causes }) => (isAnalysis(b) && causes.some((c) => c.what === what && !("part" in c)) ? [[a.id, b.result] as const] : [])));
  const [checked, open] = [having("check"), having("open")];
  const farOf = (h: Chapter["hypotheses"][number], some: typeof checked): HypothesisPair["byCheck"] => {
    const mine = pairs.filter(({ after: a }) => some.has(a.id) && h.results.some((l) => l.itemId === a.id));
    return mine.length === 0 ? undefined : mine.some(({ numbers }) => numbers === "digits") ? "digits" : "same";
  };
  const asThen = (i: OutputItem): OutputItem => {
    if (!isAnalysis(i)) return i;
    const [check, rules] = [checked.get(i.id), open.get(i.id)];
    return { ...i, result: { ...i.result, ...(check && { notes: withCheckOf(i.result.notes, check.notes) }), ...(rules && { engine: rules.engine }) } };
  };
  const then = after.chapter && checked.size + open.size > 0 ? entriesOf(after.chapter, after.items.map(asThen), locale) : null;
  /** The verdict alone. What the newer rules would say of it stands beside it. */
  const verdict = ({ today: _, ...own }: Decision) => own;
  const left = [...was];
  const all = is.flatMap((e, i): HypothesisPair[] => {
    const own = left.findIndex((o) => plain(o.h.text) === plain(e.h.text));
    const at = own >= 0 ? own : left.findIndex((o) => o.h.id === e.h.id);
    if (at < 0) return [{ text: e.h.text, what: "added" }];
    const [old] = left.splice(at, 1);
    const found: HypothesisPair[] = [];
    if (own < 0) found.push({ text: e.h.text, what: "words" });
    if (!same(verdict(old.decision), verdict(e.decision))) {
      const isSame = then !== null && same(verdict(old.decision), verdict(then[i].decision));
      const [byCheck, byRule] = isSame ? [farOf(e.h, checked), farOf(e.h, open)] : [];
      found.push({ text: e.h.text, what: "decision", was: old.decision, is: e.decision, ...(byCheck && { byCheck }), ...(byRule && { byRule }) });
    }
    return found;
  });
  return [...all, ...left.map((o): HypothesisPair => ({ text: o.h.text, what: "gone" }))];
}

export function compareRuns(before: Run, after: Run, changes: VersionChanges[], locale: "ar" | "en"): TwoRuns {
  const isResult = (i: OutputItem) => i.kind !== "text";
  const [was, is] = [before.items.filter(isResult), after.items.filter(isResult)];
  const isJoined = (i: OutputItem) => isAnalysis(i) && Boolean(i.result.joined);
  const [taken, given] = [new Set<number>(), new Set<number>()];
  const links = new Map<string, Pair>();
  // Tables that are put together come last: the reason for a number in them stands with the result that it came from.
  const kept = [false, true].flatMap((joined) => {
    const near = was.flatMap((b, i) => is.flatMap((a, k) => {
      const pair = isJoined(b) === joined && isJoined(a) === joined ? pairItems(b, a, changes, links) : null;
      return pair ? [{ pair, i, k, far: farness(pair) }] : [];
    }));
    near.sort((x, y) => x.far - y.far || Math.abs(x.i - x.k) - Math.abs(y.i - y.k) || x.k - y.k);
    const found = near.filter(({ i, k }) => !taken.has(i) && !given.has(k) && (taken.add(i), given.add(k), true));
    for (const { pair } of found) links.set(linkOf(pair.before.id, pair.after.id), pair);
    return found;
  }).sort((x, y) => x.k - y.k);
  const pairs = kept.map((x) => x.pair);

  const form = new Set<Form>();
  if (kept.some((x, n) => n > 0 && x.i < kept[n - 1].i)) form.add("order");
  const notes = ({ items }: Run) => items.filter((i) => i.kind === "text").map((i) => [i.title, i.text]);
  if (!same(notes(before), notes(after))) form.add("notes");
  for (const { before: b, after: a, causes, numbers } of pairs) {
    if (b.title !== a.title) form.add("titles");
    if (!isAnalysis(b) || !isAnalysis(a)) continue;
    if (!same([b.aiDraft, b.why], [a.aiDraft, a.why])) form.add("drafts");
    if (numbers === "digits") form.add("digits");
    if (numbers !== "other" && a.result.rVersion !== b.result.rVersion) form.add("r");
    if (numbers !== "other" && rulesOf(a.result) !== rulesOf(b.result) && !causes.some((c) => c.what === "check" || c.what === "open")) form.add("rules");
    if (numbers !== "other" && isOtherOrder(b, a)) form.add("wordOrder");
    const [x, y] = [b.made?.work, a.made?.work];
    if (!x || !y) continue;
    const seen = changesFor(b, a, changes);
    if (x.sha256 !== y.sha256 && sameContents(contentsOf(b), contentsOf(a))) form.add("saved");
    if (seen?.reordered && !causes.some((c) => c.what === "order")) form.add("rows");
    if (seen?.columnsRenamed.length || (x.columns.length === y.columns.length && sameContents(x, y) && !same(x.columns, y.columns))) form.add("columns");
    if (x.source.type === "file" && y.source.type === "file" && x.source.path !== y.source.path) form.add("moved");
    if (isStep(b) && isStep(a)) {
      const found = choicesOf(b, a, renamesIn(seen))?.renames ?? {};
      if (Object.keys(found).some((n) => !x.columns.includes(n))) form.add("names");
    }
  }
  return {
    pairs,
    gone: was.filter((_, i) => !taken.has(i)),
    added: is.filter((_, k) => !given.has(k)),
    hypotheses: hypothesesOf(before, after, pairs, locale),
    form: [...form],
  };
}

/** Whether something other than its form differs in a result. */
export const isOther = ({ causes, isUnexplained }: Pair) => isUnexplained || causes.length > 0;

/** Each cause once, with the results that it reaches. One decision about several columns stays one, also where a result uses only some of them. */
export function gathered(pairs: Pair[]): { cause: Cause; pairs: Pair[] }[] {
  const all = new Map<string, { cause: Cause; pairs: Pair[] }>();
  for (const pair of pairs) {
    for (const cause of pair.causes) {
      const key = text("names" in cause ? { ...cause, names: 0 } : cause);
      const known = all.get(key);
      if (!known) all.set(key, { cause: "names" in cause ? { ...cause, names: [...cause.names] } : cause, pairs: [pair] });
      else {
        known.pairs.push(pair);
        if ("names" in cause && "names" in known.cause) known.cause.names = [...new Set([...known.cause.names, ...cause.names])];
      }
    }
  }
  return [...all.values()];
}

/** The data files that have to be looked at to say what differs in them: those of results that belong together, or have one name, or are the only ones. */
export function filesToLookAt(before: Run, after: Run): { was: FileVersion; is: FileVersion }[] {
  const worksOf = ({ items }: Run) => {
    const steps = items.filter(isStep).filter((s) => s.made.work.source.type === "file");
    return steps.filter((s, i) => steps.findIndex((x) => sameContents(contentsOf(x), contentsOf(s))) === i);
  };
  const versionOf = ({ made: { work } }: Step): FileVersion => ({ path: work.source.type === "file" ? work.source.path : null, sheet: work.sheet, encoding: work.encoding, reading: work.reading ?? null });
  const [was, is] = [worksOf(before), worksOf(after)];
  return was.flatMap((b) => is.flatMap((a) => {
    const isOne = (was.length === 1 && is.length === 1) || b.result.fileName === a.result.fileName;
    // The very same place holds only one of the two today.
    return isOne && !sameContents(contentsOf(b), contentsOf(a)) && !same(versionOf(b), versionOf(a)) ? [{ was: versionOf(b), is: versionOf(a) }] : [];
  }));
}
