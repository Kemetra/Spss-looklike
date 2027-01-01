import { listInOrder } from "../look";
import { shade, shadeInk } from "../shades";
import React, { useCallback, useContext, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useI18n } from "../i18n";
import { numbersInPlace, withNumbers } from "../i18n/direction";
import { Chart, type ChartKey } from "./Chart";
import { DiagramCanvas } from "./DiagramCanvas";
import "../styles/diagram.css";
import type { PathModel, ReportFigure } from "../types/dataAnalysis";
import { figureWords, howToRead } from "../views/figureWords";
import { useTerms } from "../views/thesisFiles";
import { withTerms } from "../views/thesisWords";
import { InOrder } from "./Mixed";
import { MeasurementDiagram } from "./MeasurementDiagram";
import { StructureDiagram } from "./StructureDiagram";
import { ForestFigure, dotsOf } from "./ForestFigure";
import { LargeDrawing } from "./LargeDrawing";
import { putPicture } from "../copied";
import { CopyPart, CopyWith } from "./CopyPart";
import { SaveDrawing } from "./SaveDrawing";
import { DrawingRoom, FULL, unitsIn, useWidth } from "./drawingRoom";
import { pngFile, smallestLetters, svgFile } from "./pictureFile";
import { HistogramFigure, LevelsFigure, SpreadFigure } from "./DetailFigures";
import { WholeModelDiagram } from "./WholeModelDiagram";
import { BoxesFigure, DotsFigure, MatrixFigure, StackedFigure } from "./TableFigures";
import { Words, widthOf } from "./Words";
import { namePlaces } from "./namePlaces";
import { ticks } from "./ticks";
import { useRoom } from "./useRoom";
import { DotsOnScreen } from "../views/groupDots";

type Paths = Extract<ReportFigure, { type: "paths" }>;
type Lines = Extract<ReportFigure, { type: "lines" }>;
type Change = Extract<ReportFigure, { type: "change" }>;
type Guesses = Extract<ReportFigure, { type: "guesses" }>;
type Profiles = Extract<ReportFigure, { type: "profiles" }>;
type Priorities = Extract<ReportFigure, { type: "priorities" }>;
type Point = readonly [x: number, y: number];

const BOX = { w: 164, h: 58 };

/** Centres of the boxes: the factor, the mediators in their order, the result. Read from the left. */
function placeBoxes({ mediators, serial, moderator }: PathModel, wide: number): { at: Point[]; height: number } {
  const k = mediators.length;
  const [left, right] = [BOX.w / 2 + 2, wide - BOX.w / 2 - 2];
  if (!serial) {
    // One above another, over the direct arrow.
    const at = mediators.map((_, i): Point => [wide / 2, BOX.h / 2 + 2 + i * (BOX.h + 26)]);
    const only = moderator?.arrows.length === 1 ? moderator.arrows[0] : undefined;
    const over = only === "first" || only === "last";
    const base = k * (BOX.h + 26) + BOX.h + (over ? 40 : 0);
    // What changes one end of the route stands over that end, and otherwise under the direct arrow.
    const by: Point[] = !moderator ? [] : over ? [[only === "first" ? left : right, BOX.h / 2 + 2]] : [[wide / 2, base + BOX.h + 44]];
    return { at: [[left, base], ...at, [right, base], ...by], height: (moderator && !over ? base + BOX.h + 44 : base) + BOX.h / 2 + 4 };
  }
  // On an arc: a straight line between two of its points never runs through a third one.
  const top = BOX.h / 2 + 2;
  const middle: Point[] = k === 3 ? [[wide / 2, top]] : [[wide / 2 - 108, top], [wide / 2 + 108, top]];
  const at: Point[] = k === 2 ? middle : [[left + 16, top + 110], ...middle, [right - 16, top + 110]];
  const base = top + (k === 2 ? 150 : 310);
  return { at: [[left, base], ...at, [right, base]], height: base + BOX.h / 2 + 4 };
}

/** Where the line from the centre of a box towards `to` leaves the box, a little outside its border. */
function edge(from: Point, to: Point, gap: number): Point {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const share = Math.min((BOX.w / 2 + gap) / Math.max(Math.abs(dx), 1e-9), (BOX.h / 2 + gap) / Math.max(Math.abs(dy), 1e-9));
  return [from[0] + dx * share, from[1] + dy * share];
}

/** A place for the number of each arrow, away from the boxes and from the numbers already placed. */
function placeNumbers(boxes: Point[], arrows: { from: number; to: number }[]): Point[] {
  const placed: Point[] = [];
  const far = ([x, y]: Point, [px, py]: Point, w: number, h: number) => Math.abs(x - px) >= w || Math.abs(y - py) >= h;
  for (const { from, to } of arrows) {
    const [a, b] = [edge(boxes[from], boxes[to], 2), edge(boxes[to], boxes[from], 3)];
    const options = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18].map((s): Point => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]);
    const free = options.find((o) => placed.every((p) => far(o, p, 58, 20)) && boxes.every((p) => far(o, p, BOX.w / 2 + 18, BOX.h / 2 + 8)));
    placed.push(free ?? options[0]);
  }
  return placed;
}

