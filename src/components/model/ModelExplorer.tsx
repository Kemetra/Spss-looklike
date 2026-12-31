import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { ArrowLeft, ArrowRight, Expand, Maximize, Minus, Plus, RotateCcw, Shrink, X } from "lucide-react";
import { ClaimMark } from "../ClaimMark";
import { Mixed } from "../Mixed";
import { useI18n } from "../../i18n";
import { numbersInPlace } from "../../i18n/direction";
import type { Estimate, Fact, ModelView } from "../../views/modelView";
import { productName } from "../../views/plsModeratedReport";
import { inLines, sizeOfName } from "../Words";
import { smallestLetters, svgFile } from "../pictureFile";
import { SaveDrawing } from "../SaveDrawing";
import { useRoom } from "../useRoom";
import { boundsOf, joinBeside, joinedCurve, placeChanges, placeLabels, placeModel, route, toItem, type Box, type Curve, type ModelLayout } from "./layout";
import "../../styles/explorer.css";

type Written = "estimate" | "interval" | "p" | "t";
type Picked = { what: "axis"; i: number } | { what: "arrow"; i: number } | { what: "route"; i: number } | { what: "joined"; i: number } | { what: "change"; i: number } | null;
const same = (a: Picked, b: Picked) => a?.what === b?.what && a?.i === b?.i;

const LEAST = 0.25;
const MOST = 3;
const DIGIT = 7.7;
const d = ({ a, m, b }: Curve) => `M${a[0]} ${a[1]}Q${m[0]} ${m[1]} ${b[0]} ${b[1]}`;

/** "Ease 1: The platform is easy to use" is "Ease 1" where there is room for a few letters only. */
function shortNames(names: string[], letters: number): string[] {
  const heads = names.map((n) => /^([^:：]{1,14})[:：]/.exec(n)?.[1].trim() ?? n);
  const chosen = new Set(heads).size === names.length ? heads : names;
  // The end stays, since that is where "Satisfaction 1" and "Satisfaction 2" differ.
  return chosen.map((n) => (n.length > letters ? `${n.slice(0, letters - 3).trimEnd()}…${n.slice(-2)}` : n));
}

/** Where the interval of an estimate stands. Null: it was not calculated. */
const apart = ({ low, high }: Estimate) => (low && high ? low.value > 0 || high.value < 0 : null);

/** An estimate with its interval, as it is drawn under the first sentence of a result. */
const Interval: React.FC<{ of: Estimate; percent?: number; clear?: boolean }> = ({ of: { value, low, high }, percent = 95, clear }) => {
  if (value === null || !low || !high) return null;
  // The signs before and after keep the line from left to right on an Arabic page.
  return <ClaimMark claim={{ value, low: low.value, high: high.value, none: 0, clear, text: `\u200e${percent}% CI [${low.text}, ${high.text}]\u200e` }} />;
};

/** A box with a line in a file, where the paper is white. On the ground of the page it stands without one. */
const ItemBox: React.FC<Box> = ({ x, y, w, h }) => (
  <>
    <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={3} fill="var(--surface-paper)" stroke="var(--border-strong)" />
    <rect data-screen="" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={3} fill="var(--surface-paper)" stroke="var(--surface-paper)" />
  </>
);

/** What stands behind a number, so that no line runs through it: paper in a file, the ground on the page. */
const Behind: React.FC<Box> = ({ x, y, w, h }) => (
  <>
    <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={3} fill="var(--surface-paper)" />
    <rect data-screen="" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={3} fill="var(--surface-canvas)" />
  </>
);

const Facts: React.FC<{ facts: Fact[] }> = ({ facts }) => {
  if (facts.length === 0) return null;
  return (
    <dl className="xp-facts">
      {facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>
            <bdi dir="ltr">
              {f.value}
              {f.mark === "low" ? " ▾" : f.mark === "high" ? " ▴" : ""}
            </bdi>
          </dd>
          {f.guide && <dd className="xp-guide">{f.guide}</dd>}
        </div>
      ))}
    </dl>
  );
};

