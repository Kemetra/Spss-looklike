import React, { useId } from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { joinBeside, placeChanges, placeLabels } from "./model/layout";
import { Words, inLines, sizeOfName } from "./Words";

type Structure = Extract<ReportFigure, { type: "structure" }>;
export type Point = readonly [x: number, y: number];

export const BOX = { w: 150, h: 58 };
/** The size of a box, and the room between the boxes. Arrows that cross between two columns need room for their numbers. */
const ACROSS = { box: BOX, gap: { x: 100, crossed: 150, y: 38 } };
/** The same, for a drawing that goes from top to bottom and is worked out lying on its side. */
const DOWN = { box: { w: BOX.h, h: BOX.w }, gap: { x: 84, crossed: 112, y: 30 } };
/** The room between the boxes of a large model on a slide. What is saved between them makes the letters larger. */
const ON_SLIDE = { box: BOX, gap: { x: 64, crossed: 88, y: 38 } };
/** Between two boxes that a curve may join there has to be room for the curve and its number. */
const FOR_CURVES = { across: 70, down: 88 };
/** A model of more steps than this would be a flat strip on a page, with letters too small to read. */
const MOST_ACROSS = 4;
/** The width beside a result, where the letters keep their size. */
const NARROW = 420;

/** Constructs in columns: each stands after everything that leads to it, so all arrows go one way. */
export function placeConstructs(count: number, paths: { from: number; to: number }[], { box, gap: room } = ACROSS): { at: Point[]; width: number; height: number; steps: number } {
  const layer = Array.from({ length: count }, () => 0);
  // Without circles, the longest route has fewer steps than there are constructs.
  for (let round = 1; round < count; round++) for (const { from, to } of paths) layer[to] = Math.max(layer[to], Math.min(layer[from] + 1, count - 1));
  const used = [...new Set(layer)].sort((a, b) => a - b);
  const columns = used.map((l) => layer.flatMap((x, i) => (x === l ? [i] : [])));
  const most = Math.max(...columns.map((c) => c.length));
  const height = most * box.h + (most - 1) * room.y + 4;
  const at: Point[] = Array.from({ length: count }, () => [0, 0]);
  columns.forEach((column, c) => {
    // Near the ones that lead to it, so that fewer arrows cross.
    const wanted = (i: number) => {
      const from = paths.filter((p) => p.to === i).map((p) => at[p.from][1]);
      return from.length > 0 ? from.reduce((a, b) => a + b, 0) / from.length : 0;
    };
    const order = c === 0 ? column : [...column].sort((a, b) => wanted(a) - wanted(b));
    const step = height / column.length;
    order.forEach((i, row) => (at[i] = [c, step * (row + 0.5)]));
  });
  const crossed = paths.some((p) =>
    paths.some((q) => at[p.from][0] === at[q.from][0] && at[p.to][0] === at[q.to][0] && (at[p.from][1] - at[q.from][1]) * (at[p.to][1] - at[q.to][1]) < 0),
  );
  const gap = crossed ? room.crossed : room.x;
  return { at: at.map(([c, y]): Point => [2 + box.w / 2 + c * (box.w + gap), y]), width: columns.length * (box.w + gap) - gap + 4, height, steps: columns.length };
}

export const on = (a: Point, m: Point, b: Point, s: number): Point =>
  [0, 1].map((i) => (1 - s) ** 2 * a[i] + 2 * s * (1 - s) * m[i] + s * s * b[i]) as unknown as Point;
const inside = ([x, y]: Point, [bx, by]: Point, gap: number, box = BOX) => Math.abs(x - bx) < box.w / 2 + gap && Math.abs(y - by) < box.h / 2 + gap;

const BENDS = [0, -0.25, 0.25].flatMap((early) => [-1, 1].map((way) => [way, early] as const));

