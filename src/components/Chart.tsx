import React from "react";
import { useI18n } from "../i18n";
import { numbersInPlace } from "../i18n/direction";
import { widthOf } from "./Words";

export interface ChartKey {
  name: string;
  colour: string;
  dash?: string;
  /** What stands before the name; a line unless it says otherwise. */
  mark?: "dot" | "triangle" | "square" | "diamond" | "patch";
}

const LINE = 22;
const MARK = 34;
const wide = (name: string) => MARK + 32 + widthOf(name, 13);

/**
 * The frame of a chart: what each colour means, the name of each side, and the drawing between them.
 * All of it is one SVG, so that a saved picture explains itself. `w` and `h` are the size of the drawing alone.
 */
export const Chart: React.FC<{
  w: number;
  h: number;
  label: string;
  x?: string;
  y?: string;
  keys?: ChartKey[];
  className?: string;
  children: React.ReactNode;
}> = ({ w, h, label, x, y, keys = [], className = "", children }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  // Names follow one another where they fit; a name never breaks.
  let [row, used] = [0, 0];
  const placed = keys.map((k) => {
    if (used > 0 && used + wide(k.name) > w) [row, used] = [row + 1, 0];
    const at = { ...k, row, start: used };
    used += wide(k.name);
    return at;
  });
  const legend = keys.length > 0 ? (row + 1) * LINE + 8 : 0;
  const top = legend + (y ? LINE + 4 : 0);
  const side = (start: number) => (ar ? w - start : start);
  const words = { textAnchor: "start" as const, direction: ar ? ("rtl" as const) : ("ltr" as const) };
  return (
    <svg className={`line-figure ${className}`} viewBox={`0 0 ${w} ${top + h + (x ? LINE + 4 : 0)}`} style={{ maxWidth: `${w / 16}rem` }} role="img" aria-label={label}>
      {placed.map((k) => {
        const middle = side(k.start + MARK / 2);
        const up = k.row * LINE + 11;
        return (
          <g key={k.name}>
            {k.mark === "dot" && <circle cx={middle} cy={up} r={5} fill={k.colour} />}
            {k.mark === "triangle" && <polygon points={`${middle},${up - 7} ${middle + 7},${up + 6} ${middle - 7},${up + 6}`} fill={k.colour} />}
            {k.mark === "square" && <rect x={middle - 5.5} y={up - 5.5} width={11} height={11} fill={k.colour} />}
            {k.mark === "diamond" && <path d={`M${middle} ${up - 7}l7 7l-7 7l-7 -7Z`} fill={k.colour} />}
            {k.mark === "patch" && <rect x={middle - 11} y={up - 7} width={22} height={14} rx={2} fill={k.colour} stroke="var(--border-strong)" strokeWidth={0.75} />}
            {!k.mark && <line x1={middle - MARK / 2} x2={middle + MARK / 2} y1={up} y2={up} stroke={k.colour} strokeWidth={3} strokeDasharray={k.dash} />}
            <text className="chart-key" {...words} x={side(k.start + MARK + 8)} y={up + 5}>
              {numbersInPlace(k.name)}
            </text>
          </g>
        );
      })}
      {y && (
        // Above the numbers of the upright side, which stand on the left in both languages.
        <text className="chart-side" x={4} y={legend + 14} direction={words.direction} textAnchor={ar ? "end" : "start"}>
          {numbersInPlace(y)}
        </text>
      )}
      <g transform={`translate(0 ${top})`}>{children}</g>
      {x && (
        <text className="chart-side" x={w / 2} y={top + h + 16} direction={words.direction} textAnchor="middle">
          {numbersInPlace(x)}
        </text>
      )}
    </svg>
  );
};
