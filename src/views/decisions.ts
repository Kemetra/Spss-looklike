import type { AnalysisKind, Axis, DataAnalysisResult, Exclusion, Mend, Preparation } from "../types/dataAnalysis";
import { NO_PREPARATION, inOrder, sameContents, type Made, type SavedSession } from "./analysisChoices";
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
/** With two people in one row, a check asks for the answers of one of them ("V3a"), or for what lies between them. "": for neither. */
function sideOf(columns: string[], preparation: Preparation = NO_PREPARATION): string {
  const sides = new Set(preparation.joined ? columns.map((k) => /[abdg]$/.exec(k)?.[0] ?? "") : []);
  return sides.size === 1 ? [...sides][0] : "";
}

/**
 * The columns that a check of an axis is about today, when the axis has other items than it was made for; null for every
 * other result. Such a check names only the items, but in the thesis it speaks for the axis.
 */
export function checkNow({ request, work }: Made, now: SavedSession): { axis: Axis; items: string[] } | null {
  if (!CHECKS.includes(request.analysis)) return null;
  const side = sideOf(request.variables, work.preparation);
  const before = work.preparation?.axes.find((a) => text(sorted(checked(a, side))) === text(sorted(request.variables)));
  const [then, today] = [byName(work), byName(now)];
  const axis = before && axisNow(before, then, today);
  if (!axis) return null;
  const about = (a: Axis, { nameOf }: typeof then) => text([sorted(checked(a).map(nameOf)), ...(a.reversed.length > 0 ? [a.min, a.max] : [])]);
  return about(before, then) === about(axis, today) ? null : { axis, items: checked(axis, side) };
}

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
  const check = checkNow(made, now);
  if (check) found.push({ what: "axis", name: check.axis.name });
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