/** The middle point that bends an arrow around the boxes between its ends; a straight line when nothing is in its way. `more`: what else it must not cross. */
export function bend(boxes: Point[], from: number, to: number, more: Point[] = [], box = BOX): { a: Point; m: Point; b: Point } {
  const side = boxes[to][0] > boxes[from][0] ? 1 : -1;
  const a: Point = [boxes[from][0] + (side * box.w) / 2, boxes[from][1]];
  const b: Point = [boxes[to][0] - (side * box.w) / 2 - side * 3, boxes[to][1]];
  const steps = Array.from({ length: 40 }, (_, i) => (i + 0.5) / 40);
  const others = [...boxes.filter((_, i) => i !== from && i !== to), ...more];
  // Small steps find the way between two boxes that stand close together.
  for (let size = 0; size <= 900; size += 20) {
    // The bend may lie nearer to one of the ends, where a box stands there.
    for (const [way, early] of BENDS) {
      const m: Point = [(a[0] + b[0]) / 2 + early * (b[0] - a[0]), (a[1] + b[1]) / 2 + way * size];
      if (steps.every((s) => others.every((o) => !inside(on(a, m, b, s), o, 7, box)))) return { a, m, b };
    }
  }
  return { a, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b };
}

/** A place on each arrow for its number, away from the boxes, the other numbers and, where there is room, the other arrows: a number on a crossing belongs to nobody. */
export function placeNumbers(arrows: { a: Point; m: Point; b: Point }[], boxes: Point[]): Point[] {
  const placed: Point[] = [];
  const lines = arrows.map(({ a, m, b }) => Array.from({ length: 60 }, (_, i) => on(a, m, b, (i + 0.5) / 60)));
  arrows.forEach(({ a, m, b }, own) => {
    const options = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].map((s) => on(a, m, b, s));
    const free = options.filter((o) => placed.every((p) => Math.abs(p[0] - o[0]) >= 52 || Math.abs(p[1] - o[1]) >= 20) && boxes.every((c) => !inside(o, c, 12)));
    const alone = free.find((o) => lines.every((line, i) => i === own || line.every(([x, y]) => Math.abs(x - o[0]) >= 23 || Math.abs(y - o[1]) >= 11)));
    placed.push(alone ?? free[0] ?? options[0]);
  });
  return placed;
}

/** The curves between two axes whose unexplained parts go together. `more`: what else they must not cross. */
export const joinedRests = (rests: { from: number; to: number }[], boxes: Point[], arrows: { a: Point; m: Point; b: Point }[], more: Point[] = []) => {
  const box = ([x, y]: Point) => ({ x, y, ...BOX });
  return rests.map(({ from, to }) => joinBeside(box(boxes[from]), box(boxes[to]), [...boxes.filter((_, i) => i !== from && i !== to), ...more].map(box), arrows));
};

/** What a drawing goes on: a page, a slide, or the narrow place beside a result where it is changed. */
export type Room = "page" | "wide" | "narrow";

/**
 * Where everything of a model stands: from side to side, or from top to bottom. A page turns a model of many steps, and a narrow place takes the way that needs less width.
 * `places`: the arrows that decide it, when they are not those that are drawn.
 * `rests`: the pairs that a curve joins. An empty list leaves room for them too, so that two versions of a model have the same places.
 */