/** The drawing of a model, to look into: it can be moved and made larger, every axis and arrow shows its numbers, and it can be saved as it stands. */
export const ModelExplorer: React.FC<{ view: ModelView; name: string }> = ({ view, name }) => {
  const { locale, dir, tx } = useI18n();
  const rtl = dir === "rtl";
  const id = useId();
  const structural = view.arrows.length > 0;
  const [layout, setLayout] = useState<ModelLayout>(structural ? "structural" : "measurement");
  const [written, setWritten] = useState<Written>("estimate");
  const [picked, setPicked] = useState<Picked>(null);
  const [over, setOver] = useState<Picked>(null);
  const [moved, setMoved] = useState<Record<string, Record<number, [number, number]>>>({});
  const [zoom, setZoom] = useState<{ k: number; x: number; y: number } | null>(null);
  const [large, setLarge] = useState(false);
  const drawing = useRef<SVGSVGElement | null>(null);
  const content = useRef<SVGGElement | null>(null);

  const [measure, space] = useRoom<HTMLDivElement>();
  const room = { w: Math.max(200, space?.w ?? 640), h: Math.max(200, space?.h ?? 420) };

  // ---- Where everything stands
  const joined = useMemo(() => view.joined.flatMap((j, i) => (Boolean(j.rest) === (layout !== "measurement") ? [{ ...j, i }] : [])), [layout, view]);
  const shape = useMemo(() => ({ items: view.axes.map((a) => a.items.length), arrows: view.arrows, beside: view.joined.some((j) => j.rest) }), [view]);
  const base = useMemo(() => placeModel(shape, layout, rtl, joined.length > 0), [shape, layout, rtl, joined.length]);
  const shifts = moved[layout];
  const { axes, items } = useMemo(() => {
    const shift = (box: Box, i: number): Box => (shifts?.[i] ? { ...box, x: box.x + shifts[i][0], y: box.y + shifts[i][1] } : box);
    return { axes: base.axes.map(shift), items: base.items.map((list, i) => list.map((b) => shift(b, i))) };
  }, [base, shifts]);
  const arrows = useMemo(() => (layout === "measurement" ? [] : view.arrows), [layout, view]);
  const sayArrow = (a: ModelView["arrows"][number]) => {
    const { estimate: e } = a;
    if (written === "p") return a.p ? (a.p.startsWith("<") ? `p ${a.p}` : `p = ${a.p}`) : "";
    if (written === "t") return a.t ? `t = ${a.t}` : "";
    return written === "interval" && e.low && e.high ? `${e.text} [${e.low.text}, ${e.high.text}]` : e.text;
  };
  const words = arrows.map(sayArrow);
  const curves = useMemo(() => {
    const inTheWay = (from: number, to: number) => [...axes.filter((_, i) => i !== from && i !== to), ...items.flat()];
    return arrows.map((a) => route(axes[a.from], axes[a.to], inTheWay(a.from, a.to)));
  }, [arrows, axes, items]);
  const arcs = useMemo(
    () => joined.map((j) => (j.rest ? joinBeside(axes[j.from], axes[j.to], [...axes.filter((_, i) => i !== j.from && i !== j.to), ...items.flat()], curves) : joinedCurve(axes[j.from], axes[j.to], rtl))),
    [joined, axes, items, curves, rtl],
  );
  const texts = [...words, ...joined.map((j) => j.text)];
  const labels = placeLabels([...curves, ...arcs].map((curve, i) => ({ curve, w: texts[i].length * DIGIT + 8 })), [...axes, ...items.flat()]);
  const changes = layout === "measurement" ? [] : view.changes;
  const bends = placeChanges(changes, arrows.map((a, i) => ({ ...a, ...curves[i] })), axes, labels, items.flat());
  const changeLabels = placeLabels(bends.map((curve, i) => ({ curve, w: changes[i].estimate.text.length * DIGIT + 4 })), [...axes, ...items.flat(), ...labels]);
  const frame = boundsOf([...axes, ...items.flat(), ...labels, ...changeLabels], [...curves, ...arcs], 16);

  // ---- Moving and making larger
  const fitted = Math.min(room.w / frame.w, room.h / frame.h, 1.2);
  const shown = zoom ?? { k: fitted, x: (room.w - frame.w * fitted) / 2 - frame.x * fitted, y: (room.h - frame.h * fitted) / 2 - frame.y * fitted };
  const zoomBy = (factor: number, cx = room.w / 2, cy = room.h / 2) => {
    const k = Math.min(MOST, Math.max(LEAST, shown.k * factor));
    setZoom({ k, x: cx - ((cx - shown.x) / shown.k) * k, y: cy - ((cy - shown.y) / shown.k) * k });
  };
  const wheel = useRef(zoomBy);
  useEffect(() => {
    wheel.current = zoomBy;
  });
  // The wheel moves the page. With Ctrl, or where the drawing is the whole page, it makes the drawing larger. React listens too late to keep the page still.
  const listen = useCallback(
    (el: SVGSVGElement | null) => {
      drawing.current = el;
      if (!el) return;
      el.addEventListener(
        "wheel",
        (e) => {
          if (!e.ctrlKey && !el.closest("dialog")) return;
          e.preventDefault();
          const box = el.getBoundingClientRect();
          wheel.current(Math.exp(-e.deltaY * 0.0016), e.clientX - box.left, e.clientY - box.top);
        },
        { passive: false },
      );
    },
    [],
  );

  const drag = (e: React.PointerEvent, axis?: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const from = { x: e.clientX, y: e.clientY };
    const [start, was] = [shown, axis === undefined ? null : (shifts?.[axis] ?? [0, 0])];
    let far = false;
    const move = (m: PointerEvent) => {
      const [dx, dy] = [m.clientX - from.x, m.clientY - from.y];
      if (!far && Math.hypot(dx, dy) < 5) return;
      far = true;
      if (was && axis !== undefined) setMoved((all) => ({ ...all, [layout]: { ...all[layout], [axis]: [was[0] + dx / start.k, was[1] + dy / start.k] } }));
      else setZoom({ k: start.k, x: start.x + dx, y: start.y + dy });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      // A click on nothing lets go of what was picked. Moving something is no click.
      if (!far && axis === undefined) setPicked(null);
      if (far) {
        const noClick = (c: MouseEvent) => c.stopPropagation();
        window.addEventListener("click", noClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener("click", noClick, { capture: true }), 0);
      }
      window.setTimeout(() => (dragged.current = false), 0);
      dragged.current = far;
    };
    // The place of an axis is kept while it moves, so that the drawing does not run away under the pointer.
    if (axis !== undefined && !zoom) setZoom(shown);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const dragged = useRef(false);
  const pick = (what: Picked) => {
    if (!dragged.current) setPicked(same(picked, what) ? null : what);
  };

  const onKeys = (e: React.KeyboardEvent) => {
    const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (e.key === "Escape" && picked && !large) setPicked(null);
    else if (e.key === "+" || e.key === "=") zoomBy(1.2);
    else if (e.key === "-") zoomBy(1 / 1.2);
    else if (e.key === "0") setZoom(null);
    else if (by && e.altKey && picked?.what === "axis") {
      const was = shifts?.[picked.i] ?? [0, 0];
      setMoved((all) => ({ ...all, [layout]: { ...all[layout], [picked.i]: [was[0] + by[0] * 12, was[1] + by[1] * 12] } }));
    } else if (by && e.target === e.currentTarget) setZoom({ ...shown, x: shown.x - by[0] * 40, y: shown.y - by[1] * 40 });
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ---- What belongs to what is pointed at
  // What was chosen stays lit under the pointer. A route in the list is the exception: it is shown while it is read.
  const light = over?.what === "route" ? over : (picked ?? over);
  const lit = useMemo(() => {
    if (!light) return null;
    const lines = view.arrows.flatMap((a, i) => {
      if (light.what === "axis") return a.from === light.i || a.to === light.i ? [i] : [];
      if (light.what === "arrow") return light.i === i ? [i] : [];
      if (light.what === "change") {
        const { from, by, to } = view.changes[light.i];
        return a.to === to && (a.from === from || a.from === by) ? [i] : [];
      }
      if (light.what !== "route") return [];
      const { through } = view.routes[light.i];
      return through.some((n, k) => n === a.from && through[k + 1] === a.to) ? [i] : [];
    });
    const pairs = view.joined.flatMap((j, i) => ((light.what === "joined" && light.i === i) || (light.what === "axis" && (j.from === light.i || j.to === light.i)) ? [i] : []));
    const bent = view.changes.flatMap((c, i) => ((light.what === "change" && light.i === i) || (light.what === "axis" && c.by === light.i) || (light.what === "arrow" && view.arrows[light.i].from === c.from && view.arrows[light.i].to === c.to) ? [i] : []));
    const ends = [...lines.map((i) => view.arrows[i]), ...pairs.map((i) => view.joined[i])].flatMap((a) => [a.from, a.to]).concat(bent.map((i) => view.changes[i].by));
    return { bent: new Set(bent), lines: new Set(lines), pairs: new Set(pairs), axes: new Set(light.what === "axis" ? [light.i, ...ends] : ends) };
  }, [light, view]);
  const dim = (on: boolean | undefined) => (lit && !on ? "is-dim" : "");

  // ---- Files
  const take = async () => {
    if (!drawing.current || !content.current) throw new Error("nothing to save");
    const [was, wasOver] = [picked, over];
    // Nothing is faded in a file.
    flushSync(() => {
      setPicked(null);
      setOver(null);
    });
    try {
      return await svgFile(drawing.current, name, frame, content.current);
    } finally {
      setPicked(was);
      setOver(wasOver);
    }
  };

  // ---- Words
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  const chain = (through: number[]) => (
    <span className="xp-chain">
      {through.map((n, k) => (
        <React.Fragment key={k}>
          {k > 0 && <Arrow size={14} aria-hidden="true" />}
          <Mixed>{view.axes[n].name}</Mixed>
        </React.Fragment>
      ))}
    </span>
  );
  const interval = (e: Estimate) => (e.low && e.high ? `[${e.low.text}, ${e.high.text}]` : "");
  const DISAGREE = tx("The p-value and the interval do not agree here. Report both, and call the evidence weak.", "القيمة الاحتمالية وفترة الثقة لا تتفقان هنا. اذكر الاثنتين، وصف الدليل بأنه ضعيف.");
  const evidence = (clear: boolean, e: Estimate) => {
    // Without an interval, only the p-value can say something.
    if (view.byP && e.low && e.high) {
      if (!clear) return tx("Not enough evidence of a relationship at the 5% level, by the p-value. This does not prove that there is none.", "لا توجد أدلة كافية على العلاقة عند مستوى 5% حسب القيمة الاحتمالية. وهذا لا يثبت عدم وجودها.");
      return (e.value ?? 0) < 0 ? tx("There is evidence of a negative relationship at the 5% level, by the p-value.", "توجد أدلة على علاقة عكسية عند مستوى 5% حسب القيمة الاحتمالية.") : tx("There is evidence of a positive relationship at the 5% level, by the p-value.", "توجد أدلة على علاقة طردية عند مستوى 5% حسب القيمة الاحتمالية.");
    }
    if (!e.low || !e.high) {
      if (!clear) return tx("Not enough evidence of a relationship, by the p-value alone: no interval was calculated. This does not prove that there is none.", "لا توجد أدلة كافية على العلاقة حسب القيمة الاحتمالية وحدها، فلم تُحسب فترة ثقة. وهذا لا يثبت عدم وجودها.");
      return (e.value ?? 0) < 0 ? tx("There is evidence of a negative relationship, by the p-value alone: no interval was calculated.", "توجد أدلة على علاقة عكسية حسب القيمة الاحتمالية وحدها، فلم تُحسب فترة ثقة.") : tx("There is evidence of a positive relationship, by the p-value alone: no interval was calculated.", "توجد أدلة على علاقة طردية حسب القيمة الاحتمالية وحدها، فلم تُحسب فترة ثقة.");
    }
    const away = apart(e);
    if (clear && away) return (e.value ?? 0) < 0 ? tx("There is evidence of a negative relationship: the whole interval is below zero.", "توجد أدلة على علاقة عكسية: الفترة كلها أقل من الصفر.") : tx("There is evidence of a positive relationship: the whole interval is above zero.", "توجد أدلة على علاقة طردية: الفترة كلها أعلى من الصفر.");
    if (clear !== away) return DISAGREE;
    return tx("Not enough evidence of a relationship: the interval includes zero. This does not prove that there is none.", "لا توجد أدلة كافية على العلاقة، فالفترة تضم الصفر. وهذا لا يثبت عدم وجودها.");
  };
  const changeName = (c: ModelView["changes"][number]) => productName([c.from, c.by, c.to].map((n) => view.axes[n].name), locale);
  const says = (a: ModelView["arrows"][number]) => `${view.axes[a.from].name} ${tx("to", "إلى")} ${view.axes[a.to].name}: ${a.estimate.text}${interval(a.estimate) && `, ${view.percent ?? 95}% CI ${interval(a.estimate)}`}`;
  const press = (what: Picked) => ({
    tabIndex: 0,
    role: "button",
    "aria-pressed": same(picked, what),
    onClick: () => pick(what),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      e.stopPropagation();
      setPicked(same(picked, what) ? null : what);
    },
    onPointerEnter: () => setOver(what),
    onPointerLeave: () => setOver(null),
    onFocus: () => setOver(null),
  });
  const head = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (picked) head.current?.querySelector("h3")?.scrollIntoView?.({ block: "nearest" });
  }, [picked]);
  /** Whole where the interval leaves out zero. Without an interval, or with one of another level than the test, p has to say it. */
  const whole = (a: Pick<ModelView["arrows"][number], "clear" | "estimate">) => (view.byP ? null : apart(a.estimate)) ?? a.clear;
  const wide = layout === "measurement";
  const itemWords = view.axes.map((a) => shortNames(a.items.map((x) => x.name), wide ? 32 : 11));

  const canvas = (
    <div ref={measure} className="xp-canvas" tabIndex={0} role="group" aria-label={tx("The drawing of the model. Arrow keys move it, plus and minus change its size, and 0 shows all of it.", "رسم النموذج. الأسهم تحركه، وعلامتا + و- تغيران حجمه، و0 يعرضه كله.")} onKeyDown={onKeys}>
      <svg ref={listen} width={room.w} height={room.h} onPointerDown={(e) => drag(e)}>
        <g ref={content} transform={`translate(${shown.x} ${shown.y}) scale(${shown.k})`} fontFamily="var(--font-read)">
          <defs>
            {["", "-minus"].map((k) => (
              <marker key={k} id={`${id}${k}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerUnits="userSpaceOnUse" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
                <path d="M0 0.6L10 5L0 9.4z" fill={k ? "var(--minus)" : "var(--draw)"} />
              </marker>
            ))}
          </defs>
          {items.map((list, i) =>
            list.map((box, k) => {
              const line = toItem(axes[i], box, base.row[i]);
              const { loading } = view.axes[i].items[k];
              // Near the item, where the lines have gone apart.
              const s = 0.6;
              const [x, y] = [line.a[0] + (line.b[0] - line.a[0]) * s, line.a[1] + (line.b[1] - line.a[1]) * s];
              return (
                <g key={`${i}-${k}`} className={`xp-item ${dim(lit?.axes.has(i) && light?.what === "axis")}`}>
                  <path d={d(line)} stroke="var(--draw)" strokeWidth={1.2} fill="none" markerEnd={view.axes[i].makes ? undefined : `url(#${id})`} markerStart={view.axes[i].makes ? `url(#${id})` : undefined} />
                  {loading.text && (
                    <>
                      <Behind x={x} y={y} w={38} h={18} />
                      <text x={x} y={y + 4.5} textAnchor="middle" direction="ltr" fontSize={12.5} fontWeight={600} fill="var(--text-primary)">
                        {loading.text}
                      </text>
                    </>
                  )}
                  <ItemBox {...box} />
                  <text x={wide ? box.x + (rtl ? 1 : -1) * (box.w / 2 - 9) : box.x} y={box.y + 4.5} textAnchor={wide ? "start" : "middle"} direction={dir} fontSize={13} fill="var(--text-primary)">
                    {numbersInPlace(itemWords[i][k])}
                    <title>{numbersInPlace(view.axes[i].items[k].name)}</title>
                  </text>
                </g>
              );
            }),
          )}
          {arrows.map((a, i) => {
            const minus = (a.estimate.value ?? 0) < 0;
            return (
              <g key={`${a.from}-${a.to}`} className={`xp-line ${dim(lit?.lines.has(i))} ${picked?.what === "arrow" && picked.i === i ? "is-on" : ""}`} aria-label={says(a)} {...press({ what: "arrow", i })} onPointerDown={(e) => e.stopPropagation()}>
                <path data-screen="" className="xp-reach" d={d(curves[i])} />
                <path d={d(curves[i])} fill="none" stroke={minus ? "var(--minus)" : "var(--draw)"} strokeWidth={2} strokeDasharray={whole(a) ? undefined : "7 5"} markerEnd={`url(#${id}${minus ? "-minus" : ""})`} />
              </g>
            );
          })}
          {joined.map((j, i) => (
            <g key={`j${j.from}-${j.to}`} className={`xp-line ${dim(lit?.pairs.has(j.i))} ${picked?.what === "joined" && picked.i === j.i ? "is-on" : ""}`} aria-label={`${view.axes[j.from].name} ↔ ${view.axes[j.to].name}: ${j.text}`} {...press({ what: "joined", i: j.i })} onPointerDown={(e) => e.stopPropagation()}>
              <path data-screen="" className="xp-reach" d={d(arcs[i])} />
              <path d={d(arcs[i])} fill="none" stroke="var(--draw)" strokeWidth={2} strokeDasharray={j.clear ? undefined : "7 5"} markerEnd={`url(#${id})`} markerStart={`url(#${id})`} />
            </g>
          ))}
          {labels.map(
            (box, i) =>
              texts[i] && (
                <g key={i} className={`xp-number ${dim(i < arrows.length ? lit?.lines.has(i) : lit?.pairs.has(joined[i - arrows.length].i))}`}>
                  <Behind {...box} />
                  <text x={box.x} y={box.y + 5} textAnchor="middle" direction="ltr" fontSize={14.5} fontWeight={650} fill="var(--text-primary)">
                    {texts[i]}
                  </text>
                </g>
              ),
          )}
          {changes.map((c, i) => {
            const box = changeLabels[i];
            return (
              <g key={`c${i}`} className={`xp-line xp-change ${dim(lit?.bent.has(i))} ${picked?.what === "change" && picked.i === i ? "is-on" : ""}`} aria-label={`${changeName(c)}: ${c.estimate.text}`} {...press({ what: "change", i })} onPointerDown={(e) => e.stopPropagation()}>
                <path data-screen="" className="xp-reach" d={d(bends[i])} />
                <path d={d(bends[i])} fill="none" stroke="var(--draw)" strokeWidth={1.3} strokeDasharray={whole(c) ? undefined : "7 5"} markerEnd={`url(#${id})`} />
                <Behind {...box} />
                <text x={box.x} y={box.y + 4.5} textAnchor="middle" direction="ltr" fontSize={13} fontWeight={600} fill="var(--text-primary)">
                  {c.estimate.text}
                </text>
              </g>
            );
          })}
          {axes.map((box, i) => {
            const a = view.axes[i];
            const { size, room } = sizeOfName(a.name, box.w - 34, 600);
            const lines = inLines(a.name, room, 2, size, 600);
            const all = lines.length + (a.r2 && !wide ? 1 : 0);
            return (
              <g key={i} className={`xp-axis ${dim(lit?.axes.has(i))} ${picked?.what === "axis" && picked.i === i ? "is-on" : ""}`} aria-label={`${a.name}${a.r2 ? `, R² = ${a.r2}` : ""}`} {...press({ what: "axis", i })} onPointerDown={(e) => drag(e, i)}>
                <ellipse cx={box.x} cy={box.y} rx={box.w / 2} ry={box.h / 2} fill="var(--draw-soft)" stroke="var(--draw)" strokeWidth={1.6} />
                <ellipse data-screen="" cx={box.x} cy={box.y} rx={box.w / 2} ry={box.h / 2} fill="var(--surface-paper)" stroke="var(--surface-paper)" strokeWidth={1.6} />
                {lines.map((line, n) => (
                  <text key={n} x={box.x} y={box.y + 5 + (n - (all - 1) / 2) * 18} textAnchor="middle" direction={dir} fontSize={size} fontWeight={600} fill="var(--text-primary)">
                    {numbersInPlace(line)}
                  </text>
                ))}
                {a.r2 && !wide && (
                  <text x={box.x} y={box.y + 5 + (lines.length - (all - 1) / 2) * 18} textAnchor="middle" direction="ltr" fontSize={12.5} fill="var(--text-secondary)">
                    {`R² = ${a.r2}`}
                  </text>
                )}
                <title>{numbersInPlace(a.name)}</title>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="xp-zoom" role="group" aria-label={tx("Size of the drawing", "حجم الرسم")}>
        <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label={tx("Smaller", "أصغر")} title={tx("Smaller", "أصغر")}>
          <Minus size={16} aria-hidden="true" />
        </button>
        <span dir="ltr">{Math.round(shown.k * 100)}%</span>
        <button type="button" onClick={() => zoomBy(1.2)} aria-label={tx("Larger", "أكبر")} title={tx("Larger", "أكبر")}>
          <Plus size={16} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setZoom(null)} aria-label={tx("Show all of it", "اعرضه كله")} title={tx("Show all of it", "اعرضه كله")}>
          <Maximize size={15} aria-hidden="true" />
        </button>
        {shifts && (
          <button type="button" onClick={() => (setMoved((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== layout))), setZoom(null))} aria-label={tx("Put the axes back in place", "أعد المحاور إلى أماكنها")} title={tx("Put the axes back in place", "أعد المحاور إلى أماكنها")}>
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );

  const axis = picked?.what === "axis" ? view.axes[picked.i] : null;
  const arrow = picked?.what === "arrow" ? view.arrows[picked.i] : null;
  const change = picked?.what === "change" ? view.changes[picked.i] : null;
  const changedBy = arrow ? view.changes.filter((c) => c.from === arrow.from && c.to === arrow.to).map((c) => view.axes[c.by].name) : [];
  const path = picked?.what === "route" ? view.routes[picked.i] : null;
  const pair = picked?.what === "joined" ? view.joined[picked.i] : null;
  const effects = (list: { arrow: ModelView["arrows"][number]; i: number }[], title: string, other: "from" | "to") =>
    list.length > 0 && (
      <>
        <h4>{title}</h4>
        <ul className="xp-list">
          {list.map(({ arrow: a, i }) => (
            <li key={i}>
              <button type="button" onClick={() => setPicked({ what: "arrow", i })}>
                <Mixed>{view.axes[a[other]].name}</Mixed>
                <span dir="ltr">{a.estimate.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  const numbered = view.arrows.map((a, i) => ({ arrow: a, i }));
  const routesOf = (keep: (through: number[]) => boolean) => view.routes.map((r, i) => ({ r, i })).filter(({ r }) => keep(r.through));
  const routeList = (list: ReturnType<typeof routesOf>, title: string) =>
    list.length > 0 && (
      <>
        <h4>{title}</h4>
        <ul className="xp-list">
          {list.map(({ r, i }) => (
            <li key={i}>
              <button type="button" onClick={() => setPicked({ what: "route", i })} onPointerEnter={() => setOver({ what: "route", i })} onPointerLeave={() => setOver(null)}>
                {chain(r.through)}
                <span dir="ltr">{r.estimate.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </>
    );
  const large95 = (e: Estimate) => (
    <p className="xp-large" dir="ltr">
      <strong>{e.text}</strong>
    </p>
  );

  const inspector = (
    <aside ref={head} className="xp-inspector" aria-label={tx("Numbers of what is chosen", "أرقام ما تختاره")} aria-live="polite">
      {picked && (
        <button type="button" className="xp-close" onClick={() => setPicked(null)} aria-label={tx("Back to the whole model", "ارجع إلى النموذج كله")} title={tx("Back to the whole model", "ارجع إلى النموذج كله")}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
      {arrow && (
        <>
          <h3>{chain([arrow.from, arrow.to])}</h3>
          <p className="xp-kind">{tx("Standardized coefficient", "المعامل المعياري")}</p>
          {large95(arrow.estimate)}
          <Interval percent={view.percent} of={arrow.estimate} clear={view.byP ? arrow.clear : undefined} />
          <p className="xp-says">{evidence(arrow.clear, arrow.estimate)}</p>
          {changedBy.length > 0 && (
            <p className="xp-says">
              {tx("This is its strength at the average of what may change it:", "هذه قوته عند متوسط ما قد يغيّره:")} <Mixed>{changedBy.join(tx(", ", "، "))}</Mixed>
            </p>
          )}
          <Facts facts={arrow.facts} />
          {routeList(routesOf((t) => t.some((n, k) => n === arrow.from && t[k + 1] === arrow.to)), tx("Indirect effects through this arrow", "علاقات غير مباشرة تمر بهذا السهم"))}
        </>
      )}
      {change && (
        <>
          <h3>
            <Mixed>{changeName(change)}</Mixed>
          </h3>
          <p className="xp-kind">{tx("How much the arrow changes for one standard deviation of the moderator", "مقدار تغير السهم عند زيادة المعدِّل انحرافًا معياريًا واحدًا")}</p>
          {large95(change.estimate)}
          <Interval percent={view.percent} of={change.estimate} clear={view.byP ? change.clear : undefined} />
          <p className="xp-says">
            {change.clear !== whole(change)
              ? DISAGREE
              : !change.clear
              ? tx("Not enough evidence that the strength of the arrow changes. This does not prove that it stays the same.", "لا توجد أدلة كافية على أن قوة السهم تتغير. وهذا لا يثبت أنها ثابتة.")
              : (change.estimate.value ?? 0) > 0
                ? tx("There is evidence that the coefficient of the arrow rises as the moderator rises.", "توجد أدلة على أن معامل السهم يزيد كلما ارتفع المتغير المعدِّل.")
                : tx("There is evidence that the coefficient of the arrow falls as the moderator rises.", "توجد أدلة على أن معامل السهم يقل كلما ارتفع المتغير المعدِّل.")}
          </p>
          <Facts facts={change.facts} />
        </>
      )}
      {path && (
        <>
          <h3>{chain(path.through)}</h3>
          <p className="xp-kind">{tx("Indirect effect, standardized", "الأثر غير المباشر المعياري")}</p>
          {large95(path.estimate)}
          <Interval percent={view.percent} of={path.estimate} clear={path.clear} />
          <p className="xp-says">
            {!path.estimate.low || !path.estimate.high
              ? tx("No interval was calculated for this indirect relationship, so there is nothing to judge it by.", "لم تُحسب فترة ثقة لهذه العلاقة غير المباشرة، فلا يوجد ما نحكم به عليها.")
              : path.clear !== undefined
              ? evidence(path.clear, path.estimate)
              : apart(path.estimate)
              ? tx("The interval of this indirect relationship does not include zero.", "فترة هذه العلاقة غير المباشرة لا تضم الصفر.")
              : tx("Not enough evidence of an indirect relationship: the interval includes zero. This does not prove that there is none.", "لا توجد أدلة كافية على علاقة غير مباشرة، فالفترة تضم الصفر. وهذا لا يثبت عدم وجودها.")}
          </p>
        </>
      )}
      {pair && (
        <>
          <h3>
            <Mixed>{view.axes[pair.from].name}</Mixed> ↔ <Mixed>{view.axes[pair.to].name}</Mixed>
          </h3>
          <p className="xp-large" dir="ltr">
            <strong>{pair.text}</strong>
          </p>
          <p className="xp-says">{pair.rest ? tx("The correlation of what the arrows leave unexplained in the two axes. Where it is clear, they share something outside the model, or one leads to the other.", "ارتباط ما لم تفسّره الأسهم في المحورين. فإذا كان واضحًا، فبينهما شيء مشترك خارج النموذج، أو أن أحدهما يؤدي إلى الآخر.") : tx("The correlation of the two axes, without the error of their items.", "ارتباط المحورين ببعضهما بعد استبعاد خطأ قياس الفقرات.")}</p>
        </>
      )}
      {axis && picked && (
        <>
          <h3>
            <Mixed>{axis.name}</Mixed>
          </h3>
          <Facts facts={axis.facts} />
          {effects(numbered.filter(({ arrow: a }) => a.to === picked.i), tx("What leads to it", "ما يؤدي إليه"), "from")}
          {effects(numbered.filter(({ arrow: a }) => a.from === picked.i), tx("What it leads to", "ما يؤدي هو إليه"), "to")}
          <h4>{axis.makes ? tx("Its items and their weights", "فقراته وأوزانها") : tx("Its items and their loadings", "فقراته وتشبعاتها")}</h4>
          <ul className="xp-items">
            {axis.items.map((x) => (
              <li key={x.name}>
                <Mixed>{x.name}</Mixed>
                <span dir="ltr">{x.loading.text}</span>
                <span className="xp-bar" aria-hidden="true">
                  <span style={{ width: `${100 * Math.min(1, Math.abs(x.loading.value ?? 0))}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!picked && (
        <>
          <h3 className="sr-only">{tx("The whole model", "النموذج كله")}</h3>
          <p className="xp-hint">{tx("Press an axis or an arrow to read its numbers. An axis can be moved.", "اضغط على محور أو سهم لتقرأ أرقامه. ويمكنك تحريك أي محور من مكانه.")}</p>
          {view.fit.length > 0 && (
            <>
              <h4>{tx("How well the model fits", "مطابقة النموذج للبيانات")}</h4>
              <Facts facts={view.fit} />
            </>
          )}
          {routeList(routesOf(() => true), tx("Indirect relationships", "العلاقات غير المباشرة"))}
          <ul className="xp-legend">
            {structural && (
              <>
                <li>
                  <svg viewBox="0 0 34 10" aria-hidden="true">
                    <line x1="1" x2="33" y1="5" y2="5" stroke="var(--draw)" strokeWidth="2" />
                  </svg>
                  {view.byP ? tx("There is evidence of a relationship: p < .05.", "توجد أدلة على العلاقة: p < .05.") : tx("There is evidence of a relationship: the interval does not include zero.", "توجد أدلة على العلاقة: فترة الثقة لا تضم الصفر.")}
                </li>
                <li>
                  <svg viewBox="0 0 34 10" aria-hidden="true">
                    <line x1="1" x2="33" y1="5" y2="5" stroke="var(--draw)" strokeWidth="2" strokeDasharray="7 5" />
                  </svg>
                  {view.byP ? tx("Not enough evidence: p is not below .05.", "لا توجد أدلة كافية: p ليست أقل من .05.") : tx("Not enough evidence: the interval includes zero.", "لا توجد أدلة كافية: فترة الثقة تضم الصفر.")}
                </li>
                {view.changes.length > 0 && (
                  <li>
                    <svg viewBox="0 0 34 14" aria-hidden="true">
                      <line x1="1" x2="33" y1="3" y2="3" stroke="var(--draw)" strokeWidth="2" />
                      <line x1="17" x2="17" y1="14" y2="4" stroke="var(--draw)" strokeWidth="1.3" />
                    </svg>
                    {tx("A thin line to the middle of an arrow: an axis that changes its strength.", "خط رفيع يصل إلى منتصف سهم: محور يغيّر قوة هذا السهم.")}
                  </li>
                )}
                {!view.byP && view.arrows.some((a) => apart(a.estimate) === null) && <li>{tx("An arrow without an interval goes by its p-value: whole where p < .05.", "السهم الذي لم تُحسب له فترة ثقة يُرسم حسب القيمة الاحتمالية: متصل إذا كانت p < .05.")}</li>}
                {view.arrows.some((a) => (a.estimate.value ?? 0) < 0) && (
                  <li>
                    <svg viewBox="0 0 34 10" aria-hidden="true">
                      <line x1="1" x2="33" y1="5" y2="5" stroke="var(--minus)" strokeWidth="2" />
                    </svg>
                    {tx("A negative relationship", "علاقة عكسية")}
                  </li>
                )}
              </>
            )}
          </ul>
        </>
      )}
    </aside>
  );

  const layouts: [ModelLayout, string][] = [
    ["structural", tx("Relationships", "العلاقات")],
    ["measurement", tx("Measurement", "القياس")],
    ["combined", tx("Whole model", "النموذج كله")],
  ];
  const choose = (next: ModelLayout) => {
    setLayout(next);
    setZoom(null);
    if (next === "measurement" && picked?.what !== "axis") setPicked(null);
    if (picked?.what === "joined" && Boolean(view.joined[picked.i].rest) === (next === "measurement")) setPicked(null);
  };
  const body = (
    <section className={`xp${large ? " is-large" : ""}`} aria-label={tx("The model", "النموذج")}>
      <div className="xp-bar-top">
        {structural && (
          <div className="xp-switch" role="radiogroup" aria-label={tx("What the drawing shows", "ما يعرضه الرسم")}>
            {layouts.map(([key, label]) => (
              <label key={key}>
                <input type="radio" name={`${id}layout`} checked={layout === key} onChange={() => choose(key)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        )}
        {structural && layout !== "measurement" && (
          <label className="xp-written">
            <span>{tx("On the arrows", "على الأسهم")}</span>
            <select className="select" value={written} onChange={(e) => setWritten(e.target.value as Written)}>
              <option value="estimate">{tx("Coefficient", "المعامل")}</option>
              <option value="interval">{tx("With its interval", "المعامل وفترة الثقة")}</option>
              <option value="p">{tx("p-value", "القيمة الاحتمالية (p)")}</option>
              <option value="t">{tx("t value", "قيمة ت (t)")}</option>
            </select>
          </label>
        )}
        <div className="xp-acts">
          <SaveDrawing name={name} take={take} letters={() => drawing.current && smallestLetters(drawing.current, frame.w)} />
          <button type="button" className="btn btn-sm" title={large ? undefined : tx("Whole window", "ملء النافذة")} onClick={() => (setLarge(!large), setZoom(null))}>
            {large ? <Shrink size={15} aria-hidden="true" /> : <Expand size={15} aria-hidden="true" />}
            <span>{large ? tx("Back to the page", "ارجع إلى الصفحة") : tx("Whole window", "ملء النافذة")}</span>
          </button>
        </div>
      </div>
      <div className="xp-body">
        {canvas}
        {inspector}
      </div>
    </section>
  );
  if (!large) return body;
  return createPortal(
    <dialog
      className="xp-window"
      dir={dir}
      lang={locale}
      aria-label={name}
      ref={(el) => {
        if (el && !el.open) el.showModal?.();
      }}
      onCancel={(e) => {
        e.preventDefault();
        setLarge(false);
        setZoom(null);
      }}
    >
      <h2>{name}</h2>
      {body}
    </dialog>,
    document.body,
  );
};
