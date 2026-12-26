import React from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { Chart } from "./Chart";
import { useWidth } from "./drawingRoom";
import { ticks } from "./ticks";
import { Words, widthOf } from "./Words";
import "../styles/detail-figures.css";

type Levels = Extract<ReportFigure, { type: "levels" }>;
type Spread = Extract<ReportFigure, { type: "spread" }>;

/** A column that stands on the line of zero, with its far end rounded. */
function column(x: number, w: number, from: number, to: number): string {
  const r = Math.min(4, w / 2, Math.abs(to - from));
  const s = to < from ? -1 : 1;
  return `M${x} ${from}V${to - s * r}Q${x} ${to} ${x + r} ${to}H${x + w - r}Q${x + w} ${to} ${x + w} ${to - s * r}V${from}Z`;
}

/** One column for each name, beside the usual guides. */
export const LevelsFigure: React.FC<{ figure: Levels }> = ({ figure: { caption, x: about, guides, rows } }) => {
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
          fill={r.low ? "var(--surface-paper)" : "var(--accent)"}
          stroke="var(--accent)"
          strokeWidth={r.low ? 2 : 0}
        >
          <title>{`${r.name}: ${r.text}`}</title>
        </path>
      ))}
      {guides
        .filter((g) => g.value <= ys[ys.length - 1])
        .map((g) => (
          <g key={g.value}>
            <line x1={area.left} x2={area.right} y1={y(g.value)} y2={y(g.value)} stroke="var(--text-secondary)" strokeWidth={1.5} strokeDasharray="6 4" />
            {beside && (
              <text x={area.right + 6} y={y(g.value) + 4} textAnchor={ar ? "end" : "start"} direction={ar ? "rtl" : "ltr"}>
                {g.name}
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
                return high > 0 && <rect key={b} x={from + 0.5} y={tall - high} width={Math.max(0.5, to - from - 1)} height={high} fill="var(--accent)" />;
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
