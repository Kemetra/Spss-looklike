import React, { useId } from "react";
import { useI18n } from "../i18n";
import type { ReportFigure } from "../types/dataAnalysis";
import { BOX, Changes, Named, Rests, bend, joinedRests, on, placeConstructs, placeNumbers, type Point } from "./StructureDiagram";
import { Words, inLines, widthOf } from "./Words";
import "../styles/detail-figures.css";

type Structure = Extract<ReportFigure, { type: "structure" }>;

const ITEM = { w: 122, h: 26, two: 40, gap: 7, room: 106 };
const REACH = 92;
const LINE = 20;
const LIST = 132;
const GAP = { x: 150, y: 24 };
/** Between two axes that a curve may join there has to be room for the curve and its number. */
const FOR_CURVES = 64;

/**
 * The whole model: axes as ovals and items as boxes, with the loading of each item. Items of the first and the last
 * column stand outside, each with its arrow. Between them there is no room for arrows, so the items are a list under the oval.
 */
export const WholeModelDiagram: React.FC<Required<Pick<Structure, "constructs" | "paths" | "items">> & Pick<Structure, "moderations" | "rests"> & { label: string }> = ({ constructs, paths, items, moderations, rests = [], label }) => {
  const { locale } = useI18n();
  const id = useId();
  const ar = locale === "ar";
  const plain = placeConstructs(constructs.length, paths).at;
  const columns = [...new Set(plain.map(([x]) => x))].sort((a, b) => a - b).map((x) => plain.flatMap((p, i) => (p[0] === x ? [i] : [])).sort((a, b) => plain[a][1] - plain[b][1]));
  const last = columns.length - 1;
  const between = rests.length > 0 ? FOR_CURVES : GAP.y;
  const outside = (c: number) => c === 0 || c === last;
  // A long question outside takes two lines, and then every box there is as high.
  const high = items.some(({ list }, i) => (columns[0].includes(i) || columns[last].includes(i)) && list.some((item) => inLines(item.name, ITEM.room, 2, 12.5).length > 1)) ? ITEM.two : ITEM.h;
  const tall = (c: number, i: number) => (outside(c) ? Math.max(BOX.h, items[i].list.length * (high + ITEM.gap) - ITEM.gap) : BOX.h + 8 + items[i].list.length * LINE + 8);
  const whole = columns.map((column, c) => column.reduce((sum, i) => sum + tall(c, i) + between, -between));
  const height = Math.max(...whole) + 4;
  const side = ITEM.w + REACH;
  const width = 2 * side + columns.length * BOX.w + last * GAP.x + 4;
  const at: Point[] = constructs.map(() => [0, 0]);
  const where = constructs.map(() => 0);
  columns.forEach((column, c) => {
    // What is left over goes between the axes, so that a short column still spreads beside a long one.
    const room = Math.min(90, (height - 4 - whole[c]) / (column.length + 1));
    let top = 2 + (height - 4 - whole[c] - room * (column.length - 1)) / 2;
    for (const i of column) {
      at[i] = [2 + side + BOX.w / 2 + c * (BOX.w + GAP.x), top + (outside(c) ? tall(c, i) / 2 : BOX.h / 2)];
      where[i] = c;
      top += tall(c, i) + between + room;
    }
  });
  // Arabic reads the model from the right.
  const x = (v: number) => (ar ? width - v : v);
  const boxes = at.map(([a, b]): Point => [x(a), b]);
  // The lists under the ovals are in the way of an arrow too.
  const lists = at.flatMap(([a, b], i) =>
    outside(where[i]) ? [] : Array.from({ length: Math.ceil((items[i].list.length * LINE + 8) / BOX.h) }, (_, k) => ({ of: i, box: [x(a), b + BOX.h * (k + 1)] as Point })),
  );
  const arrows = paths.map((p) => ({ ...p, ...bend(boxes, p.from, p.to, lists.filter((l) => l.of !== p.from && l.of !== p.to).map((l) => l.box)) }));
  const curves = joinedRests(rests, boxes, arrows, lists.map((l) => l.box));
  const numbers = placeNumbers([...arrows, ...curves], [...boxes, ...lists.map((l) => l.box)]);
  const ys = [...arrows, ...curves].flatMap(({ a, m, b }) => [0.25, 0.5, 0.75].map((s) => on(a, m, b, s)[1]));
  const [top, bottom] = [Math.min(0, ...ys.map((y) => y - 14)), Math.max(height, ...ys.map((y) => y + 14))];
  return (
    <div className="whole-model-room" tabIndex={0} role="group" aria-label={ar ? "النموذج كله بفقراته" : "The whole model with its items"}>
      <svg className="path-diagram whole-model" viewBox={`0 ${top} ${width} ${bottom - top}`} style={{ maxWidth: width }} role="img" aria-label={label}>
        <defs>
          <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="var(--draw)" />
          </marker>
        </defs>
        {arrows.map(({ from, to, clear, a, m, b }) => (
          <path key={`${from}-${to}`} d={`M${a[0]} ${a[1]}Q${m[0]} ${m[1]} ${b[0]} ${b[1]}`} fill="none" stroke="var(--draw)" strokeWidth={2} strokeDasharray={clear ? undefined : "6 5"} markerEnd={`url(#${id})`} />
        ))}
        {constructs.map((_, i) => {
          const { list, makes } = items[i];
          const [cx, cy] = at[i];
          if (!outside(where[i])) {
            return (
              <g key={i} className="path-box model-item" transform={`translate(${boxes[i][0] - LIST / 2} ${cy + BOX.h / 2 + 4})`}>
                <rect x={0.5} y={0.5} width={LIST - 1} height={list.length * LINE + 7} rx={3} />
                {list.map((item, k) => {
                  const y = 4 + (k + 0.5) * LINE;
                  return (
                    <React.Fragment key={k}>
                      <Words text={item.name} x={ar ? LIST - 9 : 9} y={y} room={LIST - 26 - widthOf(item.text, 12.5, 600)} most={1} size={12.5} side={ar ? "right" : "left"} />
                      <Words text={item.text} x={ar ? 9 : LIST - 9} y={y} room={LIST} most={1} size={12.5} weight={600} side={ar ? "left" : "right"} />
                    </React.Fragment>
                  );
                })}
              </g>
            );
          }
          // Outside: before the first axis, and after the last one.
          const way = where[i] === 0 ? -1 : 1;
          const near = cx + way * (BOX.w / 2 + 2);
          const far = cx + way * (BOX.w / 2 + REACH - 3);
          const itemY = (k: number) => cy + (k - (list.length - 1) / 2) * (high + ITEM.gap);
          return (
            <React.Fragment key={i}>
              {list.map((_, k) => (
                <line key={k} x1={x(near)} y1={cy} x2={x(far)} y2={itemY(k)} stroke="var(--draw)" strokeWidth={1.2} markerEnd={makes ? undefined : `url(#${id})`} markerStart={makes ? `url(#${id})` : undefined} />
              ))}
              {list.map((item, k) => {
                const start = cx + way * (BOX.w / 2 + REACH);
                const edge = Math.min(x(start), x(start + way * ITEM.w));
                return (
                  <React.Fragment key={k}>
                    <text className="path-number path-number-small" x={x(far - way * 32)} y={itemY(k) + (cy - itemY(k)) * (32 / (REACH - 5)) + 4} direction="ltr">
                      {item.text}
                    </text>
                    <g className="path-box model-item">
                      <rect x={edge + 0.5} y={itemY(k) - high / 2 + 0.5} width={ITEM.w - 1} height={high - 1} rx={3} />
                      <Words text={item.name} x={edge + (ar ? ITEM.w - 8 : 8)} y={itemY(k)} room={ITEM.room} size={12.5} side={ar ? "right" : "left"} />
                    </g>
                  </React.Fragment>
                );
              })}
            </React.Fragment>
          );
        })}
        {arrows.map(
          ({ from, to, text }, i) =>
            text && (
              <text key={`${from}-${to}`} className="path-number" x={numbers[i][0]} y={numbers[i][1] + 5} direction="ltr">
                {text}
              </text>
            ),
        )}
        <Changes moderations={moderations} arrows={arrows} boxes={boxes} numbers={numbers} marker={id} />
        <Rests rests={rests} curves={curves} numbers={numbers.slice(arrows.length)} marker={id} />
        {boxes.map(([cx, cy], i) => (
          <React.Fragment key={i}>
            <ellipse cx={cx} cy={cy} rx={BOX.w / 2} ry={BOX.h / 2} fill="var(--draw)" />
            <g className="model-oval">
              <Named {...constructs[i]} x={cx} y={cy} room={BOX.w - 30} />
            </g>
          </React.Fragment>
        ))}
      </svg>
    </div>
  );
};
