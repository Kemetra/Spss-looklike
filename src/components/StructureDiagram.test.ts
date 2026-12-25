import { expect, it } from "vitest";
import { bend, on, placeConstructs, placeNumbers } from "./StructureDiagram";

const arrows = (...pairs: [number, number][]) => pairs.map(([from, to]) => ({ from, to }));

it("puts every construct after the ones that lead to it", () => {
  const paths = arrows([2, 0], [0, 1], [2, 1]);
  const { at } = placeConstructs(3, paths);
  for (const { from, to } of paths) expect(at[from][0]).toBeLessThan(at[to][0]);
});

it("bends an arrow around a construct that stands in its way, and leaves the others straight", () => {
  const paths = arrows([0, 1], [1, 2], [0, 2]);
  const { at } = placeConstructs(3, paths);
  const straight = bend(at, 0, 1);
  expect(straight.m[1]).toBe(at[0][1]);
  expect(Math.abs(bend(at, 0, 2).m[1] - at[0][1])).toBeGreaterThan(29);
});

it("keeps the numbers of two crossing arrows off the place where they cross", () => {
  const paths = arrows([0, 2], [1, 2], [0, 3], [1, 3]);
  const { at } = placeConstructs(4, paths);
  const lines = paths.map(({ from, to }) => bend(at, from, to));
  const numbers = placeNumbers(lines, at);
  const crossing = on(lines[1].a, lines[1].m, lines[1].b, 0.5);
  for (const i of [1, 2]) expect(Math.hypot(numbers[i][0] - crossing[0], numbers[i][1] - crossing[1])).toBeGreaterThan(20);
});