/** Boxes and arrows of a mediation model. Without `paths` it shows only what will be estimated. */
export const PathDiagram: React.FC<{ model: PathModel; paths?: Paths["paths"]; changes?: Paths["changes"]; label: string }> = ({ model, paths, changes, label }) => {
  const { locale } = useI18n();
  const id = useId();
  // Between two boxes stays room for an arrow and its number.
  const wide = useWidth(model.serial && model.mediators.length > 1 ? FULL : 3 * BOX.w + 100);
  const { at, height } = placeBoxes(model, wide);
  // Arabic reads the model from the right.
  const boxes = at.map(([x, y]): Point => [locale === "ar" ? wide - x : x, y]);
  const last = model.mediators.length + 1;
  const names = [model.focal, ...model.mediators, model.outcome, ...(model.moderator ? [model.moderator.name] : [])];
  const all =
    paths ??
    boxes.slice(0, last + 1).flatMap((_, to) =>
      Array.from({ length: to === last || model.serial ? to : Math.min(to, 1) }, (_, from) => ({ from, to, text: "", clear: true })),
    );
  const kindOf = (from: number, to: number) => (from > 0 ? "last" : to === last ? "direct" : "first");
  /** Where the moderator meets an arrow, as a share of its length, and where the number of that arrow stands instead of the middle. */
  const meets = (a: { from: number; to: number }) => (kindOf(a.from, a.to) === "direct" ? [0.38, 0.56] : [0.26, 0.68]);
  const isChanged = (a: { from: number; to: number }) => model.moderator?.arrows.includes(kindOf(a.from, a.to)) ?? false;
  const bent = (changes ?? all.filter(isChanged)).map((a) => {
    const [p, q] = [edge(boxes[a.from], boxes[a.to], 2), edge(boxes[a.to], boxes[a.from], 3)];
    const [share] = meets(a);
    const end: Point = [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share];
    const start = edge(boxes[last + 1], end, 2);
    const middle: Point = [start[0] + (end[0] - start[0]) * 0.32, start[1] + (end[1] - start[1]) * 0.32];
    return { ...a, start, end, middle };
  });
  const free = placeNumbers(boxes, all);
  const numbers = all.map((a, i): Point => {
    if (!isChanged(a)) return free[i];
    const [p, q] = [edge(boxes[a.from], boxes[a.to], 2), edge(boxes[a.to], boxes[a.from], 3)];
    const share = meets(a)[1];
    return [p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share];
  });
  return (
    <svg className="path-diagram" viewBox={`0 0 ${wide} ${height}`} role="img" aria-label={label}>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--draw)" />
        </marker>
      </defs>
      {all.map(({ from, to, clear }) => {
        const [a, b] = [edge(boxes[from], boxes[to], 2), edge(boxes[to], boxes[from], 3)];
        return (
          <line key={`${from}-${to}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--draw)" strokeWidth={2} strokeDasharray={clear ? undefined : "6 5"} markerEnd={`url(#${id})`} />
        );
      })}
      {all.map(
        ({ from, to, text }, i) =>
          text && (
            <text key={`${from}-${to}`} className="path-number" x={numbers[i][0]} y={numbers[i][1] + 5} direction="ltr">
              {text}
            </text>
          ),
      )}
      {bent.map(({ from, to, start, end, middle, clear, text }) => (
        <g key={`by-${from}-${to}`}>
          <line x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke="var(--draw)" strokeWidth={1.25} strokeDasharray={!changes || clear ? undefined : "6 5"} markerEnd={`url(#${id})`} />
          {changes && text && (
            <text className="path-number" x={middle[0]} y={middle[1] + 5} direction="ltr">
              {text}
            </text>
          )}
        </g>
      ))}
      {boxes.map(([x, y], i) => (
        <g key={i} className="path-box">
          <rect x={x - BOX.w / 2 + 1} y={y - BOX.h / 2 + 1} width={BOX.w - 2} height={BOX.h - 2} rx={10} />
          <Words text={names[i]} x={x} y={y} room={BOX.w - 18} size={14} />
        </g>
      ))}
    </svg>
  );
};

/** A long name is cut, and pointing at it shows all of it. */
const short = (name: string, most: number) => (name.length > most ? `${name.slice(0, most - 1)}…` : name);
type Places = Extract<ReportFigure, { type: "places" }>;
/** Answers of two columns on one map. Both directions use the same scale, so distances can be compared. */
const PlacesFigure: React.FC<{ figure: Places }> = ({ figure: { caption, x: across, y: up, keys, points } }) => {
  const W = 560;
  const side = 24;
  const ends = (list: number[]) => [Math.min(0, ...list), Math.max(0, ...list)];
  const [[x0, x1], [y0, y1]] = [ends(points.map((p) => p.x)), ends(points.map((p) => p.y))];
  // Names beside the outer marks need room, and a flat map still needs some height.
  const unit = (W - 2 * side - 120) / (x1 - x0 || 1);
  const tall = Math.min(460, Math.max(180, (y1 - y0) * unit));
  const scale = Math.min(unit, tall / (y1 - y0 || 1));
  const h = tall + 2 * side;
  const x = (v: number) => W / 2 + (v - (x0 + x1) / 2) * scale;
  const y = (v: number) => h / 2 - (v - (y0 + y1) / 2) * scale;
  const names: { x: number; y: number; end: boolean }[] = [];
  const placed = [...points]
    .sort((a, b) => b.y - a.y)
    .map((p) => {
      const end = x(p.x) > W / 2;
      const at = { x: x(p.x) + (end ? -12 : 12), y: y(p.y) + 4, end };
      for (const other of names) if (Math.abs(other.x - at.x) < 170 && at.y - other.y < 16) at.y = other.y + 16;
      names.push(at);
      return { ...p, at };
    });
  const mark = (second: boolean, clear: boolean, cx: number, cy: number) => {
    const colour = SEPARATE[second ? 1 : 0];
    const look = { fill: clear ? colour : "var(--surface-paper)", stroke: colour, strokeWidth: 2 };
    return second ? <path d={`M${cx} ${cy - 7}L${cx + 7} ${cy + 6}H${cx - 7}Z`} {...look} /> : <circle cx={cx} cy={cy} r={6} {...look} />;
  };
  return (
    <Chart w={W} h={h} label={caption} x={across} y={up} keys={keys.map((name, i) => ({ name, colour: SEPARATE[i], mark: i ? "triangle" : "dot" }))}>
      <path d={`M${x(0)} 0V${h}M0 ${y(0)}H${W}`} stroke="var(--border-strong)" strokeDasharray="6 5" />
      {placed.map((p, i) => (
        <g key={i}>
          {mark(p.second, p.clear, x(p.x), y(p.y))}
          <text className="priority-name" x={p.at.x} y={p.at.y} textAnchor={p.at.end ? "end" : "start"} direction="ltr">
            {numbersInPlace(p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name)}
            <title>{withNumbers(p.name, `${p.x.toFixed(2)}, ${p.y.toFixed(2)}`)}</title>
          </text>
        </g>
      ))}
    </Chart>
  );
};

type Trend = Extract<ReportFigure, { type: "trend" }>;
/** Real values over time, the trend on each side of a change, and where the old trend would have led. */
const TrendFigure: React.FC<{ figure: Trend }> = ({ figure: { caption, x: time, y: outcome, keys, change, points } }) => {
  const [w, h] = [useWidth(400, 560), 300];
  const area = { left: 64, right: w - 28, top: 12, bottom: h - 34 };
  const values = points.flatMap((p) => [p.value, p.fitted, ...(p.expected === null ? [] : [p.expected])]);
  const ys = ticks(Math.min(...values), Math.max(...values));
  const x = (i: number) => area.left + (i / Math.max(1, points.length - 1)) * (area.right - area.left);
  const y = (v: number) => area.bottom - ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.bottom - area.top);
  const path = (list: { i: number; v: number | null }[]) => list.flatMap(({ i, v }) => (v === null ? [] : [`${x(i)} ${y(v)}`])).join("L");
  const all = points.map((p, i) => ({ ...p, i }));
  const every = Math.ceil(points.length / (w < 500 ? 5 : 8));
  const [real, line, old] = keys;
  return (
    <Chart w={w} h={h} label={caption} x={time} y={outcome} keys={[{ name: real, colour: "var(--text-secondary)", mark: "dot" }, { name: line, colour: SEPARATE[0] }, { name: old, colour: SEPARATE[1], dash: DASHES[1] }]}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {all.filter((p) => p.i % every === 0).map((p) => (
        <text key={p.i} x={x(p.i)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {p.time}
        </text>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      <line x1={x(change - 0.5)} x2={x(change - 0.5)} y1={area.top} y2={area.bottom} stroke="var(--text-secondary)" strokeWidth={1.5} />
      <path d={`M${path(all.slice(change).map((p) => ({ i: p.i, v: p.expected })))}`} fill="none" stroke={SEPARATE[1]} strokeWidth={2.5} strokeDasharray="9 5" />
      {[all.slice(0, change), all.slice(change)].map((part, i) => (
        <path key={i} d={`M${path(part.map((p) => ({ i: p.i, v: p.fitted })))}`} fill="none" stroke={SEPARATE[0]} strokeWidth={2.5} />
      ))}
      {all.map((p) => (
        <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={points.length > 60 ? 2.5 : 4} fill="var(--text-secondary)">
          <title>{`${p.time}: ${p.value}`}</title>
        </circle>
      ))}
    </Chart>
  );
};

type Corner = Extract<ReportFigure, { type: "corner" }>;
/** People as circles, with the border of the corner where nobody stands. */
const CornerFigure: React.FC<{ figure: Corner }> = ({ figure: { caption, x: factor, y: outcome, keys, xRange, yRange, turned, cells, steps, line } }) => {
  const [w, h] = [useWidth(400, 560), 360];
  const area = { left: 64, right: w - 28, top: 16, bottom: h - 34 };
  const [xs, ys] = [ticks(...xRange), ticks(...yRange)];
  const across = (v: number) => area.left + ((v - xs[0]) / (xs[xs.length - 1] - xs[0])) * (area.right - area.left);
  const up = (v: number) => area.bottom - ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.bottom - area.top);
  // From the side where little of the factor is there: the border rises to each new highest result.
  const walk = [...steps].sort((a, b) => (turned ? b[0] - a[0] : a[0] - b[0]));
  const [start, end] = turned ? [xRange[1], xRange[0]] : xRange;
  const corner: [number, number][] = [[start, yRange[1]]];
  const border: [number, number][] = [];
  let height = yRange[0];
  for (const [px, py] of [...walk, [end, yRange[1]] as [number, number]]) {
    if (border.length === 0) border.push([start, px === start ? py : height]);
    border.push([px, height], [px, py]);
    height = py;
  }
  /** Without steps there is no border to show, and the drawing is people alone. */
  const bordered = steps.length > 0;
  const shape = [...corner, ...border, [end, yRange[1]] as [number, number]].map(([a, b]) => `${across(a)} ${up(b)}`).join("L");
  const most = Math.max(...cells.map((c) => c.n), 1);
  /** The part of the straight line that lies inside the drawing. */
  const ends = line && line.slope !== 0 ? [...xRange, ...yRange.map((v) => (v - line.intercept) / line.slope)].filter((v) => v >= xRange[0] - 1e-9 && v <= xRange[1] + 1e-9 && line.intercept + line.slope * v >= yRange[0] - 1e-9 && line.intercept + line.slope * v <= yRange[1] + 1e-9) : [];
  const [from, to] = [Math.min(...ends), Math.max(...ends)];
  return (
    <Chart w={w} h={h} label={caption} x={factor} y={outcome} keys={keys.slice(0, line ? 2 : bordered ? 1 : 0).map((name, i) => ({ name, colour: SEPARATE[i], dash: DASHES[i] }))}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={up(v)} y2={up(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={up(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {xs.map((v) => (
        <text key={v} x={across(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      {bordered && <path d={`M${shape}Z`} fill={SEPARATE[1]} fillOpacity={0.14} />}
      {cells.map((c) => (
        <circle key={`${c.x} ${c.y}`} cx={across(c.x)} cy={up(c.y)} r={3 + 5 * Math.sqrt(c.n / most)} fill="var(--text-secondary)" fillOpacity={0.55}>
          <title>{`${c.x}, ${c.y}: ${c.n}`}</title>
        </circle>
      ))}
      {bordered && <path d={`M${border.map(([a, b]) => `${across(a)} ${up(b)}`).join("L")}`} fill="none" stroke={SEPARATE[0]} strokeWidth={2.5} />}
      {line && ends.length > 1 && <line x1={across(from)} x2={across(to)} y1={up(line.intercept + line.slope * from)} y2={up(line.intercept + line.slope * to)} stroke={SEPARATE[1]} strokeWidth={2.5} strokeDasharray="9 5" />}
    </Chart>
  );
};

/** Light to dark for low to high; for separate groups, colours that stay apart for colour-blind readers. */
const ORDERED = ["var(--step-1)", "var(--step-2)", "var(--step-3)"];
const SEPARATE = ["var(--line-1)", "var(--line-2)", "var(--line-3)", "var(--line-4)"];
const DASHES = [undefined, "9 5", "2 5", "12 4 2 4"];
const namedLines = (lines: { name: string }[]): ChartKey[] => lines.map((l, i) => ({ name: l.name, colour: SEPARATE[i], dash: DASHES[i] }));

const LineFigure: React.FC<{ figure: Lines }> = ({ figure }) => {
  const [w, h] = [useWidth(380, 560), 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const points = figure.lines.flatMap((l) => [l.from, l.to]);
  const [xs, ys] = [0, 1].map((i) => ticks(Math.min(...points.map((p) => p[i])), Math.max(...points.map((p) => p[i]))));
  const scale = (v: number, t: number[], from: number, to: number) => from + ((v - t[0]) / (t[t.length - 1] - t[0])) * (to - from);
  const x = (v: number) => scale(v, xs, area.left, area.right);
  const y = (v: number) => scale(v, ys, area.bottom, area.top);
  const colour = (i: number) => (figure.ordered ? ORDERED[figure.lines.length === 2 ? i + 1 : i] : SEPARATE[i]);
  return (
    <Chart w={w} h={h} label={figure.caption} x={figure.x} y={figure.y} keys={figure.lines.length > 1 ? figure.lines.map((l, i) => ({ name: l.name, colour: colour(i), dash: DASHES[i] })) : []}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {xs.map((v) => (
        <text key={v} x={x(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      {figure.lines.map((l, i) => {
        const shape = { x1: x(l.from[0]), y1: y(l.from[1]), x2: x(l.to[0]), y2: y(l.to[1]) };
        return (
          <g key={l.name}>
            <line {...shape} stroke={colour(i)} strokeWidth={2.5} strokeDasharray={DASHES[i]} />
            <line {...shape} stroke="transparent" strokeWidth={16}>
              <title>{withNumbers(l.name, `${l.from[1].toFixed(2)} → ${l.to[1].toFixed(2)}`)}</title>
            </line>
          </g>
        );
      })}
    </Chart>
  );
};

/** The average of each group in every column, as lines around everyone's average. */
const ProfileFigure: React.FC<{ figure: Profiles }> = ({ figure: { lines, columns, caption, y: scale } }) => {
  const { locale } = useI18n();
  const [w, h] = [useWidth(56 + 84 * columns.length), 320];
  const area = { left: 46, right: w - 10, top: 12, bottom: h - 58 };
  const values = [0, ...lines.flatMap((l) => l.values)];
  const ys = ticks(Math.min(...values), Math.max(...values));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const step = (area.right - area.left) / columns.length;
  // Arabic reads the columns from the right.
  const x = (i: number) => (locale === "ar" ? area.right - step * (i + 0.5) : area.left + step * (i + 0.5));
  return (
    <Chart w={w} h={h} label={caption} y={scale} keys={namedLines(lines)} className="profile-figure">
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border-subtle)"} />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {lines.map((l, i) => (
        <g key={l.name}>
          <polyline points={l.values.map((v, j) => `${x(j)},${y(v)}`).join(" ")} fill="none" stroke={SEPARATE[i]} strokeWidth={2.5} strokeDasharray={DASHES[i]} />
          {l.values.map((v, j) => (
            <circle key={j} cx={x(j)} cy={y(v)} r={5} fill={SEPARATE[i]}>
              <title>{withNumbers(`${l.name}, ${columns[j]}`, v.toFixed(2))}</title>
            </circle>
          ))}
        </g>
      ))}
      {columns.map((name, i) => (
        <Words key={i} text={name} x={x(i)} y={area.bottom + 8} from="top" room={step - 6} most={3} size={12} />
      ))}
    </Chart>
  );
};

/** One bar for each part, on one scale from 0 to 100%. */
const ShareBars: React.FC<{ figure: Extract<ReportFigure, { type: "shares" }> }> = ({ figure: { caption, bars } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [w, row, values] = [useWidth(400, 560), 34, 64];
  const names = Math.min(204, Math.max(...bars.map((b) => widthOf(b.name, 14, 500))) * 1.06 + 16);
  const long = w - names - values - 20;
  // Arabic reads the bars from the right.
  const side = (start: number, width = 0) => (ar ? w - start - width : start);
  return (
    <Chart w={w} h={bars.length * row} label={`${caption}: ${bars.map((b) => `${b.name} ${b.text}`).join(", ")}`} className="share-bars">
      {bars.map((b, i) => {
        const [top, length] = [i * row + 6, Math.max(2, (b.percent / 100) * long)];
        return (
          <g key={i}>
            <text className="chart-name" x={side(0)} y={top + 16} textAnchor="start" direction={ar ? "rtl" : "ltr"}>
              {numbersInPlace(b.name)}
            </text>
            <rect x={side(names, long)} y={top} width={long} height={22} fill="var(--surface-subtle)" />
            <rect x={side(names, length)} y={top} width={length} height={22} fill={b.other ? "var(--border-strong)" : "var(--mark)"} />
            <text className="chart-value" x={side(names + length + 8)} y={top + 16} textAnchor={ar ? "end" : "start"} direction="ltr">
              {b.text}
            </text>
          </g>
        );
      })}
    </Chart>
  );
};

/** Two expected averages with their intervals. The first value is on the left in both languages. */
const ChangeFigure: React.FC<{ figure: Change }> = ({ figure: { points, caption, x: factor, y: outcome } }) => {
  const [w, h] = [useWidth(360, 560), 260];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const ys = ticks(Math.min(...points.map((p) => p.low)), Math.max(...points.map((p) => p.high)));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const x = (i: number) => area.left + (area.right - area.left) * (i === 0 ? 0.27 : 0.73);
  return (
    <Chart w={w} h={h} label={caption} x={factor} y={outcome}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      <line x1={x(0)} x2={x(1)} y1={y(points[0].value)} y2={y(points[1].value)} stroke="var(--mark)" strokeWidth={2} strokeDasharray="6 5" />
      {points.map((p, i) => (
        <g key={i} stroke="var(--mark)" strokeWidth={2.5}>
          <path d={`M${x(i)} ${y(p.low)}V${y(p.high)}M${x(i) - 9} ${y(p.low)}h18M${x(i) - 9} ${y(p.high)}h18`} fill="none" />
          <circle cx={x(i)} cy={y(p.value)} r={6} fill="var(--mark)" />
          <text className="change-number" x={x(i) + (i === 0 ? -18 : 18)} y={y(p.value) + 5} textAnchor={i === 0 ? "end" : "start"} direction="ltr">
            {p.value.toFixed(2)}
          </text>
          <text x={x(i)} y={area.bottom + 22} stroke="none" textAnchor="middle">
            {numbersInPlace(p.name)}
          </text>
        </g>
      ))}
    </Chart>
  );
};

/** Guess against real value for groups of people, with the line where the two are equal. */
const GuessFigure: React.FC<{ figure: Guesses }> = ({ figure: { groups, caption, x: guessLabel, y: realLabel, perfect } }) => {
  const id = useId();
  const [w, h] = [useWidth(380, 560), 340];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const guesses = groups.map((g) => g.guess);
  const reals = groups.flatMap((g) => [g.real, g.low ?? g.real, g.high ?? g.real]);
  const xs = ticks(Math.min(...guesses), Math.max(...guesses));
  const ys = ticks(Math.min(...reals), Math.max(...reals));
  const [x0, x1] = [xs[0], xs[xs.length - 1]];
  const x = (v: number) => area.left + ((v - x0) / (x1 - x0)) * (area.right - area.left);
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  return (
    <Chart w={w} h={h} label={caption} x={guessLabel} y={realLabel} keys={[{ name: perfect, colour: "var(--text-secondary)", dash: "6 5" }]}>
      <clipPath id={id}>
        <rect x={area.left} y={area.top} width={area.right - area.left} height={area.bottom - area.top} />
      </clipPath>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {xs.map((v) => (
        <text key={v} x={x(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      <line x1={x(x0)} y1={y(x0)} x2={x(x1)} y2={y(x1)} stroke="var(--text-secondary)" strokeWidth={2} strokeDasharray="6 5" clipPath={`url(#${id})`} />
      {groups.map((g) => (
        <g key={g.text}>
          {g.low !== null && g.high !== null && <line x1={x(g.guess)} x2={x(g.guess)} y1={y(g.low)} y2={y(g.high)} stroke="var(--mark)" strokeWidth={2} opacity={0.45} />}
          <circle cx={x(g.guess)} cy={y(g.real)} r={6} fill="var(--mark)" />
          <circle cx={x(g.guess)} cy={y(g.real)} r={14} fill="transparent">
            <title>{numbersInPlace(g.text)}</title>
          </circle>
        </g>
      ))}
    </Chart>
  );
};

/** The expected result for each pair of answers. Both sides use one scale, so equal answers lie on the diagonal. */
const SurfaceFigure: React.FC<{ figure: Extract<ReportFigure, { type: "surface" }> }> = ({ figure: { marks, cells, x, y, caption } }) => {
  const [size, left, top] = [62, 56, 8];
  const values = cells.flat().flatMap((c) => (c ? [c.value] : []));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const share = (v: number) => (high > low ? (v - low) / (high - low) : 0.5);
  const side = size * marks.length;
  return (
    <Chart w={left + side + 8} h={top + side + 28} label={caption} x={x} y={y}>
      {cells.map((row, j) => {
        const above = top + size * (marks.length - 1 - j);
        return (
          <g key={j}>
            <text x={left - 8} y={above + size / 2 + 4} textAnchor="end" direction="ltr">
              {marks[j]}
            </text>
            {row.map((cell, i) => (
              <g key={i}>
                <rect x={left + size * i + 1} y={above + 1} width={size - 2} height={size - 2} fill={cell ? shade(share(cell.value)) : "none"} stroke="var(--border-subtle)" />
                {cell && (
                  <text className="surface-number" x={left + size * (i + 0.5)} y={above + size / 2 + 4} textAnchor="middle" direction="ltr" style={{ fill: shadeInk(share(cell.value)) }}>
                    {cell.text}
                  </text>
                )}
              </g>
            ))}
          </g>
        );
      })}
      {marks.map((m, i) => (
        <g key={m}>
          <text x={left + size * (i + 0.5)} y={top + side + 20} textAnchor="middle" direction="ltr">
            {m}
          </text>
          <rect x={left + size * i + 3} y={top + size * (marks.length - 1 - i) + 3} width={size - 6} height={size - 6} fill="none" stroke="var(--line-2)" strokeWidth={2.5} />
        </g>
      ))}
    </Chart>
  );
};

/** Importance against level. The corner of high importance and low level is shaded. */
const PriorityFigure: React.FC<{ figure: Priorities }> = ({ figure: { points, middle, caption, x: importance, y: level } }) => {
  const [w, h] = [560, 340];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const values = [0, ...points.map((p) => p.importance)];
  const xs = ticks(Math.min(...values), Math.max(...values));
  const ys = [0, 25, 50, 75, 100];
  const x = (v: number) => area.left + ((v - xs[0]) / (xs[xs.length - 1] - xs[0])) * (area.right - area.left);
  const y = (v: number) => area.bottom - (v / 100) * (area.bottom - area.top);
  const [mx, my] = [x(middle.importance), y(middle.performance)];
  const named = points.map((p) => ({ ...p, cut: short(p.name, 36) }));
  const places = namePlaces(
    named.map((p) => ({ x: x(p.importance), y: y(p.performance), wide: widthOf(p.cut, 13) * 1.04 + 6 })),
    area,
    { x: mx, y: my },
  );
  return (
    <Chart w={w} h={h} label={caption} x={importance} y={level}>
      <rect x={mx} y={my} width={area.right - mx} height={area.bottom - my} fill="var(--draw-soft)" />
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {xs.map((v) => (
        <text key={v} x={x(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      <path d={`M${mx} ${area.top}V${area.bottom}M${area.left} ${my}H${area.right}`} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 5" />
      {places.map((at, i) => at.line && <line key={i} x1={at.x} x2={at.x} y1={y(points[i].performance)} y2={at.y > y(points[i].performance) ? at.y - 12 : at.y + 4} stroke="var(--text-secondary)" />)}
      {named.map((p, i) => (
        <g key={p.name}>
          <circle cx={x(p.importance)} cy={y(p.performance)} r={6} fill={p.clear ? "var(--mark)" : "var(--surface-paper)"} stroke="var(--mark)" strokeWidth={2} />
          {/* The page may read from the right; the side of a name must not turn with it. */}
          <text className="priority-name" x={places[i].x} y={places[i].y} textAnchor={places[i].anchor} direction="ltr">
            {numbersInPlace(p.cut)}
            <title>{withNumbers(p.name, `${p.importance.toFixed(3)} / ${p.performance.toFixed(1)}`)}</title>
          </text>
        </g>
      ))}
    </Chart>
  );
};

type Means = Extract<ReportFigure, { type: "means" }>;
/** Averages of groups with their intervals. Lines that are not parallel show an interaction. */
const MeansFigure: React.FC<{ figure: Means }> = ({ figure: { caption, x: about, y: outcome, groups, lines } }) => {
  const [w, h] = [useWidth(Math.max(360, 72 + 64 * groups.length), 560), 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const all = lines.flatMap((l) => l.points);
  const ys = ticks(Math.min(...all.map((p) => p.low)), Math.max(...all.map((p) => p.high)));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const step = (area.right - area.left) / groups.length;
  // Lines stand a little apart, so that their intervals do not hide one another.
  const x = (group: number, line: number) => area.left + step * (group + 0.5) + (line - (lines.length - 1) / 2) * Math.min(14, step / 6);
  return (
    <Chart w={w} h={h} label={caption} x={about} y={outcome} keys={lines.length > 1 ? namedLines(lines) : []}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {groups.map((name, g) => (
        <Words key={g} text={name} x={area.left + step * (g + 0.5)} y={area.bottom + 18} room={step - 6} most={1} size={13} />
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      {lines.map((l, i) => (
        <g key={l.name} stroke={SEPARATE[i]} strokeWidth={2} fill="none">
          {/* One line would suggest that the groups follow an order. */}
          {lines.length > 1 && <polyline points={l.points.map((p, g) => `${x(g, i)},${y(p.value)}`).join(" ")} strokeWidth={2.5} strokeDasharray={DASHES[i]} />}
          {l.points.map((p, g) => (
            <g key={g}>
              <path d={`M${x(g, i)} ${y(p.low)}V${y(p.high)}M${x(g, i) - 5} ${y(p.low)}h10M${x(g, i) - 5} ${y(p.high)}h10`} strokeWidth={1.5} />
              <circle cx={x(g, i)} cy={y(p.value)} r={5} fill={SEPARATE[i]}>
                <title>{withNumbers([l.name, groups[g]].filter(Boolean).join(", "), `${p.value.toFixed(2)} [${p.low.toFixed(2)}, ${p.high.toFixed(2)}]`)}</title>
              </circle>
              {lines.length === 1 && groups.length <= 6 && (
                <text className="chart-value" x={x(g, i) + 11} y={y(p.value) + 5} textAnchor="start" direction="ltr">
                  {p.value.toFixed(2)}
                </text>
              )}
            </g>
          ))}
        </g>
      ))}
    </Chart>
  );
};

type Scree = Extract<ReportFigure, { type: "scree" }>;
/** The strength of each possible axis beside the strength that chance gives. */
const ScreeFigure: React.FC<{ figure: Scree }> = ({ figure: { caption, x: about, y: strength, keys, points } }) => {
  const [w, h] = [useWidth(400, 560), 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const ys = ticks(0, Math.max(...points.flatMap((p) => [p.found, p.random])));
  const y = (v: number) => area.bottom + (v / ys[ys.length - 1]) * (area.top - area.bottom);
  const x = (i: number) => area.left + 14 + ((area.right - area.left - 28) * i) / Math.max(1, points.length - 1);
  const every = Math.ceil(points.length / 15);
  const colours = ["var(--mark)", "var(--line-other)"];
  const path = (key: "found" | "random") => points.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");
  return (
    <Chart w={w} h={h} label={caption} x={about} y={strength} keys={keys.map((name, i) => ({ name, colour: colours[i], dash: DASHES[i] }))}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
      <polyline points={path("random")} fill="none" stroke={colours[1]} strokeWidth={2} strokeDasharray={DASHES[1]} />
      <polyline points={path("found")} fill="none" stroke={colours[0]} strokeWidth={2.5} />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.found)} r={5} fill={colours[0]}>
            <title>{`${i + 1}: ${p.found.toFixed(3)} / ${p.random.toFixed(3)}`}</title>
          </circle>
          {i % every === 0 && (
            <text x={x(i)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
              {i + 1}
            </text>
          )}
        </g>
      ))}
    </Chart>
  );
};

/** Steps down from 100%: the percentage stays until the next time that it happens to someone. */
const WaitingFigure: React.FC<{ figure: Extract<ReportFigure, { type: "waiting" }> }> = ({ figure: { caption, x: time, y: share, lines } }) => {
  const [w, h] = [useWidth(400, 640), 320];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const xs = ticks(0, Math.max(...lines.flatMap((l) => l.points.map(([t]) => t))));
  const x = (v: number) => area.left + (v / xs[xs.length - 1]) * (area.right - area.left);
  const y = (v: number) => area.bottom + (v / 100) * (area.top - area.bottom);
  return (
    <Chart w={w} h={h} label={caption} x={time} y={share} keys={lines.length > 1 ? namedLines(lines) : []}>
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border-subtle)"} />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {xs.map((v) => (
        <text key={v} x={x(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
      {lines.map((l, i) => (
        <path key={l.name} d={`M${x(0)} ${y(100)}${l.points.map(([t, p]) => `H${x(t)}V${y(p)}`).join("")}`} fill="none" stroke={SEPARATE[i]} strokeWidth={2.5} strokeDasharray={DASHES[i]}>
          <title>{numbersInPlace(l.name)}</title>
        </path>
      ))}
    </Chart>
  );
};

/** Every way of one analysis on one scale. The first is the main one; the order says nothing about the results. */
const WaysFigure: React.FC<{ figure: Extract<ReportFigure, { type: "ways" }> }> = ({ figure: { ways, caption, x: number, main, lost } }) => {
  const { locale } = useI18n();
  const arabic = locale === "ar";
  const [w, names, row, top] = [760, 360, 26, 8];
  // Names stand where reading starts, numbers always grow to the right.
  const area = arabic ? { left: 16, right: w - names - 12 } : { left: names + 12, right: w - 16 };
  const seen = ways.flatMap((v) => [v.estimate, v.low, v.high].filter((n): n is number => n !== null));
  const xs = ticks(Math.min(0, ...seen), Math.max(0, ...seen));
  const x = (v: number) => area.left + ((v - xs[0]) / (xs[xs.length - 1] - xs[0])) * (area.right - area.left);
  let next = top;
  const rows = ways.map((v) => {
    const heading = v.group === null ? null : next + row / 2 + 6;
    if (heading !== null) next += row + 4;
    next += row;
    return { ...v, heading, middle: next - row / 2 };
  });
  const bottom = next + 4;
  const line = { x: arabic ? w - 8 : 8, textAnchor: "start" as const, direction: arabic ? ("rtl" as const) : ("ltr" as const) };
  return (
    <>
      <svg className="ways-figure" viewBox={`0 0 ${w} ${bottom + 48}`} role="img" aria-label={caption}>
        <rect x={0} y={rows[0].middle - row / 2} width={w} height={row} rx={4} fill="var(--draw-soft)" />
        {xs.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={top} y2={bottom} stroke={v === 0 ? "var(--text-secondary)" : "var(--border-subtle)"} strokeWidth={v === 0 ? 1.5 : 1} />
            <text x={x(v)} y={bottom + 20} textAnchor="middle" direction="ltr">
              {v}
            </text>
          </g>
        ))}
        {ways[0].estimate !== null && <line x1={x(ways[0].estimate)} x2={x(ways[0].estimate)} y1={top} y2={bottom} stroke="var(--mark)" strokeWidth={1.5} strokeDasharray="5 5" />}
        {rows.map((v, i) => (
          <g key={i}>
            {v.heading !== null && (
              <text {...line} y={v.heading} className="ways-group">
                {numbersInPlace(short(v.group ?? "", 52))}
                <title>{numbersInPlace(v.group ?? "")}</title>
              </text>
            )}
            <text {...line} y={v.middle + 4} className={i === 0 ? "ways-main" : undefined}>
              {numbersInPlace(i === 0 ? `${main}: ${v.name}` : v.name)}
            </text>
            {v.estimate === null ? (
              <text x={(area.left + area.right) / 2} y={v.middle + 4} textAnchor="middle" direction={line.direction}>
                {lost}
              </text>
            ) : (
              <>
                {v.low !== null && v.high !== null && <line x1={x(v.low)} x2={x(v.high)} y1={v.middle} y2={v.middle} stroke="var(--mark)" strokeWidth={2.5} />}
                <circle cx={x(v.estimate)} cy={v.middle} r={5.5} fill={v.clear ? "var(--mark)" : "var(--surface-paper)"} stroke="var(--mark)" strokeWidth={2} />
              </>
            )}
          </g>
        ))}
        <text x={(area.left + area.right) / 2} y={bottom + 42} textAnchor="middle" direction={line.direction}>
          {number}
        </text>
      </svg>
    </>
  );
};

/** The drawing of one figure, by its type. */
const Drawing: React.FC<{ figure: ReportFigure }> = ({ figure }) => {
  switch (figure.type) {
    case "paths":
      return <PathDiagram model={figure.model} paths={figure.paths} changes={figure.changes} label={figure.caption} />;
    case "measurement":
      return <MeasurementDiagram constructs={figure.constructs} joined={figure.joined} onPage={figure.onPage} label={figure.caption} />;
    case "structure":
      if (figure.items) return <WholeModelDiagram constructs={figure.constructs} paths={figure.paths} items={figure.items} moderations={figure.moderations} rests={figure.rests} label={figure.caption} />;
      return <StructureDiagram constructs={figure.constructs} paths={figure.paths} moderations={figure.moderations} rests={figure.rests} wide={figure.wide} narrow={figure.narrow} places={figure.places} label={figure.caption} />;
    case "map":
      return <DiagramCanvas nodes={figure.nodes} arrows={figure.arrows} label={figure.caption} />;
    case "shares":
      return <ShareBars figure={figure} />;
    case "lines":
      return <LineFigure figure={figure} />;
    case "profiles":
      return <ProfileFigure figure={figure} />;
    case "change":
      return <ChangeFigure figure={figure} />;
    case "surface":
      return <SurfaceFigure figure={figure} />;
    case "priorities":
      return <PriorityFigure figure={figure} />;
    case "ways":
      return <WaysFigure figure={figure} />;
    case "means":
      return <MeansFigure figure={figure} />;
    case "waiting":
      return <WaitingFigure figure={figure} />;
    case "scree":
      return <ScreeFigure figure={figure} />;
    case "forest":
      return <ForestFigure figure={figure} />;
    case "places":
      return <PlacesFigure figure={figure} />;
    case "trend":
      return <TrendFigure figure={figure} />;
    case "corner":
      return <CornerFigure figure={figure} />;
    case "cloud":
      return <CornerFigure figure={{ ...figure, type: "corner", keys: ["", ""], turned: false, steps: [], line: null }} />;
    case "histogram":
      return <HistogramFigure figure={figure} />;
    case "levels":
      return <LevelsFigure figure={figure} />;
    case "spread":
      return <SpreadFigure figure={figure} />;
    case "guesses":
      return <GuessFigure figure={figure} />;
    case "matrix":
      return <MatrixFigure figure={figure} />;
    case "stacked":
      return <StackedFigure figure={figure} />;
    case "boxes":
      return <BoxesFigure figure={figure} />;
    case "dots":
      return <DotsFigure figure={figure} />;
  }
};

/** The title of a drawing, and what can be done with it. `atFull` reads the drawing as it is on paper. */
const Titled: React.FC<{ title: string; figure: ReportFigure; atFull: <T>(read: (svg: SVGSVGElement) => T) => T }> = ({ title, figure, atFull }) => {
  const plain = title.replace(/[\u200e\u200f\u2066-\u2069]/g, "");
  const along = useContext(CopyWith);
  const { dir } = useI18n();
  return (
    <div className="da-figure-top">
      <h3 className="da-figure-title">
        <InOrder>{title}</InOrder>
      </h3>
      <div className="fig-tools">
        {along && !figure.people && <CopyPart what="drawing" of={plain} copy={() => putPicture(atFull((svg) => svgFile(svg, plain)).then((svg) => pngFile(svg, 16, 300, along.warnings, dir)))} />}
        <LargeDrawing name={title}>{() => <Drawing figure={figure} />}</LargeDrawing>
        {!figure.people && <SaveDrawing brief name={plain} letters={() => atFull((svg) => smallestLetters(svg))} take={() => atFull((svg) => svgFile(svg, plain))} />}
      </div>
    </div>
  );
};

/** One drawing on the screen. It is laid out for the place that it has, and saved as it is on paper. */
const OnScreen: React.FC<{ title: string; figure: ReportFigure }> = ({ title, figure }) => {
  const place = useRef<HTMLDivElement | null>(null);
  const [measure, room] = useRoom<HTMLDivElement>();
  const hold = useCallback(
    (el: HTMLDivElement | null) => {
      place.current = el;
      measure(el);
    },
    [measure],
  );
  const [full, setFull] = useState(false);
  const dots = useContext(DotsOnScreen);
  const atFull = <T,>(read: (svg: SVGSVGElement) => T): T => {
    // Both changes come before the window is painted again, and the drawing is copied between them.
    flushSync(() => setFull(true));
    try {
      const svg = place.current?.querySelector("svg");
      if (!svg) throw new Error("nothing to save");
      return read(svg);
    } finally {
      flushSync(() => setFull(false));
    }
  };
  const scale = Number(document.documentElement.style.getPropertyValue("--text-scale")) || 1;
  return (
    <>
      <Titled title={title} figure={figure} atFull={atFull} />
      <div ref={hold}>
        <DrawingRoom.Provider value={full || !room?.w ? null : unitsIn(room.w, scale)}>
          <DotsOnScreen.Provider value={full ? null : dots}>
            <Drawing figure={figure} />
          </DotsOnScreen.Provider>
        </DrawingRoom.Provider>
      </div>
    </>
  );
};

/** `tools`: with the buttons to see a drawing larger and to save it. A file has none. */
export const ReportFigures: React.FC<{ figures?: ReportFigure[]; name?: string; tools?: boolean }> = ({ figures = [], name, tools = true }) => {
  const { locale } = useI18n();
  const terms = useTerms(locale);
  // A page that is shown as it will be saved has no buttons either.
  const onScreen = useContext(DrawingRoom) !== "paper" && tools;
  const dots = useContext(DotsOnScreen);
  return (
    <>
      {figures.map((f, i) => {
        const { title, reading: known } = withTerms(figureWords(f, locale), terms);
        const reading = dotsOf(f, dots) ? [locale === "ar" ? "كل نقطة صغيرة شخص واحد." : "Each small dot is one person.", ...known] : known;
        const figure = withTerms(f, terms);
        const heading = listInOrder(name ? `${name}: ${title}` : title, locale);
        return (
          <figure key={i} className="da-figure">
            {onScreen ? (
              <OnScreen title={heading} figure={figure} />
            ) : (
              <>
                <h3 className="da-figure-title">
                  <InOrder>{heading}</InOrder>
                </h3>
                <Drawing figure={figure} />
              </>
            )}
            {reading.length > 0 && (
              <figcaption>
                {!name && <strong>{howToRead(locale)} </strong>}
                <InOrder>{reading.join(" ")}</InOrder>
              </figcaption>
            )}
          </figure>
        );
      })}
    </>
  );
};
