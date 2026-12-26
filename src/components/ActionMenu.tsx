import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Ellipsis, type LucideIcon } from "lucide-react";
import { Mixed } from "./Mixed";
import { plain } from "../views/catalogue";

/** One thing that a menu does. */
export interface Act {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** The keys that do the same, such as "Ctrl+S". */
  keys?: string;
  /** What it does, in a few words under the name. */
  hint?: string;
  /** Why it cannot be used now. It stays in the list and says so, for a person who looks for it. */
  off?: string | false;
  danger?: boolean;
  /** A name that the person gave, such as a thesis. */
  own?: boolean;
  run: () => void;
}
/** `acts`: short names that stand side by side under the heading. */
export type Entry = Act | "line" | { head: string; acts?: Act[] };

const LIST_EDGE = 8;

/** The open list. Arrow keys, the first letter, Escape and Tab work as in the menus of Windows. */
const ActList: React.FC<{ id: string; label: string; entries: Entry[]; at: { x: number; y: number } | null; onClose: (back: boolean) => void }> = ({ id, label, entries, at, onClose }) => {
  const list = useRef<HTMLDivElement | null>(null);
  const stops = () => [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  const [place, setPlace] = useState<React.CSSProperties | undefined>(at ? { position: "fixed", left: at.x, top: at.y } : undefined);

  useLayoutEffect(() => {
    const box = list.current?.getBoundingClientRect();
    if (at && box) {
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      // In Arabic the list opens to the left of the pointer, as Windows does.
      const left = getComputedStyle(list.current!).direction === "rtl" ? at.x - box.width : at.x;
      setPlace({
        position: "fixed",
        insetInline: "auto",
        left: Math.max(LIST_EDGE, Math.min(left, width - box.width - LIST_EDGE)),
        top: Math.max(LIST_EDGE, Math.min(at.y, height - box.height - LIST_EDGE)),
      });
    }
    stops()[0]?.focus({ preventScroll: true });
  }, [at]);

  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const outside = (e: Event) => {
      if (!list.current?.parentElement?.contains(e.target as Node)) latest.current(false);
    };
    const away = () => latest.current(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", away);
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const all = stops();
    const now = all.indexOf(document.activeElement as HTMLElement);
    const go = (to: number) => {
      e.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    };
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    } else if (e.key === "Tab") onClose(true);
    else if (e.key === "ArrowDown") go(now + 1);
    else if (e.key === "ArrowUp") go(now < 0 ? all.length - 1 : now - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (!all[now]?.closest(".act-row")) return;
      const rtl = getComputedStyle(all[now]).direction === "rtl";
      go(now + ((e.key === "ArrowRight") !== rtl ? 1 : -1));
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && plain(e.key)) {
      const begins = (el: HTMLElement) => plain(el.dataset.name ?? "").startsWith(plain(e.key));
      const next = [...all.slice(now + 1), ...all.slice(0, now + 1)].find(begins);
      if (next) go(all.indexOf(next));
    }
  };

  const item = (act: Act, short = false) => {
    const Icon = act.icon;
    const hint = act.off || act.hint;
    return (
      <button
        key={act.id}
        type="button"
        role="menuitem"
        tabIndex={-1}
        className={short ? "btn btn-sm" : `act${act.danger ? " act-danger" : ""}`}
        data-act={act.id}
        data-name={act.label}
        aria-disabled={act.off ? true : undefined}
        aria-keyshortcuts={act.keys?.replace("Ctrl", "Control").replace("↑", "ArrowUp").replace("↓", "ArrowDown")}
        title={short && act.off ? act.off : undefined}
        onPointerMove={(e) => e.currentTarget !== document.activeElement && e.currentTarget.focus({ preventScroll: true })}
        onClick={() => {
          if (act.off) return;
          onClose(true);
          act.run();
        }}
      >
        {Icon && <Icon size={16} aria-hidden="true" />}
        {short ? act.label : <span>{act.own ? <Mixed>{act.label}</Mixed> : act.label}</span>}
        {!short && act.keys && <kbd aria-hidden="true">{act.keys}</kbd>}
        {!short && hint && <small>{hint}</small>}
      </button>
    );
  };

  return (
    <div className="act-list" role="menu" id={id} aria-label={label} ref={list} style={place} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}>
      {entries.map((entry, i) =>
        entry === "line" ? (
          <hr key={i} />
        ) : "head" in entry ? (
          <div key={i} role="group" aria-label={entry.head}>
            <p className="act-head" aria-hidden="true">
              {entry.head}
            </p>
            {entry.acts && <div className="act-row">{entry.acts.map((a) => item(a, true))}</div>}
          </div>
        ) : (
          item(entry)
        ),
      )}
    </div>
  );
};

/** Where the browser's own list helps more: in a field, and on words that are marked. */
export const keepsOwnList = (target: EventTarget | null) => target instanceof Element && (target.closest("input, textarea, select, [contenteditable=true], .menu") !== null || (window.getSelection()?.toString() ?? "") !== "");

/** A button that opens a list of actions. With `area`, a right-click there opens the same list, so nobody has to know about the right-click. */
export const ActionMenu: React.FC<{
  label: string;
  entries: Entry[];
  icon?: LucideIcon;
  /** Only the three dots are shown. */
  dots?: boolean;
  /** The list grows towards the start of the line. */
  end?: boolean;
  className?: string;
  area?: React.RefObject<HTMLElement | null>;
  /** Only the right-click opens it, where the same list has a button elsewhere. */
  bare?: boolean;
  /** A right-click on a row also chooses it, as in Windows. */
  onArea?: () => void;
}> = ({ label, entries, icon, dots = false, end = false, className = "btn", area, bare = false, onArea }) => {
  const [open, setOpen] = useState<{ at: { x: number; y: number } | null } | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  /** Where the keyboard was, and goes back to. */
  const before = useRef<HTMLElement | null>(null);
  const chosen = useRef(onArea);
  chosen.current = onArea;
  const id = useId();
  const Icon = dots ? Ellipsis : icon;

  useEffect(() => {
    const here = area?.current;
    if (!here) return;
    const onList = (e: MouseEvent) => {
      if (keepsOwnList(e.target)) return;
      e.preventDefault();
      before.current = document.activeElement as HTMLElement | null;
      chosen.current?.();
      setOpen({ at: { x: e.clientX, y: e.clientY } });
    };
    here.addEventListener("contextmenu", onList);
    return () => here.removeEventListener("contextmenu", onList);
  }, [area]);

  return (
    <div className={`menu${end ? " menu-end" : ""}`}>
      {!bare && <button
        ref={button}
        type="button"
        className={`${className}${dots ? " menu-dots" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-controls={open ? id : undefined}
        aria-label={dots ? label : undefined}
        title={dots ? label : undefined}
        onClick={() => setOpen(open ? null : { at: null })}
        onKeyDown={(e) => {
          if (open || e.key !== "ArrowDown") return;
          e.preventDefault();
          setOpen({ at: null });
        }}
      >
        {Icon && <Icon size={16} aria-hidden="true" />}
        {!dots && label}
        {!dots && <ChevronDown size={14} aria-hidden="true" />}
      </button>}
      {open && (
        <ActList
          id={id}
          label={label}
          entries={entries}
          at={open.at}
          onClose={(back) => {
            setOpen(null);
            if (back) (open.at ? before.current : button.current)?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
};
