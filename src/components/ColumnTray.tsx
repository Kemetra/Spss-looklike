import React, { useState } from "react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { thesesText } from "../i18n/theses";
import type { DataColumn } from "../types/dataAnalysis";
import { besideName } from "../views/analysisChoices";
import { useColumnDrag, type DropPlace, type DropPlaces } from "./useColumnDrag";

const SEARCH_FROM = 12;

/** The columns of the file, to drag onto their places, where the page has no list of them. The menus below do the same with the keyboard. */
export const ColumnTray: React.FC<{
  columns: DataColumn[];
  /** Which columns each place on the page takes. */
  places: DropPlaces;
  onDrop: (place: DropPlace, key: string) => void;
}> = ({ columns, places, onDrop }) => {
  const { locale } = useI18n();
  const t = thesesText[locale];
  const [find, setFind] = useState("");
  const { take, flying, refused } = useColumnDrag({ places, onDrop });
  const shown = columns.filter((c) => `${c.name} ${besideName(c) ?? c.question ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <details className="tray" open>
      <summary>
        {t.columns} <span className="sheet-meta">{t.columnsHint}</span>
      </summary>
      {columns.length > SEARCH_FROM && <input className="input" type="search" aria-label={t.find} placeholder={t.find} value={find} onChange={(e) => setFind(e.target.value)} />}
      {/* The lists below say the same to a screen reader. */}
      <div className="tray-columns" aria-hidden="true">
        {shown.map((c) => (
          <span key={c.key} className="tray-column" data-column={c.key} title={besideName(c) ?? c.question} onPointerDown={take(c)}>
            <Mixed>{c.name}</Mixed>
          </span>
        ))}
      </div>
      <p className="sheet-meta" role="status">{refused && t.noPlace}</p>
      {flying}
    </details>
  );
};
