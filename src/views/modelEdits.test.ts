import { describe, expect, it } from "vitest";
import { nextTo, placeForEditing } from "../components/model/ModelEditor";
import { BOX } from "../components/StructureDiagram";
import { changed, historyFor, modelOf, turned, undone, wayBetween, whyNoArrow, whyNoEnd, whyNoTurn, withoutArrow } from "./modelEdits";

type Paths = [number, number][];
const chain: Paths = [[0, 1], [1, 2], [2, 3]];

describe("an arrow that the method cannot calculate", () => {
  it("is refused with what stands in its way", () => {
    expect(whyNoArrow(chain, 0, 3)).toBeNull();
    expect(whyNoArrow(chain, 1, 1)).toEqual({ why: "itself" });
    expect(whyNoArrow(chain, 0, 1)).toEqual({ why: "there" });
    expect(whyNoArrow(chain, 1, 0)).toEqual({ why: "back" });
    expect(whyNoArrow(chain, 3, 0)).toEqual({ why: "circle", way: [0, 1, 2, 3] });
    expect(wayBetween([...chain, [0, 3]], 0, 3)).toEqual([0, 3]);
  });
  it("never starts or ends at an axis that is inside another one", () => {
    const parts: [number, number][] = [[3, 0], [3, 1]];
    expect(whyNoArrow([], 0, 2, parts)).toEqual({ why: "inside", axis: 0, of: 3 });
    expect(whyNoArrow([], 2, 1, parts)).toEqual({ why: "inside", axis: 1, of: 3 });
    expect(whyNoArrow([], 3, 0, parts)).toEqual({ why: "inside", axis: 0, of: 3 });
    expect(whyNoArrow([], 2, 3, parts)).toBeNull();
    expect([whyNoEnd(parts, 3), whyNoEnd(parts, 1)]).toEqual([null, { why: "inside", axis: 1, of: 3 }]);
  });
  it("can be turned where no other way joins its axes", () => {
    expect(whyNoTurn(chain, 0, 1)).toBeNull();
    expect(turned(chain, 1, 2)).toEqual([[0, 1], [2, 1], [2, 3]]);
    expect(whyNoTurn([...chain, [0, 3]], 0, 3)).toEqual({ why: "circle", way: [0, 1, 2, 3] });
    expect(withoutArrow(chain, 1, 2)).toEqual([[0, 1], [2, 3]]);
  });
  it("never lets a circle in, whatever is pressed", () => {
    let paths: Paths = [];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const [a, b] = [next(12), next(12)];
      if (paths.length > 0 && next(3) === 0) {
        const [from, to] = paths[next(paths.length)];
        if (next(2) === 0) paths = withoutArrow(paths, from, to);
        else if (!whyNoTurn(paths, from, to)) paths = turned(paths, from, to);
      } else if (!whyNoArrow(paths, a, b)) paths = [...paths, [a, b]];
      expect(new Set(paths.map(String)).size).toBe(paths.length);
      for (const [from, to] of paths) expect(wayBetween(paths, to, from)).toBeNull();
    }
  });
});

describe("taking a change back", () => {
  const start = { constructs: [{ name: "A", items: ["V1"], formative: false }, { name: "B", items: ["V2"], formative: false }], paths: [] as Paths, errors: [], released: [] };
  it("goes back one change at a time, and nowhere from the beginning", () => {
    let h = historyFor({ now: modelOf(start), past: [] }, start);
    h = changed(h, { paths: [[0, 1]] });
    h = changed(h, { paths: [[0, 1]] });
    h = changed(h, { constructs: [{ ...start.constructs[0], name: "Trust" }, start.constructs[1]] });
    expect(h.past).toHaveLength(2);
    h = undone(h);
    expect([h.now.constructs[0].name, h.now.paths]).toEqual(["A", [[0, 1]]]);
    h = undone(h);
    expect(h.now).toEqual(start);
    expect(undone(h)).toEqual(h);
  });
  it("begins again with a model that came from elsewhere", () => {
    const h = changed({ now: modelOf(start), past: [] }, { paths: [[0, 1]] });
    expect(historyFor(h, { ...start, paths: [[0, 1]] })).toBe(h);
    expect(historyFor(h, { ...start, paths: [[1, 0]] }).past).toEqual([]);
  });
});

describe("where the axes stand while a model is built", () => {
  it("keeps every axis on the page, apart from the others, with any number of arrows", () => {
    const large: Paths = [[0, 3], [0, 5], [1, 3], [1, 4], [1, 7], [2, 4], [2, 5], [3, 6], [4, 6], [5, 6], [6, 7], [6, 8], [7, 8], [3, 9], [7, 9], [8, 9], [7, 10], [4, 11], [5, 11], [11, 10]];
    for (const rtl of [false, true]) {
      for (let n = 0; n <= large.length; n++) {
        const { boxes, left, top, width, height } = placeForEditing(12, large.slice(0, n), rtl);
        boxes.forEach(([x, y], i) => {
          expect(x - BOX.w / 2 >= left - 1 && x + BOX.w / 2 <= left + width + 1 && y - BOX.h / 2 >= top - 1 && y + BOX.h / 2 <= top + height + 1, `axis ${i} with ${n} arrows`).toBe(true);
          boxes.slice(i + 1).forEach(([u, v]) => expect(Math.abs(x - u) >= BOX.w || Math.abs(y - v) >= BOX.h, `axis ${i} with ${n} arrows`).toBe(true));
        });
        // As wide as the drawing of a result of four steps, and no wider.
        expect(width).toBeLessThan(1060);
      }
      // Without arrows the axes are read in their order, from the side where the language begins.
      const { boxes } = placeForEditing(12, [], rtl);
      expect(Math.sign(boxes[1][0] - boxes[0][0])).toBe(rtl ? -1 : 1);
      expect(boxes[4][1]).toBeGreaterThan(boxes[0][1]);
    }
  });
  it("finds the next part in the direction of a key", () => {
    const places = [{ id: "a", at: [0, 0] as const }, { id: "b", at: [100, 10] as const }, { id: "c", at: [300, 0] as const }, { id: "d", at: [10, 90] as const }];
    expect(nextTo(places, [0, 0], [1, 0])).toBe("b");
    expect(nextTo(places, [0, 0], [0, 1])).toBe("d");
    expect(nextTo(places, [0, 0], [-1, 0])).toBeNull();
    expect(nextTo(places, [300, 0], [-1, 0])).toBe("b");
  });
});
