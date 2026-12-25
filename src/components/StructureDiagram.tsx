import React, { useId } from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";

type Structure = Extract<ReportFigure, { type: "structure" }>;
type Point = readonly [x: number, y: number];

const BOX = { w: 150, h: 58 };
const GAP = { x: 100, y: 38 };

/** Constructs in columns: each stands after everything that leads to it, so all arrows go one way. */
export function placeConstructs(count: number, paths: { from: number; to: number }[]): { at: Point[]; width: number; height: number } {
  const layer = Array.from({ length: count }, () => 0);
  // Without circles, the longest route has fewer steps than there are constructs.
  for (let round = 1; round < count; round++) for (const { from, to } of paths) layer[to] = Math.max(layer[to], Math.min(layer[from] + 1, count - 1));
  const used = [...new Set(layer)].sort((a, b) => a - b);
  const columns = used.map((l) => layer.flatMap((x, i) => (x === l ? [i] : [])));
  const most = Math.max(...columns.map((c) => c.length));
  const height = most * BOX.h + (most - 1) * GAP.y + 4;
  const at: Point[] = Array.from({ length: count }, () => [0, 0]);
  columns.forEach((column, c) => {
    // Near the ones that lead to it, so that fewer arrows cross.
    const wanted = (i: number) => {
      const from = paths.filter((p) => p.to === i).map((p) => at[p.from][1]);
      return from.length > 0 ? from.reduce((a, b) => a + b, 0) / from.length : 0;
    };
    const order = c === 0 ? column : [...column].sort((a, b) => wanted(a) - wanted(b));
    const step = height / column.length;
    order.forEach((i, row) => (at[i] = [2 + BOX.w / 2 + c * (BOX.w + GAP.x), step * (row + 0.5)]));
  });
  return { at, width: columns.length * (BOX.w + GAP.x) - GAP.x + 4, height };
}

const on = (a: Point, m: Point, b: Point, s: number): Point =>
  [0, 1].map((i) => (1 - s) ** 2 * a[i] + 2 * s * (1 - s) * m[i] + s * s * b[i]) as unknown as Point;
const inside = ([x, y]: Point, [bx, by]: Point, gap: number) => Math.abs(x - bx) < BOX.w / 2 + gap && Math.abs(y - by) < BOX.h / 2 + gap;

/** The middle point that bends an arrow around the boxes between its ends; a straight line when nothing is in its way. */
export function bend(boxes: Point[], from: number, to: number): { a: Point; m: Point; b: Point } {
  const side = boxes[to][0] > boxes[from][0] ? 1 : -1;
  const a: Point = [boxes[from][0] + (side * BOX.w) / 2, boxes[from][1]];
  const b: Point = [boxes[to][0] - (side * BOX.w) / 2 - side * 3, boxes[to][1]];
  const steps = Array.from({ length: 40 }, (_, i) => (i + 0.5) / 40);
  const others = boxes.filter((_, i) => i !== from && i !== to);
  for (let size = 0; size <= 640; size += 40) {
    for (const way of [-1, 1]) {
      const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + way * size];
      if (steps.every((s) => others.every((o) => !inside(on(a, m, b, s), o, 7)))) return { a, m, b };
    }
  }
  return { a, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b };
}

/** Constructs, the arrows between them and their numbers. The items are in the tables. */
export const StructureDiagram: React.FC<Pick<Structure, "constructs" | "paths"> & { label: string }> = ({ constructs, paths, label }) => {
  const { locale } = useI18n();
  const id = useId();
  const { at, width, height } = placeConstructs(constructs.length, paths);
  // Arabic reads the model from the right.
  const boxes = at.map(([x, y]): Point => [locale === "ar" ? width - x : x, y]);
  const arrows = paths.map((p) => ({ ...p, ...bend(boxes, p.from, p.to) }));
  const placed: Point[] = [];
  const numbers = arrows.map(({ a, m, b }) => {
    const options = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].map((s) => on(a, m, b, s));
    const free = options.find((o) => placed.every((p) => Math.abs(p[0] - o[0]) >= 52 || Math.abs(p[1] - o[1]) >= 20) && boxes.every((c) => !inside(o, c, 12)));
    placed.push(free ?? options[0]);
    return free ?? options[0];
  });
  // A bent arrow may leave the area of the boxes.
  const ys = arrows.flatMap(({ a, m, b }) => [0.25, 0.5, 0.75].map((s) => on(a, m, b, s)[1]));
  const [top, bottom] = [Math.min(0, ...ys.map((y) => y - 14)), Math.max(height, ...ys.map((y) => y + 14))];
  return (
    <svg className="path-diagram" viewBox={`0 ${top} ${width} ${bottom - top}`} style={{ maxWidth: width }} role="img" aria-label={label}>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
        </marker>
      </defs>
      {arrows.map(({ from, to, clear, a, m, b }) => (
        <path
          key={`${from}-${to}`}
          d={`M${a[0]} ${a[1]}Q${m[0]} ${m[1]} ${b[0]} ${b[1]}`}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeDasharray={clear ? undefined : "6 5"}
          markerEnd={`url(#${id})`}
        />
      ))}
      {arrows.map(
        ({ from, to, text }, i) =>
          text && (
            <text key={`${from}-${to}`} className="path-number" x={numbers[i][0]} y={numbers[i][1] + 5} direction="ltr">
              {text}
            </text>
          ),
      )}
      {boxes.map(([x, y], i) => (
        <foreignObject key={i} x={x - BOX.w / 2} y={y - BOX.h / 2} width={BOX.w} height={BOX.h}>
          <div className={`path-box path-construct${constructs[i].note ? " has-note" : ""}`} title={constructs[i].name}>
            <bdi>{constructs[i].name}</bdi>
            {constructs[i].note && <small dir="ltr">{constructs[i].note}</small>}
          </div>
        </foreignObject>
      ))}
    </svg>
  );
};
