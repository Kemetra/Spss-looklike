import React from "react";
import { useI18n } from "../i18n";
import { numbersInPlace, withNumbers } from "../i18n/direction";
import type { ReportFigure } from "../types/dataAnalysis";
import { Chart } from "./Chart";
import { useWidth } from "./drawingRoom";
import { ticks } from "./ticks";
import { Words, inLines, widthOf } from "./Words";
import "../styles/detail-figures.css";

type Levels = Extract<ReportFigure, { type: "levels" }>;
type Spread = Extract<ReportFigure, { type: "spread" }>;
type Histogram = Extract<ReportFigure, { type: "histogram" }>;

/** A column that stands on the line of zero, with its far end rounded. */
function column(x: number, w: number, from: number, to: number): string {
  const r = Math.min(4, w / 2, Math.abs(to - from));
  const s = to < from ? -1 : 1;
  return `M${x} ${from}V${to - s * r}Q${x} ${to} ${x + r} ${to}H${x + w - r}Q${x + w} ${to} ${x + w} ${to - s * r}V${from}Z`;
}

/** A name takes no more lines than this. */
const MOST_LINES = 3;

/** Names of a sentence, such as the items of a questionnaire: a bar lies beside each, where the whole sentence has room. */
const LyingLevels: React.FC<{ figure: Levels }> = ({ figure: { caption, x: about, guides, rows } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const w = useWidth(420);
  const names = Math.min(w * 0.46, Math.max(...rows.map((r) => widthOf(r.name, 13))) * 1.06 + 4);
  const lines = rows.map((r) => inLines(r.name, names, MOST_LINES, 13).length);
  const heights = lines.map((n) => Math.max(34, n * 17.2 + 12));
  const tops = heights.map((_, i) => heights.slice(0, i).reduce((a, b) => a + b, 0));
  const bottom = tops[tops.length - 1] + heights[heights.length - 1];
  const values = rows.map((r) => r.value);
  const xs = ticks(Math.min(0, ...values), Math.max(...values, guides[0]?.value ?? 0));
  const [near, far] = [names + 18, w - 62];
  const along = (v: number) => near + ((v - xs[0]) / (xs[xs.length - 1] - xs[0])) * (far - near);
  // Arabic reads the bars from the right.
  const x = (v: number) => (ar ? w - along(v) : along(v));
  return (
    <Chart w={w} h={bottom + 24} label={caption} y={about} keys={guides.map((g) => ({ name: g.name, colour: "var(--text-secondary)", dash: "6 4" }))}>
      {xs.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={0} y2={bottom} stroke={v === 0 ? "var(--border-strong)" : "var(--border-subtle)"} />
          <text x={x(v)} y={bottom + 18} textAnchor="middle" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {rows.map((r, i) => {
        const [middle, start, end] = [tops[i] + heights[i] / 2, x(0), x(r.value)];
        // The number stands past the end of the bar, or past zero where the bar goes the other way.
        const after = x(Math.max(0, r.value));
        return (
          <g key={i}>
            <Words text={r.name} x={ar ? w : 0} y={middle} room={names} most={MOST_LINES} side={ar ? "right" : "left"} />
            <rect x={Math.min(start, end)} y={middle - 10} width={Math.max(1, Math.abs(end - start))} height={20} rx={2} fill={r.low ? "var(--surface-paper)" : "var(--mark)"} stroke="var(--mark)" strokeWidth={r.low ? 2 : 0}>
              <title>{withNumbers(r.name, r.text)}</title>
            </rect>
            <text className="chart-value" x={ar ? after - 8 : after + 8} y={middle + 5} textAnchor={ar ? "end" : "start"} direction="ltr">
              {r.text}
            </text>
          </g>
        );
      })}
      {guides.map((g) => (
        <line key={g.value} x1={x(g.value)} x2={x(g.value)} y1={0} y2={bottom} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" />
      ))}
    </Chart>
  );
};
/** One number for each name: a column over it, or a bar beside it where the names are long. */
export const LevelsFigure: React.FC<{ figure: Levels }> = ({ figure }) => {
  const under = 402 / figure.rows.length - 6;
  const long = figure.guides.length < 2 && figure.rows.some((r) => inLines(r.name, under, 3, 13).length > 2);
  return long ? <LyingLevels figure={figure} /> : <StandingLevels figure={figure} />;
};

/** One column for each name, beside the usual guides. */
const StandingLevels: React.FC<{ figure: Levels }> = ({ figure: { caption, x: about, guides, rows } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  // One guide is named over the drawing, so that the columns have all of its width. Several stand beside their lines.
  const beside = guides.length > 1;
  // A page shows two of them side by side, so a drawing of few columns is narrow and its letters stay large.
  const w = useWidth((beside ? 162 : 58) + 48 * rows.length, rows.length > 6 ? 720 : beside ? 560 : 460);
  const h = 330;
  const area = { left: 46, right: w - (beside ? 116 : 12), top: 20, bottom: h - 58 };
  const values = rows.map((r) => r.value);
  const ys = ticks(Math.min(0, ...values), Math.max(...values, guides[0]?.value ?? 0));
  const y = (v: number) => area.bottom + ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (area.top - area.bottom);
  const step = (area.right - area.left) / rows.length;
  // Arabic reads the columns from the right.
  const x = (i: number) => (ar ? area.right - step * (i + 0.5) : area.left + step * (i + 0.5));
  const bar = Math.min(56, step * 0.62);
  /** Over the bar, or over a guide that would run through the number. */
  const above = (value: number) => {
    if (value < 0) return y(value) + 16;
    const crossed = guides.map((g) => y(g.value)).filter((g) => g < y(value) && g > y(value) - 24);
    return Math.min(y(value), ...crossed) - 6;
  };
  return (
    <Chart w={w} h={h} label={caption} y={about} keys={beside ? [] : guides.map((g) => ({ name: g.name, colour: "var(--text-secondary)", dash: "6 4" }))}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border-subtle)"} />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {rows.map((r, i) => (
        <path
          key={i}
          d={column(x(i) - bar / 2, bar, y(0), y(r.value))}
          fill={r.low ? "var(--surface-paper)" : "var(--mark)"}
          stroke="var(--mark)"
          strokeWidth={r.low ? 2 : 0}
        >
          <title>{withNumbers(r.name, r.text)}</title>
        </path>
      ))}
      {guides
        .filter((g) => g.value <= ys[ys.length - 1])
        .map((g) => (
          <g key={g.value}>
            <line x1={area.left} x2={area.right} y1={y(g.value)} y2={y(g.value)} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" />
            {beside && (
              <text x={area.right + 6} y={y(g.value) + 4} textAnchor={ar ? "end" : "start"} direction={ar ? "rtl" : "ltr"}>
                {numbersInPlace(g.name)}
              </text>
            )}
          </g>
        ))}
      {rows.map((r, i) => (
        <text key={i} className="chart-value" x={x(i)} y={above(r.value)} textAnchor="middle" direction="ltr">
          {r.text}
        </text>
      ))}
      {rows.map((r, i) => (
        <Words key={i} className="chart-word" text={r.name} x={x(i)} y={area.bottom + 7} from="top" room={step - 6} most={3} />
      ))}
    </Chart>
  );
};

