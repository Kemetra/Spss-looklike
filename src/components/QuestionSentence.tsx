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
  /** Why some columns are not in the list, and where to go for them. */
  note?: { text: string; label: string; go: () => void };
  onChange: (keys: string[]) => void;
}

const Note: React.FC<{ note: Place["note"] }> = ({ note }) =>
  note ? (
    <p className="qs-note">
      {note.text}{" "}
      <button type="button" className="link" onClick={note.go}>{note.label}</button>
    </p>
  ) : null;

/** One column out of a list, with the arrow keys or the mouse. */
const OneColumn: React.FC<{ place: Place; onDone: () => void }> = ({ place: { label, options, value, note, onChange }, onDone }) => {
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
      {shown.length === 0 && <p className="sheet-meta" role="status" onMouseDown={(e) => e.preventDefault()}>{find ? tx("No column by this name.", "لا يوجد عمود بهذا الاسم.") : tx("No column of this file fits here yet.", "لا يوجد في الملف عمود يصلح هنا حتى الآن.")}</p>}
      <Note note={note} />
    </>
  );
};

/** Several columns, ticked in the list that the form has too. */
const ManyColumns: React.FC<{ place: Place; onDone: () => void }> = ({ place: { options, value, before, note, onChange }, onDone }) => {
  const { tx } = useI18n();
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>("input")?.focus(), []);
  return (
    <div ref={box} className="qs-many">
      <ColumnList columns={options} chosen={value} before={before} onToggle={(key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key])} onChosen={onChange} places={{ chosen: options }} onDrop={() => {}} />
      <Note note={note} />
      <button type="button" className="btn btn-sm" onClick={onDone}>
        {tx("Done", "تم")}
      </button>
    </div>
  );
};

const EDGE = 12;
/** `open`: "self" when the list opened without a press. `onDone`: something was chosen. `onLeave`: the list was closed without it; `toOther`: for another word of the sentence. */
const SlotButton: React.FC<{ slot: Slot; place: Place; open: boolean | "self"; onOpen: () => void; onDone: () => boolean; onLeave: (toOther?: boolean) => void }> = ({ slot, place, open, onOpen, onDone, onLeave }) => {
  const { locale, tx } = useI18n();
  const button = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLSpanElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const names = place.value.map((key) => place.options.find((c) => c.key === key)?.name ?? key);
  const { names: shown, more } = namesShown(names);
  const empty = slot === "chosen" ? tx("choose columns", "اختر الأعمدة") : tx("choose a column", "اختر عمودًا");
  const leave = useRef(onLeave);
  leave.current = onLeave;
  const close = () => {
    onLeave();
    button.current?.focus();
  };
  const isOpen = open !== false;
  /** When the next empty place opens, the keyboard goes there. */
  const done = () => {
    if (!onDone()) button.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) leave.current(box.current?.closest(".qs")?.contains(e.target as Node));
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [isOpen]);

  // The list begins under its word, and moves only as far as the window needs.
  useLayoutEffect(() => {
    const el = list.current;
    if (!isOpen || !el) return;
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
  }, [isOpen, names.length]);

  return (
    <span className="qs-place" ref={box} onKeyDown={(e) => {
      if (e.key !== "Escape" || !isOpen) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }}>
      <button ref={button} type="button" className="qs-slot" data-slot={slot} data-empty={names.length === 0 || undefined} aria-haspopup={slot === "chosen" ? "dialog" : "listbox"} aria-expanded={isOpen} aria-label={`${place.label}: ${names.join(locale === "ar" ? "، " : ", ") || empty}`} onClick={() => (open === true ? onLeave() : onOpen())}>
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
      {isOpen && (
        // A press on a name or on the room between two lines gives the focus to the nearest thing that takes it. Without
        // the list that is the whole page, and the list would close before the press arrives. A press on its own edge moves nothing.
        <div ref={list} className="qs-list" tabIndex={-1} onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} {...(slot === "chosen" && { role: "dialog", "aria-label": place.label })}>
          {slot === "chosen" ? <ManyColumns place={place} onDone={done} /> : <OneColumn place={place} onDone={done} />}
        </div>
      )}
    </span>
  );
};

/**
 * The question of an analysis as a sentence, whose underlined words open a list of columns. `guide`: the question was just
 * begun, so its first empty place is open, and the next one opens when that is filled. Whoever closes a list goes on alone.
 */
export const QuestionSentence: React.FC<{ words: Word[]; places: Record<Slot, Place>; guide?: boolean; onGuided?: () => void }> = ({ words, places, guide = false, onGuided }) => {
  const slots = words.flatMap((w) => ("slot" in w ? [w.slot] : []));
  const emptyBut = (slot?: Slot) => slots.find((s) => s !== slot && places[s].value.length === 0 && (places[s].options.length > 0 || places[s].note)) ?? null;
  const [open, setOpen] = useState<{ slot: Slot; self: boolean } | null>(null);
  useEffect(() => {
    const first = guide ? emptyBut() : null;
    if (first) setOpen({ slot: first, self: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only when a question begins. What is chosen later opens the next place by itself.
  }, [guide]);
  const slotButton = (slot: Slot) => (
    <SlotButton
      key={slot}
      slot={slot}
      place={places[slot]}
      open={open?.slot === slot && (open.self ? "self" : true)}
      onOpen={() => setOpen({ slot, self: false })}
      onLeave={(toOther) => {
        setOpen((now) => (now?.slot === slot ? null : now));
        if (!toOther) onGuided?.();
      }}
      onDone={() => {
        const next = guide ? emptyBut(slot) : null;
        setOpen(next && { slot: next, self: true });
        if (!next) onGuided?.();
        return next !== null;
      }}
    />
  );
  return <div className="qs">{words.map((w, i) => ("slot" in w ? slotButton(w.slot) : <React.Fragment key={i}>{w.text}</React.Fragment>))}</div>;
};
