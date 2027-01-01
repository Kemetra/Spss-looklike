import React, { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { CATALOGUE, plain, search, type Kind } from "../views/catalogue";

export interface Place {
  id: string;
  label: string;
  /** The name of the method, beside that of the analysis. */
  beside?: string;
  /** Other words that people look for, in either language. */
  also?: string;
  open: () => void;
}
const MOST_ANALYSES = 6;
const MOST_RESULTS = 5;

/** One box that goes to any page, analysis or saved result. */
export const FindBox: React.FC<{ pages: Place[]; results: Place[]; onAnalysis: (kind: Kind) => void }> = ({ pages, results, onAnalysis }) => {
  const { locale, tx } = useI18n();
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const list = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK") {
        e.preventDefault();
        // What a dialog waits for or asks comes first. A box that leaves the page free is none of these.
        if (document.querySelector('[aria-modal="true"]')) return;
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const wanted = plain(typed);
  const has = (p: Place) => plain(p.label).includes(wanted) || ` ${plain(p.also ?? "")}`.includes(` ${wanted}`);
  const groups = wanted
    ? [
        { title: tx("Pages", "الصفحات"), found: pages.filter(has) },
        {
          title: tx("Analyses", "التحليلات"),
          found: search(typed).slice(0, MOST_ANALYSES).map((k) => ({ id: `kind-${k}`, label: dataAnalysisText[locale].kinds[k][0], beside: CATALOGUE[k].term[locale === "ar" ? 1 : 0], open: () => onAnalysis(k) })),
        },
        { title: tx("Your results", "نتائجك"), found: results.filter(has).slice(0, MOST_RESULTS) },
      ].filter((g) => g.found.length > 0)
    : [];
  const all = groups.flatMap((g) => g.found);
  const shown = open && wanted !== "";
  const go = (p: Place) => {
    setTyped("");
    setOpen(false);
    input.current?.blur();
    p.open();
  };

  return (
    <div className="find">
      <Search size={16} aria-hidden="true" />
      <input
        ref={input}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-label={tx("Find an analysis, a result or a page", "ابحث عن تحليل أو نتيجة أو صفحة")}
        placeholder={tx("Find an analysis, a result or a page", "ابحث عن تحليل أو نتيجة أو صفحة")}
        aria-expanded={shown}
        aria-controls={list}
        aria-activedescendant={shown && all[at] ? `${list}-${at}` : undefined}
        value={typed}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setTyped(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setTyped("");
            setOpen(false);
          } else if (all.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setAt((at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length);
          } else if (e.key === "Enter" && shown && all[at]) go(all[at]);
        }}
      />
      {!typed && <kbd aria-hidden="true">Ctrl K</kbd>}
      {shown && (
        <div className="find-list" id={list} role="listbox" aria-label={tx("What was found", "نتائج البحث")}>
          {all.length === 0 && <p role="status">{tx("Nothing found", "لا توجد نتائج")}</p>}
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <p>{g.title}</p>
              {g.found.map((p) => {
                const n = all.indexOf(p);
                return (
                  // The box keeps the keyboard, so a press must not take the focus from it.
                  <div key={p.id} id={`${list}-${n}`} role="option" aria-selected={n === at} onMouseEnter={() => setAt(n)} onMouseDown={(e) => e.preventDefault()} onClick={() => go(p)}>
                    <Mixed>{p.label}</Mixed>
                    {p.beside && <small aria-hidden="true"><Mixed>{p.beside}</Mixed></small>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
