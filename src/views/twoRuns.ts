import type { DataAnalysisResult, FileVersion, ResultLabel, ResultTable, VersionChanges } from "../types/dataAnalysis";
import { NO_PREPARATION, contentsOf, inOrder, isDrawn, sameContents, type Made, type SavedSession } from "./analysisChoices";
import type { Chapter, Decision } from "./chapter";
import { entriesOf } from "./chapterEntries";
import type { Changed } from "./decisions";
import { canDiffer, rulesOf } from "./engineRules";
import type { AnalysisItem, OutputItem } from "./outputs";
import { columnsToday, differencesOf, labelIn, withAxesOf, withoutToken, type Difference, type LockedPlan } from "./planRecord";
import { followUpBy, isStep, keysOf, numberOf, renamed, type Renames, type Step } from "./repeat";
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
  /** The data files differ, and nobody could look at both. */
  | { what: "files"; was: number; is: number }
  | { what: "rules"; was: number; is: number }
  | { what: "shake" }
  /** A table that is put together: a result in it has other numbers. */
  | { what: "sources" }
  /** Numbers that a person typed from a study. */
  | { what: "typed" }
  | { what: "code" }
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
  /** Columns, axes and the like that have another name now. */
  names: Renames;
  /** The versions of R, where they differ. */
  r: [string, string] | null;
}
/** Differences that change no result. */
export type Form = "order" | "titles" | "notes" | "columns" | "names" | "saved" | "rows" | "moved" | "digits" | "rules" | "r" | "drafts";
export interface HypothesisPair {
  /** The words of the hypothesis as they are now. */
  text: string;
  what: "decision" | "words" | "added" | "gone";
  was?: Decision;
  is?: Decision;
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

interface Numbers {
  state: Pair["numbers"];
  names: [string, string][];
  isMore: boolean;
}
type Row = ResultTable["rows"][number];

function compareNumbers(before: DataAnalysisResult, after: DataAnalysisResult, was: Say, is: Say): Numbers {
  const say = (label: ResultLabel, isAfter: boolean) => (isAfter ? is : was)(label);
  const nameOf = (label: ResultLabel, isAfter: boolean) => text(say(label, isAfter));
  const names: [string, string][] = [];
  let [isOther, isDigits, isMore] = [before.rowsUsed !== after.rowsUsed, false, false];
  const cell = (a: number | null, b: number | null) => {
    if (a === b) return;
    if (isNear(a, b)) isDigits = true;
    else isOther = true;
  };
  const tables = (r: DataAnalysisResult) => r.tables.filter((t) => !DRAWN_ONLY.includes(t.id));
  const found = match(tables(before), tables(after), (t, isAfter) => text([t.id, t.subject && say(t.subject, isAfter)]));
  const isWhole = (t: ResultTable, others: ResultTable[]) => !others.some((o) => o.id === t.id);
  // A kind of table that one of them does not have at all comes from another version or another choice. One axis more is another result.
  if (found.gone.length + found.added.length > 0) {
    if (found.gone.every((t) => isWhole(t, after.tables)) && found.added.every((t) => isWhole(t, before.tables))) isMore = true;
    else isOther = true;
  }
  for (const [b, a] of found.both) {
    const columns = match(b.columns.map((c, at) => ({ c, at })), a.columns.map((c, at) => ({ c, at })), ({ c }, isAfter) => nameOf(c, isAfter));
    for (const { c } of [...columns.gone, ...columns.added]) if (c.names.length > 0) isOther = true; else isMore = true;
    const rows = match(b.rows, a.rows, (r, isAfter) => nameOf(r.label, isAfter));
    const each = (r: Row, x: Row) => columns.both.forEach(([p, q]) => cell(r.cells[p.at], x.cells[q.at]));
    rows.both.forEach(([r, x]) => each(r, x));
    // "A and B" is "B and A": the same row, where a difference has the other sign and its limits change places.
    const turned = match(rows.gone, rows.added, (r, isAfter) => text([...say(r.label, isAfter)].sort()));
    const sizes = ({ cells }: Row) => cells.map((c) => (c === null ? -1 : Math.abs(c))).sort((x, y) => x - y);
    for (const [r, x] of turned.both) {
      const [p, q] = [sizes(r), sizes(x)];
      if (columns.gone.length + columns.added.length === 0) p.forEach((n, i) => cell(n, q[i]));
      else isOther = true;
    }
    // The same rows under other names, such as a group that is called something else now.
    if (turned.gone.length !== turned.added.length) isOther = true;
    else
      turned.gone.forEach((r, i) => {
        const x = turned.added[i];
        each(r, x);
        const [from, to] = [say(r.label, false), say(x.label, true)];
        r.label.names.forEach((n, k) => {
          const pair: [string, string] = [n, x.label.names[k] ?? ""];
          if (n !== pair[1] && from.some((s) => !to.includes(s)) && !names.some((known) => same(known, pair))) names.push(pair);
        });
      });
  }
  return { state: isOther ? "other" : isDigits ? "digits" : "same", names, isMore };
}

/** Whether both hold the same numbers, whatever row or column they stand in. */
function isArranged(before: DataAnalysisResult, after: DataAnalysisResult): boolean {
  const all = (r: DataAnalysisResult) => r.tables.filter((t) => !DRAWN_ONLY.includes(t.id)).flatMap((t) => t.rows.flatMap((x) => x.cells.filter((c) => c !== null))).sort((a, b) => a - b);
  const [a, b] = [all(before), all(after)];
  return before.rowsUsed === after.rowsUsed && a.length === b.length && a.every((n, i) => isNear(n, b[i]));
}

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
  /** The request names its columns in another order, or in other places. */
  isMoved: boolean;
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
    return {
      what: "axis", name, added: b.filter((n) => !a.includes(n)), gone: a.filter((n) => !b.includes(n)), turned: a.filter((n) => b.includes(n) && x.includes(n) !== y.includes(n)),
      range: range(old) === range(axis) ? null : [range(old), range(axis)], least: old.minAnswered === axis.minAnswered ? null : [old.minAnswered, axis.minAnswered],
    };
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
  return { causes: together(causes), renames: called, isMoved: !same(was.made.request, is.made.request), steps: together(steps) };
}

