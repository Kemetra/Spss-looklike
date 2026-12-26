import React from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { ticks } from "./ticks";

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
/** Letters cannot be measured before they are drawn, so these are a little wider than most of them. */
const LETTER = 7.1;
const DIGIT = 7.7;
const GAP = 16;
const WIDTH = 720;
const LINE = 18;

/** A name in two lines at most. What does not fit is cut, and pointing at it shows all of it. */
export function nameLines(name: string, letters: number): string[] {
  if (name.length <= letters) return [name];
  const words = name.split(" ");
  let first = "";
  while (words.length > 1 && `${first} ${words[0]}`.trim().length <= letters) first = `${first} ${words.shift()}`.trim();
  if (!first) return [`${name.slice(0, letters - 1)}…`];
  const rest = words.join(" ");
  return [first, rest.length > letters ? `${rest.slice(0, letters - 1)}…` : rest];
}

/** One row for each estimate: its name, its place with the 95% interval around it, and its numbers in columns, as journals print it. */
export const ForestFigure: React.FC<{ figure: Forest }> = ({ figure: { caption, x: about, title, none, ratio, heads = [], rows } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  // The text begins with the name, which stands at the start of the row already.
  const cells = rows.map((r) => r.cells ?? [(r.text.startsWith(`${r.name}: `) ? r.text.slice(r.name.length + 2) : r.text).replace(MARKS, "")]);
  const columns = cells[0]?.map((_, c) => Math.max(...cells.map((row) => (row[c] ?? "").length * DIGIT), (heads[c] ?? "").length * LETTER)) ?? [];
  const numbers = columns.reduce((a, b) => a + b + GAP, 0);
  const longest = Math.max(...rows.map((r) => r.name.length)) * LETTER;
  const names = Math.min(longest, Math.max(150, Math.min(250, WIDTH - numbers - 260)));
  const letters = Math.floor(names / LETTER);
  const plot = { from: names + GAP, to: WIDTH - numbers - GAP / 2 };
  const written = rows.map((r) => nameLines(r.name, letters));
  const tall = written.some((l) => l.length > 1) ? 46 : 34;
  const head = heads.length > 0 ? 28 : 4;
  const bottom = head + rows.length * tall + 4;
  // In Arabic the names stand on the right. The scale of numbers runs from left to right in both languages.
  const side = (v: number) => (ar ? WIDTH - v : v);
  const [left, right] = [Math.min(side(plot.from), side(plot.to)) + 10, Math.max(side(plot.from), side(plot.to)) - 10];
  const ends = rows.flatMap((r) => [r.value, r.low ?? r.value, r.high ?? r.value, r.total?.low ?? r.value, r.total?.high ?? r.value]);
  const xs = (ratio ? ratioTicks : ticks)(Math.min(none ?? Infinity, ...ends), Math.max(none ?? -Infinity, ...ends));
  const place = (v: number) => (ratio ? Math.log(v) : v);
  const x = (v: number) => left + ((place(v) - place(xs[0])) / (place(xs[xs.length - 1]) - place(xs[0]))) * (right - left);
  const heaviest = Math.max(...rows.map((r) => r.weight ?? 0));
  const centre = columns.map((w, c) => side(plot.to + GAP / 2 + columns.slice(0, c).reduce((a, b) => a + b + GAP, 0) + (w + GAP) / 2));
  const words = { direction: ar ? ("rtl" as const) : ("ltr" as const) };
  return (
    <svg className="line-figure forest-figure" viewBox={`0 0 ${WIDTH} ${bottom + (about === title ? 26 : 48)}`} style={{ maxWidth: `${WIDTH / 16}rem` }} role="img" aria-label={caption}>
      {heads.map((h, c) => (
        <text key={h} className="forest-head" x={centre[c]} y={16} textAnchor="middle" direction="ltr">
          {h}
        </text>
      ))}
      {heads.length > 0 && <line x1={0} x2={WIDTH} y1={head - 3} y2={head - 3} stroke="var(--border-strong)" />}
      {xs.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={head} y2={bottom} stroke="var(--border-subtle)" />
          <text x={x(v)} y={bottom + 18} textAnchor="middle" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--border-strong)" />
      {rows.map((r, i) => {
        const y = head + i * tall + tall / 2;
        const [low, high] = [r.low ?? r.value, r.high ?? r.value];
        const size = r.weight === undefined ? 5 : 3 + 6 * Math.sqrt(r.weight / (heaviest || 1));
        const fill = r.clear ? "var(--accent)" : "var(--surface-paper)";
        return (
          <g key={i} className="forest-row">
            <rect x={0} y={y - tall / 2} width={WIDTH} height={tall} fill="transparent">
              <title>{r.text}</title>
            </rect>
            {i > 0 && <line x1={0} x2={WIDTH} y1={y - tall / 2} y2={y - tall / 2} stroke="var(--border-subtle)" />}
            <text className={`forest-name${r.total ? " is-total" : ""}`} x={side(0)} y={y + 4 - ((written[i].length - 1) * LINE) / 2} textAnchor="start" {...words}>
              {written[i].map((line, n) => (
                <tspan key={n} x={side(0)} dy={n * LINE}>
                  {line}
                </tspan>
              ))}
              <title>{r.name}</title>
            </text>
            {cells[i].map((text, c) => (
              <text key={c} className={`forest-cell${r.total ? " is-total" : ""}`} x={centre[c]} y={y + 4} textAnchor="middle" direction="ltr">
                {text}
              </text>
            ))}
            {r.total ? (
              <>
                {r.total.low !== null && r.total.high !== null && <line x1={x(r.total.low)} x2={x(r.total.high)} y1={y} y2={y} stroke="var(--accent)" strokeWidth={1.5} />}
                <path d={`M${x(low)} ${y}L${x(r.value)} ${y - 8}L${x(high)} ${y}L${x(r.value)} ${y + 8}Z`} fill={fill} stroke="var(--accent)" strokeWidth={2} />
              </>
            ) : (
              <>
                {r.low !== null && r.high !== null && <path d={`M${x(low)} ${y}H${x(high)}M${x(low)} ${y - 5}v10M${x(high)} ${y - 5}v10`} stroke="var(--accent)" strokeWidth={2} fill="none" />}
                <circle cx={x(r.value)} cy={y} r={size + 2} fill="var(--surface-paper)" />
                <circle cx={x(r.value)} cy={y} r={size} fill={fill} stroke="var(--accent)" strokeWidth={2} />
              </>
            )}
          </g>
        );
      })}
      {none !== null && <line x1={x(none)} x2={x(none)} y1={head} y2={bottom} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" pointerEvents="none" />}
      {/* The title says it already where both are the same. */}
      {about !== title && (
        <text className="chart-side" x={(left + right) / 2} y={bottom + 40} textAnchor="middle" {...words}>
          {about}
        </text>
      )}
    </svg>
  );
};
