import React from "react";
import { useI18n } from "../i18n";
import { numbersInPlace, withNumbers } from "../i18n/direction";
import { shade, shadeInk, twoSided, twoSidedInk } from "../shades";
import type { ReportFigure } from "../types/dataAnalysis";
import { Chart, type ChartKey } from "./Chart";
import { FULL, useWidth } from "./drawingRoom";
import { ticks } from "./ticks";
import { Words, inLines, widthOf } from "./Words";

/** Drawings of a whole table: a shade for each cell, a bar for each row, or a mark for each group. */
type Matrix = Extract<ReportFigure, { type: "matrix" }>;
type Stacked = Extract<ReportFigure, { type: "stacked" }>;
type Boxes = Extract<ReportFigure, { type: "boxes" }>;
type Dots = Extract<ReportFigure, { type: "dots" }>;

const NAME = 13;
const GAP = 14;

/** The names of the rows: as wide as they need, up to a third of the drawing, and in two lines at most. */
function namesOf(rows: { name: string }[], most: number) {
  const width = Math.min(most, Math.max(60, ...rows.map((r) => widthOf(r.name, NAME) * 1.06 + 4)));
  const tall = rows.some((r) => inLines(r.name, width, 2, NAME).length > 1);
  return { width, tall };
}

/** What a square of numbers shows at each end of its shades, and in the middle. */
const Scale: React.FC<{ ends: [number, number]; x: number; y: number }> = ({ ends: [low, high], x, y }) => {
  const two = low < 0;
  const steps = Array.from({ length: 11 }, (_, i) => (two ? i / 5 - 1 : i / 10));
  return (
    <g>
      {steps.map((s, i) => (
        <rect key={i} x={x + i * 16} y={y} width={16.5} height={10} fill={two ? twoSided(s) : shade(s)} />
      ))}
      {(two ? [low, 0, high] : [low, high]).map((v, i, all) => (
        <text key={v} x={x + (i * 176) / (all.length - 1)} y={y + 25} textAnchor="middle" direction="ltr">
          {v}
        </text>
      ))}
    </g>
  );
};