/** A small drawing for each number, all on one scale, so that their places and widths can be compared. */
export const SpreadFigure: React.FC<{ figure: Spread }> = ({ figure: { caption, of } }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [w, gap, tall, foot] = [useWidth(340), 32, 96, 26];
  const across = of.length === 1 || w < 600 ? 1 : 2;
  const each = across === 1 ? Math.min(w, 460) : (w - gap) / 2;
  const row = tall + foot + 44;
  const [low, high] = [Math.min(0, ...of.map((s) => s.start)), Math.max(0, ...of.map((s) => s.start + s.step * s.bars.length))];
  const x = (v: number) => 14 + ((v - low) / (high - low)) * (each - 28);
  const xs = ticks(low, high).filter((v) => v >= low && v <= high);
  // The same number of samples covers the same area in every drawing.
  const top = Math.max(...of.map((s) => Math.max(...s.bars) / s.step));
  return (
    <svg className="line-figure" viewBox={`0 0 ${w} ${Math.ceil(of.length / across) * row - 12}`} style={{ maxWidth: `${w / 16}rem` }} role="img" aria-label={caption}>
      {of.map((s, i) => {
        const place = ar && across > 1 ? 1 - (i % across) : i % across;
        return (
          <g key={i} transform={`translate(${place * (each + gap)} ${Math.floor(i / across) * row})`}>
            <Words className="chart-word" text={s.name} x={ar ? each : 0} y={12} room={each - 24 - widthOf(s.text, 14, 600)} most={1} size={14} side={ar ? "right" : "left"} />
            <Words className="chart-word" text={s.text} x={ar ? 0 : each} y={12} room={each} most={1} size={14} weight={600} side={ar ? "left" : "right"} />
            <g transform="translate(0 28)">
              {s.bars.map((n, b) => {
                const [from, to] = [x(s.start + b * s.step), x(s.start + (b + 1) * s.step)];
                const high = (n / s.step / top) * tall;
                return high > 0 && <rect key={b} x={from + 0.5} y={tall - high} width={Math.max(0.5, to - from - 1)} height={high} fill="var(--mark)" />;
              })}
              <line x1={0} x2={each} y1={tall} y2={tall} stroke="var(--border-strong)" />
              <line x1={x(0)} x2={x(0)} y1={-2} y2={tall} stroke="var(--text-primary)" strokeWidth={1.5} strokeDasharray="6 4" />
              {xs.map((v) => (
                <text key={v} x={x(v)} y={tall + 18} textAnchor="middle" direction="ltr">
                  {v}
                </text>
              ))}
            </g>
          </g>
        );
      })}
    </svg>
  );
};

