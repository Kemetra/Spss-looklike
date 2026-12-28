import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "../i18n";
import { templateText } from "../i18n/template";

/** The title of what the start page shows about a template. The person asked for it in a menu or further down, so the page and the keyboard go to it. */
export const TemplateHead: React.FC<{ title: string; onClose: () => void }> = ({ title, onClose }) => {
  const { locale } = useI18n();
  const top = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    top.current?.scrollIntoView?.({ block: "start" });
    top.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="out-head" ref={top} tabIndex={-1}>
      <h2 className="sheet-title out-grow">{title}</h2>
      <button type="button" className="btn btn-sm" onClick={onClose}>
        <X size={15} aria-hidden="true" />
        {templateText[locale].close}
      </button>
    </div>
  );
};
