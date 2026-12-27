import { joinedText } from "../i18n/joined";
import type { AxisMade, DataAnalysisResult, JoinedRecord } from "../types/dataAnalysis";
import type { Arranged, Source } from "./joinedTable";
import type { AnalysisItem } from "./outputs";
import { namesOf } from "./papers";
import { scaleOf } from "./scaleName";

type Locale = "ar" | "en";
type Kept = Pick<JoinedRecord["sources"][number], "result" | "axes">;

/** A list longer than this ends with how many more there are. */
const MOST_NAMED = 4;

/** What the axes of a result are made of, in the names of its file. The result itself only counts their items. */
export function axesOf({ result, made }: Pick<AnalysisItem, "result" | "made">): AxisMade[] | undefined {
  const used = new Set(result.preparation.scores.map((s) => s.name));
  const axes = made?.work.preparation?.axes ?? [];
  if (!made || !axes.some((a) => used.has(a.name))) return undefined;
  // An item of a total is an axis itself: "S2". Every other key has the number of its column in it: "V4", "C4".
  const nameOf = (key: string) => (key.startsWith("S") ? axes.find((a) => a.key === key)?.name : made.work.columns[Number(/\d+/.exec(key)?.[0]) - 1]) ?? key;
  return axes.filter((a) => used.has(a.name)).map(({ name, items, reversed }) => ({ name, items: items.map(nameOf), reversed: reversed.map(nameOf) }));
}

interface Way {
  /** What `items` names: items, or the axes of an axis that is made of axes. */
  of: "items" | "axes";
  /** Null in a table from before the app kept them with it. */
  items: string[] | null;
  count: number;
  reversed: string[];
  scale: [low: number, high: number] | null;
  /** What it is made of makes it up, and does not only show it. */
  makes: boolean;
}
/** How a name of a result came to its numbers: put together from items, or "column" when it stood in the file. */
function wayOf({ result, axes }: Kept, name: string): Way | "column" | null {
  const constructs = result.structure?.constructs ?? [];
  const { items: latent, parts, formative: makes = false } = constructs.find((c) => c.name === name) ?? {};
  if (parts) return { of: "axes", items: parts.map((i) => constructs[i].name), count: parts.length, reversed: [], scale: null, makes };
  const tested = scaleOf(result)?.name === name ? result.tables.find((t) => t.id === "items" || t.id === "omega_items")?.rows.map((r) => r.label.names.join(" - ")) : undefined;
  const items = latent ?? tested;
  if (items) return { of: "items", items, count: items.length, reversed: [], scale: null, makes };
  const score = result.preparation.scores.find((s) => s.name === name);
  const own = axes?.find((a) => a.name === name);
  if (score) return { of: "items", items: own?.items ?? null, count: score.items, reversed: own?.reversed ?? [], scale: [score.min, score.max], makes: false };
  return namesOf(result).includes(name) ? "column" : null;
}

const isMade = (w: Way | "column" | null): w is Way => w !== null && w !== "column";
const alike = (list: unknown[]) => new Set(list.map((x) => JSON.stringify(x))).size <= 1;

/** The names that the numbers of a table are about. */
function namesIn(sources: Source[], { cells }: Arranged): string[] {
  const rows = cells.flat().flatMap((c) => {
    if (!c) return [];
    const { result, report } = sources[c.source];
    const { id, rows: keys } = report.tables[c.table].of!;
    return result.tables.filter((t) => t.id === id).flatMap((t) => [...(t.subject?.names ?? []), ...t.rows.filter((r) => r.label.key === keys[c.row]).flatMap((r) => r.label.names)]);
  });
  const whole = sources.flatMap(({ result: r }) => [r.outcome, r.group, r.second, scaleOf(r)?.name, ...(r.structure?.constructs.map((c) => c.name) ?? [])]);
  return [...new Set([...whole, ...rows])].filter((n): n is string => Boolean(n));
}

