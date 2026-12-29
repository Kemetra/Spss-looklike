import React, { useContext } from "react";
import { useI18n } from "../i18n";
import { numbersInPlace } from "../i18n/direction";
import type { ReportFigure } from "../types/dataAnalysis";
import { DotsOnScreen, type Dots } from "../views/groupDots";
import { FULL, useWidth } from "./drawingRoom";
import { ticks } from "./ticks";
import { Words, inLines, widthOf } from "./Words";

type Forest = Extract<ReportFigure, { type: "forest" }>;

/** Round numbers for ratios, each side of 1. */
function ratioTicks(low: number, high: number): number[] {
  const all = [-3, -2, -1, 0, 1, 2, 3].flatMap((e) => [1, 2, 5].map((k) => Number((k * 10 ** e).toPrecision(3))));
  const from = all.filter((v) => v <= low).pop() ?? low;
  const to = all.find((v) => v >= high) ?? high;
  const between = all.filter((v) => v > from && v < to);
  // Seven numbers fit under the drawing.
  return [from, ...(between.length > 5 ? between.filter((v) => /^1|^0\.0*1/.test(String(v))) : between), to];
}

/** Signs without a shape that keep numbers in order inside a sentence. A number on its own does not need them. */
const MARKS = /[\u200e\u200f\u2066-\u2069]/g;
const NAME = 13;
const HEAD = 12.5;
const LINES = 3;
const GAP = 16;
/** The least that a scale needs to be read. */
const SCALE = 180;
/** The least that a long name needs, in two lines. In a narrow place it has a little less. */
const [ROOMY, TIGHT] = [150, 116];

/** The largest and the smallest dot, and how high a pile may stand. */
const [DOT, SMALL, PILE] = [7, 2, 52];

/** The dots over the averages of groups. They belong to no other drawing with intervals. */
export const dotsOf = (figure: ReportFigure, dots: Dots[] | null) => (figure.type === "forest" && figure.none === null && dots?.length === figure.rows.length ? dots : null);

/** How large a dot is, and how many stand side by side, so that the piles of two values never touch and none is too high. */
function pileOf(dots: Dots[], gap: number) {
  const most = Math.max(...dots.flat().map((d) => d.people));
  for (let size = DOT; ; size -= 0.5) {
    const across = Math.max(1, Math.floor((gap * 0.8) / size));
    const high = Math.ceil(most / across) * size;
    if ((high <= PILE && size <= gap) || size <= SMALL) return { size, across, high };
  }
}

