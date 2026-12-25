import { expect, it } from "vitest";
import { bend, placeConstructs } from "./StructureDiagram";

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
