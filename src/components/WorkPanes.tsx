import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { useI18n } from "../i18n";
import "../styles/workspace.css";

const WIDTH_KEY = "thesis-studio-setup-width";
const FOLD_KEY = "thesis-studio-setup-folded";
export const SETUP = { least: 272, usual: 330, wide: 440, chapter: 390, papers: 340, viva: 340, comments: 340, prior: 340, words: 340, most: 640 };

/** A choice about the screen that this computer remembers. */
export const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private storage unavailable: the choice lasts for this session only.
  }
};
/** Less than this is no room for a result with a drawing and tables. */
const RESULT_LEAST = 480;
/** A narrower window has no room for two panes. Larger letters need as much more of it. */
const TWO_PANES = 880;
const isNarrow = () => window.innerWidth <= TWO_PANES * (Number(document.documentElement.style.getPropertyValue("--text-scale")) || 1);
function useNarrow() {
  const [narrow, setNarrow] = useState(isNarrow);
  useEffect(() => {
    const look = () => setNarrow(isNarrow());
    look();
    window.addEventListener("resize", look);
    // The size of the letters is a style of the page.
    const letters = new MutationObserver(look);
    letters.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => {
      window.removeEventListener("resize", look);
      letters.disconnect();
    };
  }, []);
  return narrow;
}
/** What scrolls when a result is read: its pane, or the page where the panes stand under one another. */
export const scrollerOf = (part: HTMLElement | null) => part?.closest<HTMLElement>(".panes[data-stacked]")?.closest<HTMLElement>(".main-content") ?? part?.closest<HTMLElement>(".pane-main") ?? null;

const within = (v: number) => Math.round(Math.min(SETUP.most, Math.max(SETUP.least, v)));

interface Focus {
  /** The result alone, without the menu and the choices. */
  focused: boolean;
  setFocused: (on: boolean) => void;
  /** Brings the choices back beside the result. */
  unfold: () => void;
}
const FocusContext = createContext<Focus>({ focused: false, setFocused: () => {}, unfold: () => {} });
export const useFocus = () => useContext(FocusContext);