export function drawStructure<P extends { from: number; to: number }>(count: number, paths: P[], fromRight: boolean, room: Room = "page", places: { from: number; to: number }[] = paths, rests?: { from: number; to: number }[]) {
  const roomy = (look: typeof ACROSS, y: number) => (rests ? { ...look, gap: { ...look.gap, y } } : look);
  const across = placeConstructs(count, places, roomy(ACROSS, FOR_CURVES.across));
  const below = placeConstructs(count, places, roomy(DOWN, FOR_CURVES.down));
  const large = across.steps > MOST_ACROSS;
  const down = room === "narrow" ? across.width > NARROW && below.height < across.width : large && room === "page";
  const { at, width, height } = down ? below : large && room === "wide" ? placeConstructs(count, places, roomy(ON_SLIDE, FOR_CURVES.across)) : across;
  // Worked out lying on its side, a drawing from top to bottom is turned at the end.
  const turned = ([x, y]: Point): Point => (down ? [y, x] : [x, y]);
  // Arabic reads the model from the right.
  const end = down ? height : width;
  const real = (p: Point): Point => {
    const [x, y] = turned(p);
    return [fromRight ? end - x : x, y];
  };
  const box = down ? DOWN.box : BOX;
  const arrows = paths.map((p) => {
    const { a, m, b } = bend(at, p.from, p.to, [], box);
    return { ...p, a: real(a), m: real(m), b: real(b) };
  });
  const boxes = at.map(real);
  const curves = joinedRests(rests ?? [], boxes, arrows);
  const numbers = placeNumbers([...arrows, ...curves], boxes);
  // A bent arrow may leave the area of the boxes, and its number stands half beside it.
  const bent = [...arrows, ...curves].flatMap(({ a, m, b }) => [0.25, 0.5, 0.75].map((s) => on(a, m, b, s)));
  const [xs, ys] = [bent.map((p) => p[0]), bent.map((p) => p[1])];
  const [w, h] = down ? [height, width] : [width, height];
  const aside = down || curves.length > 0 ? 26 : 0;
  const [left, right] = [Math.min(0, ...xs.map((x) => x - aside)), Math.max(w, ...xs.map((x) => x + aside))];
  const [top, bottom] = [Math.min(0, ...ys.map((y) => y - 14)), Math.max(h, ...ys.map((y) => y + 14))];
  return { boxes, arrows, curves, numbers, left, top, width: right - left, height: bottom - top };
}

/** Curves with a head at both ends. The numbers stand where the drawing of the arrows leaves room for them. */
export const Rests: React.FC<{ rests: Structure["rests"]; curves: { a: Point; m: Point; b: Point }[]; numbers: Point[]; marker: string }> = ({ rests = [], curves, numbers, marker }) => (
  <>
    {rests.map(({ from, to, text, clear }, i) => (
      <g key={`${from}-${to}`} className="path-rest">
        <path d={`M${curves[i].a[0]} ${curves[i].a[1]}Q${curves[i].m[0]} ${curves[i].m[1]} ${curves[i].b[0]} ${curves[i].b[1]}`} fill="none" stroke="var(--draw)" strokeWidth={1.6} strokeDasharray={clear ? undefined : "6 5"} markerStart={`url(#${marker})`} markerEnd={`url(#${marker})`} />
        {text && (
          <text className="path-number" x={numbers[i][0]} y={numbers[i][1] + 5} direction="ltr">
            {text}
          </text>
        )}
      </g>
    ))}
  </>
);

/** The axes that change an arrow: a thin line from each to the middle of its arrow, with how much the arrow changes. */
export const Changes: React.FC<{ moderations: Structure["moderations"]; arrows: { from: number; to: number; a: Point; m: Point; b: Point }[]; boxes: Point[]; numbers: Point[]; marker: string }> = ({ moderations = [], arrows, boxes, numbers, marker }) => {
  const axes = boxes.map(([x, y]) => ({ x, y, ...BOX }));
  const written = numbers.map(([x, y]) => ({ x, y, w: 48, h: 20 }));
  const lines = placeChanges(moderations, arrows, axes, written);
  const labels = placeLabels(lines.map((curve) => ({ curve, w: 48 })), [...axes, ...written]);
  return (
    <>
      {lines.map(({ a, b }, i) => (
        <g key={i} className="path-change">
          <path d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} fill="none" stroke="var(--draw)" strokeWidth={1.3} strokeDasharray={moderations[i].clear ? undefined : "6 5"} markerEnd={`url(#${marker})`} />
          {moderations[i].text && (
            <text className="path-number path-number-small" x={labels[i].x} y={labels[i].y + 4.5} direction="ltr">
              {moderations[i].text}
            </text>
          )}
        </g>
      ))}
    </>
  );
};