/** Bars that touch, because the numbers go on from one to the next, and a box for the middle half of the people under them. */
export const HistogramFigure: React.FC<{ figure: Histogram }> = ({ figure: { caption, x: about, y: count, start, step, bars, box } }) => {
  const [w, h] = [useWidth(400, 560), 330];
  const area = { left: 46, right: w - 12, top: 12, bottom: h - 74 };
  const end = start + step * bars.length;
  const x = (v: number) => area.left + ((v - start) / (end - start)) * (area.right - area.left);
  const xs = ticks(start, end).filter((v) => v >= start && v <= end);
  // People are counted whole.
  const ys = ticks(0, Math.max(...bars)).filter(Number.isInteger);
  const y = (v: number) => area.bottom - (v / Math.max(...ys, ...bars)) * (area.bottom - area.top);
  const middle = area.bottom + 22;
  return (
    <Chart w={w} h={h} label={caption} x={about} y={count}>
      {ys.map((v) => (
        <g key={v}>
          <line x1={area.left} x2={area.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--border-strong)" : "var(--border-subtle)"} />
          <text x={area.left - 8} y={y(v) + 4} textAnchor="end" direction="ltr">
            {v}
          </text>
        </g>
      ))}
      {bars.map((n, i) => {
        const [from, to] = [x(start + i * step), x(start + (i + 1) * step)];
        return (
          n > 0 && (
            <rect key={i} x={from + 0.5} y={y(n)} width={Math.max(0.5, to - from - 1)} height={area.bottom - y(n)} fill="var(--accent)">
              <title>{n}</title>
            </rect>
          )
        );
      })}
      <path d={`M${x(box.low)} ${middle - 6}v12M${x(box.low)} ${middle}H${x(box.q1)}M${x(box.q3)} ${middle}H${x(box.high)}M${x(box.high)} ${middle - 6}v12`} stroke="var(--accent)" strokeWidth={1.5} fill="none" />
      <rect x={x(box.q1)} y={middle - 9} width={Math.max(1, x(box.q3) - x(box.q1))} height={18} rx={2} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={1.5} />
      <line x1={x(box.median)} x2={x(box.median)} y1={middle - 9} y2={middle + 9} stroke="var(--accent)" strokeWidth={3} />
      <line x1={area.left} x2={area.right} y1={area.bottom + 42} y2={area.bottom + 42} stroke="var(--border-strong)" />
      {xs.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={area.bottom + 42} y2={area.bottom + 47} stroke="var(--border-strong)" />
          <text x={x(v)} y={area.bottom + 62} textAnchor="middle" direction="ltr">
            {v}
          </text>
        </g>
      ))}
    </Chart>
  );
};
