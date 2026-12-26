import React, { useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "../i18n";
import type { DiagramArrow, DiagramNode } from "../types/dataAnalysis";
import { Words } from "./Words";

export const DIAGRAM = { width: 760, height: 430 };
const BOX = { w: 152, h: 56 };
const STEP = 12;

type Point = readonly [x: number, y: number];
type Drag = { type: "move"; id: string; grab: Point; start: Point; moved: boolean } | { type: "link"; from: string; at: Point };

const within = (v: number, size: number, max: number) => Math.round(Math.min(Math.max(v, size / 2 + 2), max - size / 2 - 2));
export const keepInside = (x: number, y: number): Point => [within(x, BOX.w, DIAGRAM.width), within(y, BOX.h, DIAGRAM.height)];

/** A free place for a new box: the middle of the drawing is kept for last. */
export function freePlace(nodes: { x: number; y: number }[]): Point {
  const columns = [380, 215, 545, 90, 670];
  const places = [60, 370, 140, 290, 220].flatMap((y) => columns.map((x): Point => [x, y]));
  const free = places.find(([x, y]) => nodes.every((n) => Math.abs(n.x - x) >= BOX.w + 8 || Math.abs(n.y - y) >= BOX.h + 8));
  return free ?? places[nodes.length % places.length];
}

/** Where the line from the centre of a box towards `to` leaves the box. */
function edge(from: Point, to: Point, gap: number): Point {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const share = Math.min((BOX.w / 2 + gap) / Math.max(Math.abs(dx), 1e-9), (BOX.h / 2 + gap) / Math.max(Math.abs(dy), 1e-9));
  return [from[0] + dx * share, from[1] + dy * share];
}

export interface DiagramEdits {
  onMove: (id: string, x: number, y: number) => void;
  /** Also called for arrows that make no sense; the page decides and explains. */
  onConnect: (from: string, to: string) => void;
  onDeleteNode: (id: string) => void;
  onDeleteArrow: (arrow: DiagramArrow) => void;
}

/**
 * Boxes and arrows. With `edits` it is drawn by hand: drag a box to move it, drag from its dot to another box to
 * draw an arrow, or choose one box and then the other. It does not know what boxes and arrows stand for.
 */
export const DiagramCanvas: React.FC<{
  nodes: DiagramNode[];
  arrows: DiagramArrow[];
  label: string;
  edits?: DiagramEdits;
}> = ({ nodes, arrows, label, edits }) => {
  const { locale, tx } = useI18n();
  const id = useId();
  const svg = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** A box ("V1") or an arrow ("V1>V2"). */
  const [picked, setPicked] = useState<string | null>(null);

  const mirror = (x: number) => (locale === "ar" ? DIAGRAM.width - x : x);
  const boxes = new Map(nodes.map((n) => [n.id, [mirror(n.x), n.y] as Point]));
  const arrowId = (a: DiagramArrow) => `${a.from}>${a.to}`;
  const chosen = nodes.some((n) => n.id === picked) ? picked : null;

  const pointOf = (e: React.PointerEvent): Point => {
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [at.x, at.y];
  };
  const boxAt = ([x, y]: Point) => [...nodes].reverse().find((n) => Math.abs(boxes.get(n.id)![0] - x) <= BOX.w / 2 && Math.abs(boxes.get(n.id)![1] - y) <= BOX.h / 2)?.id;
  const moveTo = (node: string, x: number, y: number) => edits?.onMove(node, ...keepInside(mirror(x), y));
  const pick = (node: string) => {
    if (chosen && chosen !== node) {
      edits?.onConnect(chosen, node);
      setPicked(null);
    } else setPicked(chosen === node ? null : node);
  };

  const start = (e: React.PointerEvent, next: Drag) => {
    if (!edits || e.button !== 0) return;
    e.stopPropagation();
    svg.current?.setPointerCapture(e.pointerId);
    setDrag(next);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const at = pointOf(e);
    if (drag.type === "link") return setDrag({ ...drag, at });
    // A hand that shakes while clicking does not move the box.
    const moved = drag.moved || Math.hypot(at[0] - drag.start[0], at[1] - drag.start[1]) > 4;
    if (moved) moveTo(drag.id, at[0] - drag.grab[0], at[1] - drag.grab[1]);
    if (moved !== drag.moved) setDrag({ ...drag, moved });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    if (drag.type === "move") {
      if (!drag.moved) pick(drag.id);
      return;
    }
    const target = boxAt(pointOf(e));
    if (target && target !== drag.from) {
      edits?.onConnect(drag.from, target);
      setPicked(null);
    }
  };

  const onNodeKey = (e: React.KeyboardEvent, node: string) => {
    const [x, y] = boxes.get(node)!;
    const steps: Record<string, Point> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    if (steps[e.key]) moveTo(node, x + steps[e.key][0], y + steps[e.key][1]);
    else if (e.key === "Enter" || e.key === " ") pick(node);
    else if (e.key === "Delete") edits?.onDeleteNode(node);
    else return;
    e.preventDefault();
  };

  const remove = (key: string, [x, y]: Point, name: string, onRemove: () => void) => (
    <g
      key={key}
      className="diagram-remove"
      role="button"
      aria-label={name}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        setPicked(null);
        onRemove();
      }}
    >
      <circle cx={x} cy={y} r={12} />
      <X x={x - 7} y={y - 7} width={14} height={14} aria-hidden="true" />
    </g>
  );
  const nameOf = (node: string) => nodes.find((n) => n.id === node)?.label ?? "";

  const lines = arrows
    .filter((a) => boxes.has(a.from) && boxes.has(a.to))
    .map((a) => ({ arrow: a, key: arrowId(a), from: edge(boxes.get(a.from)!, boxes.get(a.to)!, 1), to: edge(boxes.get(a.to)!, boxes.get(a.from)!, 3) }));
  const middle = (l: (typeof lines)[number]): Point => [(l.from[0] + l.to[0]) / 2, (l.from[1] + l.to[1]) / 2];
  const pickedLine = lines.find((l) => l.key === picked);
  const pickedBox = chosen ? boxes.get(chosen)! : null;

  return (
    <svg
      ref={svg}
      className={`diagram${edits ? " diagram-edit" : ""}`}
      viewBox={`0 0 ${DIAGRAM.width} ${DIAGRAM.height}`}
      role={edits ? "group" : "img"}
      aria-label={label}
      onPointerDown={() => setPicked(null)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onKeyDown={(e) => e.key === "Escape" && setPicked(null)}
    >
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
        </marker>
      </defs>
      {lines.map(({ arrow, key, from, to }) => (
        <g key={key}>
          <line
            className={`diagram-arrow${arrow.faint ? " is-faint" : ""}${picked === key ? " is-picked" : ""}`}
            x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}
            markerEnd={`url(#${id})`}
          />
          {edits && (
            <line
              className="diagram-grip"
              x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}
              role="button"
              tabIndex={0}
              aria-label={tx(`Arrow from ${nameOf(arrow.from)} to ${nameOf(arrow.to)}`, `سهم من ${nameOf(arrow.from)} إلى ${nameOf(arrow.to)}`)}
              onPointerDown={(e) => {
                e.stopPropagation();
                setPicked(picked === key ? null : key);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") setPicked(key);
                if (e.key === "Delete") edits.onDeleteArrow(arrow);
              }}
            />
          )}
        </g>
      ))}
      {nodes.map((n) => {
        const [x, y] = boxes.get(n.id)!;
        return (
          <g
            key={n.id}
            data-name={n.label}
            className={`diagram-node tone-${n.tone ?? "plain"}${n.dashed ? " is-dashed" : ""}${chosen === n.id ? " is-picked" : ""}`}
            {...(edits && {
              role: "button",
              tabIndex: 0,
              "aria-pressed": chosen === n.id,
              "aria-label": n.note ? `${n.label}: ${n.note}` : n.label,
              onKeyDown: (e: React.KeyboardEvent) => onNodeKey(e, n.id),
              onPointerDown: (e: React.PointerEvent) => {
                const at = pointOf(e);
                start(e, { type: "move", id: n.id, grab: [at[0] - x, at[1] - y], start: at, moved: false });
              },
            })}
          >
            <rect x={x - BOX.w / 2} y={y - BOX.h / 2} width={BOX.w} height={BOX.h} rx={9} />
            <Words className="diagram-text" text={n.label} x={x} y={n.note ? y - 8 : y} room={BOX.w - 16} most={n.note ? 1 : 2} size={13.5} />
            {n.note && <Words className="diagram-text" text={n.note} x={x} y={y + 10} room={BOX.w - 12} most={1} size={12} weight={600} />}
            {edits && (
              <circle className="diagram-dot" cx={x} cy={y + BOX.h / 2} r={7} onPointerDown={(e) => start(e, { type: "link", from: n.id, at: pointOf(e) })}>
                <title>{tx("Drag from here to draw an arrow", "اسحب من هنا لترسم سهمًا")}</title>
              </circle>
            )}
          </g>
        );
      })}
      {lines.map(
        (l) =>
          l.arrow.text && (
            <text key={l.key} className="path-number" x={middle(l)[0]} y={middle(l)[1] + 5} direction="ltr">
              {l.arrow.text}
            </text>
          ),
      )}
      {drag?.type === "link" && (
        <line className="diagram-arrow is-picked" x1={boxes.get(drag.from)?.[0]} y1={(boxes.get(drag.from)?.[1] ?? 0) + BOX.h / 2} x2={drag.at[0]} y2={drag.at[1]} markerEnd={`url(#${id})`} />
      )}
      {edits && !drag && pickedLine && remove(pickedLine.key, middle(pickedLine), tx("Remove this arrow", "احذف هذا السهم"), () => edits.onDeleteArrow(pickedLine.arrow))}
      {edits && !drag && chosen && pickedBox && remove(chosen, [pickedBox[0] + BOX.w / 2 - 4, pickedBox[1] - BOX.h / 2 + 4], tx("Take this box off the map", "احذف هذا المربع من الخريطة"), () => edits.onDeleteNode(chosen))}
    </svg>
  );
};
