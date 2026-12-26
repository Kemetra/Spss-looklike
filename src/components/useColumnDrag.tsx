import React, { useEffect, useRef, useState } from "react";
import { Mixed } from "./Mixed";
import type { DataColumn } from "../types/dataAnalysis";

/** Places in the form that take a column: an element with `data-drop` of the same name. */
export type DropPlace = "outcome" | "group" | "chosen";
export type DropPlaces = Partial<Record<DropPlace, DataColumn[]>>;

/** The pointer has to move this far first, so a click is never a drag. */
const START = 6;
/** So near to an edge of the choices, they move along. */
const EDGE = 48;

const placeAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop as DropPlace | undefined;

/** Take a column by its name and drop it where it belongs. Pointer events and not the dragging of the browser: the window on Windows keeps that one for files. */
export function useColumnDrag({ places, onDrop, home }: { places: DropPlaces; onDrop: (place: DropPlace, key: string) => void; /** Where the columns are taken from, if that is a place too. */ home?: DropPlace }) {
  const [drag, setDrag] = useState<{ column: DataColumn; x: number; y: number; over?: DropPlace } | null>(null);
  const [refused, setRefused] = useState(false);
  const takes = (place: DropPlace | undefined, column: DataColumn) => place !== undefined && place !== home && (places[place]?.some((c) => c.key === column.key) ?? false);
  const now = useRef({ takes, onDrop, places });
  useEffect(() => {
    now.current = { takes, onDrop, places };
  });
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  // The places show whether they take the column that is in the air.
  const key = drag?.column.key;
  const over = drag?.over;
  useEffect(() => {
    if (!drag) return;
    const marked = [...document.querySelectorAll<HTMLElement>("[data-drop]")];
    for (const el of marked) {
      const place = el.dataset.drop as DropPlace;
      if (takes(place, drag.column)) el.dataset.takes = place === over ? "over" : "yes";
    }
    return () => marked.forEach((el) => delete el.dataset.takes);
    // Only another column or another place changes the marks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, over]);

  const take = (column: DataColumn) => (e: React.PointerEvent<HTMLElement>) => {
    // A finger scrolls the list.
    if (e.button !== 0 || e.pointerType === "touch") return;
    stop.current();
    setRefused(false);
    const from = { x: e.clientX, y: e.clientY };
    let moving = false;
    const move = (m: PointerEvent) => {
      if (!moving && Math.hypot(m.clientX - from.x, m.clientY - from.y) < START) return;
      if (!moving) document.documentElement.dataset.dragging = "yes";
      moving = true;
      // The place may be above or below what is seen of the choices.
      const pane = document.querySelector<HTMLElement>(".pane-setup");
      const seen = pane?.getBoundingClientRect();
      if (pane && seen && m.clientX > seen.left && m.clientX < seen.right) pane.scrollTop += m.clientY < seen.top + EDGE ? -14 : m.clientY > seen.bottom - EDGE ? 14 : 0;
      setDrag({ column, x: m.clientX, y: m.clientY, over: placeAt(m.clientX, m.clientY) });
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      document.removeEventListener("keydown", leave);
      delete document.documentElement.dataset.dragging;
      setDrag(null);
    };
    const up = (u: PointerEvent) => {
      end();
      if (!moving) return;
      // Letting go over the same name is not a click on it.
      const noClick = (c: MouseEvent) => c.preventDefault();
      window.addEventListener("click", noClick, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", noClick, { capture: true }), 0);
      const place = placeAt(u.clientX, u.clientY);
      if (place === home && home !== undefined) return;
      if (place && now.current.takes(place, column)) now.current.onDrop(place, column.key);
      else if (place || !Object.values(now.current.places).some((list) => list.some((x) => x.key === column.key))) setRefused(true);
    };
    const leave = (k: KeyboardEvent) => {
      if (k.key === "Escape") end();
    };
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    document.addEventListener("keydown", leave);
  };

  const flying = drag && (
    <span className="tray-column tray-flying" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
      <Mixed>{drag.column.name}</Mixed>
    </span>
  );
  return { take, flying, refused };
}
