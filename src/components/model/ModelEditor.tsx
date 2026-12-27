import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowRightLeft, MoveRight, Trash2, Undo2 } from "lucide-react";
import { Mixed } from "../Mixed";
import { BOX, Named, PART_WIDTH, drawStructure, on, type Point } from "../StructureDiagram";
import { useI18n } from "../../i18n";
import { modelEditorText } from "../../i18n/modelEditor";
import type { Structure } from "../../types/dataAnalysis";
import { turned, whyNoArrow, whyNoEnd, whyNoTurn, withoutArrow, type NoArrow, type Parts } from "../../views/modelEdits";
import "../../styles/model-editor.css";

type Paths = Structure["paths"];
interface Axis {
  name: string;
  /** Nothing measures it yet: it needs items, or two axes that it is made of. */
  needs?: "items" | "axes";
  /** For an axis that is made of axes: they make it up, or are sides of it. Missing where the method has no such choice. */
  madeUp?: boolean;
}
type Ends = readonly [from: number, to: number];
/** `part`: the thin arrow between an axis and one that it is made of, named in this order whichever way it points. */
type Picked = { axis: number } | { arrow: Ends } | { part: Ends };
/** What was done or refused last. `turn`: the arrow that stands in the way and could be turned. */
interface Said {
  text: string;
  no?: boolean;
  turn?: [number, number];
}

const APART = { x: 24, y: 26 };
const MOST_IN_ROW = 3;

/** The model in a narrow place, with the axes that have no arrow yet in rows under it: one below another they would be a drawing without an end. */
export function placeForEditing(count: number, paths: readonly Ends[], fromRight: boolean) {
  const inUse = Array.from({ length: count }, (_, i) => i).filter((i) => paths.some((p) => p.includes(i)));
  const alone = Array.from({ length: count }, (_, i) => i).filter((i) => !inUse.includes(i));
  const drawn = inUse.length > 0 ? drawStructure(inUse.length, paths.map(([from, to]) => ({ from: inUse.indexOf(from), to: inUse.indexOf(to) })), fromRight, "narrow") : null;
  const inRow = Math.min(MOST_IN_ROW, Math.max(1, alone.length));
  const width = Math.max(drawn?.width ?? 0, inRow * (BOX.w + APART.x) - APART.x + 4);
  const left = (drawn?.left ?? 0) - (width - (drawn?.width ?? width)) / 2;
  const top = drawn?.top ?? 0;
  const under = drawn ? top + drawn.height + APART.y : top + 2;
  const boxes: Point[] = Array.from({ length: count }, () => [0, 0]);
  inUse.forEach((axis, i) => (boxes[axis] = drawn!.boxes[i]));
  alone.forEach((axis, i) => {
    const along = 2 + BOX.w / 2 + (i % inRow) * (BOX.w + APART.x);
    boxes[axis] = [fromRight ? left + width - along : left + along, under + BOX.h / 2 + Math.floor(i / inRow) * (BOX.h + APART.y)];
  });
  const rows = Math.ceil(alone.length / inRow);
  const height = (drawn ? drawn.height : 4) + (rows > 0 ? (drawn ? APART.y + 2 : 0) + rows * (BOX.h + APART.y) - APART.y : 0);
  return { boxes, curves: drawn?.arrows.map(({ a, m, b }) => ({ a, m, b })) ?? [], left, top, width, height };
}

/** The part of the drawing that is next in one direction: near, and not far to the side. */
export function nextTo(places: { id: string; at: Point }[], from: Point, [dx, dy]: Point): string | null {
  const ahead = places
    .map(({ id, at: [x, y] }) => ({ id, along: (x - from[0]) * dx + (y - from[1]) * dy, aside: Math.abs((x - from[0]) * dy) + Math.abs((y - from[1]) * dx) }))
    .filter((p) => p.along > 4 && p.aside <= 4 * p.along);
  return ahead.sort((a, b) => a.along + 2 * a.aside - (b.along + 2 * b.aside))[0]?.id ?? null;
}

