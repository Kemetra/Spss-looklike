/** Where the parts of a model stand, how the arrows go around them, and where their numbers are written. Pure numbers, so that it can be tested. */

export type Point = readonly [x: number, y: number];
/** By its middle. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type ModelLayout = "structural" | "measurement" | "combined";
export interface Shape {
  /** How many items each axis has. */
  items: number[];
  arrows: { from: number; to: number }[];
  /** A curve joins two axes that stand side by side. */
  beside?: boolean;
}
export interface Placed {
  axes: Box[];
  /** Empty where the items are not drawn. */
  items: Box[][];
  /** The items of an axis stand in a row over or under it, not beside it. */
  row: boolean[];
}

export const AXIS = { w: 156, h: 66 };
const ITEM = { w: 88, h: 28, gap: 8 };
/** Beside an axis there is room for the words of the item. */
export const WIDE_ITEM = { w: 232, h: 30, gap: 7 };
const FAN = { beside: 92, above: 66 };
const GAP = { x: 128, y: 46 };
const mirror = (box: Box): Box => ({ ...box, x: -box.x });

/** Each axis stands after everything that leads to it, so all arrows go one way. */
function layersOf({ items, arrows }: Shape): number[][] {
  const count = items.length;
  const layer = items.map(() => 0);
  // Without circles, the longest route has fewer steps than there are axes.
  for (let round = 1; round < count; round++) for (const { from, to } of arrows) layer[to] = Math.max(layer[to], Math.min(layer[from] + 1, count - 1));
  return [...new Set(layer)].sort((a, b) => a - b).map((l) => layer.flatMap((x, i) => (x === l ? [i] : [])));
}

function columnsOfAxes(shape: Shape, withItems: boolean): Placed {
  const columns = layersOf(shape);
  const last = columns.length - 1;
  const at: Box[] = shape.items.map(() => ({ x: 0, y: 0, ...AXIS }));
  const side = (c: number) => withItems && (c === 0 || c === last);
  const spread = (n: number, size: number, gap: number) => n * size + Math.max(0, n - 1) * gap;
  const tall = (c: number, i: number) => {
    if (side(c)) return Math.max(AXIS.h, spread(shape.items[i], ITEM.h, ITEM.gap));
    return withItems && shape.items[i] > 0 ? AXIS.h + FAN.above + ITEM.h : AXIS.h;
  };
  const wide = (c: number) => Math.max(AXIS.w, ...(withItems && !side(c) ? columns[c].map((i) => spread(shape.items[i], ITEM.w, ITEM.gap)) : []));
  // Between two axes that are joined by a curve its number needs room too.
  const between = GAP.y + (shape.beside ? 34 : 0);
  const heights = columns.map((column, c) => column.reduce((sum, i) => sum + tall(c, i) + between, -between));
  const height = Math.max(...heights);
  let x = 0;
  columns.forEach((column, c) => {
    x += wide(c) / 2;
    // Near the ones that lead to it, so that fewer arrows cross.
    const wanted = (i: number) => {
      const from = shape.arrows.filter((a) => a.to === i).map((a) => at[a.from].y);
      return from.length > 0 ? from.reduce((a, b) => a + b, 0) / from.length : 0;
    };
    const order = c === 0 ? column : [...column].sort((a, b) => wanted(a) - wanted(b));
    // What is left over goes between the axes, so that a short column still spreads beside a long one.
    const room = Math.min(110, (height - heights[c]) / (column.length + 1));
    let top = -(heights[c] + room * (column.length - 1)) / 2;
    for (const i of order) {
      at[i] = { ...at[i], x, y: top + tall(c, i) / 2 };
      top += tall(c, i) + between + room;
    }
    x += wide(c) / 2 + GAP.x;
  });

  // An axis between two others that are also joined directly stands above their arrow, as such models are usually drawn.
  const layerOf = shape.items.map((_, i) => columns.findIndex((c) => c.includes(i)));
  columns.forEach((column) => {
    if (column.length !== 1) return;
    const [i] = column;
    const passed = shape.arrows.some(({ from, to }) => {
      if (from === i || to === i || layerOf[from] >= layerOf[i] || layerOf[to] <= layerOf[i]) return false;
      const share = (at[i].x - at[from].x) / (at[to].x - at[from].x);
      return Math.abs(at[from].y + share * (at[to].y - at[from].y) - at[i].y) < AXIS.h;
    });
    if (passed) at[i] = { ...at[i], y: at[i].y - AXIS.h - 58 };
  });

  const middle = (Math.min(...at.map((b) => b.y)) + Math.max(...at.map((b) => b.y))) / 2;
  const items = shape.items.map((n, i): Box[] => {
    if (!withItems) return [];
    const c = layerOf[i];
    const one = (k: number, size: number, gap: number) => (k - (n - 1) / 2) * (size + gap);
    if (side(c)) {
      const way = c === 0 ? -1 : 1;
      return Array.from({ length: n }, (_, k) => ({ x: at[i].x + way * (AXIS.w / 2 + FAN.beside + ITEM.w / 2), y: at[i].y + one(k, ITEM.h, ITEM.gap), w: ITEM.w, h: ITEM.h }));
    }
    const way = at[i].y <= middle ? -1 : 1;
    return Array.from({ length: n }, (_, k) => ({ x: at[i].x + one(k, ITEM.w, ITEM.gap), y: at[i].y + way * (AXIS.h / 2 + FAN.above + ITEM.h / 2 - 14), w: ITEM.w, h: ITEM.h }));
  });
  return { axes: at, items, row: shape.items.map((_, i) => withItems && !side(layerOf[i])) };
}