/** The choices of an analysis beside its result. The line between them can be moved, and the choices fold to a strip. */
export const WorkPanes: React.FC<{
  setupLabel: string;
  setup: React.ReactNode;
  /** What the choices are about, on the strip that stays when they are folded. */
  strip: string;
  /** Drawings and long lists of axes begin with more room, and keep a width of their own. */
  wide?: boolean;
  /** The pages of the thesis have a width of their own too. */
  place?: "chapter" | "papers" | "viva" | "comments" | "prior" | "words";
  /** There is no result yet, and the choices take the whole page. */
  alone?: boolean;
  /** There is a result to read. */
  done?: boolean;
  /** The question stands over both panes and is enough for most, so the choices begin folded. */
  top?: (choices: { open: boolean; toggle: () => void }) => React.ReactNode;
  /** Something that has to be answered is only among the choices. */
  needed?: boolean;
  children: React.ReactNode;
}> = ({ setupLabel, setup, strip, wide = false, place, alone = false, done = false, top, needed = false, children }) => {
  const { dir, tx } = useI18n();
  const key = place ? `${WIDTH_KEY}-${place}` : wide ? `${WIDTH_KEY}-wide` : WIDTH_KEY;
  const usual = place ? SETUP[place] : wide ? SETUP.wide : SETUP.usual;
  const asked = top !== undefined;
  const foldKey = place ? `${FOLD_KEY}-${place}` : asked ? `${FOLD_KEY}-question` : FOLD_KEY;
  const kept = useCallback(() => (asked ? read(foldKey) !== "no" : read(foldKey) === "yes"), [asked, foldKey]);
  const [hide, showAgain] = place
    ? [tx(`Hide: ${setupLabel}`, `أخفِ ${setupLabel}`), tx(`Show: ${setupLabel}`, `أظهر ${setupLabel}`)]
    : [tx("Hide the choices", "أخفِ الاختيارات"), tx("Show the choices", "أظهر الاختيارات")];
  const [widths, setWidths] = useState<Record<string, number>>({});
  const width = widths[key] ?? within(Number(read(key)) || usual);
  const setWidth = useCallback((to: number) => setWidths((w) => ({ ...w, [key]: to })), [key]);
  const [folded, setFolded] = useState(kept);
  const [focused, setFocused] = useState(false);
  const narrow = useNarrow();
  const panes = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const fold = (on: boolean) => {
    setFolded(on);
    keep(foldKey, on ? "yes" : "no");
  };
  const unfold = () => {
    setFocused(false);
    if (folded) fold(false);
  };
  const resize = (to: number) => {
    const next = within(to);
    setWidth(next);
    keep(key, String(next));
  };

  // In a small window the choices make room when the first result comes. That is not the person's choice, so it is not kept for the next time.
  const taken = useRef(width);
  useEffect(() => {
    taken.current = width;
  });
  useEffect(() => {
    const all = panes.current?.clientWidth ?? 0;
    setFolded(kept() || (done && all > 0 && (narrow || all - taken.current < RESULT_LEAST)));
    // There is nothing to look at alone any more, and the choices are needed.
    if (!done) setFocused(false);
  }, [done, narrow, kept]);
  // Opened for what has to be answered, the choices stay open until the result comes, so that nothing moves under the hand.
  useEffect(() => {
    if (needed) setFolded(false);
  }, [needed]);

  // The menu and the bar above belong to the shell, which only needs to know that they are not wanted now.
  useEffect(() => {
    if (!focused) return;
    document.documentElement.dataset.focus = "yes";
    const leave = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog], dialog[open]")) setFocused(false);
    };
    document.addEventListener("keydown", leave);
    return () => {
      delete document.documentElement.dataset.focus;
      document.removeEventListener("keydown", leave);
    };
  }, [focused]);

  const step = (e: React.KeyboardEvent) => {
    const wider = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const narrower = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
    const to = e.key === wider ? width + 16 : e.key === narrower ? width - 16 : e.key === "Home" ? SETUP.least : e.key === "End" ? SETUP.most : null;
    if (to === null) return;
    e.preventDefault();
    resize(to);
  };
  const [Close, Open] = dir === "rtl" ? [PanelRightClose, PanelRightOpen] : [PanelLeftClose, PanelLeftOpen];
  const hidden = !alone && (folded || focused);

  return (
    <FocusContext.Provider value={{ focused, setFocused, unfold }}>
      {top && (
        <div className="pane-top" hidden={focused}>
          {top({ open: !hidden, toggle: () => (hidden ? unfold() : fold(true)) })}
        </div>
      )}
      <div ref={panes} className="panes" data-place={place} data-folded={hidden || undefined} data-alone={alone || undefined} data-stacked={narrow || undefined} style={{ "--setup-width": `${width}px` } as React.CSSProperties}>
        {/* Hidden and not taken away, so that nothing typed is lost. */}
        <div className="pane-setup" hidden={hidden}>
          {!alone && <button type="button" className="pane-fold" onClick={() => fold(true)} title={hide} aria-label={hide}>
            <Close size={17} aria-hidden="true" />
          </button>}
          {setup}
        </div>
        {hidden && !focused && !top && (
          <button type="button" className="pane-strip" onClick={() => fold(false)} title={showAgain}>
            <Open size={17} aria-hidden="true" />
            <span>{strip}</span>
          </button>
        )}
        {!hidden && !alone && (
          <div
            className="pane-line"
            role="separator"
            aria-orientation="vertical"
            aria-label={tx(`Width of: ${setupLabel}`, `عرض: ${setupLabel}`)}
            aria-valuemin={SETUP.least}
            aria-valuemax={SETUP.most}
            aria-valuenow={width}
            tabIndex={0}
            onKeyDown={step}
            onDoubleClick={() => resize(usual)}
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const box = panes.current?.getBoundingClientRect();
              if (dragging.current && box) setWidth(within(dir === "rtl" ? box.right - e.clientX : e.clientX - box.left));
            }}
            onPointerUp={() => {
              dragging.current = false;
              resize(width);
            }}
            onPointerCancel={() => (dragging.current = false)}
          />
        )}
        <div className="pane-main">{children}</div>
      </div>
    </FocusContext.Provider>
  );
};