const WAYS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const axisId = (i: number) => `axis-${i}`;
const arrowId = ([from, to]: Ends) => `arrow-${from}-${to}`;
const partId = ([from, to]: Ends) => `part-${from}-${to}`;
const idOf = (p: Picked) => ("axis" in p ? axisId(p.axis) : "arrow" in p ? arrowId(p.arrow) : partId(p.part));
const sameEnds = (a: Ends, b: Ends) => a[0] === b[0] && a[1] === b[1];
const NONE: Parts = [];

/**
 * The arrows of a model, changed where they are seen. The axes find their places by themselves, and the lists above it change the same model.
 * An arrow that the method cannot calculate is refused at once, with the reason.
 */
export const ModelEditor: React.FC<{
  axes: Axis[];
  paths: Paths;
  /** The axes inside other axes. Seen here, and changed in the lists. */
  parts?: Parts;
  label: string;
  onChange: (paths: Paths) => void;
  /** Takes the last change back, also one that was made in the lists. Missing when there is none. */
  onUndo?: () => void;
  /** Goes to the place where the items of an axis are chosen, or the axes that it is made of. */
  onItems: (axis: number) => void;
}> = ({ axes, paths, parts = NONE, label, onChange, onUndo, onItems }) => {
  const { locale } = useI18n();
  const t = modelEditorText[locale];
  const id = useId();
  const rtl = locale === "ar";
  const [picked, setPicked] = useState<Picked | null>(null);
  const [aiming, setAiming] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  /** Where the keyboard goes once the drawing has changed. */
  const [goTo, setGoTo] = useState<{ id: string } | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (goTo) root.current?.querySelector<HTMLElement | SVGElement>(`[data-at="${goTo.id}"]`)?.focus();
  }, [goTo]);

  const makes = ([of]: Ends) => axes[of]?.madeUp;
  /** The thin arrow goes to the axis where the others make it up. */
  const drawn = (part: Ends): Ends => (makes(part) ? [part[1], part[0]] : part);
  /** Everything that is drawn between two axes, with its ends. */
  const lines = [...paths.map((arrow) => ({ arrow, ends: arrow as Ends })), ...parts.map((part) => ({ part, ends: drawn(part) }))];
  const shape = JSON.stringify(lines.map((l) => l.ends));
  const { boxes, curves, left, top, width, height } = useMemo(() => placeForEditing(axes.length, JSON.parse(shape) as Ends[], rtl), [axes.length, shape, rtl]);
  const nameOf = (i: number) => axes[i]?.name ?? "";
  // The lists may have taken away what was chosen here.
  const axis = picked && "axis" in picked && axes[picked.axis] ? picked.axis : null;
  const arrow = picked && "arrow" in picked && paths.some((p) => sameEnds(p, picked.arrow)) ? picked.arrow : null;
  const part = picked && "part" in picked && parts.some((p) => sameEnds(p, picked.part)) ? picked.part : null;
  const aims = aiming && axis !== null;

  const say = (no: NoArrow, from: number, to: number): Said => {
    if (no.why === "itself") return { no: true, text: t.no.itself };
    if (no.why === "inside") return { no: true, text: [from, to].includes(no.of) ? t.no.part(nameOf(no.of), nameOf(no.axis), makes([no.of, no.axis])) : t.no.inside(nameOf(no.axis), nameOf(no.of)) };
    if (no.why === "circle") return { no: true, text: t.no.circle([...no.way, no.way[0]].map(nameOf).join(rtl ? " ← " : " → ")) };
    if (no.why === "there") return { no: true, text: t.no.there(nameOf(from), nameOf(to)) };
    const canTurn = whyNoTurn(paths, to, from) === null;
    return { no: true, text: [t.no.back(nameOf(from), nameOf(to)), canTurn && t.no.orTurn].filter(Boolean).join(" "), ...(canTurn ? { turn: [to, from] as [number, number] } : {}) };
  };
  const pick = (next: Picked | null) => {
    setPicked(next);
    setAiming(false);
    setSaid(null);
  };
  const aim = (from: number) => {
    const no = whyNoEnd(parts, from);
    if (no) return setSaid(say(no, from, from));
    setAiming(true);
    setSaid(null);
    setGoTo({ id: axisId(from) });
  };
  const connect = (from: number, to: number) => {
    const no = whyNoArrow(paths, from, to, parts);
    if (no) {
      // The next press chooses an axis again, and draws nothing that nobody asked for.
      setAiming(false);
      return setSaid(say(no, from, to));
    }
    onChange([...paths, [from, to]]);
    pick({ axis: from });
    setSaid({ text: t.added(nameOf(from), nameOf(to)) });
    setGoTo({ id: axisId(to) });
  };
  const turn = ([from, to]: Ends) => {
    const no = whyNoTurn(paths, from, to);
    if (no) return setSaid(say(no, to, from));
    onChange(turned(paths, from, to));
    pick({ arrow: [to, from] });
    setSaid({ text: t.turned(nameOf(to), nameOf(from)) });
    setGoTo({ id: arrowId([to, from]) });
  };
  const remove = ([from, to]: Ends) => {
    onChange(withoutArrow(paths, from, to));
    pick(null);
    setSaid({ text: t.removed(nameOf(from), nameOf(to)) });
    setGoTo({ id: axisId(from) });
  };
  const undo = () => {
    if (!onUndo) return;
    onUndo();
    pick(null);
    setSaid({ text: t.undone });
  };

  /** A press on a part of the drawing. With the keyboard, the next step is on the buttons above it. */
  const press = (what: Picked, byKey: boolean) => {
    if ("axis" in what && aims) return connect(axis, what.axis);
    pick(what);
    if (byKey) setGoTo({ id: "act" });
  };
  const middle = (i: number): Point => on(curves[i].a, curves[i].m, curves[i].b, 0.5);
  const onKey = (e: React.KeyboardEvent, what: Picked, at: Point) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === " ") press(what, true);
    else if (WAYS[e.key]) {
      const places = [...boxes.map((p, i) => ({ id: axisId(i), at: p })), ...(aims ? [] : lines.map((l, i) => ({ id: idOf(l), at: middle(i) })))];
      const next = nextTo(places, at, WAYS[e.key]);
      if (next) setGoTo({ id: next });
    } else if (e.key === "Delete" && "arrow" in what) remove(what.arrow);
    else if (e.key === "Delete" && "part" in what) pick(what);
    else return;
    e.preventDefault();
  };
  const onRootKey = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ") undo();
    else if (e.key === "Escape" && picked) {
      setGoTo({ id: idOf(picked) });
      if (aims) setAiming(false);
      else setPicked(null);
      setSaid(null);
    } else return;
    e.preventDefault();
  };

  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const between = ([from, to]: Ends) => <strong className="row-wrap"><Mixed>{nameOf(from)}</Mixed> <Arrow size={15} aria-hidden="true" /> <Mixed>{nameOf(to)}</Mixed></strong>;
  /** What the choice is, or what can be done next. */
  const hint = () => {
    if (part) return t.part(nameOf(part[0]), nameOf(part[1]), makes(part));
    if (axis === null) return [t.start, parts.some((p) => !makes(p)) && t.thin, parts.some(makes) && t.thinUp].filter(Boolean).join(" ");
    const held = whyNoEnd(parts, axis);
    if (aims) return t.aim(nameOf(axis));
    if (held) return say(held, axis, axis).text;
    return { items: t.noItems(nameOf(axis)), axes: t.noAxes(nameOf(axis)), none: t.start }[axes[axis].needs ?? "none"];
  };
  return (
    <div className="stack model-editor" ref={root} onKeyDown={onRootKey}>
      {/* A large model is taller than the window, so what can be done stays in sight. */}
      <div className="stack model-tools">
        <div className="row-wrap" role="group" aria-label={t.tools}>
          {axis !== null && (
            <>
              <strong><Mixed>{nameOf(axis)}</Mixed></strong>
              <button type="button" className="btn btn-sm" data-at={aims ? undefined : "act"} aria-pressed={aims} onClick={() => aim(axis)}>
                <MoveRight size={15} aria-hidden="true" className={rtl ? "is-turned" : undefined} />
                {t.arrowTo}
              </button>
              {aims && <button type="button" className="btn btn-sm" onClick={() => (setAiming(false), setSaid(null))}>{t.cancel}</button>}
              {axes[axis].needs && !aims && <button type="button" className="btn btn-sm" onClick={() => onItems(axis)}>{axes[axis].needs === "axes" ? t.toAxes : t.toItems}</button>}
            </>
          )}
          {arrow && (
            <>
              {between(arrow)}
              <button type="button" className="btn btn-sm" data-at="act" onClick={() => turn(arrow)}>
                <ArrowRightLeft size={15} aria-hidden="true" />
                {t.turn}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => remove(arrow)}>
                <Trash2 size={15} aria-hidden="true" />
                {t.remove}
              </button>
            </>
          )}
          {part && (
            <>
              {between(drawn(part))}
              <button type="button" className="btn btn-sm" data-at="act" onClick={() => onItems(part[0])}>{t.toAxes}</button>
            </>
          )}
          <button type="button" className="btn btn-sm model-undo" aria-disabled={!onUndo} onClick={undo}>
            <Undo2 size={15} aria-hidden="true" />
            {t.undo}
          </button>
        </div>
        <div className="row-wrap" aria-live="polite">
          <p className={said?.no ? "callout callout-warn" : "sheet-meta"}>{said?.text ?? hint()}</p>
          {said?.turn && <button type="button" className="btn btn-sm" onClick={() => turn(said.turn!)}>{t.turn}</button>}
        </div>
      </div>
      <svg className="path-diagram" viewBox={`${left} ${top} ${width} ${height}`} style={{ maxWidth: width }} role="group" aria-label={`${label}. ${t.drawing}`} onClick={() => !aims && pick(null)}>
        <defs>
          <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="var(--accent)" />
          </marker>
        </defs>
        {lines.map((l, i) => {
          const { a, m, b } = curves[i];
          const line = `M${a[0]} ${a[1]}Q${m[0]} ${m[1]} ${b[0]} ${b[1]}`;
          const name = "arrow" in l ? t.arrow(nameOf(l.arrow[0]), nameOf(l.arrow[1])) : t.thinArrow(nameOf(l.part[0]), nameOf(l.part[1]), makes(l.part));
          const is = [arrow && arrowId(arrow), part && partId(part)].includes(idOf(l));
          const width = "part" in l ? PART_WIDTH : is ? 3.5 : 2;
          return (
            <g
              key={idOf(l)}
              className={`model-arrow${is ? " is-on" : ""}`}
              role="button"
              tabIndex={aims ? -1 : 0}
              data-at={idOf(l)}
              aria-pressed={is}
              aria-label={name}
              onClick={(e) => (e.stopPropagation(), aims || press(l, false))}
              onKeyDown={(e) => onKey(e, l, middle(i))}
            >
              <path className="model-reach" d={line} />
              <path d={line} fill="none" stroke="var(--accent)" strokeWidth={width} markerEnd={`url(#${id})`} />
            </g>
          );
        })}
        {boxes.map(([x, y], i) => {
          const cannot = aims && i !== axis && whyNoArrow(paths, axis, i, parts) !== null;
          const empty = { items: t.empty, axes: t.fewAxes, none: "" }[axes[i].needs ?? "none"];
          return (
            <g
              key={i}
              className={`path-box path-construct model-axis${axis === i ? " is-on" : ""}${cannot ? " is-off" : ""}${empty ? " is-empty" : ""}`}
              role="button"
              tabIndex={0}
              data-at={axisId(i)}
              aria-pressed={axis === i}
              aria-disabled={cannot || undefined}
              aria-label={empty ? `${t.axis(nameOf(i))}, ${empty}` : t.axis(nameOf(i))}
              onClick={(e) => (e.stopPropagation(), press({ axis: i }, false))}
              onKeyDown={(e) => onKey(e, { axis: i }, boxes[i])}
            >
              <rect x={x - BOX.w / 2 + 1} y={y - BOX.h / 2 + 1} width={BOX.w - 2} height={BOX.h - 2} rx={28} />
              <Named name={nameOf(i)} note={empty} x={x} y={y} />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
