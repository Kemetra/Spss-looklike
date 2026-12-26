import React, { useId } from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { inLines, sizeOfName, Words } from "./Words";

type Measurement = Extract<ReportFigure, { type: "measurement" }>;

const ITEM = { w: 230, h: 30, two: 44, gap: 8, room: 210 };
const AXIS = { w: 150, h: 58 };
const BETWEEN = 24;
const ARROW = 120;
const CURVE = 46;

/** Axes with their items on one side, and curves between the axes on the other. */
export const MeasurementDiagram: React.FC<Pick<Measurement, "constructs" | "joined"> & { label: string }> = ({ constructs, joined, label }) => {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const id = useId();
  // A long question takes two lines, and then every box is as high.
  const high = constructs.some((c) => c.items.some((i) => inLines(i.name, ITEM.room, 2, 13).length > 1)) ? ITEM.two : ITEM.h;
  const heights = constructs.map((c) => Math.max(AXIS.h, c.items.length * (high + ITEM.gap) - ITEM.gap));
  const tops = heights.map((_, i) => 4 + heights.slice(0, i).reduce((a, h) => a + h + BETWEEN, 0));
  const middle = tops.map((t, i) => t + heights[i] / 2);
  const furthest = Math.max(0, ...joined.map((j) => Math.abs(j.to - j.from)));
  const left = ITEM.w + ARROW;
  const width = left + AXIS.w + (furthest > 0 ? furthest * CURVE + 40 : 4);
  const height = tops[tops.length - 1] + heights[heights.length - 1] + 4;
  // Arabic reads the drawing from the right.
  const x = (v: number) => (ar ? width - v : v);
  const box = (v: number, w: number) => (ar ? width - v - w : v);
  const itemAt = (c: number, i: number) => middle[c] + (i - (constructs[c].items.length - 1) / 2) * (high + ITEM.gap);
  const curves = joined.map((j) => {
    const [a, b] = j.from < j.to ? [j.from, j.to] : [j.to, j.from];
    const out = (b - a) * CURVE;
    // The ends of several curves on one axis stand apart.
    const [y1, y2] = [middle[a] + 6 + (b - a) * 3, middle[b] - 6 - (b - a) * 3];
    return { ...j, y1, y2, out, start: left + AXIS.w + 2 };
  });
  return (
    <svg className="path-diagram" viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: width }} role="img" aria-label={label}>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
        </marker>
      </defs>
      {constructs.map((c, k) =>
        c.items.map((_, i) => (
          <line key={`${k}-${i}`} x1={x(left)} y1={middle[k]} x2={x(ITEM.w + 3)} y2={itemAt(k, i)} stroke="var(--accent)" strokeWidth={1.5} markerEnd={`url(#${id})`} />
        )),
      )}
      {curves.map((j) => (
        <path
          key={`${j.from}-${j.to}`}
          d={`M${x(j.start)} ${j.y1}C${x(j.start + j.out)} ${j.y1} ${x(j.start + j.out)} ${j.y2} ${x(j.start)} ${j.y2}`}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={1.5}
          strokeDasharray={j.clear ? undefined : "6 5"}
          markerStart={`url(#${id})`}
          markerEnd={`url(#${id})`}
        />
      ))}
      {constructs.map((c, k) => (
        <React.Fragment key={k}>
          {c.items.map((item, i) => (
            <React.Fragment key={i}>
              {item.text && (
                <text className="path-number path-number-small" x={x(ITEM.w + 38)} y={itemAt(k, i) + (middle[k] - itemAt(k, i)) * (35 / (ARROW - 3)) + 4} direction="ltr">
                  {item.text}
                </text>
              )}
              <g className="path-box path-item">
                <rect x={box(2, ITEM.w) + 1} y={itemAt(k, i) - high / 2 + 1} width={ITEM.w - 2} height={high - 2} rx={c.axes ? high / 2 : 4} />
                <Words text={item.name} x={box(2, ITEM.w) + (ar ? ITEM.w - 10 : 10)} y={itemAt(k, i)} room={ITEM.room} side={ar ? "right" : "left"} />
              </g>
            </React.Fragment>
          ))}
          <g className="path-box path-construct">
            <rect x={box(left, AXIS.w) + 1} y={middle[k] - AXIS.h / 2 + 1} width={AXIS.w - 2} height={AXIS.h - 2} rx={28} />
            <Words text={c.name} x={box(left, AXIS.w) + AXIS.w / 2} y={middle[k]} {...sizeOfName(c.name, AXIS.w - 26)} />
          </g>
        </React.Fragment>
      ))}
      {curves.map((j) => (
        <text key={`${j.from}-${j.to}`} className="path-number path-number-small" x={x(j.start + 0.75 * j.out)} y={(j.y1 + j.y2) / 2 + 4} direction="ltr">
          {j.text}
        </text>
      ))}
    </svg>
  );
};
