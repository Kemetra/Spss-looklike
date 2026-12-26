import { expect, it } from "vitest";
import { bend, drawStructure, on, placeConstructs, placeNumbers } from "./StructureDiagram";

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

// Twelve axes in six steps, as in a large thesis model.
const large = [
  [0, 3], [0, 5], [1, 3], [1, 4], [1, 7], [2, 4], [2, 5], [3, 6], [4, 6], [5, 6], [6, 7], [6, 8], [7, 8], [3, 9], [7, 9], [8, 9], [7, 10], [4, 11], [5, 11], [11, 10],
].map(([from, to]) => ({ from, to }));

it("draws a model of many steps from top to bottom, narrow enough for a page, with no arrow through a box", () => {
  for (const fromRight of [false, true]) {
    const { boxes, arrows, numbers, width, height } = drawStructure(12, large, fromRight);
    expect(width).toBeLessThan(760);
    expect(width).toBeLessThan(height);
    for (const { from, to } of large) expect(boxes[to][1]).toBeGreaterThan(boxes[from][1]);
    for (const { from, to, a, m, b } of arrows) {
      for (let s = 0; s <= 1; s += 0.02) {
        const [x, y] = on(a, m, b, s);
        boxes.forEach(([bx, by], i) => {
          if (i !== from && i !== to) expect(Math.abs(x - bx) < 75 && Math.abs(y - by) < 29, `${from} to ${to} through ${i}`).toBe(false);
        });
      }
    }
    // Every number can be read: none stands on another or on a box.
    numbers.forEach(([x, y], i) => {
      numbers.slice(i + 1).forEach(([u, v]) => expect(Math.abs(x - u) >= 40 || Math.abs(y - v) >= 14).toBe(true));
      boxes.forEach(([bx, by]) => expect(Math.abs(x - bx) < 80 && Math.abs(y - by) < 33).toBe(false));
    });
  }
});

it("keeps a model of a few steps from side to side", () => {
  const { boxes } = drawStructure(3, [{ from: 0, to: 1 }, { from: 1, to: 2 }], false);
  expect(boxes[0][0]).toBeLessThan(boxes[1][0]);
  expect(boxes[0][1]).toBe(boxes[2][1]);
});

it("draws the same model from side to side on a slide, with larger letters than from top to bottom and every number free", () => {
  // The room of a slide under its title, with the words that go with the drawing.
  const scale = ({ width, height }: { width: number; height: number }) => Math.min(890 / width, 228 / height);
  for (const fromRight of [false, true]) {
    const wide = drawStructure(12, large, fromRight, "wide");
    expect(scale(wide)).toBeGreaterThan(1.6 * scale(drawStructure(12, large, fromRight)));
    for (const { from, to } of large) expect(wide.boxes[to][0] > wide.boxes[from][0]).toBe(!fromRight);
    wide.numbers.forEach(([x, y], i) => {
      wide.numbers.slice(i + 1).forEach(([u, v]) => expect(Math.abs(x - u) >= 40 || Math.abs(y - v) >= 14).toBe(true));
      wide.boxes.forEach(([bx, by]) => expect(Math.abs(x - bx) < 80 && Math.abs(y - by) < 33).toBe(false));
    });
  }
  // A small model is drawn in the same way everywhere.
  const small = [{ from: 0, to: 1 }, { from: 1, to: 2 }];
  expect(drawStructure(3, small, false, "wide")).toEqual(drawStructure(3, small, false));
});

it("keeps its letters large in a narrow place: a chain goes down there, and many axes beside one another do not", () => {
  const chain = [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 0, to: 2 }];
  expect(drawStructure(3, chain, false).width).toBeGreaterThan(600);
  expect(drawStructure(3, chain, false, "narrow").width).toBeLessThan(300);
  const fan = Array.from({ length: 11 }, (_, from) => ({ from, to: 11 }));
  expect(drawStructure(12, fan, true, "narrow").width).toBeLessThan(420);
});

it("puts everything in the same place in two versions of a model", () => {
  const all = [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 0, to: 2 }];
  const less = drawStructure(3, all.slice(0, 2), false, "page", all);
  const other = drawStructure(3, [all[0], { from: 2, to: 1 }], false, "page", all);
  expect(less.boxes).toEqual(drawStructure(3, all, false).boxes);
  expect(other.boxes).toEqual(less.boxes);
});
