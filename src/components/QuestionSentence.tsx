import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { useI18n } from "../i18n";
import { thesesText } from "../i18n/theses";
import type { DataColumn } from "../types/dataAnalysis";
import { besideName } from "../views/analysisChoices";
import { plain } from "../views/catalogue";
import { namesShown, type Slot, type Word } from "../views/questionSentence";
import { ColumnList } from "./ColumnList";
import { Mixed } from "./Mixed";
import "../styles/question.css";

const SEARCH_FROM = 8;

/** A place in the sentence: what may stand there, what stands there now, and what it is called in the form. */
export interface Place {
  label: string;
  options: DataColumn[];
  value: string[];
  /** The columns of the question before, offered while nothing is chosen. */
  before?: string[];
  onChange: (keys: string[]) => void;
}

/** One column out of a list, with the arrow keys or the mouse. */
const OneColumn: React.FC<{ place: Place; onDone: () => void }> = ({ place: { label, options, value, onChange }, onDone }) => {
  const { locale, tx } = useI18n();
  const id = useId();
  const [find, setFind] = useState("");
  const [at, setAt] = useState(() => Math.max(0, options.findIndex((c) => c.key === value[0])));
  const wanted = plain(find);
  const shown = wanted ? options.filter((c) => plain(`${c.name} ${besideName(c) ?? c.question ?? ""}`).includes(wanted)) : options;
  const focus = useRef<HTMLElement | null>(null);
  const searching = options.length > SEARCH_FROM;
  useEffect(() => focus.current?.focus(), []);
  useEffect(() => {
    document.getElementById(`${id}-${at}`)?.scrollIntoView?.({ block: "nearest" });
  }, [at, id]);
  const take = (c: DataColumn) => {
    onChange([c.key]);
    onDone();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown.length > 0) {
      e.preventDefault();
      setAt((at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
    } else if ((e.key === "Enter" || (e.key === " " && !searching)) && shown[at]) {
      e.preventDefault();
      take(shown[at]);
    }
  };
  const active = shown[at] ? `${id}-${at}` : undefined;
  return (
    <>
      {searching && (
        <label className="col-find">
          <Search size={15} aria-hidden="true" />
          <input
            ref={(e) => void (focus.current = e)}
            className="input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={active}
            aria-label={thesesText[locale].find}
            placeholder={thesesText[locale].find}
            value={find}
            onChange={(e) => (setFind(e.target.value), setAt(0))}
            onKeyDown={onKeyDown}
          />
        </label>
      )}
      <ul id={id} role="listbox" aria-label={label} {...(!searching && { ref: (e: HTMLUListElement | null) => void (focus.current = e), tabIndex: 0, "aria-activedescendant": active, onKeyDown })}>
        {shown.map((c, i) => (
          // The list keeps the keyboard, so a press must not take the focus from it.
          <li key={c.key} id={`${id}-${i}`} role="option" data-column={c.key} data-active={i === at || undefined} aria-selected={value.includes(c.key)} onMouseMove={() => i !== at && setAt(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => take(c)}>
            <Check size={15} aria-hidden="true" />
            <span>
              <Mixed>{c.name}</Mixed>
              {besideName(c) && <Mixed className="qs-beside">{besideName(c)}</Mixed>}
            </span>
            <small>
              {c.origin ? tx("Made in the app", "مكوّن في البرنامج") : c.kind === "text" ? tx("Words", "كلمات") : tx("Numbers", "أرقام")}
              {" · "}
              {tx(`${c.valid} answers`, `الإجابات: ${c.valid}`)}
            </small>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="sheet-meta" role="status" onMouseDown={(e) => e.preventDefault()}>{tx("No column by this name.", "لا يوجد عمود بهذا الاسم.")}</p>}
    </>
  );
};

/** Several columns, ticked in the list that the form has too. */
const ManyColumns: React.FC<{ place: Place; onDone: () => void }> = ({ place: { options, value, before, onChange }, onDone }) => {
  const { tx } = useI18n();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>("input")?.focus(), []);
  return (
    <div ref={box} className="qs-many">
      <ColumnList columns={options} chosen={value} before={before} onToggle={(key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key])} onChosen={onChange} places={{ chosen: options }} onDrop={() => {}} />
      <button type="button" className="btn btn-sm" onClick={onDone}>
        {tx("Done", "تم")}
      </button>
    </div>
  );
};

const EDGE = 12;
const SlotButton: React.FC<{ slot: Slot; place: Place }> = ({ slot, place }) => {
  const { locale, tx } = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLSpanElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const names = place.value.map((key) => place.options.find((c) => c.key === key)?.name ?? key);
  const { names: shown, more } = namesShown(names);
  const empty = slot === "chosen" ? tx("choose columns", "اختر الأعمدة") : tx("choose a column", "اختر عمودًا");
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  // The list begins under its word, and moves only as far as the window needs.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const place = () => {
      el.style.translate = "";
      const { left, right, top } = el.getBoundingClientRect();
      const by = left < EDGE ? EDGE - left : right > window.innerWidth - EDGE ? window.innerWidth - EDGE - right : 0;
      el.style.translate = `${by}px 0`;
      el.style.maxHeight = `${Math.max(180, window.innerHeight - top - EDGE)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, names.length]);

  return (
    <span className="qs-place" ref={box} onKeyDown={(e) => {
      if (e.key !== "Escape" || !open) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }}>
      <button ref={button} type="button" className="qs-slot" data-slot={slot} data-empty={names.length === 0 || undefined} aria-haspopup={slot === "chosen" ? "dialog" : "listbox"} aria-expanded={open} aria-label={`${place.label}: ${names.join(locale === "ar" ? "، " : ", ") || empty}`} onClick={() => setOpen(!open)}>
        {names.length === 0
          ? empty
          : shown.map((name, i) => (
              <React.Fragment key={`${i}${name}`}>
                {i > 0 && (i === shown.length - 1 && more === 0 ? tx(" and ", " و") : tx(", ", "، "))}
                <Mixed>{name}</Mixed>
              </React.Fragment>
            ))}
        {more > 0 && tx(` and ${more} more`, ` و${more} غيرها`)}
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      {open && (
        // A press on a name or on the room between two lines gives the focus to the nearest thing that takes it. Without
        // the list that is the whole page, and the list would close before the press arrives. A press on its own edge moves nothing.
        <div ref={list} className="qs-list" tabIndex={-1} onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} {...(slot === "chosen" && { role: "dialog", "aria-label": place.label })}>
          {slot === "chosen" ? <ManyColumns place={place} onDone={close} /> : <OneColumn place={place} onDone={close} />}
        </div>
      )}
    </span>
  );
};

/** The question of an analysis as a sentence, whose underlined words open a list of columns. */
export const QuestionSentence: React.FC<{ words: Word[]; places: Record<Slot, Place> }> = ({ words, places }) => (
  <div className="qs">{words.map((w, i) => ("slot" in w ? <SlotButton key={w.slot} slot={w.slot} place={places[w.slot]} /> : <React.Fragment key={i}>{w.text}</React.Fragment>))}</div>
);
