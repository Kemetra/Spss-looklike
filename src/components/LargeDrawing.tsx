import React, { useLayoutEffect, useRef, useState } from "react";
import { Expand, Maximize, Minus, Plus, X } from "lucide-react";
import { useI18n } from "../i18n";
import { InOrder } from "./Mixed";

const [LEAST, MOST, STEP] = [0.25, 6, 1.25];

/** One drawing in the whole window: made larger or smaller, and moved by dragging or with the bars at its sides. */
const Stage: React.FC<{ name: string; close: () => void; children: React.ReactNode }> = ({ name, close, children }) => {
  const { tx } = useI18n();
  const dialog = useRef<HTMLDialogElement | null>(null);
  const room = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  /** The width at which all of the drawing can be seen. */
  const [fit, setFit] = useState<number | null>(null);
  useLayoutEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal?.();
    // The keys that move and size it work at once.
    room.current?.focus();
    const measure = () => {
      const svg = room.current?.querySelector("svg");
      if (!room.current || !svg?.viewBox?.baseVal) return;
      const { width, height } = svg.viewBox.baseVal;
      if (width > 0 && height > 0) setFit(Math.min(room.current.clientWidth - 40, ((room.current.clientHeight - 40) * width) / height, width * 2.4));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  /** What is in the middle, or under the pointer, stays there. */
  const zoomTo = (to: number, at?: { x: number; y: number }) => {
    const next = Math.min(MOST, Math.max(LEAST, to));
    const el = room.current;
    if (!el || next === zoom) return;
    const box = el.getBoundingClientRect();
    const [px, py] = at ? [at.x - box.left, at.y - box.top] : [el.clientWidth / 2, el.clientHeight / 2];
    const [x, y] = [(el.scrollLeft + px) / zoom, (el.scrollTop + py) / zoom];
    setZoom(next);
    requestAnimationFrame(() => el.scrollTo(x * next - px, y * next - py));
  };
  const wheel = useRef(zoomTo);
  wheel.current = zoomTo;
  const now = useRef(zoom);
  now.current = zoom;
  useLayoutEffect(() => {
    const el = room.current;
    // React listens to the wheel without the right to stop the page from growing.
    const turn = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      wheel.current(now.current * (e.deltaY < 0 ? 1.12 : 1 / 1.12), { x: e.clientX, y: e.clientY });
    };
    el?.addEventListener("wheel", turn, { passive: false });
    return () => el?.removeEventListener("wheel", turn);
  }, []);
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (e.button !== 0 || e.pointerType === "touch" || (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)) return;
    // The bars at the sides move it themselves.
    const box = el.getBoundingClientRect();
    if (e.clientX - box.left > el.clientWidth + el.clientLeft || e.clientY - box.top > el.clientHeight) return;
    const [x, y, left, top] = [e.clientX, e.clientY, el.scrollLeft, el.scrollTop];
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => el.scrollTo(left - (m.clientX - x), top - (m.clientY - y));
    const end = () => (el.removeEventListener("pointermove", move), el.removeEventListener("pointerup", end), el.removeEventListener("pointercancel", end));
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };
  const says = { less: tx("Smaller", "أصغر"), more: tx("Larger", "أكبر"), all: tx("Show all of it", "اعرضه كله"), close: tx("Close", "إغلاق") };
  return (
    <dialog
      ref={dialog}
      className="large-drawing"
      aria-label={name}
      onClose={close}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const to = { "+": zoom * STEP, "=": zoom * STEP, "-": zoom / STEP, "0": 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        zoomTo(to);
      }}
    >
      <header>
        <h2>
          <InOrder>{name}</InOrder>
        </h2>
        <div role="group" aria-label={tx("Size of the drawing", "حجم الرسم")}>
          <button type="button" className="fig-tool" onClick={() => zoomTo(zoom / STEP)} aria-label={says.less} title={says.less}>
            <Minus size={17} aria-hidden="true" />
          </button>
          <span dir="ltr">{Math.round(zoom * 100)}%</span>
          <button type="button" className="fig-tool" onClick={() => zoomTo(zoom * STEP)} aria-label={says.more} title={says.more}>
            <Plus size={17} aria-hidden="true" />
          </button>
          <button type="button" className="fig-tool" onClick={() => zoomTo(1)} aria-label={says.all} title={says.all}>
            <Maximize size={16} aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="fig-tool" onClick={() => dialog.current?.close()} aria-label={says.close} title={says.close}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {/* The numbers of every scale run from left to right, so the drawing moves the same way in both languages. */}
      <div ref={room} className="large-drawing-room" dir="ltr" tabIndex={0} role="group" aria-label={name} onPointerDown={drag}>
        <div style={{ width: fit === null ? "100%" : fit * zoom }}>{children}</div>
      </div>
    </dialog>
  );
};

/** The button that opens a drawing in the whole window. `children`: the drawing once more. */
export const LargeDrawing: React.FC<{ name: string; children: () => React.ReactNode }> = ({ name, children }) => {
  const { tx } = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const label = tx("See it larger", "اعرضه أكبر");
  return (
    <>
      <button ref={button} type="button" className="fig-tool" title={label} aria-label={`${label}: ${name}`} onClick={() => setOpen(true)}>
        <Expand size={16} aria-hidden="true" />
      </button>
      {open && (
        <Stage name={name} close={() => (setOpen(false), button.current?.focus())}>
          {children()}
        </Stage>
      )}
    </>
  );
};