/** The name of an axis in the middle of its shape, with its note under it. */
export const Named: React.FC<{ name: string; note: string; x: number; y: number; room?: number }> = ({ name, note, x, y, room = BOX.w - 24 }) => {
  const own = sizeOfName(name, room, 600);
  if (!note) return <Words text={name} x={x} y={y} {...own} weight={600} />;
  const two = inLines(name, own.room, 2, own.size, 600).length > 1;
  return (
    <>
      <Words text={name} x={x} y={two ? y - 8 : y - 9} room={own.room} size={two ? Math.min(13, own.size) : own.size} weight={600} />
      <Words className="path-note" text={note} x={x} y={two ? y + 18 : y + 11} room={room} most={1} size={12} />
    </>
  );
};

/** An arrow that only the other version of a model has. It is drawn so thin that nobody reads it as a part of this one. */
const DOTTED = { strokeDasharray: "1 5", strokeLinecap: "round" } as const;

/** Constructs, the arrows between them and their numbers. The items are in the tables. */
export const StructureDiagram: React.FC<Pick<Structure, "constructs" | "paths" | "moderations" | "rests" | "wide" | "narrow" | "places"> & { label: string }> = ({ constructs, paths, moderations, rests, wide, narrow, places, label }) => {
  const { locale } = useI18n();
  const id = useId();
  const { boxes, arrows, curves, numbers, left, top, width, height } = drawStructure(constructs.length, paths, locale === "ar", wide ? "wide" : narrow ? "narrow" : "page", places, rests);
  const lineOf = ({ clear, only }: Structure["paths"][number]) => {
    if (only === "there") return { stroke: "var(--text-muted)", strokeWidth: 1.5, ...DOTTED, markerEnd: `url(#${id}-there)` };
    return { stroke: "var(--draw)", strokeWidth: only ? 4 : 2, strokeDasharray: clear ? undefined : only ? "9 6" : "6 5", markerEnd: `url(#${id}${only ? "-here" : ""})` };
  };
  // The head of an arrow grows with its line, and a thick line needs no head of twice the size.
  const heads = [{ of: "", size: 7, color: "var(--draw)" }, ...(paths.some((p) => p.only) ? [{ of: "-here", size: 4.5, color: "var(--draw)" }, { of: "-there", size: 8, color: "var(--text-muted)" }] : [])];
  return (
    <svg className="path-diagram" viewBox={`${left} ${top} ${width} ${height}`} style={{ maxWidth: width }} role="img" aria-label={label}>
      <defs>
        {heads.map((h) => (
          <marker key={h.of} id={`${id}${h.of}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth={h.size} markerHeight={h.size} orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill={h.color} />
          </marker>
        ))}
      </defs>
      {arrows.map((p) => (
        <path key={`${p.from}-${p.to}`} d={`M${p.a[0]} ${p.a[1]}Q${p.m[0]} ${p.m[1]} ${p.b[0]} ${p.b[1]}`} fill="none" {...lineOf(p)} />
      ))}
      {arrows.map(
        ({ from, to, text }, i) =>
          text && (
            <text key={`${from}-${to}`} className="path-number" x={numbers[i][0]} y={numbers[i][1] + 5} direction="ltr">
              {text}
            </text>
          ),
      )}
      <Changes moderations={moderations} arrows={arrows} boxes={boxes} numbers={numbers.filter((_, i) => arrows[i]?.text ?? rests?.[i - arrows.length]?.text)} marker={id} />
      <Rests rests={rests} curves={curves} numbers={numbers.slice(arrows.length)} marker={id} />
      {boxes.map(([x, y], i) => (
        <g key={i} className="path-box path-construct">
          <rect x={x - BOX.w / 2 + 1} y={y - BOX.h / 2 + 1} width={BOX.w - 2} height={BOX.h - 2} rx={28} {...(constructs[i].gone ? DOTTED : {})} />
          <Named name={constructs[i].name} note={constructs[i].note} x={x} y={y} />
        </g>
      ))}
    </svg>
  );
};