/* ---- one result beside the other ---- */

const NOTHING = { isUnexplained: false, isUnknown: false, isMore: false, isUnseen: false, names: {}, r: null } as const;
/** Analyses that draw samples from the rows also where nobody is asked about it. */
const BY_CHANCE = ["prediction", "shake", "profiles", "missing_answers", "importance", "turning", "agreement", "must_have", "recipes", "choices", "clusters", "raters", "steadiness", "preferences", "test_items", "answer_map", "moderation", "fairness", "method_bias", "counts", "who_missing", "find_factors"];

const changesFor = (before: AnalysisItem, after: AnalysisItem, all: VersionChanges[]) =>
  all.find((c) => c.old.sha256 === before.result.fileSha256 && c.old.sheet === before.result.sheet && c.new.sha256 === after.result.fileSha256 && c.new.sheet === after.result.sheet);
const renamesIn = (changes: VersionChanges | undefined): Renames => Object.fromEntries((changes?.columnsRenamed ?? []).map((r) => [r.from, r.to]));

function pairAnalyses(before: AnalysisItem, after: AnalysisItem, all: VersionChanges[]): Pair | null {
  const [a, b] = [before.result, after.result];
  const r: Pair["r"] = a.rVersion === b.rVersion ? null : [a.rVersion, b.rVersion];
  const base = { ...NOTHING, before, after, r };
  if (a.joined || b.joined) {
    if (!a.joined || !b.joined) return null;
    const [x, y] = [a.joined.sources, b.joined.sources];
    const plain = sayer(before, {});
    const isSame = x.length === y.length && x.every((s, i) => compareNumbers(s.result, y[i].result, plain, plain).state !== "other");
    return { ...base, r: null, numbers: isSame ? "same" : "other", causes: isSame ? [] : [{ what: "sources" }] };
  }
  if (a.analysis === "published" || b.analysis === "published") {
    if (a.analysis !== b.analysis) return null;
    const { state } = compareNumbers(a, b, sayer(before, {}), sayer(after, {}));
    return { ...base, r: null, numbers: state, causes: state === "other" ? [{ what: "typed" }] : [] };
  }
  const changes = changesFor(before, after, all);
  const isKnown = isStep(before) && isStep(after);
  if (!isKnown && (a.analysis !== b.analysis || a.outcome !== b.outcome || a.group !== b.group)) return null;
  const choices = isKnown ? choicesOf(before, after, renamesIn(changes)) : { causes: [], renames: renamesIn(changes), isMoved: false, steps: [] };
  if (!choices) return null;
  const { state, names, isMore } = compareNumbers(a, b, sayer(before, choices.renames), sayer(after, {}));
  let numbers = state;
  const causes = [...choices.causes];
  const isSameFile = sameContents(contentsOf(before), contentsOf(after));
  if (!isSameFile && changes && isKnown) {
    const touched = touchedBy([before], changes).touched[0];
    if (touched) {
      const { reasons, columns } = touched;
      causes.push({ what: "data", added: reasons.includes("people") ? changes.rowsAddedTotal : 0, removed: reasons.includes("people") ? changes.rowsRemovedTotal : 0, columns, isOrder: reasons.includes("order") });
    }
  }
  const isUnseen = !isSameFile && !(changes && isKnown);
  // The two factors of a table that changed places turn the table, and nothing else.
  if (numbers === "other" && causes.length === 0 && choices.isMoved && isArranged(a, b)) numbers = "same";
  if (numbers === "other") {
    const [older, newer] = [a, b].sort((x, y) => rulesOf(x) - rulesOf(y));
    if (canDiffer(older, rulesOf(newer))) causes.push({ what: "rules", was: rulesOf(a), is: rulesOf(b) });
    if (isUnseen) causes.push({ what: "files", was: a.rowsTotal, is: b.rowsTotal });
    const byChance = isKnown && (BY_CHANCE.includes(a.analysis) || isDrawn({ kind: a.analysis, ordered: before.made.request.details?.ordered === true }));
    if (causes.length === 0) causes.push(...choices.steps);
    if (causes.length === 0 && changes?.reordered && byChance) causes.push({ what: "order" });
  }
  // Another word for the same people is no other number, and still not the same result.
  if (causes.length === 0 && names.length > 0) causes.push({ what: "names", pairs: names });
  const isUnexplained = numbers === "other" && causes.every((c) => c.what === "names");
  return { ...base, causes, numbers, isMore, names: choices.renames, isUnknown: !isKnown, isUnseen: isUnseen && numbers !== "other", isUnexplained };
}