/** What a reader has to know where one name stands for things that were not made in the same way. `told`: axes that the table speaks about elsewhere. */
export function aboutAxes(sources: Source[], arranged: Arranged, told: string[], locale: Locale): string[] {
  const t = joinedText[locale].made;
  const comma = locale === "ar" ? "، " : ", ";
  const quote = (s: string) => (locale === "ar" ? `«${s}»` : `“${s}”`);
  const all = (names: string[]) => names.map(quote).join(comma);
  const some = (names: string[]) => (names.length > MOST_NAMED + 1 ? [...names.slice(0, MOST_NAMED).map(quote), t.more(names.length - MOST_NAMED)].join(comma) : all(names));

  const about = (name: string) => {
    const ways = sources.map((s) => ({ name: s.name, way: wayOf(s, name) }));
    const made = ways.flatMap(({ name: of, way }) => (isMade(way) ? [{ of, way }] : []));
    const inFile = ways.filter((w) => w.way === "column").map((w) => w.name);
    const each = (say: (of: string, way: Way) => string) => made.map(({ of, way }) => say(quote(of), way)).join(comma);
    const known = made.every((m) => m.way.items !== null);
    const holding = made.filter((m) => m.way.of === "axes");
    if (holding.length > 0 && holding.length < made.length) {
      const rest = made.filter((m) => m.way.of === "items");
      return { other: [t.axesOrItems(quote(name), all(holding.map((m) => m.of)), some(holding[0].way.items!), all(rest.map((m) => m.of)))], units: [], parts: [] };
    }
    /** Items by the results that they are in, where these are not all of them. */
    const apart = (of: (w: Way) => string[]) => {
      const owners = new Map<string, string[]>();
      for (const item of new Set(made.flatMap((m) => of(m.way)))) {
        const having = made.filter((m) => of(m.way).includes(item));
        if (having.length === made.length) continue;
        const key = all(having.map((m) => m.of));
        owners.set(key, [...(owners.get(key) ?? []), item]);
      }
      return [...owners].map(([names, items]) => t.only(names, some(items)));
    };
    const shared = (w: Way) => w.reversed.filter((i) => made.every((m) => m.way.items!.includes(i)));
    const [up, by] = [true, false].map((makes) => made.filter((m) => m.way.makes === makes).map((m) => m.of));
    const [items, turned] = known ? [apart((w) => w.items!), apart(shared)] : [[], []];
    const other = [
      items.length > 0 && (holding.length > 0 ? t.axes : t.items)(quote(name), items.join(t.then)),
      turned.length > 0 && t.reversed(quote(name), turned.join(t.then)),
      up.length > 0 && by.length > 0 && t.makes[made[0].way.of](quote(name), all(up), all(by)),
      !known && !alike(made.map((m) => m.way.count)) && t.count(quote(name), each((of, w) => t.of(of, w.count))),
    ].filter((x): x is string => Boolean(x));
    const units = [
      !alike(made.flatMap((m) => (m.way.scale ? [m.way.scale] : []))) && t.scale(quote(name), each((of, { scale }) => (scale ? t.range(of, scale[0], scale[1]) : of))),
      made.length > 0 && inFile.length > 0 && t.column(quote(name), all(made.map((m) => m.of)), all(inFile)),
    ].filter((x): x is string => Boolean(x));
    return { other, units, parts: holding.length > 0 && other.length === 0 ? holding[0].way.items! : [] };
  };
  const found = namesIn(sources, arranged).filter((n) => !told.includes(n)).map((name) => ({ name, ...about(name) }));
  /** An axis is another one too when one of the axes that it is made of is. */
  const through = found.flatMap(({ name, parts }) => {
    const others = parts.filter((p) => about(p).other.length > 0);
    return others.length > 0 ? [t.through(quote(name), all(others))] : [];
  });
  const other = [...found.flatMap((f) => f.other), ...through];
  return [...other, ...(other.length > 0 ? [t.so] : []), ...found.flatMap((f) => f.units)];
}

/** The averages of a column, wherever a result shows them. */
const meansOf = ({ outcome, tables }: DataAnalysisResult, name: string): number[] =>
  tables.flatMap((t) => {
    const at = t.columns.findIndex((c) => c.key === "mean");
    const rows = t.id === "group_stats" && outcome === name ? t.rows : t.rows.filter((r) => r.label.names.length === 1 && r.label.names[0] === name);
    return at < 0 ? [] : rows.flatMap((r) => r.cells[at] ?? []);
  });

/** Why an axis of one name cannot stand for the same in two results: its numbers point the other way, or have other units, and no number of the table would show it. */
export function whyApart(first: Kept, other: Kept, locale: Locale): string | null {
  const t = joinedText[locale].not;
  const pairs = [[first, other], [other, first]];
  for (const name of new Set(first.result.preparation.scores.concat(other.result.preparation.scores).map((s) => s.name))) {
    const [a, b] = [wayOf(first, name), wayOf(other, name)];
    if (isMade(a) && isMade(b) && a.items && b.items && alike([[...a.items].sort(), [...b.items].sort()]) && a.items.every((i) => a.reversed.includes(i) !== b.reversed.includes(i))) return t.turned(name);
    for (const [made, file] of pairs) {
      const way = wayOf(made, name);
      if (!isMade(way) || !way.scale || wayOf(file, name) !== "column") continue;
      const [low, high] = way.scale;
      const mean = meansOf(file.result, name).find((m) => m < low || m > high);
      if (mean !== undefined) return t.units(name, String(Number(mean.toFixed(2))), low, high);
    }
  }
  return null;
}
