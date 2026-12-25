import { expect, it } from "vitest";
import { claimsOf, readMap, rolesOf, separated, smallestSets, wouldLoop, type CauseGraph } from "./causeMap";

/** "Z>X Z>Y X>Y"; names that start with U are not in the file. */
function map(text: string): CauseGraph {
  const arrows = text.split(" ").map((a) => ({ from: a.split(">")[0], to: a.split(">")[1] }));
  const nodes = [...new Set(arrows.flatMap((a) => [a.from, a.to]))].sort();
  return { nodes, arrows, hidden: nodes.filter((n) => n.startsWith("U")) };
}
const holds = (g: CauseGraph) => readMap(g, "X", "Y").sets.map((s) => s.hold.join("+")).sort();

it("holds a shared cause constant, and leaves the way and shared results alone", () => {
  const g = map("X>M M>Y Z>X Z>Y X>C Y>C W>Y I>X X>S");
  expect(readMap(g, "X", "Y")).toEqual({ state: "closed", sets: [{ hold: ["Z"], lacking: [] }] });
  expect(rolesOf(g, "X", "Y", { hold: ["Z"], lacking: [] })).toEqual({ Z: "hold", M: "between", C: "after", W: "free", I: "free", S: "after" });
});

it("does not open a way through two hidden causes", () => {
  const g = map("X>Y U1>X U1>Z U2>Z U2>Y");
  expect(readMap(g, "X", "Y")).toEqual({ state: "closed", sets: [{ hold: [], lacking: [] }] });
  expect(rolesOf(g, "X", "Y", { hold: [], lacking: [] }).Z).toBe("opens");
});

it("offers every smallest choice, and names the cause that is missing", () => {
  expect(holds(map("X>Y A>X A>B B>Y"))).toEqual(["A", "B"]);
  expect(readMap(map("X>Y A>X A>Y U>X U>Y"), "X", "Y")).toEqual({ state: "open", sets: [{ hold: ["A"], lacking: ["U"] }] });
  // A column behind the hidden cause does its work.
  expect(readMap(map("X>Y U>A A>X U>Y"), "X", "Y")).toMatchObject({ state: "closed", sets: [{ hold: ["A"] }] });
});

it("notices a drawing without an effect, one the wrong way round, and a loop", () => {
  expect(readMap(map("Z>X Z>Y"), "X", "Y").state).toBe("no_route");
  expect(readMap(map("Y>Z Z>X"), "X", "Y").state).toBe("reversed");
  expect(wouldLoop(map("A>B B>C"), "C", "A")).toBe(true);
  expect(wouldLoop(map("A>B B>C"), "A", "C")).toBe(false);
});

it("lists what the drawing claims about the data", () => {
  expect(claimsOf(map("A>B B>C U>C U>D"))).toEqual([
    { a: "A", b: "C", given: ["B"] },
    { a: "A", b: "D", given: [] },
    { a: "B", b: "D", given: [] },
  ]);
  expect(claimsOf(map("U>A U>B"))).toEqual([]);
});

/** Whether information flows between a and b, straight from the definition: walks every path. */
function openPath(g: CauseGraph, a: string, b: string, held: string[]): boolean {
  const below = (n: string): string[] => [n, ...g.arrows.filter((x) => x.from === n).flatMap((x) => below(x.to))];
  const passes = (path: string[]) =>
    path.slice(1, -1).every((n, i) => {
      const into = (m: string) => g.arrows.some((x) => x.from === m && x.to === n);
      return into(path[i]) && into(path[i + 2]) ? below(n).some((d) => held.includes(d)) : !held.includes(n);
    });
  const walk = (path: string[]): boolean => {
    const last = path[path.length - 1];
    if (last === b) return passes(path);
    return g.arrows
      .flatMap((x) => (x.from === last ? [x.to] : x.to === last ? [x.from] : []))
      .some((n) => !path.includes(n) && walk([...path, n]));
  };
  return walk([a]);
}

it("agrees with trying every set on 400 random maps", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  for (let round = 0; round < 400; round += 1) {
    const nodes = ["A", "B", "C", "D", "X", "Y"];
    const order = [...nodes].map((n) => ({ n, at: random() })).sort((p, q) => p.at - q.at).map((p) => p.n);
    const arrows = order.flatMap((from, i) => order.slice(i + 1).flatMap((to) => (random() < 0.4 ? [{ from, to }] : [])));
    const banned = new Set(nodes.filter((n) => !"XY".includes(n) && random() < 0.25));
    const g: CauseGraph = { nodes, arrows, hidden: [] };
    const allowed = nodes.filter((n) => !"XY".includes(n) && !banned.has(n));
    const subsets = Array.from({ length: 2 ** allowed.length }, (_, bits) => allowed.filter((_, i) => bits & (1 << i)));
    const working = subsets.filter((s) => {
      const open = openPath(g, "X", "Y", s);
      expect(separated(g, "X", "Y", s)).toBe(!open);
      return !open;
    });
    const smallest = working.filter((s) => !working.some((t) => t.length < s.length && t.every((n) => s.includes(n))));
    const got = smallestSets(g, "X", "Y", banned);
    expect(got.map((s) => s.join()).sort()).toEqual(smallest.map((s) => s.join()).sort());
  }
});
