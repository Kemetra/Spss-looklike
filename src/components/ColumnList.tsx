import React, { useId, useRef, useState } from "react";
import { Hash, Search, Sigma, Tags, X } from "lucide-react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { thesesText } from "../i18n/theses";
import type { DataColumn } from "../types/dataAnalysis";
import { besideName } from "../views/analysisChoices";
import { plain } from "../views/catalogue";
import { useColumnDrag, type DropPlace, type DropPlaces } from "./useColumnDrag";
import "../styles/columns.css";

const SEARCH_FROM = 8;

/** One list of the columns to choose from: what is chosen on top, a search, and the kind of each column. A name can also be dragged to another place of the form. */
export const ColumnList: React.FC<{
  columns: DataColumn[];
  /** In the order in which they were chosen. */
  chosen: string[];
  /** The columns of the question before. They are offered while nothing is chosen. */
  before?: string[];
  onToggle: (key: string) => void;
  onChosen: (keys: string[]) => void;
  /** The order means something, such as the first and the second time. */
  ordered?: boolean;
  /** Offers to take them all, in the order of the file. */
  all?: string[];
  /** Which columns the other places of the form take. */
  places: DropPlaces;
  onDrop: (place: DropPlace, key: string) => void;
}> = ({ columns, chosen, before = [], onToggle, onChosen, ordered = false, all, places, onDrop }) => {
  const { locale, tx } = useI18n();
  const t = dataAnalysisText[locale];
  const id = useId();
  const [find, setFind] = useState("");
  const { take, flying, refused } = useColumnDrag({ places, onDrop, home: "chosen" });
  const wanted = plain(find);
  const shown = wanted ? columns.filter((c) => plain(`${c.name} ${besideName(c) ?? c.question ?? ""}`).includes(wanted)) : columns;
  const names = new Map(columns.map((c) => [c.key, c.name]));
  const again = chosen.length === 0 ? before.filter((key) => names.has(key)) : [];
  const elsewhere = Object.keys(places).some((p) => p !== "chosen");

  const box = useRef<HTMLDivElement | null>(null);

  return (
    <div ref={box} className="col-pick">
      <div className="col-head">
        <span className="sheet-meta">{t.selected(chosen.length)}</span>
        {all && (
          <button type="button" className="link" onClick={() => onChosen(all.filter((key) => !wanted || chosen.includes(key) || shown.some((c) => c.key === key)))}>
            {t.selectAll}
          </button>
        )}
        {again.length > 0 && (
          <button type="button" className="link" onClick={() => {
              onChosen(again);
              // This button goes away, so the keyboard goes on in the list.
              box.current?.querySelector<HTMLElement>("input")?.focus();
            }}>
            {t.takeBefore(again.length)}
          </button>
        )}
        <button type="button" className="link" disabled={chosen.length === 0} onClick={() => onChosen([])}>
          {t.clear}
        </button>
      </div>
      {columns.length > SEARCH_FROM && chosen.length > 0 && (
        <ul className="col-chosen" aria-label={tx("Chosen columns", "الأعمدة المختارة")}>
          {chosen.map((key, i) => (
            <li key={key}>
              <button type="button" onClick={() => onToggle(key)} aria-label={tx(`Take out ${names.get(key) ?? key}`, `أزل ${names.get(key) ?? key}`)}>
                {ordered && <span className="col-order">{i + 1}</span>}
                <span dir="auto">{names.get(key) ?? key}</span>
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {columns.length > SEARCH_FROM && (
        <label className="col-find">
          <Search size={15} aria-hidden="true" />
          <input className="input" type="search" aria-label={thesesText[locale].find} placeholder={thesesText[locale].find} value={find} onChange={(e) => setFind(e.target.value)} />
        </label>
      )}
      <div className="da-columns" data-drags={elsewhere || undefined}>
        {shown.map((c) => {
          const at = chosen.indexOf(c.key);
          const [Kind, kind] = c.origin ? [Sigma, tx("Made in the app", "مكوّن في البرنامج")] : c.kind === "text" ? [Tags, tx("Words", "كلمات")] : [Hash, tx("Numbers", "أرقام")];
          return (
            <label key={c.key} className="da-check" data-column={c.key} title={besideName(c) ?? c.question} onPointerDown={elsewhere ? take(c) : undefined}>
              <input type="checkbox" checked={at >= 0} aria-labelledby={`${id}${c.key}-name`} aria-describedby={`${besideName(c) ? `${id}${c.key}-about ` : ""}${id}${c.key}`} onChange={() => onToggle(c.key)} />
              <span>
                <Mixed id={`${id}${c.key}-name`}>{c.name}</Mixed>
                {ordered && at >= 0 && <span className="sheet-meta"> ({at + 1})</span>}
                {besideName(c) && (
                  <span id={`${id}${c.key}-about`} className="sheet-meta">
                    {" "}
                    <Mixed>{besideName(c)}</Mixed>
                  </span>
                )}
              </span>
              <span className="col-kind" id={`${id}${c.key}`} aria-hidden="true">
                {c.missing > 0 && <span title={tx(`${c.missing} people gave no answer`, `${c.missing} من غير إجابة`)}>{tx(`${c.missing} empty`, `${c.missing} فارغة`)}</span>}
                <span title={kind}>
                  <Kind size={14} />
                  <span className="sr-only">{kind}</span>
                </span>
              </span>
            </label>
          );
        })}
        {shown.length === 0 && <p className="sheet-meta" role="status">{tx("No column by this name.", "لا يوجد عمود بهذا الاسم.")}</p>}
      </div>
      {elsewhere && <p className="sheet-meta" role="status">{refused && thesesText[locale].noPlace}</p>}
      {flying}
    </div>
  );
};
