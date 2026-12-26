export interface NamePlace {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  /** Too far from its dot to be read without a line between them. */
  line: boolean;
}

/** A place for the name of each dot, on no other dot and no other name, and on no guide where there is room. */
export function namePlaces(
  dots: { x: number; y: number; wide: number }[],
  area: { left: number; right: number; top: number; bottom: number },
  guides: { x: number; y: number },
): NamePlace[] {
  type Box = [left: number, right: number, top: number, bottom: number];
  const meet = (a: Box, b: Box) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
  const marks = dots.map((d): Box => [d.x - 8, d.x + 8, d.y - 8, d.y + 8]);
  const lines: Box[] = [
    [guides.x - 1, guides.x + 1, area.top, area.bottom],
    [area.left, area.right, guides.y - 1, guides.y + 1],
  ];
  const taken: Box[] = [];
  // The line from a name to its dot also needs a free way.
  const ways: Box[] = [];
  return dots.map(({ x, y, wide }) => {
    const box = (p: NamePlace): Box => {
      const from = p.anchor === "start" ? p.x : p.anchor === "end" ? p.x - wide : p.x - wide / 2;
      return [from, from + wide, p.y - 11, p.y + 5];
    };
    const way = (p: NamePlace): Box => (p.y > y ? [x - 1, x + 1, y + 8, p.y - 12] : [x - 1, x + 1, p.y + 6, y - 8]);
    const right: NamePlace = { x: x + 12, y: y + 4, anchor: "start", line: false };
    const left: NamePlace = { x: x - 12, y: y + 4, anchor: "end", line: false };
    const sides = x > (area.left + area.right) / 2 ? [left, right] : [right, left];
    const places = [...sides];
    const levels = Math.ceil((area.bottom - area.top) / 17);
    // Many dots close together need more levels, and near a side of the drawing a name can only begin or end at its dot.
    for (const anchors of [["middle"], sides.map((s) => s.anchor)] as const) {
      for (let step = 0; step < levels; step++) {
        for (const anchor of anchors) places.push({ x, y: y - 13 - 17 * step, anchor, line: step > 0 }, { x, y: y + 22 + 17 * step, anchor, line: step > 0 });
      }
    }
    const inside = places.filter((p) => {
      const b = box(p);
      return b[0] >= area.left && b[1] <= area.right + 12 && b[2] >= area.top - 4 && b[3] <= area.bottom;
    });
    const free = inside.filter((p) => ![...marks, ...taken].some((b) => meet(b, box(p))));
    const clear = free.filter((p) => !ways.some((b) => meet(b, box(p))) && !(p.line && taken.some((b) => meet(b, way(p)))));
    const place = clear.find((p) => !lines.some((b) => meet(b, box(p)))) ?? clear[0] ?? free[0] ?? inside[0] ?? places[0];
    taken.push(box(place));
    if (place.line) ways.push(way(place));
    return place;
  });
}
