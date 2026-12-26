import React, { useEffect, useRef, useState } from "react";
import { MessageSquareText } from "lucide-react";
import { useI18n } from "../i18n";
import { mapChangeText } from "../i18n/mapChange";
import { RequestBar } from "./RequestBar";

/** The way to a question or a request from any page, in the bar at the top. */
export const RequestButton: React.FC<{ onAsk: (request: string) => void }> = ({ onAsk }) => {
  const t = mapChangeText[useI18n().locale];
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="rq-top"
      ref={box}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" className="top-language" aria-expanded={open} aria-label={t.top} title={t.bar} onClick={() => setOpen(!open)}>
        <MessageSquareText size={17} aria-hidden="true" />
        <span>{t.top}</span>
      </button>
      {open && (
        <div className="rq-pop" role="dialog" aria-label={t.top}>
          <RequestBar
            focus
            onAsk={(text) => {
              setOpen(false);
              onAsk(text);
            }}
          />
          <p className="tm-muted">{t.examples}</p>
        </div>
      )}
    </div>
  );
};