/** One row for each estimate: its name, its place with the 95% interval around it, and its numbers in columns, as journals print it. */
export const ForestFigure: React.FC<{ figure: Forest }> = ({ figure }) => {
  const { caption, x: about, title, none, ratio, heads = [], rows } = figure;
  const dots = dotsOf(figure, useContext(DotsOnScreen));
  const { locale } = useI18n();
  const ar = locale === "ar";
  // The text begins with the name, which stands at the start of the row already.
  const cells = rows.map((r) => r.cells ?? [(r.text.startsWith(`${r.name}: `) ? r.text.slice(r.name.length + 2) : r.text).replace(MARKS, "")]);
  const columns = cells[0]?.map((_, c) => Math.max(...cells.map((row, i) => widthOf(row[c] ?? "", NAME, rows[i].total ? 600 : 400)), widthOf(heads[c] ?? "", HEAD, 600)) * 1.06 + 4) ?? [];
  const numbers = columns.reduce((a, b) => a + b + GAP, 0);
  const weightOf = (r: Forest["rows"][number]) => (r.total ? 600 : 400);
  const longest = Math.max(...rows.map((r) => widthOf(r.name, NAME, weightOf(r)))) * 1.06 + 4;
  const wide = useWidth(Math.min(longest, TIGHT) + numbers + GAP * 1.5 + SCALE);
  const names = Math.min(longest, Math.max(wide < FULL ? TIGHT : ROOMY, Math.min(250, wide - numbers - 260)));
  const plot = { from: names + GAP, to: wide - numbers - GAP / 2 };
  const lines = Math.max(...rows.map((r) => inLines(r.name, names, LINES, NAME, weightOf(r)).length));
  const own = 34 + 13 * (lines - 1);
  const head = heads.length > 0 ? 28 : 4;
  // In Arabic the names stand on the right. The scale of numbers runs from left to right in both languages.
  const side = (v: number) => (ar ? wide - v : v);
  const [left, right] = [Math.min(side(plot.from), side(plot.to)) + 10, Math.max(side(plot.from), side(plot.to)) - 10];
  const ends = rows.flatMap((r) => [r.value, r.low ?? r.value, r.high ?? r.value, r.total?.low ?? r.value, r.total?.high ?? r.value]).concat(dots?.flat().map((d) => d.value) ?? []);
  const xs = (ratio ? ratioTicks : ticks)(Math.min(none ?? Infinity, ...ends), Math.max(none ?? -Infinity, ...ends));
  const place = (v: number) => (ratio ? Math.log(v) : v);
  const x = (v: number) => left + ((place(v) - place(xs[0])) / (place(xs[xs.length - 1]) - place(xs[0]))) * (right - left);
  const places = [...new Set(dots?.flat().map((d) => d.value))].sort((a, b) => a - b).map(x);
  const pile = dots && pileOf(dots, Math.min(right - left, ...places.slice(1).map((p, i) => p - places[i])));
  const tall = own + (pile ? pile.high + 4 : 0);
  const bottom = head + rows.length * tall + 4;
  // Where the numbers of the scale would touch, every other one is written, and the one of no difference stays.
  const gaps = xs.slice(1).map((v, i) => x(v) - x(xs[i]));
  const every = Math.min(...gaps) < Math.max(...xs.map((v) => widthOf(String(v), NAME))) + 8 ? 2 : 1;
  const first = Math.max(0, xs.indexOf(none ?? NaN)) % every;
  const heaviest = Math.max(...rows.map((r) => r.weight ?? 0));
  const centre = columns.map((w, c) => side(plot.to + GAP / 2 + columns.slice(0, c).reduce((a, b) => a + b + GAP, 0) + (w + GAP) / 2));
  const words = { direction: ar ? ("rtl" as const) : ("ltr" as const) };
  return (
    <svg className="line-figure forest-figure" viewBox={`0 0 ${wide} ${bottom + (about === title ? 26 : 48)}`} style={{ maxWidth: `${wide / 16}rem` }} role="img" aria-label={caption}>
      {heads.map((h, c) => (
        <Words key={h} className="forest-head" text={h} x={centre[c]} y={12} room={columns[c] + GAP} most={1} size={HEAD} weight={600} />
      ))}
      {heads.length > 0 && <line x1={0} x2={wide} y1={head - 3} y2={head - 3} stroke="var(--border-strong)" />}
      {xs.map((v, i) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={head} y2={bottom} stroke="var(--border-subtle)" />
          {i % every === first && (
            <text x={x(v)} y={bottom + 18} textAnchor="middle" direction="ltr">
              {v}
            </text>
          )}
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--border-strong)" />
      {rows.map((r, i) => {
        const top = head + i * tall;
        const y = top + tall - own / 2;
        const [low, high] = [r.low ?? r.value, r.high ?? r.value];
        const size = r.weight === undefined ? 5 : 3 + 6 * Math.sqrt(r.weight / (heaviest || 1));
        // Without a line of no difference there is nothing to be unsure about.
        const fill = r.clear || none === null ? "var(--mark)" : "var(--surface-paper)";
        return (
          <g key={i} className="forest-row">
            <rect x={0} y={top} width={wide} height={tall} fill="transparent">
              <title>{numbersInPlace(r.text)}</title>
            </rect>
            {i > 0 && <line x1={0} x2={wide} y1={top} y2={top} stroke="var(--border-subtle)" />}
            {pile && (
              <g className="forest-dots">
                {dots?.[i].flatMap(({ value, people }) =>
                  Array.from({ length: people }, (_, n) => {
                    const line = Math.floor(n / pile.across);
                    // The last line of a pile stands in its middle too.
                    const beside = Math.min(pile.across, people - line * pile.across);
                    return <circle key={`${value}-${n}`} cx={x(value) + ((n % pile.across) - (beside - 1) / 2) * pile.size} cy={y - 11 - pile.size * (line + 0.5)} r={pile.size * 0.45} fill="var(--step-2)" />;
                  }),
                )}
              </g>
            )}
            <Words className="forest-name" text={r.name} x={side(0)} y={y} room={names} most={LINES} size={NAME} weight={weightOf(r)} side={ar ? "right" : "left"} />
            {cells[i].map((text, c) => (
              <text key={c} className="forest-cell" x={centre[c]} y={y + 4.5} textAnchor="middle" direction="ltr" style={{ fontSize: NAME, fontWeight: weightOf(r) }}>
                {text}
              </text>
            ))}
            {r.total ? (
              <>
                {r.total.low !== null && r.total.high !== null && <line x1={x(r.total.low)} x2={x(r.total.high)} y1={y} y2={y} stroke="var(--mark)" strokeWidth={1.5} />}
                <path d={`M${x(low)} ${y}L${x(r.value)} ${y - 8}L${x(high)} ${y}L${x(r.value)} ${y + 8}Z`} fill={fill} stroke="var(--mark)" strokeWidth={2} />
              </>
            ) : (
              <>
                {r.low !== null && r.high !== null && <path d={`M${x(low)} ${y}H${x(high)}M${x(low)} ${y - 5}v10M${x(high)} ${y - 5}v10`} stroke="var(--mark)" strokeWidth={2} fill="none" />}
                <circle cx={x(r.value)} cy={y} r={size + 2} fill="var(--surface-paper)" />
                <circle cx={x(r.value)} cy={y} r={size} fill={fill} stroke="var(--mark)" strokeWidth={2} />
              </>
            )}
          </g>
        );
      })}
      {none !== null && <line x1={x(none)} x2={x(none)} y1={head} y2={bottom} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" pointerEvents="none" />}
      {/* The title says it already where both are the same. */}
      {about !== title && (
        <text className="chart-side" x={(left + right) / 2} y={bottom + 40} textAnchor="middle" {...words}>
          {numbersInPlace(about)}
        </text>
      )}
    </svg>
  );
};
