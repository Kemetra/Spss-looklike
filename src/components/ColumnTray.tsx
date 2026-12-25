import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { thesesText } from "../i18n/theses";
import type { DataColumn } from "../types/dataAnalysis";

/** Places in the form that take a column: an element with `data-drop` of the same name. */
export type DropPlace = "outcome" | "group" | "chosen";

/** The pointer has to move this far first, so a click is never a drag. */
const START = 6;
const SEARCH_FROM = 12;

const placeAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop as DropPlace | undefined;

/** The columns of the file, to drag onto their places. The lists below do the same with the keyboard.
    Pointer events and not the dragging of the browser: the window on Windows keeps that one for files. */
export const ColumnTray: React.FC<{
  columns: DataColumn[];
  /** Which columns each place on the page takes. */
  places: Partial<Record<DropPlace, DataColumn[]>>;
  onDrop: (place: DropPlace, key: string) => void;
}> = ({ columns, places, onDrop }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const [find, setFind] = useState("");
  const [drag, setDrag] = useState<{ column: DataColumn; x: number; y: number; over?: DropPlace } | null>(null);
  const [refused, setRefused] = useState(false);
  const from = useRef<{ column: DataColumn; x: number; y: number } | null>(null);
  const takes = (place: DropPlace | undefined, column: DataColumn) => place !== undefined && (places[place]?.some((c) => c.key === column.key) ?? false);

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

  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      from.current = null;
      setDrag(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [key]);

  const shown = columns.filter((c) => `${c.name} ${c.description ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <details className="tray" open>
      <summary>
        {t.columns} <span className="sheet-meta">{t.columnsHint}</span>
      </summary>
      {columns.length > SEARCH_FROM && <input className="input" type="search" aria-label={t.find} placeholder={t.find} value={find} onChange={(e) => setFind(e.target.value)} />}
      {/* The lists below say the same to a screen reader. */}
      <div className="tray-columns" aria-hidden="true">
        {shown.map((c) => (
          <span
            key={c.key}
            className="tray-column"
            data-column={c.key}
            title={c.description ?? undefined}
            onPointerDown={(e) => {
              // A finger scrolls the list.
              if (e.button !== 0 || e.pointerType === "touch") return;
              e.currentTarget.setPointerCapture(e.pointerId);
              from.current = { column: c, x: e.clientX, y: e.clientY };
              setRefused(false);
            }}
            onPointerMove={(e) => {
              const start = from.current;
              if (!start || (!drag && Math.hypot(e.clientX - start.x, e.clientY - start.y) < START)) return;
              setDrag({ column: start.column, x: e.clientX, y: e.clientY, over: placeAt(e.clientX, e.clientY) });
            }}
            onPointerUp={(e) => {
              const start = from.current;
              from.current = null;
              setDrag(null);
              if (!start || !drag) return;
              const place = placeAt(e.clientX, e.clientY);
              if (place && takes(place, start.column)) onDrop(place, start.column.key);
              else if (place || !Object.values(places).some((list) => list.some((x) => x.key === start.column.key))) setRefused(true);
            }}
            onPointerCancel={() => {
              from.current = null;
              setDrag(null);
            }}
          >
            <bdi>{c.name}</bdi>
          </span>
        ))}
      </div>
      <p className="sheet-meta" role="status">{refused && t.noPlace}</p>
      {drag && (
        <span className="tray-column tray-flying" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <bdi>{drag.column.name}</bdi>
        </span>
      )}
    </details>
  );
};
