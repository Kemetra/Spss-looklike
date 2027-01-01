import "../styles/copy-part.css";
import React, { createContext, useMemo, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { useI18n } from "../i18n";
import { copiedText } from "../i18n/copied";
import { listInOrder, setText } from "../look";
import type { AnalysisReport } from "../types/dataAnalysis";
import { usePassing } from "./usePassing";

/** On a page where parts of a result can be copied: what goes along with each of them, such as a warning about the result. Null where nothing is copied. */
export interface Along {
  /** With every part. */
  warnings: string[];
  /** With a table: what stands under the result, such as what its stars mean. */
  notes: string[];
}
export const CopyWith = createContext<Along | null>(null);

/** What goes along with every part of a result: its warnings, and `beside`, what a file says under it, such as that its numbers are old. */
export const useAlong = (report: AnalysisReport, notes: string[], beside = ""): Along =>
  useMemo(() => {
    const said = (lines: string[]) => lines.filter(Boolean).map((l) => setText(listInOrder(l, report.locale)));
    const warnings = said([...(report.cautions ?? []), beside]);
    return { warnings, notes: said(notes).filter((n) => !warnings.includes(n)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- The notes are a new list with the same words each time.
  }, [report, beside, notes.join("\n")]);

/** Copies one part of a result for Word. `of`: its name, where a page has several. */
export const CopyPart: React.FC<{ what: "table" | "drawing" | "sentence"; of?: string; copy: () => Promise<void> }> = ({ what, of, copy }) => {
  const { locale } = useI18n();
  const t = copiedText[locale];
  const [state, setState] = useState<"busy" | "done" | "failed" | null>(null);
  const news = useRef<HTMLSpanElement | null>(null);
  usePassing(news, state === "done" && state, 8000, () => setState(null));
  const press = async () => {
    setState("busy");
    try {
      await copy();
      setState("done");
    } catch {
      setState("failed");
    }
  };
  return (
    <span className="copy-part">
      <button type="button" className="btn btn-sm" aria-label={of ? `${t[what]}: ${of}` : undefined} onClick={press} disabled={state === "busy"}>
        <Copy size={15} aria-hidden="true" />
        {t[what]}
      </button>
      <span ref={news} role="status" className={state === "done" || state === "failed" ? "copy-news" : undefined}>
        {state === "done" ? t.done : state === "failed" ? t.failed : ""}
      </span>
    </span>
  );
};
