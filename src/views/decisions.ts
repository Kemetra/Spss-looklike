import type { AnalysisKind, Axis, Construct, DataAnalysisRequest, DataAnalysisResult, Exclusion, Mend, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION, inOrder, sameContents, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { calledSince, withMend } from "./mends";
import { keysOf } from "./repeat";
import { GUESSES, NEEDS } from "./studyDesign";

/** Something that was decided in another way when a result was calculated. */
export interface Changed {
  what: "words" | "names" | "groups" | "order" | "numbers" | "missing" | "written" | "axis" | "axis_gone" | "people" | "pairs" | "design";
  name: string;
  /** What a model calls the axis, where the person gave it another name there. */
  as?: string;
}

/** Different answers under one name. Ways of writing one answer are no group. */
const isGroup = (m: Mend) => m.type === "same" && m.grouped === true;

const text = (x: unknown) => JSON.stringify(x, inOrder);
const sorted = <T>(all: T[]) => [...all].sort((a, b) => (text(a) < text(b) ? -1 : 1));

/** A preparation by the names of the columns, which hold in every version of the file. */
function byName({ columns, choices, preparation = NO_PREPARATION }: Pick<SavedSession, "columns" | "choices" | "preparation">) {
  const nameOf = (key: string) => (key.startsWith("S") ? key : `${key[0] === "C" ? "V" : key[0]} ${columns[Number(/\d+/.exec(key)?.[0]) - 1] ?? key}`);
  const of = (key: string) => (column: string) => nameOf(column).slice(2) === key;
  return {
    preparation,
    nameOf,
    groups: (column: string) => sorted((preparation.mends ?? []).flatMap((m) => (m.type === "same" && isGroup(m) && of(column)(m.column) ? [{ to: m.to, texts: sorted(m.texts) }] : []))),
    words: (column: string) => (preparation.mends ?? []).filter((m) => !isGroup(m) && m.type !== "names" && of(column)(m.column)).map((m) => (m.type === "same" ? { to: m.to, texts: sorted(m.texts) } : sorted(m.answers))),
    names: (column: string) => sorted((preparation.mends ?? []).flatMap((m) => (m.type === "names" && of(column)(m.column) ? m.answers : []))),
    order: (column: string) => (preparation.orders ?? []).filter((o) => of(column)(o.column)).map((o) => o.answers),
    numbers: (column: string) => preparation.codings.filter((c) => c.columns.some(of(column))).map((c) => sorted(c.answers)),
    missing: (column: string) => sorted(preparation.missing.filter((m) => of(column)(m.column)).map((m) => m.value)),
    /** Numbers such as 99, and whether the person said that they mean no answer. */
    codes: (column: string) => new Map(Object.entries(choices.noAnswer).flatMap(([id, isCode]) => (of(column)(id.split(":")[0]) ? [[id.slice(id.indexOf(":") + 1), isCode] as const] : []))),
    written: (column: string) => (preparation.themes ?? []).filter((s) => of(column)(s.column)).map(({ codes, answers, second }) => ({ codes, answers, second })),
    axis: ({ items, reversed, min, max, minAnswered }: Axis) => ({ items: items.map(nameOf), reversed: sorted(reversed.map(nameOf)), min, max, minAnswered }),
    people: (rows: boolean) => sorted((preparation.excluded ?? []).flatMap((e): Exclusion[] => (e.type !== "rows" ? [{ ...e, column: nameOf(e.column) }] : rows && e.rows.length > 0 ? [{ ...e, rows: sorted(e.rows) }] : []))),
    pairs: preparation.joined && { ...preparation.joined, unit: nameOf(preparation.joined.unit), role: nameOf(preparation.joined.role) },
    /** How the answers were collected, where a result of this analysis has something to say about it. */
    design: (analysis: AnalysisKind, group: string | null) => {
      const { design, joined } = preparation;
      if (!design || design.rows === "apart" || (joined && design.rows !== "places")) return null;
      const { rows, level } = NEEDS[analysis];
      const isSilent = rows === "own" || (rows === "shared" && group !== null && group === (design.unit && nameOf(design.unit))) || (rows === "counted" && !level && !group && design.rows === "places");
      return isSilent ? null : { rows: design.rows, unit: design.unit && nameOf(design.unit) };
    },
  };
}

/** The axis of today that a result means. One that was deleted can have left its key to an axis about something else. */
function axisNow(before: Axis, then: ReturnType<typeof byName>, now: ReturnType<typeof byName>): Axis | undefined {
  const axis = now.preparation.axes.find((a) => a.key === before.key);
  if (!axis) return undefined;
  const [was, is] = [then.axis(before).items, now.axis(axis).items];
  return axis.name === before.name || is.filter((i) => was.includes(i)).length * 2 >= Math.max(is.length, was.length) ? axis : undefined;
}

/**
 * The axes of older work whose key means something else today, such as one that was deleted or has other items. A key can
 * be used again for another axis, so a choice with it must not be taken over.
 */
export function axesNotSame(work: SavedSession, now: SavedSession): Set<string> {
  const [then, today] = [byName(work), byName(now)];
  const gone = new Set<string>();
  const isSame = (axis: Axis | undefined, seen: string[] = []): boolean => {
    const is = axis && now.preparation?.axes.find((a) => a.key === axis.key);
    if (!axis || !is || seen.includes(axis.key)) return false;
    return axis.name === is.name && text(then.axis(axis)) === text(today.axis(is)) && axis.items.every((k) => !k.startsWith("S") || isSame(then.preparation.axes.find((a) => a.key === k), [...seen, axis.key]));
  };
  for (const axis of then.preparation.axes) if (!isSame(axis)) gone.add(axis.key);
  return gone;
}

/**
 * Columns of older work that the app made and that have the same key today but another meaning: with other numbers for the
 * words, or of the other person of a pair.
 */
export function madeOtherwise(work: SavedSession, now: SavedSession): (key: string) => boolean {
  const [then, today] = [byName(work), byName(now)];
  const isPaired = text(then.pairs ?? null) !== text(today.pairs ?? null);
  const isOneSided = Boolean(then.pairs) !== Boolean(today.pairs);
  return (key) => {
    if (isOneSided || (isPaired && /[abdg]$/.test(key))) return true;
    if (!/^[A-Z]\d/.test(key) || key.startsWith("V") || key.startsWith("S")) return false;
    const name = then.nameOf(key).slice(2);
    return text(then.numbers(name)) !== text(today.numbers(name)) || text(then.written(name)) !== text(today.written(name));
  };
}

const CHECKS: readonly string[] = ["reliability", "steadiness"];
/** What a check of an axis is calculated from: a reversed item counts with its turned answers. */
const checked = (axis: Axis, side = "") => axis.items.map((k) => `${axis.reversed.includes(k) ? `R${k.slice(1)}` : k}${side}`);
/** With two people in one row, a result asks for the answers of one of them ("V3a"), or for the average of both ("V3", and ""). */
function sideOf(columns: string[], preparation: Preparation = NO_PREPARATION): string {
  const sides = new Set(preparation.joined ? columns.map((k) => /[abdg]$/.exec(k)?.[0] ?? "") : []);
  return sides.size === 1 ? [...sides][0] : "";
}

/** An axis that has other items today than a result was made with. `at`: its place in a model; null in a check of the axis. */
export interface AxisToday {
  axis: Axis;
  items: string[];
  at: number | null;
  /** The answers that the axis allows today, for a model that had them from the axis. */
  range?: [number, number];
  /** What the model calls it, where that is another name. */
  as?: string;
}
/** An axis that was changed or taken away, and a part of a result with questions of it that nobody can say it of. `as`: what a model calls that part; null in a check. */
export interface AxisUnsure {
  name: string;
  as: string | null;
}

/**
 * The axes that a result names only by their items, where these are others today. The check of an axis is such a result, and so is
 * a model with an axis that has the same items: in the thesis both speak for the axis, also under a name of the model's own.
 * `unsure`: the person put a part together in another way than the axis, or it cannot follow, so it keeps its own questions.
 */
function lookAtAxes({ request, work }: Pick<Made, "request" | "work">, now: SavedSession): { found: AxisToday[]; unsure: AxisUnsure[] } {
  const constructs = request.structure?.constructs ?? [];
  const asked = CHECKS.includes(request.analysis) ? [{ name: null, items: request.variables, at: null, range: null }] : constructs.map(({ name, items, range }, at) => ({ name, items, at, range }));
  const [then, today] = [byName(work), byName(now)];
  const { first, second } = work.preparation?.joined ?? {};
  const found: AxisToday[] = [];
  const unsure: AxisUnsure[] = [];
  for (const { name, items, at, range } of asked) {
    if (items.length === 0) continue;
    const side = sideOf(items, work.preparation);
    const role = side === "a" ? first : side === "b" ? second : undefined;
    const isNamed = (a: Axis) => name === null || name === a.name || (role !== undefined && name === `${a.name} (${role})`);
    // Another range was typed for this model alone, so it stays.
    const isRanged = (before: Axis) => Boolean(range && range[0] === before.min && range[1] === before.max);
    const about = (keys: string[], { min, max }: Axis, { nameOf }: typeof then, before: Axis) => text([sorted(keys.map(nameOf)), ...(isRanged(before) || keys.some((k) => k.startsWith("R")) ? [min, max] : [])]);
    const isOther = (before: Axis) => {
      const axis = axisNow(before, then, today);
      return !axis || about(checked(before), before, then, before) !== about(checked(axis), axis, today, before);
    };
    /** An axis of today has the very questions of this part, so nothing is open. */
    const isThere = (before: Axis) => today.preparation.axes.some((a) => about(checked(a), a, today, before) === about(items, before, then, before));

    const same = then.preparation.axes.filter((a) => text(sorted(checked(a, side))) === text(sorted(items)));
    const named = same.find(isNamed);
    // Two axes with the same items cannot be told apart without the name.
    const before = named ?? (same.length === 1 ? same[0] : undefined);
    const axis = before && axisNow(before, then, today);
    if (before && !isOther(before)) continue;
    if (before && axis && (named || !isThere(before))) {
      found.push({ axis, items: checked(axis, side), at, ...(isRanged(before) && { range: [axis.min, axis.max] }), ...(!named && name !== null && { as: name }) });
      continue;
    }
    const columnOf = (key: string) => then.nameOf(key).slice(2);
    const columns = new Set(items.map(columnOf));
    const near = before ? [before] : same.length > 0 ? same : then.preparation.axes.filter((a) => a.items.some((k) => !k.startsWith("S") && columns.has(columnOf(k))));
    unsure.push(...near.filter((a) => isOther(a) && !isThere(a)).map((a) => ({ name: a.name, as: name })));
  }
  // One item cannot measure two axes of a model, so such a model keeps the items that it has.
  // The same question of two people in one row is two items.
  const own = ({ nameOf }: typeof then) => (key: string) => `${nameOf(key)}${sideOf([key], work.preparation)}`;
  const fits = (some: AxisToday[]) => {
    const all = constructs.flatMap((c, at) => some.find((f) => f.at === at)?.items.map(own(today)) ?? c.items.map(own(then)));
    return new Set(all).size === all.length;
  };
  // The answers that an axis allows are no matter of its items.
  const isSameItems = ({ at, items }: AxisToday) => at !== null && text(sorted(items.map(own(today)))) === text(sorted(constructs[at].items.map(own(then))));
  // An axis under its own name comes before one that the model calls something else.
  const kept = [found, found.filter((f) => f.as === undefined)].find(fits) ?? found.filter(isSameItems);
  const left = found.filter((f) => !kept.includes(f)).map(({ axis, at }) => ({ name: axis.name, as: at === null ? null : constructs[at].name }));
  return { found: kept, unsure: [...unsure, ...left] };
}
export const axesToday = (made: Pick<Made, "request" | "work">, now: SavedSession): AxisToday[] => lookAtAxes(made, now).found;
/** Changed axes that the app cannot say whether a result has to follow. Its numbers are not called old for them. */
export const unsureAxes = (made: Pick<Made, "request" | "work">, now: SavedSession): AxisUnsure[] => lookAtAxes(made, now).unsure;

/** A model with the items that its axes have today. What was said about an item goes with it. */
function modelToday<M extends { constructs: Construct[]; errors?: [string, string][]; released?: string[] }>(model: M, axes: AxisToday[]): M {
  if (!axes.some((a) => a.at !== null)) return model;
  const constructs = model.constructs.map((c, i) => {
    const own = axes.find((a) => a.at === i);
    return own ? { ...c, items: own.items, ...(own.range && { range: own.range }) } : c;
  });
  const isIn = (key: string) => constructs.some((c) => c.items.includes(key));
  return { ...model, constructs, ...(model.errors && { errors: model.errors.filter((pair) => pair.every(isIn)) }), ...(model.released && { released: model.released.filter(isIn) }) };
}
const checkToday = (axes: AxisToday[]) => axes.find((a) => a.at === null)?.items;

/** The same question about the axes as they are today, as it is asked and as it stands on the form. */
export const requestToday = (request: DataAnalysisRequest, axes: AxisToday[]): DataAnalysisRequest => ({
  ...request,
  variables: checkToday(axes) ?? request.variables,
  structure: request.structure && modelToday(request.structure, axes),
});
export const choicesToday = (choices: Choices, axes: AxisToday[]): Choices => ({ ...modelToday(choices, axes), chosen: checkToday(axes) ?? choices.chosen });

/**
 * What was decided in another way since a result was calculated, as far as it touches the result. `now`: the same data as
 * they are prepared today. `notes`: what the result says; without them, nobody is told that a guess in it was answered.
 */
export function changedSince(made: Made, now: SavedSession, notes: DataAnalysisResult["notes"] = []): Changed[] {
  const [then, today] = [byName(made.work), byName(now)];
  const keys = [...keysOf(made.request, then.preparation)];
  const axes = then.preparation.axes.filter((a) => keys.includes(a.key));
  const columns = [...new Set(keys.filter((k) => !k.startsWith("S")).map((k) => then.nameOf(k).slice(2)))];
  const found: Changed[] = [];
  for (const what of ["words", "names", "groups", "order", "numbers", "missing", "written"] as const) {
    // A number that nobody was asked about today says nothing.
    const isOther = (name: string) => what === "missing" && [...today.codes(name)].some(([value, isCode]) => isCode !== (then.codes(name).get(value) ?? false));
    for (const name of columns) if (text(then[what](name)) !== text(today[what](name)) || isOther(name)) found.push({ what, name });
  }
  for (const before of axes) {
    const axis = axisNow(before, then, today);
    if (!axis) found.push({ what: "axis_gone", name: before.name });
    else if (text(then.axis(before)) !== text(today.axis(axis))) found.push({ what: "axis", name: axis.name });
  }
  for (const { axis, as } of axesToday(made, now)) if (!found.some((c) => c.what === "axis" && c.name === axis.name && c.as === as)) found.push({ what: "axis", name: axis.name, ...(as !== undefined && { as }) });
  // The number of a row says something about the very same table only.
  const rows = sameContents(made.work, now);
  if (text(then.people(rows)) !== text(today.people(rows))) found.push({ what: "people", name: "" });
  // By its name: the same column can stand in another place of another saving of the file.
  const { analysis } = made.request;
  const group = made.request.group && then.nameOf(made.request.group);
  if (text(then.pairs ?? null) !== text(today.pairs ?? null)) found.push({ what: "pairs", name: "" });
  // The file looked as if its rows go together, and the person has said since that they do not.
  else if (text(then.design(analysis, group)) !== text(today.design(analysis, group)) || (now.preparation?.design?.rows === "apart" && notes.some((n) => GUESSES.includes(n.code)))) found.push({ what: "design", name: "" });
  return found;
}

/** Without its axis, or with other rows, the same question cannot be asked of today's preparation. */
export const isOwnOnly = (changed: Changed[]) => changed.some((c) => c.what === "axis_gone" || c.what === "pairs");

/**
 * What words mean, and how an answer is written, is no choice of one analysis: what was mended since counts for every
 * result. Which answers were put together in a group is one, so a result keeps its own groups. How the answers were
 * collected is a fact about the data too.
 */
export function withMendsOf(own: Preparation, today: Preparation): Preparation {
  const mends = (today.mends ?? []).filter((m) => !isGroup(m));
  const mended = new Set(mends.map((m) => m.column));
  const others = (own.mends ?? []).filter((m) => !isGroup(m) && !mended.has(m.column));
  /** A group holds an answer in the way that it is written now. */
  const now = (column: string, answer: string) => (mended.has(column) ? calledSince(own.mends, mends, column, answer) : answer);
  const groups = (own.mends ?? []).flatMap((m) => (m.type === "same" && isGroup(m) ? [{ ...m, texts: [...new Set(m.texts.map((x) => now(m.column, x)))] }] : []));
  const excluded = own.excluded?.map((e) => (e.type === "answer" && (own.mends ?? []).some((m) => m.type === "names" && m.column === e.column) ? { ...e, text: now(e.column, e.text) } : e));
  const start = mends.reduce(withMend, { ...own, ...(excluded && { excluded }), mends: others });
  return { ...start, mends: [...(start.mends ?? []), ...groups], design: today.design };
}