/** Every axis with its items beside it, in as many columns as fill the page best. */
function blocks({ items }: Shape, columns: number): Placed {
  const reach = 104;
  const width = AXIS.w + reach + WIDE_ITEM.w + 64;
  const tall = items.map((n) => Math.max(AXIS.h, n * (WIDE_ITEM.h + WIDE_ITEM.gap) - WIDE_ITEM.gap));
  const each = Math.ceil(items.length / columns);
  const axes: Box[] = [];
  let top = 0;
  const boxes = items.map((n, i): Box[] => {
    if (i % each === 0) top = 0;
    const left = Math.floor(i / each) * width;
    const y = top + tall[i] / 2;
    top += tall[i] + 34;
    axes.push({ x: left + AXIS.w / 2, y, ...AXIS });
    return Array.from({ length: n }, (_, k) => ({ x: left + AXIS.w + reach + WIDE_ITEM.w / 2, y: y + (k - (n - 1) / 2) * (WIDE_ITEM.h + WIDE_ITEM.gap), w: WIDE_ITEM.w, h: WIDE_ITEM.h }));
  });
  return { axes, items: boxes, row: items.map(() => false) };
}

/** Arabic reads a model from the right. */
export function placeModel(shape: Shape, layout: ModelLayout, rtl: boolean, joined = false): Placed {
  const n = shape.items.length;
  const placed = layout === "measurement" ? blocks(shape, joined || n <= 3 ? 1 : n <= 8 ? 2 : 3) : columnsOfAxes(shape, layout === "combined");
  return rtl ? { ...placed, axes: placed.axes.map(mirror), items: placed.items.map((list) => list.map(mirror)) } : placed;
}