/** Numbers in rows and columns. The shade helps to find them, and the number in each cell is the one of the table. */
export const MatrixFigure: React.FC<{ figure: Matrix }> = ({ figure: { caption, columns, rows, ends } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { width: names, tall } = namesOf(rows, 236);
  const longest = Math.max(...rows.flatMap((r) => r.cells.map((c) => (c ? widthOf(c.text, NAME, 500) : 0))));
  // A column is wide enough for the longest word over it, where the paper has the room.
  const word = Math.max(...columns.flatMap((c) => c.split(" ").map((x) => widthOf(x, 12.5) * 1.06 + 8)));
  const cell = Math.max(longest + 10, Math.min(Math.max(104, Math.min(150, word)), (FULL - names - GAP) / columns.length));
  const w = Math.max(names + GAP + cell * columns.length, 460);
  // Columns that are too narrow for their names have the number of the row that carries the same name.
  const same = columns.length > 2 && columns.every((c) => rows.some((r) => r.name === c));
  const fits = word <= cell && columns.every((c) => inLines(c, cell - 8, 3, 12.5).every((l) => !l.endsWith("…")));
  const counted = same && !fits;
  const heads = counted ? 1 : Math.max(...columns.map((c) => inLines(c, cell - 8, 3, 12.5).length));
  const top = heads * 17 + 8;
  const tallness = tall ? 42 : 34;
  const bottom = top + rows.length * tallness;
  const [low, high] = ends;
  const two = low < 0;
  const share = (v: number) => (two ? v / Math.max(-low, high) : high > low ? Math.min(1, Math.max(0, (v - low) / (high - low))) : 0.5);
  // Arabic reads the columns from the right.
  const left = (c: number) => (ar ? w - names - GAP - (c + 1) * cell : names + GAP + c * cell);
  const nameOf = (r: Matrix["rows"][number]) => (counted ? `${columns.indexOf(r.name) + 1}. ${r.name}` : r.name);
  return (
    <svg className="line-figure" viewBox={`0 0 ${w} ${bottom + 48}`} style={{ maxWidth: `${w / 16}rem` }} role="img" aria-label={caption}>
      {columns.map((c, i) => (
        <Words key={i} className="chart-word" text={counted ? String(i + 1) : c} x={left(i) + cell / 2} y={top - 6 - (counted ? 17 : inLines(c, cell - 8, 3, 12.5).length * 16.5)} from="top" room={cell - 8} most={3} size={12.5} />
      ))}
      {rows.map((r, i) => {
        const y = top + i * tallness;
        return (
          <g key={i}>
            <Words className="chart-word" text={nameOf(r)} x={ar ? w : 0} y={y + tallness / 2} room={names} side={ar ? "right" : "left"} />
            {r.cells.map(
              (c, k) =>
                c && (
                  <g key={k}>
                    <rect x={left(k) + 1} y={y + 1} width={cell - 2} height={tallness - 2} rx={2} fill={two ? twoSided(share(c.value)) : shade(share(c.value))} />
                    <text x={left(k) + cell / 2} y={y + tallness / 2 + 4.5} textAnchor="middle" direction="ltr" style={{ fill: two ? twoSidedInk(share(c.value)) : shadeInk(share(c.value)), fontWeight: 500 }}>
                      {c.text}
                      <title>{withNumbers(`${r.name}, ${columns[k]}`, c.text)}</title>
                    </text>
                  </g>
                ),
            )}
          </g>
        );
      })}
      <Scale ends={ends} x={ar ? 14 : w - 192} y={bottom + 12} />
    </svg>
  );
};

const FILLS = ["var(--fill-1)", "var(--fill-2)", "var(--fill-3)", "var(--fill-4)"];

/** One bar of 100% for each row. Parts in an order go from light to dark, and separate ones have colours of their own. */
export const StackedFigure: React.FC<{ figure: Stacked }> = ({ figure: { caption, keys, ordered, rows } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const wide = useWidth(460);
  const { width: names } = namesOf(rows, Math.min(250, wide * 0.35));
  const [row, bar] = [40, 26];
  const from = names + GAP;
  const long = wide - from - 2;
  const h = rows.length * row + 24;
  const place = (i: number) => (keys.length > 1 ? i / (keys.length - 1) : 0.5);
  const look = (i: number) => (ordered ? { fill: shade(place(i)), ink: shadeInk(place(i)) } : { fill: FILLS[i % FILLS.length], ink: "var(--shade-low-ink)" });
  // Arabic reads the bars from the right.
  const side = (start: number, width = 0) => (ar ? wide - start - width : start);
  return (
    <Chart w={wide} h={h} label={caption} keys={keys.map((name, i): ChartKey => ({ name, colour: look(i).fill, mark: "patch" }))}>
      {rows.map((r, i) => {
        const y = i * row + (row - bar) / 2;
        let at = from;
        return (
          <g key={i}>
            <Words className="chart-word" text={r.name} x={side(0)} y={y + bar / 2} room={names} side={ar ? "right" : "left"} />
            {r.parts.map((p, k) => {
              if (!p || p.value <= 0) return null;
              const width = (p.value / 100) * long;
              const start = at;
              at += width;
              return (
                <g key={k}>
                  <rect x={side(start, width) + 0.75} y={y} width={Math.max(0.5, width - 1.5)} height={bar} rx={2} fill={look(k).fill} />
                  {widthOf(p.text, NAME, 500) + 6 < width && (
                    <text x={side(start, width) + width / 2} y={y + bar / 2 + 4.5} textAnchor="middle" direction="ltr" style={{ fill: look(k).ink, fontWeight: 500 }}>
                      {p.text}
                    </text>
                  )}
                  <title>{withNumbers(`${r.name}, ${keys[k]}`, `${p.text}%`)}</title>
                </g>
              );
            })}
          </g>
        );
      })}
      {[0, 25, 50, 75, 100].map((v) => (
        <text key={v} x={side(from + (v / 100) * long)} y={h - 2} textAnchor={v === 0 ? (ar ? "end" : "start") : v === 100 ? (ar ? "start" : "end") : "middle"} direction="ltr">
          {v}%
        </text>
      ))}
    </Chart>
  );
};

/** The lines of a scale that runs from left to right in both languages, and its numbers under it. */
const Ground: React.FC<{ marks: number[]; x: (v: number) => number; bottom: number; unit?: string }> = ({ marks, x, bottom, unit = "" }) => (
  <>
    {marks.map((v) => (
      <g key={v}>
        <line x1={x(v)} x2={x(v)} y1={0} y2={bottom} stroke="var(--border-subtle)" />
        <text x={x(v)} y={bottom + 18} textAnchor="middle" direction="ltr">
          {v}
          {unit}
        </text>
      </g>
    ))}
    <line x1={x(marks[0])} x2={x(marks[marks.length - 1])} y1={bottom} y2={bottom} stroke="var(--border-strong)" />
  </>
);

/** Boxes on one scale: half of the people are in the box, and the lines beside it reach the lowest and the highest. */
export const BoxesFigure: React.FC<{ figure: Boxes }> = ({ figure: { caption, x: about, rows, head } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const wide = useWidth(480);
  const { width: names } = namesOf(rows, Math.min(220, wide * 0.31));
  // The digits of a drawing are all as wide as the widest one.
  const numbers = Math.max(widthOf(head, 12.5, 600), ...rows.map((r) => widthOf(r.text.replace(/\d/g, "0"), NAME))) + 12;
  const [row, top] = [46, 28];
  const bottom = top + rows.length * row;
  const [start, end] = ar ? [numbers + GAP, wide - names - GAP] : [names + GAP, wide - numbers - GAP];
  const all = rows.flatMap((r) => [r.low ?? r.q1, r.high ?? r.q3, r.mean ?? r.median]);
  const marks = ticks(Math.min(...all), Math.max(...all));
  const x = (v: number) => start + 8 + ((v - marks[0]) / (marks[marks.length - 1] - marks[0])) * (end - start - 16);
  const beside = ar ? numbers / 2 : wide - numbers / 2;
  return (
    <Chart w={wide} h={bottom + 24} label={caption} x={about}>
      <text x={beside} y={16} textAnchor="middle" direction={ar ? "rtl" : "ltr"} style={{ fontSize: 12.5, fontWeight: 600 }}>
        {head}
      </text>
      <g transform={`translate(0 ${top})`}>
        <Ground marks={marks} x={x} bottom={bottom - top} />
        {rows.map((r, i) => {
          const y = i * row + row / 2;
          return (
            <g key={i}>
              <Words className="chart-word" text={r.name} x={ar ? wide : 0} y={y} room={names} side={ar ? "right" : "left"} />
              {r.low !== null && r.high !== null && <path d={`M${x(r.low)} ${y - 6}v12M${x(r.low)} ${y}H${x(r.q1)}M${x(r.q3)} ${y}H${x(r.high)}M${x(r.high)} ${y - 6}v12`} stroke="var(--mark)" strokeWidth={1.5} fill="none" />}
              <rect x={x(r.q1)} y={y - 11} width={Math.max(1, x(r.q3) - x(r.q1))} height={22} rx={2} fill="var(--mark-soft)" stroke="var(--mark)" strokeWidth={1.5} />
              <line x1={x(r.median)} x2={x(r.median)} y1={y - 11} y2={y + 11} stroke="var(--mark)" strokeWidth={3} />
              {r.mean !== null && <path d={`M${x(r.mean)} ${y - 5}l5 5l-5 5l-5 -5Z`} fill="var(--surface-paper)" stroke="var(--text-primary)" strokeWidth={1.5} />}
              <text className="chart-word" x={beside} y={y + 4.5} textAnchor="middle" direction="ltr">
                {r.text}
              </text>
              <title>{withNumbers(r.name, r.text)}</title>
            </g>
          );
        })}
      </g>
    </Chart>
  );
};

const LINES = ["var(--line-1)", "var(--line-2)", "var(--line-3)", "var(--line-4)"];
const MARKS = ["dot", "square", "triangle", "diamond"] as const;
const Mark: React.FC<{ kind: number; x: number; y: number }> = ({ kind, x, y }) => {
  const look = { fill: LINES[kind % 4], stroke: "var(--surface-paper)", strokeWidth: 2, paintOrder: "stroke" as const };
  if (kind % 4 === 0) return <circle cx={x} cy={y} r={6} {...look} />;
  if (kind % 4 === 1) return <rect x={x - 5.5} y={y - 5.5} width={11} height={11} {...look} />;
  if (kind % 4 === 2) return <path d={`M${x} ${y - 7}L${x + 7} ${y + 6}H${x - 7}Z`} {...look} />;
  return <path d={`M${x} ${y - 7}l7 7l-7 7l-7 -7Z`} {...look} />;
};

/** A number that stands on a line is written on a little paper of its own. */
const HALO: React.CSSProperties = { paintOrder: "stroke", stroke: "var(--surface-paper)", strokeWidth: 4, strokeLinejoin: "round" };

/** A mark for each group on one line for each name. The line between the marks is how far apart they are. */
export const DotsFigure: React.FC<{ figure: Dots }> = ({ figure: { caption, x: about, keys, guide, ends, rows } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const wide = useWidth(460);
  const { width: names } = namesOf(rows, wide / 3);
  const row = 36;
  const bottom = rows.length * row;
  const [start, end] = ar ? [0, wide - names - GAP] : [names + GAP, wide];
  const all = rows.flatMap((r) => r.values.flatMap((v) => (v ? [v.value] : [])));
  const marks = ends ? [0, 0.25, 0.5, 0.75, 1].map((s) => ends[0] + s * (ends[1] - ends[0])) : ticks(Math.min(...all, guide ?? Infinity), Math.max(...all, guide ?? -Infinity));
  // The numbers stand outside the marks and need room there.
  const pad = 48;
  const x = (v: number) => start + pad + ((v - marks[0]) / (marks[marks.length - 1] - marks[0])) * (end - start - 2 * pad);
  return (
    <Chart w={wide} h={bottom + 24} label={caption} x={about} keys={keys.map((name, i): ChartKey => ({ name, colour: LINES[i % 4], mark: MARKS[i % 4] }))}>
      <Ground marks={marks} x={x} bottom={bottom} />
      {guide !== undefined && <line x1={x(guide)} x2={x(guide)} y1={0} y2={bottom} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" />}
      {rows.map((r, i) => {
        const y = i * row + row / 2;
        const seen = r.values.flatMap((v, k) => (v ? [{ ...v, k }] : [])).sort((a, b) => a.value - b.value);
        const [first, last] = [seen[0], seen[seen.length - 1]];
        return (
          <g key={i}>
            <Words className="chart-word" text={r.name} x={ar ? wide : 0} y={y} room={names} side={ar ? "right" : "left"} />
            {seen.length > 1 && <line x1={x(first.value)} x2={x(last.value)} y1={y} y2={y} stroke="var(--border-strong)" strokeWidth={2} />}
            {seen.map((v) => (
              <Mark key={v.k} kind={v.k} x={x(v.value)} y={y} />
            ))}
            {first && (
              <text className="chart-word" x={x(first.value) - 11} y={y + 4.5} textAnchor="end" direction="ltr" style={HALO}>
                {first.text}
              </text>
            )}
            {seen.length > 1 && (
              <text className="chart-word" x={x(last.value) + 11} y={y + 4.5} textAnchor="start" direction="ltr" style={HALO}>
                {last.text}
              </text>
            )}
            <title>{numbersInPlace(`${r.name}: ${seen.map((v) => `${keys[v.k]} ${v.text}`).join(", ")}`)}</title>
          </g>
        );
      })}
    </Chart>
  );
};

