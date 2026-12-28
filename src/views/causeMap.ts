/**
 * What a drawing of causes says about which columns to hold constant, with no numbers involved.
 *
 * Follows the adjustment criterion of Perković and others (2018), "Complete graphical characterization
 * and construction of adjustment sets", JMLR 18, for one factor and one result. The smallest sets are
 * the minimal separators of an undirected graph, listed as in Shen and Liang (1997).
 */
import { takes } from "./register";

export interface MapArrow {
  from: string;
  to: string;
}
export interface CauseGraph {
  nodes: string[];
  arrows: MapArrow[];
  /** Causes that are not in the file, so they cannot be held constant. */
  hidden: string[];
}

/** A map this size is still readable, and its answer still instant. */
export const MAX_MAP_NODES = takes("cause_map", "places").most;
const MAX_SETS = 200;

type Links = Map<string, Set<string>>;

const linksOf = (nodes: Iterable<string>, pairs: [string, string][]): Links => {
  const links: Links = new Map([...nodes].map((n) => [n, new Set<string>()]));
  for (const [a, b] of pairs) links.get(a)?.add(b);
  return links;
};

/** Everything that can be reached from `start`, itself included, without entering `closed`. */
function reach(links: Links, start: Iterable<string>, closed: ReadonlySet<string> = new Set()): Set<string> {
  const found = new Set(start);
  const queue = [...found];
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    for (const next of links.get(at) ?? []) {
      if (found.has(next) || closed.has(next)) continue;
      found.add(next);
      queue.push(next);
    }
  }
  return found;
}

const forward = (g: CauseGraph) => linksOf(g.nodes, g.arrows.map((a) => [a.from, a.to]));
const backward = (g: CauseGraph) => linksOf(g.nodes, g.arrows.map((a) => [a.to, a.from]));

export const wouldLoop = (g: CauseGraph, from: string, to: string) => reach(forward(g), [to]).has(from);

/**
 * Who is connected with whom among the ancestors of `ends`, as far as open paths matter: an arrow connects its
 * two ends, and two causes of one column are connected with each other.
 */
function moralLinks(g: CauseGraph, ends: string[]): Links {
  const kept = reach(backward(g), ends);
  const arrows = g.arrows.filter((a) => kept.has(a.to));
  const pairs = arrows.flatMap((a) => [[a.from, a.to], ...arrows.filter((b) => b.to === a.to && b.from !== a.from).map((b) => [a.from, b.from])] as [string, string][]);
  return linksOf(kept, pairs.flatMap(([a, b]) => [[a, b], [b, a]] as [string, string][]));
}

export function separated(g: CauseGraph, a: string, b: string, held: string[]): boolean {
  return !reach(moralLinks(g, [a, b, ...held]), [a], new Set(held)).has(b);
}

/** Every smallest set that separates a from b without the banned columns; [] when there is none. */
export function smallestSets(g: CauseGraph, a: string, b: string, banned: ReadonlySet<string>): string[][] {
  const links = moralLinks(g, [a, b]);
  // Whatever runs through a banned column runs directly between its neighbours.
  for (const n of [...links.keys()]) {
    if (!banned.has(n) || n === a || n === b) continue;
    const near = [...links.get(n)!];
    for (const x of near) {
      links.get(x)!.delete(n);
      for (const y of near) if (x !== y) links.get(x)!.add(y);
    }
    links.delete(n);
  }
  if (links.get(a)!.has(b)) return [];
  const border = (closed: Set<string>) => {
    const side = reach(links, [b], closed);
    return g.nodes.filter((n) => links.has(n) && !side.has(n) && [...links.get(n)!].some((m) => side.has(m)));
  };
  const first = border(links.get(a)!);
  const found = new Map([[first.join(), first]]);
  // A Map also visits what is added while it is being read.
  for (const set of found.values()) {
    for (const v of set) {
      if (found.size >= MAX_SETS || links.get(v)!.has(b)) continue;
      const next = border(new Set([...set, ...links.get(v)!]));
      found.set(next.join(), next);
    }
  }
  return [...found.values()].sort((x, y) => x.length - y.length);
}

