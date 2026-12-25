import React, { useId } from "react";
import { useI18n } from "../i18n";
import { DiagramCanvas } from "./DiagramCanvas";
import "../styles/diagram.css";
import type { PathModel, ReportFigure } from "../types/dataAnalysis";
import { MeasurementDiagram } from "./MeasurementDiagram";
import { StructureDiagram } from "./StructureDiagram";

type Paths = Extract<ReportFigure, { type: "paths" }>;
type Lines = Extract<ReportFigure, { type: "lines" }>;
type Change = Extract<ReportFigure, { type: "change" }>;
type Guesses = Extract<ReportFigure, { type: "guesses" }>;
type Profiles = Extract<ReportFigure, { type: "profiles" }>;
type Priorities = Extract<ReportFigure, { type: "priorities" }>;
type Forest = Extract<ReportFigure, { type: "forest" }>;
type Point = readonly [x: number, y: number];

const WIDTH = 720;
const BOX = { w: 164, h: 58 };

/** Centres of the boxes: the factor, the mediators in their order, the result. Read from the left. */
function placeBoxes({ mediators, serial }: PathModel): { at: Point[]; height: number } {
  const k = mediators.length;
  const [left, right] = [BOX.w / 2 + 2, WIDTH - BOX.w / 2 - 2];
  if (!serial) {
    // One above another, over the direct arrow.
    const at = mediators.map((_, i): Point => [WIDTH / 2, BOX.h / 2 + 2 + i * (BOX.h + 26)]);
    const base = k * (BOX.h + 26) + BOX.h;
    return { at: [[left, base], ...at, [right, base]], height: base + BOX.h / 2 + 4 };
  }
  // On an arc: a straight line between two of its points never runs through a third one.
  const top = BOX.h / 2 + 2;
  const middle: Point[] = k === 3 ? [[WIDTH / 2, top]] : [[WIDTH / 2 - 108, top], [WIDTH / 2 + 108, top]];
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
export const PathDiagram: React.FC<{ model: PathModel; paths?: Paths["paths"]; label: string }> = ({ model, paths, label }) => {
  const { locale } = useI18n();
  const id = useId();
  const { at, height } = placeBoxes(model);
  // Arabic reads the model from the right.
  const boxes = at.map(([x, y]): Point => [locale === "ar" ? WIDTH - x : x, y]);
  const last = boxes.length - 1;
  const names = [model.focal, ...model.mediators, model.outcome];
  const all =
    paths ??
    boxes.flatMap((_, to) =>
      Array.from({ length: to === last || model.serial ? to : Math.min(to, 1) }, (_, from) => ({ from, to, text: "", clear: true })),
    );
  const numbers = placeNumbers(boxes, all);
  return (
    <svg className="path-diagram" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={label}>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
        </marker>
      </defs>
      {all.map(({ from, to, clear }) => {
        const [a, b] = [edge(boxes[from], boxes[to], 2), edge(boxes[to], boxes[from], 3)];
        return (
          <line key={`${from}-${to}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--accent)" strokeWidth={2} strokeDasharray={clear ? undefined : "6 5"} markerEnd={`url(#${id})`} />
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
      {boxes.map(([x, y], i) => (
        <foreignObject key={i} x={x - BOX.w / 2} y={y - BOX.h / 2} width={BOX.w} height={BOX.h}>
          <div className="path-box" title={names[i]}>
            <bdi>{names[i]}</bdi>
          </div>
        </foreignObject>
      ))}
    </svg>
  );
};

/** Round numbers for ratios, each side of 1. */
function ratioTicks(low: number, high: number): number[] {
  const all = [-3, -2, -1, 0, 1, 2, 3].flatMap((e) => [1, 2, 5].map((k) => Number((k * 10 ** e).toPrecision(3))));
  const from = all.filter((v) => v <= low).pop() ?? low;
  const to = all.find((v) => v >= high) ?? high;
  const between = all.filter((v) => v > from && v < to);
  // Seven numbers fit under the drawing.
  return [from, ...(between.length > 5 ? between.filter((v) => /^1|^0\.0*1/.test(String(v))) : between), to];
}

/** One line for each result: its size and interval, with a mark where there is no effect. */
const ForestFigure: React.FC<{ figure: Forest }> = ({ figure: { caption, x: about, none, ratio, rows } }) => {
  const { locale } = useI18n();
  const ROW = 44;
  const [w, h] = [560, rows.length * ROW + 40];
  const area = { left: 20, right: w - 20, bottom: h - 32 };
  const ends = rows.flatMap((r) => [r.value, r.low ?? r.value, r.high ?? r.value, r.total?.low ?? r.value, r.total?.high ?? r.value]);
  const xs = (ratio ? ratioTicks : ticks)(Math.min(none ?? Infinity, ...ends), Math.max(none ?? -Infinity, ...ends));
  const place = (v: number) => (ratio ? Math.log(v) : v);
  const x = (v: number) => area.left + ((place(v) - place(xs[0])) / (place(xs[xs.length - 1]) - place(xs[0]))) * (area.right - area.left);
  const heaviest = Math.max(...rows.map((r) => r.weight ?? 0));
  const ar = locale === "ar";
  return (
    <>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
        {xs.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={0} y2={area.bottom} stroke="var(--border-subtle)" />
            <text x={x(v)} y={area.bottom + 22} textAnchor="middle" direction="ltr">
              {v}
            </text>
          </g>
        ))}
        {none !== null && <line x1={x(none)} x2={x(none)} y1={0} y2={area.bottom} stroke="var(--text-secondary)" strokeWidth={2} strokeDasharray="6 5" />}
        {rows.map((r, i) => {
          const y = i * ROW + 32;
          const [low, high] = [r.low ?? r.value, r.high ?? r.value];
          const size = r.weight === undefined ? 6 : 3 + 6 * Math.sqrt(r.weight / (heaviest || 1));
          return (
            <g key={i}>
              <text className="priority-name" x={ar ? area.right : area.left} y={y - 14} textAnchor="start" direction={ar ? "rtl" : "ltr"}>
                {r.name.length > 70 ? `${r.name.slice(0, 69)}…` : r.name}
              </text>
              {r.total ? (
                <>
                  {r.total.low !== null && r.total.high !== null && <line x1={x(r.total.low)} x2={x(r.total.high)} y1={y} y2={y} stroke="var(--accent)" strokeWidth={1.5} />}
                  <path d={`M${x(low)} ${y}L${x(r.value)} ${y - 9}L${x(high)} ${y}L${x(r.value)} ${y + 9}Z`} fill={r.clear ? "var(--accent)" : "var(--surface-raised, #fff)"} stroke="var(--accent)" strokeWidth={2} />
                </>
              ) : (
                <>
                  {r.low !== null && r.high !== null && <line x1={x(low)} x2={x(high)} y1={y} y2={y} stroke="var(--accent)" strokeWidth={3} opacity={0.55} />}
                  <circle cx={x(r.value)} cy={y} r={size} fill={r.clear ? "var(--accent)" : "var(--surface-raised, #fff)"} stroke="var(--accent)" strokeWidth={2} />
                </>
              )}
              <circle cx={x(r.value)} cy={y} r={14} fill="transparent">
                <title>{r.text}</title>
              </circle>
            </g>
          );
        })}
      </svg>
      {about !== caption && (
        <p className="sheet-meta figure-x">
          <bdi>{about}</bdi>
        </p>
      )}
    </>
  );
};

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
    <>
      <div className="figure-keys">
        {keys.map((k, i) => (
          <span key={i}>
            <svg width="18" height="16" aria-hidden="true">
              {mark(i === 1, true, 9, 8)}
            </svg>
            <bdi>{k}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">
        <bdi>{up}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${W} ${h}`} role="img" aria-label={caption}>
        <path d={`M${x(0)} 0V${h}M0 ${y(0)}H${W}`} stroke="var(--border-strong)" strokeDasharray="6 5" />
        {placed.map((p, i) => (
          <g key={i}>
            {mark(p.second, p.clear, x(p.x), y(p.y))}
            <text className="priority-name" x={p.at.x} y={p.at.y} textAnchor={p.at.end ? "end" : "start"} direction="ltr">
              {p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name}
              <title>{`${p.name}: ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`}</title>
            </text>
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{across}</bdi>
      </p>
    </>
  );
};

type Trend = Extract<ReportFigure, { type: "trend" }>;
/** Real values over time, the trend on each side of a change, and where the old trend would have led. */
const TrendFigure: React.FC<{ figure: Trend }> = ({ figure: { caption, x: time, y: outcome, keys, change, points } }) => {
  const [w, h] = [560, 300];
  const area = { left: 64, right: w - 28, top: 12, bottom: h - 34 };
  const values = points.flatMap((p) => [p.value, p.fitted, ...(p.expected === null ? [] : [p.expected])]);
  const ys = ticks(Math.min(...values), Math.max(...values));
  const x = (i: number) => area.left + (i / Math.max(1, points.length - 1)) * (area.right - area.left);
  const y = (v: number) => area.bottom - ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.bottom - area.top);
  const path = (list: { i: number; v: number | null }[]) => list.flatMap(({ i, v }) => (v === null ? [] : [`${x(i)} ${y(v)}`])).join("L");
  const all = points.map((p, i) => ({ ...p, i }));
  const every = Math.ceil(points.length / 8);
  const [real, line, old] = keys;
  return (
    <>
      <div className="figure-keys">
        <span>
          <svg width="14" height="12" aria-hidden="true">
            <circle cx={7} cy={6} r={4} fill="var(--text-secondary)" />
          </svg>
          <bdi>{real}</bdi>
        </span>
        {[line, old].map((k, i) => (
          <span key={k}>
            <svg width="34" height="12" aria-hidden="true">
              <path d="M0 6h34" stroke={i ? SEPARATE[1] : SEPARATE[0]} strokeWidth={3} strokeDasharray={i ? "9 5" : undefined} />
            </svg>
            <bdi>{k}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">
        <bdi>{outcome}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{time}</bdi>
      </p>
    </>
  );
};

type Corner = Extract<ReportFigure, { type: "corner" }>;
/** People as circles, with the border of the corner where nobody stands. */
const CornerFigure: React.FC<{ figure: Corner }> = ({ figure: { caption, x: factor, y: outcome, keys, xRange, yRange, turned, cells, steps, line } }) => {
  const [w, h] = [560, 360];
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
  const shape = [...corner, ...border, [end, yRange[1]] as [number, number]].map(([a, b]) => `${across(a)} ${up(b)}`).join("L");
  const most = Math.max(...cells.map((c) => c.n), 1);
  /** The part of the straight line that lies inside the drawing. */
  const ends = line && line.slope !== 0 ? [...xRange, ...yRange.map((v) => (v - line.intercept) / line.slope)].filter((v) => v >= xRange[0] - 1e-9 && v <= xRange[1] + 1e-9 && line.intercept + line.slope * v >= yRange[0] - 1e-9 && line.intercept + line.slope * v <= yRange[1] + 1e-9) : [];
  const [from, to] = [Math.min(...ends), Math.max(...ends)];
  return (
    <>
      <div className="figure-keys">
        {keys.slice(0, line ? 2 : 1).map((k, i) => (
          <span key={k}>
            <svg width="34" height="12" aria-hidden="true">
              <path d="M0 6h34" stroke={SEPARATE[i]} strokeWidth={3} strokeDasharray={i ? "9 5" : undefined} />
            </svg>
            <bdi>{k}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">
        <bdi>{outcome}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
        <path d={`M${shape}Z`} fill={SEPARATE[1]} fillOpacity={0.14} />
        {cells.map((c) => (
          <circle key={`${c.x} ${c.y}`} cx={across(c.x)} cy={up(c.y)} r={3 + 5 * Math.sqrt(c.n / most)} fill="var(--text-secondary)" fillOpacity={0.55}>
            <title>{`${c.x}, ${c.y}: ${c.n}`}</title>
          </circle>
        ))}
        <path d={`M${border.map(([a, b]) => `${across(a)} ${up(b)}`).join("L")}`} fill="none" stroke={SEPARATE[0]} strokeWidth={2.5} />
        {line && ends.length > 1 && <line x1={across(from)} x2={across(to)} y1={up(line.intercept + line.slope * from)} y2={up(line.intercept + line.slope * to)} stroke={SEPARATE[1]} strokeWidth={2.5} strokeDasharray="9 5" />}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{factor}</bdi>
      </p>
    </>
  );
};

/** Light to dark for low to high; for separate groups, colours that stay apart for colour-blind readers. */
const ORDERED = ["var(--step-1, #5fa9ae)", "var(--step-2, #00747d)", "var(--step-3, #003a40)"];
const SEPARATE = ["var(--line-1, #257de0)", "var(--line-2, #f47230)", "var(--line-3, #00b894)", "var(--line-4, #f2a600)"];
const DASHES = [undefined, "9 5", "2 5", "12 4 2 4"];

function ticks(low: number, high: number): number[] {
  const rough = (high - low || Math.abs(high) || 1) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * unit).find((s) => s >= rough) ?? 10 * unit;
  const first = Math.floor(low / step + 1e-9);
  const count = Math.max(1, Math.ceil(high / step - 1e-9) - first);
  return Array.from({ length: count + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

const LineFigure: React.FC<{ figure: Lines }> = ({ figure }) => {
  const [w, h] = [560, 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const points = figure.lines.flatMap((l) => [l.from, l.to]);
  const [xs, ys] = [0, 1].map((i) => ticks(Math.min(...points.map((p) => p[i])), Math.max(...points.map((p) => p[i]))));
  const scale = (v: number, t: number[], from: number, to: number) => from + ((v - t[0]) / (t[t.length - 1] - t[0])) * (to - from);
  const x = (v: number) => scale(v, xs, area.left, area.right);
  const y = (v: number) => scale(v, ys, area.bottom, area.top);
  const colour = (i: number) => (figure.ordered ? ORDERED[figure.lines.length === 2 ? i + 1 : i] : SEPARATE[i]);
  return (
    <>
      <div className="figure-keys">
        {figure.lines.map((l, i) => (
          <span key={l.name}>
            <svg width="34" height="12" aria-hidden="true">
              <path d="M0 6h34" stroke={colour(i)} strokeWidth={3} strokeDasharray={DASHES[i]} />
            </svg>
            <bdi>{l.name}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">
        <bdi>{figure.y}</bdi>
      </p>
      {/* Numbers grow to the right in both languages, as in every statistics program. */}
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={figure.caption}>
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
                <title>{`${l.name}: ${l.from[1].toFixed(2)} → ${l.to[1].toFixed(2)}`}</title>
              </line>
            </g>
          );
        })}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{figure.x}</bdi>
      </p>
    </>
  );
};

/** The average of each group in every column, as lines around everyone's average. */
const ProfileFigure: React.FC<{ figure: Profiles }> = ({ figure: { lines, columns, caption, y: scale } }) => {
  const { locale } = useI18n();
  const [w, h] = [720, 320];
  const area = { left: 46, right: w - 10, top: 12, bottom: h - 58 };
  const values = [0, ...lines.flatMap((l) => l.values)];
  const ys = ticks(Math.min(...values), Math.max(...values));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const step = (area.right - area.left) / columns.length;
  // Arabic reads the columns from the right.
  const x = (i: number) => (locale === "ar" ? area.right - step * (i + 0.5) : area.left + step * (i + 0.5));
  return (
    <>
      <div className="figure-keys">
        {lines.map((l, i) => (
          <span key={l.name}>
            <svg width="34" height="12" aria-hidden="true">
              <path d="M0 6h34" stroke={SEPARATE[i]} strokeWidth={3} strokeDasharray={DASHES[i]} />
            </svg>
            <bdi>{l.name}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">{scale}</p>
      <svg className="line-figure profile-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
                <title>{`${l.name}, ${columns[j]}: ${v.toFixed(2)}`}</title>
              </circle>
            ))}
          </g>
        ))}
        {columns.map((name, i) => (
          <foreignObject key={i} x={x(i) - step / 2 + 3} y={area.bottom + 8} width={step - 6} height={48}>
            <div className="profile-name" title={name}>
              <bdi>{name}</bdi>
            </div>
          </foreignObject>
        ))}
      </svg>
    </>
  );
};

/** One bar for each explanation, on one scale from 0 to 100%. */
const ShareBars: React.FC<{ figure: Extract<ReportFigure, { type: "shares" }> }> = ({ figure }) => (
  <div className="share-bars" role="img" aria-label={`${figure.caption}: ${figure.bars.map((b) => `${b.name} ${b.text}`).join(", ")}`}>
    {figure.bars.map((b, i) => (
      <React.Fragment key={i}>
        <bdi>{b.name}</bdi>
        <div className="share-track" title={`${b.name}: ${b.text}`}>
          <div className={`share-fill${b.other ? " share-other" : ""}`} style={{ width: `${b.percent}%` }} />
        </div>
        <bdi className="share-value" dir="ltr">
          {b.text}
        </bdi>
      </React.Fragment>
    ))}
  </div>
);

/** Two expected averages with their intervals. The first value is on the left in both languages. */
const ChangeFigure: React.FC<{ figure: Change }> = ({ figure: { points, caption, x: factor, y: outcome } }) => {
  const [w, h] = [560, 260];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const ys = ticks(Math.min(...points.map((p) => p.low)), Math.max(...points.map((p) => p.high)));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const x = (i: number) => area.left + (area.right - area.left) * (i === 0 ? 0.27 : 0.73);
  return (
    <>
      <p className="sheet-meta">
        <bdi>{outcome}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
        {ys.map((v) => (
          <g key={v}>
            <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
            <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
              {v}
            </text>
          </g>
        ))}
        <line x1={area.left} x2={area.right} y1={area.bottom} y2={area.bottom} stroke="var(--border-strong)" />
        <line x1={x(0)} x2={x(1)} y1={y(points[0].value)} y2={y(points[1].value)} stroke="var(--accent)" strokeWidth={2} strokeDasharray="6 5" />
        {points.map((p, i) => (
          <g key={i} stroke="var(--accent)" strokeWidth={2.5}>
            <path d={`M${x(i)} ${y(p.low)}V${y(p.high)}M${x(i) - 9} ${y(p.low)}h18M${x(i) - 9} ${y(p.high)}h18`} fill="none" />
            <circle cx={x(i)} cy={y(p.value)} r={6} fill="var(--accent)" />
            <text className="change-number" x={x(i) + (i === 0 ? -18 : 18)} y={y(p.value) + 5} textAnchor={i === 0 ? "end" : "start"} direction="ltr">
              {p.value.toFixed(2)}
            </text>
            <text x={x(i)} y={area.bottom + 22} stroke="none" textAnchor="middle">
              {p.name}
            </text>
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{factor}</bdi>
      </p>
    </>
  );
};

/** Guess against real value for groups of people, with the line where the two are equal. */
const GuessFigure: React.FC<{ figure: Guesses }> = ({ figure: { groups, caption, x: guessLabel, y: realLabel, perfect } }) => {
  const id = useId();
  const [w, h] = [560, 340];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const guesses = groups.map((g) => g.guess);
  const reals = groups.flatMap((g) => [g.real, g.low ?? g.real, g.high ?? g.real]);
  const xs = ticks(Math.min(...guesses), Math.max(...guesses));
  const ys = ticks(Math.min(...reals), Math.max(...reals));
  const [x0, x1] = [xs[0], xs[xs.length - 1]];
  const x = (v: number) => area.left + ((v - x0) / (x1 - x0)) * (area.right - area.left);
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  return (
    <>
      <div className="figure-keys">
        <span>
          <svg width="34" height="12" aria-hidden="true">
            <path d="M0 6h34" stroke="var(--text-secondary)" strokeWidth={2} strokeDasharray="6 5" />
          </svg>
          {perfect}
        </span>
      </div>
      <p className="sheet-meta">
        <bdi>{realLabel}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
            {g.low !== null && g.high !== null && <line x1={x(g.guess)} x2={x(g.guess)} y1={y(g.low)} y2={y(g.high)} stroke="var(--accent)" strokeWidth={2} opacity={0.45} />}
            <circle cx={x(g.guess)} cy={y(g.real)} r={6} fill="var(--accent)" />
            <circle cx={x(g.guess)} cy={y(g.real)} r={14} fill="transparent">
              <title>{g.text}</title>
            </circle>
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{guessLabel}</bdi>
      </p>
    </>
  );
};

/** Light to dark for low to high, as in the ordered lines. */
const shade = (share: number) => `color-mix(in srgb, var(--step-3, #003f46) ${Math.round(8 + 88 * share)}%, #e4f1f2)`;

/** The expected result for each pair of answers. Both sides use one scale, so equal answers lie on the diagonal. */
const SurfaceFigure: React.FC<{ figure: Extract<ReportFigure, { type: "surface" }> }> = ({ figure: { marks, cells, x, y, caption } }) => {
  const [size, left, top] = [62, 56, 8];
  const values = cells.flat().flatMap((c) => (c ? [c.value] : []));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const share = (v: number) => (high > low ? (v - low) / (high - low) : 0.5);
  const side = size * marks.length;
  return (
    <>
      <p className="sheet-meta">
        <bdi>{y}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${left + side + 8} ${top + side + 28}`} role="img" aria-label={caption}>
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
                    <text className="surface-number" x={left + size * (i + 0.5)} y={above + size / 2 + 4} textAnchor="middle" direction="ltr" style={{ fill: share(cell.value) > 0.4 ? "#ffffff" : "#0b2a2e" }}>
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
            <rect x={left + size * i + 3} y={top + size * (marks.length - 1 - i) + 3} width={size - 6} height={size - 6} fill="none" stroke="var(--line-2, #f47230)" strokeWidth={2.5} />
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{x}</bdi>
      </p>
    </>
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
  // Names are 16 apart at least where they would touch. A long one is cut, and pointing at it shows all.
  const names: { x: number; y: number; end: boolean }[] = [];
  const placed = [...points]
    .sort((a, b) => b.performance - a.performance)
    .map((p) => {
      const end = x(p.importance) > (area.left + area.right) / 2;
      const at = { x: x(p.importance) + (end ? -12 : 12), y: y(p.performance) + 4, end };
      for (const other of names) if (other.end === end && Math.abs(other.x - at.x) < 170 && at.y - other.y < 16) at.y = other.y + 16;
      names.push(at);
      return { ...p, at };
    });
  return (
    <>
      <p className="sheet-meta">
        <bdi>{level}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
        <rect x={mx} y={my} width={area.right - mx} height={area.bottom - my} fill="var(--accent-soft)" />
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
        {placed.map((p) => (
          <g key={p.name}>
            <circle cx={x(p.importance)} cy={y(p.performance)} r={6} fill={p.clear ? "var(--accent)" : "var(--surface-paper)"} stroke="var(--accent)" strokeWidth={2} />
            {/* The page may read from the right; the side of a name must not turn with it. */}
            <text className="priority-name" x={p.at.x} y={p.at.y} textAnchor={p.at.end ? "end" : "start"} direction="ltr">
              {p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name}
              <title>{`${p.name}: ${p.importance.toFixed(3)} / ${p.performance.toFixed(1)}`}</title>
            </text>
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{importance}</bdi>
      </p>
    </>
  );
};

type Means = Extract<ReportFigure, { type: "means" }>;
/** Averages of groups with their intervals. Lines that are not parallel show an interaction. */
const MeansFigure: React.FC<{ figure: Means }> = ({ figure: { caption, x: about, y: outcome, groups, lines } }) => {
  const [w, h] = [560, 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const all = lines.flatMap((l) => l.points);
  const ys = ticks(Math.min(...all.map((p) => p.low)), Math.max(...all.map((p) => p.high)));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const step = (area.right - area.left) / groups.length;
  // Lines stand a little apart, so that their intervals do not hide one another.
  const x = (group: number, line: number) => area.left + step * (group + 0.5) + (line - (lines.length - 1) / 2) * Math.min(14, step / 6);
  const room = Math.max(5, Math.floor(step / 7.5));
  return (
    <>
      {lines.length > 1 && (
        <div className="figure-keys">
          {lines.map((l, i) => (
            <span key={l.name}>
              <svg width="34" height="12" aria-hidden="true">
                <path d="M0 6h34" stroke={SEPARATE[i]} strokeWidth={3} strokeDasharray={DASHES[i]} />
              </svg>
              <bdi>{l.name}</bdi>
            </span>
          ))}
        </div>
      )}
      <p className="sheet-meta">
        <bdi>{outcome}</bdi>
      </p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
        {ys.map((v) => (
          <g key={v}>
            <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" />
            <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
              {v}
            </text>
          </g>
        ))}
        {groups.map((name, g) => (
          <text key={g} x={area.left + step * (g + 0.5)} y={area.bottom + 22} textAnchor="middle">
            {name.length > room ? `${name.slice(0, room - 1)}…` : name}
            <title>{name}</title>
          </text>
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
                  <title>{`${[l.name, groups[g]].filter(Boolean).join(", ")}: ${p.value.toFixed(2)} [${p.low.toFixed(2)}, ${p.high.toFixed(2)}]`}</title>
                </circle>
              </g>
            ))}
          </g>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{about}</bdi>
      </p>
    </>
  );
};

type Scree = Extract<ReportFigure, { type: "scree" }>;
/** The strength of each possible axis beside the strength that chance gives. */
const ScreeFigure: React.FC<{ figure: Scree }> = ({ figure: { caption, x: about, y: strength, keys, points } }) => {
  const [w, h] = [560, 300];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const ys = ticks(0, Math.max(...points.flatMap((p) => [p.found, p.random])));
  const y = (v: number) => area.bottom + (v / ys[ys.length - 1]) * (area.top - area.bottom);
  const x = (i: number) => area.left + 14 + ((area.right - area.left - 28) * i) / Math.max(1, points.length - 1);
  const every = Math.ceil(points.length / 15);
  const colours = ["var(--accent)", "#f47230"];
  const path = (key: "found" | "random") => points.map((p, i) => `${x(i)},${y(p[key])}`).join(" ");
  return (
    <>
      <div className="figure-keys">
        {keys.map((name, i) => (
          <span key={name}>
            <svg width="34" height="12" aria-hidden="true">
              <path d="M0 6h34" stroke={colours[i]} strokeWidth={3} strokeDasharray={DASHES[i]} />
            </svg>
            <bdi>{name}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta">{strength}</p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
      </svg>
      <p className="sheet-meta figure-x">{about}</p>
    </>
  );
};

/** Steps down from 100%: the percentage stays until the next time that it happens to someone. */
const WaitingFigure: React.FC<{ figure: Extract<ReportFigure, { type: "waiting" }> }> = ({ figure: { caption, x: time, y: share, lines } }) => {
  const [w, h] = [640, 320];
  const area = { left: 56, right: w - 16, top: 12, bottom: h - 34 };
  const xs = ticks(0, Math.max(...lines.flatMap((l) => l.points.map(([t]) => t))));
  const x = (v: number) => area.left + (v / xs[xs.length - 1]) * (area.right - area.left);
  const y = (v: number) => area.bottom + (v / 100) * (area.top - area.bottom);
  return (
    <>
      {lines.length > 1 && (
        <div className="figure-keys">
          {lines.map((l, i) => (
            <span key={l.name}>
              <svg width="34" height="12" aria-hidden="true">
                <path d="M0 6h34" stroke={SEPARATE[i]} strokeWidth={3} strokeDasharray={DASHES[i]} />
              </svg>
              <bdi>{l.name}</bdi>
            </span>
          ))}
        </div>
      )}
      <p className="sheet-meta">{share}</p>
      <svg className="line-figure" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={caption}>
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
            <title>{l.name}</title>
          </path>
        ))}
      </svg>
      <p className="sheet-meta figure-x">
        <bdi>{time}</bdi>
      </p>
    </>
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
  const short = (s: string) => (s.length > 52 ? `${s.slice(0, 51)}…` : s);
  return (
    <>
      <svg className="ways-figure" viewBox={`0 0 ${w} ${bottom + 48}`} role="img" aria-label={caption}>
        <rect x={0} y={rows[0].middle - row / 2} width={w} height={row} rx={4} fill="var(--accent-soft)" />
        {xs.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={top} y2={bottom} stroke={v === 0 ? "var(--text-secondary)" : "var(--border-subtle)"} strokeWidth={v === 0 ? 1.5 : 1} />
            <text x={x(v)} y={bottom + 20} textAnchor="middle" direction="ltr">
              {v}
            </text>
          </g>
        ))}
        {ways[0].estimate !== null && <line x1={x(ways[0].estimate)} x2={x(ways[0].estimate)} y1={top} y2={bottom} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" />}
        {rows.map((v, i) => (
          <g key={i}>
            {v.heading !== null && (
              <text {...line} y={v.heading} className="ways-group">
                {short(v.group ?? "")}
                <title>{v.group}</title>
              </text>
            )}
            <text {...line} y={v.middle + 4} className={i === 0 ? "ways-main" : undefined}>
              {i === 0 ? `${main}: ${v.name}` : v.name}
            </text>
            {v.estimate === null ? (
              <text x={(area.left + area.right) / 2} y={v.middle + 4} textAnchor="middle" direction={line.direction}>
                {lost}
              </text>
            ) : (
              <>
                {v.low !== null && v.high !== null && <line x1={x(v.low)} x2={x(v.high)} y1={v.middle} y2={v.middle} stroke="var(--accent)" strokeWidth={2.5} />}
                <circle cx={x(v.estimate)} cy={v.middle} r={5.5} fill={v.clear ? "var(--accent)" : "var(--surface-paper)"} stroke="var(--accent)" strokeWidth={2} />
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
      return <PathDiagram model={figure.model} paths={figure.paths} label={figure.caption} />;
    case "measurement":
      return <MeasurementDiagram constructs={figure.constructs} joined={figure.joined} label={figure.caption} />;
    case "structure":
      return <StructureDiagram constructs={figure.constructs} paths={figure.paths} label={figure.caption} />;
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
    case "guesses":
      return <GuessFigure figure={figure} />;
  }
};

export const ReportFigures: React.FC<{ figures?: ReportFigure[] }> = ({ figures = [] }) => (
  <>
    {figures.map((f) => (
      <figure key={f.caption} className="da-figure">
        <Drawing figure={f} />
        <figcaption className="sheet-meta">{f.caption}</figcaption>
      </figure>
    ))}
  </>
);