/** A curve with one bend. */
export interface Curve {
  a: Point;
  m: Point;
  b: Point;
}
export const on = ({ a, m, b }: Curve, s: number): Point => [
  (1 - s) ** 2 * a[0] + 2 * s * (1 - s) * m[0] + s * s * b[0],
  (1 - s) ** 2 * a[1] + 2 * s * (1 - s) * m[1] + s * s * b[1],
];
const mix = (p: Point, q: Point, s: number): Point => [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
/** The part of a curve from `s` to `e`, which is such a curve itself. */
function cut(c: Curve, s: number, e: number): Curve {
  const rest: Curve = { a: on(c, s), m: mix(c.m, c.b, s), b: c.b };
  const t = (e - s) / (1 - s);
  return { a: rest.a, m: mix(rest.a, rest.m, t), b: on(rest, t) };
}
const inOval = ([x, y]: Point, box: Box, more = 0) => ((x - box.x) / (box.w / 2 + more)) ** 2 + ((y - box.y) / (box.h / 2 + more)) ** 2 < 1;
const inBox = ([x, y]: Point, box: Box, more: number) => Math.abs(x - box.x) < box.w / 2 + more && Math.abs(y - box.y) < box.h / 2 + more;
const STEPS = Array.from({ length: 60 }, (_, i) => (i + 0.5) / 60);
const TIP = 3;

/** From one axis to another around everything in the way. It begins and ends at the edge of the ovals. */
export function route(from: Box, to: Box, inTheWay: Box[]): Curve {
  const [a, b]: Point[] = [[from.x, from.y], [to.x, to.y]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const across: Point = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
  let best: Curve = { a, m: mix(a, b, 0.5), b };
  let fewest = Infinity;
  for (let size = 0; size <= 720 && fewest > 0; size += 36) {
    for (const way of size === 0 ? [1] : [1, -1]) {
      const c: Curve = { a, m: [(a[0] + b[0]) / 2 + across[0] * way * size, (a[1] + b[1]) / 2 + across[1] * way * size], b };
      const hit = STEPS.filter((s) => inTheWay.some((box) => inBox(on(c, s), box, 9))).length;
      if (hit < fewest) [best, fewest] = [c, hit];
      if (fewest === 0) break;
    }
  }
  const start = STEPS.find((s) => !inOval(on(best, s), from)) ?? 0;
  const end = [...STEPS].reverse().find((s) => !inOval(on(best, s), to, TIP)) ?? 1;
  return start < end ? cut(best, start, end) : best;
}

/** From each axis that changes an arrow to a place on that arrow: straight, and where it can be past the other axes and the `numbers` on the arrows. */
export function placeChanges(changes: { by: number; from: number; to: number }[], arrows: ({ from: number; to: number } & Curve)[], axes: Box[], numbers: Box[] = [], others: Box[] = []): Curve[] {
  const taken: Point[] = [];
  return changes.map(({ by, from, to }) => {
    const box = axes[by];
    const target = arrows.find((a) => a.from === from && a.to === to)!;
    const line = (s: number): Curve => {
      const b = on(target, s);
      const whole: Curve = { a: [box.x, box.y], m: mix([box.x, box.y], b, 0.5), b };
      return cut(whole, STEPS.find((t) => !inBox(on(whole, t), box, 0)) ?? 0, 1);
    };
    const inTheWay = [...axes.filter((_, i) => i !== by), ...others];
    const cost = (s: number) => {
      const c = line(s);
      const near = numbers.some((n) => inBox(c.b, n, 6)) || taken.some((p) => Math.hypot(p[0] - c.b[0], p[1] - c.b[1]) < 24);
      return STEPS.filter((t) => inTheWay.some((o) => inBox(on(c, t), o, 4))).length + STEPS.filter((t) => numbers.some((n) => inBox(on(c, t), n, 2))).length + (near ? 20 : 0) + 6 * Math.abs(s - 0.5);
    };
    const best = line([0.5, 0.42, 0.58, 0.35, 0.65, 0.28, 0.72, 0.2, 0.8].reduce((a, b) => (cost(b) < cost(a) ? b : a)));
    taken.push(best.b);
    return best;
  });
}

/** Two axes that are only correlated: a curve on the side where no items stand. */
export function joinedCurve(from: Box, to: Box, rtl: boolean): Curve {
  const way = rtl ? 1 : -1;
  const a: Point = [from.x + way * (from.w / 2 + TIP), from.y + (to.y > from.y ? 8 : -8)];
  const b: Point = [to.x + way * (to.w / 2 + TIP), to.y + (to.y > from.y ? -8 : 8)];
  return { a, m: [a[0] + way * (34 + 0.42 * Math.abs(b[1] - a[1])), (a[1] + b[1]) / 2], b };
}

const cross = (p: Point, q: Point, r: Point, s: Point) => {
  const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0;
};
const TENTHS = Array.from({ length: 11 }, (_, i) => i / 10);
/** Not at the middle, where the lines of an even model meet and neither would count as crossing the other. */
const NINTHS = Array.from({ length: 10 }, (_, i) => i / 9);
/** Where a curve with two heads may touch an axis, from its middle in halves of its size: over, under, and beside, off the place where the arrows end. */
const TOUCH = [[0, -1], [0, 1], [-0.86, -0.6], [-0.86, 0.6], [0.86, -0.6], [0.86, 0.6]] as const;
const BULGES = [16, 40, 80, 120, 170, 230, 300, 380, 480].flatMap((n) => [n, -n]);

/** Two axes whose unexplained parts go together: a short curve past everything in the way, over as few of the arrows as it can. */
export function joinBeside(from: Box, to: Box, inTheWay: Box[], arrows: Curve[]): Curve {
  const lines = arrows.map((c) => TENTHS.map((s) => on(c, s)));
  const ends = (box: Box) => TOUCH.map(([x, y]): Point => [box.x + (x * box.w) / 2 + Math.sign(x) * TIP, box.y + (y * box.h) / 2 + (x === 0 ? y * TIP : 0)]);
  const all = ends(from).flatMap((a) =>
    ends(to).flatMap((b) => {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const across: Point = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
      return BULGES.map((size): Curve & { long: number } => ({ a, m: [(a[0] + b[0]) / 2 + across[0] * size, (a[1] + b[1]) / 2 + across[1] * size], b, long: long + Math.abs(size) }));
    }),
  );
  const free = (c: Curve) => STEPS.every((s) => !inTheWay.some((box) => inBox(on(c, s), box, 7)) && ![from, to].some((box) => inBox(on(c, s), box, -5)));
  let best: Curve | null = null;
  let least = Infinity;
  for (const c of all.sort((a, b) => a.long - b.long)) {
    // What is longer than this cannot win any more.
    if (c.long >= least) break;
    if (!free(c)) continue;
    const own = NINTHS.map((s) => on(c, s));
    const cost = c.long + 120 * lines.filter((line) => line.some((p, i) => i > 0 && own.some((q, k) => k > 0 && cross(line[i - 1], p, own[k - 1], q)))).length;
    if (cost < least) [best, least] = [c, cost];
  }
  return best ?? all[0];
}

/** From an axis to one of its items: straight, from edge to edge. */
export function toItem(axis: Box, item: Box, row: boolean): Curve {
  const b: Point = !row ? [item.x - Math.sign(item.x - axis.x) * (item.w / 2 + TIP), item.y] : [item.x, item.y - Math.sign(item.y - axis.y) * (item.h / 2 + TIP)];
  const line: Curve = { a: [axis.x, axis.y], m: mix([axis.x, axis.y], b, 0.5), b };
  return cut(line, STEPS.find((s) => !inOval(on(line, s), axis)) ?? 0, 1);
}

export interface Label {
  curve: Curve;
  /** How wide its words are. */
  w: number;
}
const TALL = 20;

/** A place on each curve for its number: away from the axes, the items and the other numbers, and where there is room from the other arrows too. A number on a crossing belongs to nobody. */
export function placeLabels(labels: Label[], boxes: Box[]): Box[] {
  const placed: Box[] = [];
  const lines = labels.map(({ curve }) => STEPS.map((s) => on(curve, s)));
  labels.forEach(({ curve, w }, own) => {
    const cost = (s: number) => {
      const [x, y] = on(curve, s);
      const meets = (box: Box, more: number) => Math.abs(x - box.x) < (w + box.w) / 2 + more && Math.abs(y - box.y) < (TALL + box.h) / 2 + more;
      const crossed = lines.filter((line, i) => i !== own && line.some((p) => inBox(p, { x, y, w, h: TALL }, 1))).length;
      return 100 * placed.filter((p) => meets(p, 3)).length + 100 * boxes.filter((b) => meets(b, 2)).length + 10 * crossed + 6 * Math.abs(s - 0.5);
    };
    const tries = Array.from({ length: 27 }, (_, i) => 0.17 + i * 0.026);
    const s = tries.reduce((a, b) => (cost(b) < cost(a) ? b : a), 0.5);
    const [x, y] = on(curve, s);
    placed.push({ x, y, w, h: TALL });
  });
  return placed;
}

/** The smallest box around everything, with the curves. */
export function boundsOf(boxes: Box[], curves: Curve[], room: number): { x: number; y: number; w: number; h: number } {
  const points = curves.flatMap((c) => STEPS.map((s) => on(c, s)));
  const xs = [...boxes.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]), ...points.map((p) => p[0])];
  const ys = [...boxes.flatMap((b) => [b.y - b.h / 2, b.y + b.h / 2]), ...points.map((p) => p[1])];
  const [x, y] = [Math.min(...xs) - room, Math.min(...ys) - room];
  return { x, y, w: Math.max(...xs) + room - x, h: Math.max(...ys) + room - y };
}