/** Why a column is held constant or left alone. */
export type MapRole =
  | "hold"
  /** Part of the way from the factor to the result. */
  | "between"
  /** Comes after the factor or the result. */
  | "after"
  /** Holding it would create a relationship that is not there. */
  | "opens"
  /** Not in the file, although it should be held constant. */
  | "lacking"
  | "free";

export interface MapAnswer {
  /** `open`: a missing cause stays in the way. `no_route` and `reversed`: the drawing does not say that the factor affects the result. */
  state: "closed" | "open" | "no_route" | "reversed";
  /** The sets to choose from. In the state `open` each leaves the causes in `lacking` out. */
  sets: { hold: string[]; lacking: string[] }[];
}

/** The map without the effect itself, and the columns that are part of it or follow from it. */
function withoutEffect(g: CauseGraph, factor: string, result: string) {
  const after = forward(g);
  const toResult = reach(backward(g), [result]);
  const between = new Set([...reach(after, [factor])].filter((n) => n !== factor && toResult.has(n)));
  return {
    rest: { ...g, arrows: g.arrows.filter((a) => a.from !== factor || !between.has(a.to)) },
    between,
    forbidden: reach(after, between),
  };
}

export function readMap(g: CauseGraph, factor: string, result: string): MapAnswer {
  if (!reach(forward(g), [factor]).has(result)) {
    return { state: reach(forward(g), [result]).has(factor) ? "reversed" : "no_route", sets: [] };
  }
  const { rest, forbidden } = withoutEffect(g, factor, result);
  const closed = smallestSets(rest, factor, result, new Set([...forbidden, ...g.hidden]));
  if (closed.length > 0) return { state: "closed", sets: closed.map((hold) => ({ hold, lacking: [] })) };
  // What would be held constant if everything were in the file; the sets that lack least.
  const wished = smallestSets(rest, factor, result, forbidden).map((set) => ({
    hold: set.filter((n) => !g.hidden.includes(n)),
    lacking: set.filter((n) => g.hidden.includes(n)),
  }));
  const least = Math.min(...wished.map((s) => s.lacking.length));
  return { state: "open", sets: wished.filter((s) => s.lacking.length === least) };
}

/** The part that each of the other columns plays once `set` was chosen. */
export function rolesOf(g: CauseGraph, factor: string, result: string, set: { hold: string[]; lacking: string[] }): Record<string, MapRole> {
  const { rest, between, forbidden } = withoutEffect(g, factor, result);
  const afterFactor = reach(forward(g), [factor]);
  const all = [...set.hold, ...set.lacking];
  const roleOf = (n: string): MapRole => {
    if (set.hold.includes(n)) return "hold";
    if (set.lacking.includes(n)) return "lacking";
    if (between.has(n)) return "between";
    if (forbidden.has(n) || afterFactor.has(n)) return "after";
    return separated(rest, factor, result, [...all, n]) ? "free" : "opens";
  };
  return Object.fromEntries(g.nodes.filter((n) => n !== factor && n !== result).map((n) => [n, roleOf(n)]));
}

/**
 * What the drawing claims about the file: each pair of columns without an arrow should be unrelated once the
 * columns in `given` are held constant. Pairs that only a missing cause could separate are left out.
 */
export function claimsOf(g: CauseGraph): { a: string; b: string; given: string[] }[] {
  const seen = g.nodes.filter((n) => !g.hidden.includes(n));
  const joined = new Set(g.arrows.flatMap((x) => [`${x.from} ${x.to}`, `${x.to} ${x.from}`]));
  return seen.flatMap((a, i) =>
    seen.slice(i + 1).flatMap((b) => {
      if (joined.has(`${a} ${b}`)) return [];
      const [given] = smallestSets(g, a, b, new Set(g.hidden));
      return given ? [{ a, b, given }] : [];
    }),
  );
}