function pairItems(before: OutputItem, after: OutputItem, changes: VersionChanges[]): Pair | null {
  if (isAnalysis(before) && isAnalysis(after)) return pairAnalyses(before, after, changes);
  const base = { ...NOTHING, before, after };
  if (before.kind === "script" && after.kind === "script") {
    if (before.id !== after.id && before.code !== after.code && (!before.title || before.title !== after.title)) return null;
    const isSame = same(before.result.blocks, after.result.blocks);
    const causes: Cause[] = before.code === after.code ? [] : [{ what: "code" }];
    return { ...base, numbers: isSame ? "same" : "other", causes, isUnexplained: !isSame && causes.length === 0, r: before.result.rVersion === after.result.rVersion ? null : [before.result.rVersion, after.result.rVersion] };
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
  causes.reduce((n, c) => n + (c.what === "analysis" ? 100 : c.what === "columns" ? 10 : 1), 0) + (before.id === after.id ? 0 : 0.5) + (numbers === "other" ? 0.25 : 0);

/* ---- the two runs ---- */

const plain = (words: string) => words.normalize("NFKC").replace(/\s+/g, " ").trim();
function hypothesesOf(before: Run, after: Run, locale: "ar" | "en"): HypothesisPair[] {
  const [was, is] = [before, after].map(({ chapter, items }) => (chapter ? entriesOf(chapter, items, locale) : []));
  const left = [...was];
  const all = is.flatMap((e): HypothesisPair[] => {
    const own = left.findIndex((o) => plain(o.h.text) === plain(e.h.text));
    const at = own >= 0 ? own : left.findIndex((o) => o.h.id === e.h.id);
    if (at < 0) return [{ text: e.h.text, what: "added" }];
    const [old] = left.splice(at, 1);
    const found: HypothesisPair[] = [];
    if (own < 0) found.push({ text: e.h.text, what: "words" });
    if (!same(old.decision, e.decision)) found.push({ text: e.h.text, what: "decision", was: old.decision, is: e.decision });
    return found;
  });
  return [...all, ...left.map((o): HypothesisPair => ({ text: o.h.text, what: "gone" }))];
}

export function compareRuns(before: Run, after: Run, changes: VersionChanges[], locale: "ar" | "en"): TwoRuns {
  const isResult = (i: OutputItem) => i.kind !== "text";
  const [was, is] = [before.items.filter(isResult), after.items.filter(isResult)];
  const near = was.flatMap((b, i) => is.flatMap((a, k) => {
    const pair = pairItems(b, a, changes);
    return pair ? [{ pair, i, k, far: farness(pair) }] : [];
  }));
  near.sort((x, y) => x.far - y.far || Math.abs(x.i - x.k) - Math.abs(y.i - y.k) || x.k - y.k);
  const [taken, given] = [new Set<number>(), new Set<number>()];
  const kept = near.filter(({ i, k }) => !taken.has(i) && !given.has(k) && (taken.add(i), given.add(k), true)).sort((x, y) => x.k - y.k);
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
    if (numbers !== "other" && rulesOf(a.result) !== rulesOf(b.result)) form.add("rules");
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
    hypotheses: hypothesesOf(before, after, locale),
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
