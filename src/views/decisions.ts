import type { AnalysisKind, Axis, Construct, DataAnalysisRequest, DataAnalysisResult, Exclusion, Mend, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION, inOrder, sameContents, type Choices, type Made, type SavedSession } from "./analysisChoices";
import { withMend } from "./mends";
import { keysOf } from "./repeat";
import { GUESSES, NEEDS } from "./studyDesign";

/** Something that was decided in another way when a result was calculated. */
export interface Changed {
  what: "words" | "groups" | "order" | "numbers" | "missing" | "written" | "axis" | "axis_gone" | "people" | "pairs" | "design";
  name: string;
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
    words: (column: string) => (preparation.mends ?? []).filter((m) => !isGroup(m) && of(column)(m.column)).map((m) => (m.type === "same" ? { to: m.to, texts: sorted(m.texts) } : sorted(m.answers))),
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
}

/**
 * The axes that a result names only by their items, where these are others today. The check of an axis is such a result, and so is
 * a model with an axis under the same name and with the same items: in the thesis both speak for the axis.
 */
export function axesToday({ request, work }: Pick<Made, "request" | "work">, now: SavedSession): AxisToday[] {
  const constructs = request.structure?.constructs ?? [];
  const asked = CHECKS.includes(request.analysis) ? [{ name: null, items: request.variables, at: null, range: null }] : constructs.map(({ name, items, range }, at) => ({ name, items, at, range }));
  const [then, today] = [byName(work), byName(now)];
  const about = (a: Axis, { nameOf }: typeof then, isRanged: boolean) => text([sorted(checked(a).map(nameOf)), ...(isRanged || a.reversed.length > 0 ? [a.min, a.max] : [])]);
  const found = asked.flatMap(({ name, items, at, range }): AxisToday[] => {
    const side = sideOf(items, work.preparation);
    const { first, second } = work.preparation?.joined ?? {};
    const role = side === "a" ? first : side === "b" ? second : undefined;
    const isNamed = (a: Axis) => name === null || name === a.name || (role !== undefined && name === `${a.name} (${role})`);
    const before = then.preparation.axes.find((a) => isNamed(a) && text(sorted(checked(a, side))) === text(sorted(items)));
    const axis = before && axisNow(before, then, today);
    // Another range was typed for this model alone, so it stays.
    const isRanged = Boolean(before && range && range[0] === before.min && range[1] === before.max);
    return !axis || about(before, then, isRanged) === about(axis, today, isRanged) ? [] : [{ axis, items: checked(axis, side), at, ...(isRanged && { range: [axis.min, axis.max] }) }];
  });
  // One item cannot measure two axes of a model, so such a model keeps the items that it has.
  // The same question of two people in one row is two items.
  const own = ({ nameOf }: typeof then) => (key: string) => `${nameOf(key)}${sideOf([key], work.preparation)}`;
  const all = constructs.flatMap((c, at) => found.find((f) => f.at === at)?.items.map(own(today)) ?? c.items.map(own(then)));
  if (new Set(all).size === all.length) return found;
  // The answers that an axis allows are no matter of its items.
  const isSameItems = ({ at, items }: AxisToday) => at !== null && text(sorted(items.map(own(today)))) === text(sorted(constructs[at].items.map(own(then))));
  return found.filter(isSameItems);
}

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
  for (const what of ["words", "groups", "order", "numbers", "missing", "written"] as const) {
    // A number that nobody was asked about today says nothing.
    const isOther = (name: string) => what === "missing" && [...today.codes(name)].some(([value, isCode]) => isCode !== (then.codes(name).get(value) ?? false));
    for (const name of columns) if (text(then[what](name)) !== text(today[what](name)) || isOther(name)) found.push({ what, name });
  }
  for (const before of axes) {
    const axis = axisNow(before, then, today);
    if (!axis) found.push({ what: "axis_gone", name: before.name });
    else if (text(then.axis(before)) !== text(today.axis(axis))) found.push({ what: "axis", name: axis.name });
  }
  for (const name of new Set(axesToday(made, now).map((a) => a.axis.name))) found.push({ what: "axis", name });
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
  const now = (column: string, answer: string) => mends.reduce((said, m) => (m.type === "same" && m.column === column && m.texts.includes(said) ? m.to : said), answer);
  const groups = (own.mends ?? []).flatMap((m) => (m.type === "same" && isGroup(m) ? [{ ...m, texts: [...new Set(m.texts.map((x) => now(m.column, x)))] }] : []));
  const start = mends.reduce(withMend, { ...own, mends: others });
  return { ...start, mends: [...(start.mends ?? []), ...groups], design: today.design };
}
