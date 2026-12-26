import React, { useEffect, useId, useRef, useState } from "react";
import { Download } from "lucide-react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { forDocument, keepPicture, pngFile, sizedSvg, smallestLetters } from "./pictureFile";
import "../styles/figure-tools.css";

/** Widths that journals and theses ask for, in centimetres. */
const WIDTHS = [8.5, 16, 24] as const;
/** The drawings of one thesis are mostly saved at one size, so the last choice stays until the app is closed. */
let lastWidth: number = 16;
/** Smaller letters than these are hard to read on paper, in points. */
const READABLE = 6;

/**
 * Saves one drawing as a file: the size it has on paper is chosen first, then the kind of the file.
 * `take`: the drawing as an SVG file. `drawing` and `units`: what is on the screen, and how wide it is in its own units.
 */
export const SaveDrawing: React.FC<{ name: string; take: () => Promise<string>; drawing: () => SVGSVGElement | null; units?: number; brief?: boolean }> = ({ name, take, drawing, units, brief = false }) => {
  const { tx, locale } = useI18n();
  const group = useId();
  const menu = useRef<HTMLDetailsElement | null>(null);
  const [cm, setCm] = useState(lastWidth);
  const [letters, setLetters] = useState<number | null>(null);
  const [state, setState] = useState<"busy" | "failed" | { saved: string } | null>(null);
  // The news of a saved file goes away by itself: it stands over the drawing.
  useEffect(() => {
    if (state === null || typeof state === "string") return;
    const timer = window.setTimeout(() => setState(null), 6000);
    return () => window.clearTimeout(timer);
  }, [state]);
  const about: Record<(typeof WIDTHS)[number], string> = {
    8.5: tx("one column of a journal", "عمود واحد في مجلة"),
    16: tx("the width of a page", "عرض الصفحة"),
    24: tx("a page on its side", "صفحة بالعرض"),
  };
  const opened = () => {
    setCm(lastWidth);
    setState(null);
    const svg = drawing();
    setLetters(svg ? smallestLetters(svg, units) : null);
    menu.current?.querySelector<HTMLElement>("input:checked")?.focus();
  };
  const save = async (kind: "svg" | "png" | "pdf", dpi = 300) => {
    if (!menu.current || state === "busy") return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
    setState("busy");
    try {
      const svg = await take();
      const picture = kind === "png" ? await pngFile(svg, cm, dpi) : sizedSvg(kind === "pdf" ? forDocument(svg) : svg, cm);
      const saved = await keepPicture(tx("Save the drawing", "احفظ الرسم"), name, kind, picture);
      setState(saved ? { saved } : null);
    } catch {
      setState("failed");
    }
  };
  const points = letters === null ? null : letters * (cm / 2.54) * 72;
  const written = points === null ? "" : new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(points);
  const label = tx("Save the drawing", "احفظ الرسم");
  return (
    <>
      <details
        ref={menu}
        className="save-drawing"
        onToggle={(e) => e.currentTarget.open && opened()}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && e.currentTarget.removeAttribute("open")}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !e.currentTarget.open) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }}
      >
        <summary className={brief ? "fig-tool" : "btn btn-sm"} title={label} aria-label={brief ? `${label}: ${name}` : undefined}>
          <Download size={brief ? 16 : 15} aria-hidden="true" />
          {!brief && <span>{state === "busy" ? tx("Saving…", "جارٍ الحفظ…") : label}</span>}
        </summary>
        {/* A press beside a button stays inside the menu. */}
        <div tabIndex={-1}>
          <fieldset>
            <legend>{tx("Width on paper", "العرض على الورق")}</legend>
            {WIDTHS.map((w) => (
              <label key={w}>
                <input type="radio" name={group} checked={cm === w} onChange={() => setCm((lastWidth = w))} />
                <span>
                  <strong>{locale === "ar" ? `${w} سم` : `${w} cm`}</strong> {about[w]}
                </span>
              </label>
            ))}
            {points !== null && (
              <p className={points < READABLE ? "is-small" : undefined}>
                {points < READABLE
                  ? tx(`The smallest letters will be about ${written} points. That is hard to read, so choose a larger width.`, `أصغر حروف في الرسم ستكون ${written} نقطة تقريبًا، وهي صعبة القراءة، فاختر عرضًا أكبر.`)
                  : tx(`The smallest letters will be about ${written} points.`, `أصغر حروف في الرسم ستكون ${written} نقطة تقريبًا.`)}
              </p>
            )}
          </fieldset>
          <button type="button" onClick={() => save("png", 300)}>
            <strong>PNG 300 DPI</strong> {tx("for Word and slides", "لبرنامج Word والعروض")}
          </button>
          <button type="button" onClick={() => save("png", 600)}>
            <strong>PNG 600 DPI</strong> {tx("for print", "للطباعة")}
          </button>
          <button type="button" onClick={() => save("svg")}>
            <strong>SVG</strong> {tx("lines that stay sharp at any size", "خطوط تظل حادة بأي حجم")}
          </button>
          {api.isTauri() && (
            <button type="button" onClick={() => save("pdf")}>
              <strong>PDF</strong> {tx("sharp lines, for a journal", "خطوط حادة، للنشر في مجلة")}
            </button>
          )}
        </div>
      </details>
      <span className="save-drawing-state" role="status">
        {state === "busy" && brief && tx("Saving…", "جارٍ الحفظ…")}
        {state === "failed" && tx("The drawing was not saved. If a file with this name is open in another program, close it and try again.", "لم يُحفظ الرسم. إذا كان هناك ملف بالاسم نفسه مفتوح في برنامج آخر، فأغلقه وحاول مرة أخرى.")}
        {state !== null && typeof state === "object" && (
          <>
            {tx("Saved:", "حُفظ:")} <bdi>{state.saved}</bdi>
          </>
        )}
      </span>
    </>
  );
};
