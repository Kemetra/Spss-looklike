import { describe, expect, it } from "vitest";
import { joinBeside, on, placeLabels, placeModel, route, toItem, type Box, type ModelLayout, type Shape } from "./layout";

const arrows = (...pairs: [number, number][]) => pairs.map(([from, to]) => ({ from, to }));
const SHAPES: Record<string, Shape> = {
  mediation: { items: [4, 4, 4], arrows: arrows([0, 1], [1, 2], [0, 2]) },
  "one arrow": { items: [3, 5], arrows: arrows([0, 1]) },
  "four causes": { items: [4, 4, 4, 4, 3], arrows: arrows([0, 4], [1, 4], [2, 4], [3, 4]) },
  acceptance: { items: [4, 6, 3, 5, 4, 3], arrows: arrows([0, 1], [0, 2], [1, 2], [1, 3], [2, 3], [3, 4], [4, 5]) },
  "long names of nothing": { items: [1, 1, 12], arrows: arrows([0, 2], [1, 2]) },
  "a circle": { items: [3, 3, 3], arrows: arrows([0, 1], [1, 2], [2, 0]) },
};
const LAYOUTS: ModelLayout[] = ["structural", "measurement", "combined"];
const meet = (a: Box, b: Box) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
const pairs = <T>(list: T[]) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));

describe.each(Object.entries(SHAPES))("a drawing of %s", (_, shape) => {
  it.each(LAYOUTS)("has nothing on top of anything else: %s", (layout) => {
    for (const rtl of [false, true]) {
      const { axes, items } = placeModel(shape, layout, rtl);
      for (const [a, b] of pairs([...axes, ...items.flat()])) expect(meet(a, b)).toBe(false);
    }
  });

  it("reads from the left in English and from the right in Arabic", () => {
    const [left, right] = [false, true].map((rtl) => placeModel(shape, "combined", rtl));
    right.axes.forEach((b, i) => expect(b.x).toBeCloseTo(-left.axes[i].x));
    right.items.flat().forEach((b, i) => expect(b.x).toBeCloseTo(-left.items.flat()[i].x));
  });

  it("writes each number where no axis, item or other number is", () => {
    const { axes, items } = placeModel(shape, "structural", false);
    const curves = shape.arrows.map(({ from, to }) => route(axes[from], axes[to], axes.filter((_, i) => i !== from && i !== to)));
    const labels = placeLabels(curves.map((curve) => ({ curve, w: 46 })), [...axes, ...items.flat()]);
    for (const [a, b] of pairs(labels)) expect(meet(a, b)).toBe(false);
    for (const a of labels) for (const b of axes) expect(meet(a, b)).toBe(false);
  });
});

it("leads an arrow around an axis that stands in its way", () => {
  const box = (x: number): Box => ({ x, y: 0, w: 156, h: 66 });
  const straight = route(box(0), box(600), []);
  expect(on(straight, 0.5)[1]).toBeCloseTo(0);
  const around = route(box(0), box(600), [box(300)]);
  expect(Math.abs(on(around, 0.5)[1])).toBeGreaterThan(33);
});

it("ends at the edge of an item, beside its axis or over it", () => {
  const axis: Box = { x: 0, y: 0, w: 156, h: 66 };
  expect(toItem(axis, { x: 250, y: 40, w: 88, h: 28 }, false).b).toEqual([250 - 44 - 3, 40]);
  expect(toItem(axis, { x: 150, y: -110, w: 88, h: 28 }, true).b).toEqual([150, -110 + 14 + 3]);
});

it("joins two axes by a short curve past everything that stands between them, from edge to edge", () => {
  const box = (x: number, y: number): Box => ({ x, y, w: 156, h: 66 });
  const [from, to] = [box(300, 0), box(300, 140)];
  const near = joinBeside(from, to, [box(0, 70), box(600, 70)], []);
  expect([near.a, near.b]).toEqual([[300, 36], [300, 104]]);
  // The way straight down is taken, and that on the left crosses arrows.
  const other = box(300, 280);
  const lines = [box(0, 140)].flatMap((a) => [from, to, other].map((b) => route(a, b, [])));
  const around = joinBeside(from, other, [to, box(0, 140)], lines);
  for (let s = 0.01; s < 1; s += 0.01) for (const b of [from, to, other, box(0, 140)]) {
    const [x, y] = on(around, s);
    expect(Math.abs(x - b.x) < b.w / 2 - 14 && Math.abs(y - b.y) < b.h / 2 - 14).toBe(false);
  }
  expect(on(around, 0.5)[0]).toBeGreaterThan(378);
});
