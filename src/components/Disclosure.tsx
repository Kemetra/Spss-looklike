import React, { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Technical detail on demand. Content mounts only when open, so charts measure a visible box. */
export const Disclosure: React.FC<{
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  /** For a button elsewhere that leads here. */
  id?: string;
  children: React.ReactNode;
}> = ({ title, hint, defaultOpen = false, id, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className="disclosure" id={id}>
      <button
        type="button"
        className="disclosure-btn"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDown size={17} aria-hidden="true" />
        <span>{title}</span>
        {hint && <span className="disclosure-hint">{hint}</span>}
      </button>
      <div id={bodyId} className="disclosure-body" hidden={!open}>
        {open && children}
      </div>
    </section>
  );
};
