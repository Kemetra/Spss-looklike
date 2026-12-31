import React, { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Technical detail on demand. Content mounts only when open, so charts measure a visible box. */
export const Disclosure: React.FC<{
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  /** Given where the page around it keeps whether it is open. */
  open?: boolean;
  onOpen?: (open: boolean) => void;
  children: React.ReactNode;
}> = ({ title, hint, defaultOpen = false, open: given, onOpen, children }) => {
  const [own, setOwn] = useState(defaultOpen);
  const open = given ?? own;
  const bodyId = useId();
  return (
    <section className="disclosure">
      <button
        type="button"
        className="disclosure-btn"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOwn(!open);
          onOpen?.(!open);
        }}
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
