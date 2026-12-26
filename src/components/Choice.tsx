import React, { useId } from "react";
import { Mixed } from "./Mixed";

/** One choice among a few, all of them on the page, with what it means under it. */
export function Choice<T extends string | number | boolean>({ label, hint, value, options, onChange }: {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onChange: (value: T) => void;
}): React.ReactElement {
  const id = useId();
  return (
    <div className="choice">
      <span className="choice-label" id={id}>
        {label}
      </span>
      <div className="tabs" role="group" aria-labelledby={id} aria-describedby={hint ? `${id}-hint` : undefined}>
        {options.map((o) => (
          <button key={String(o.value)} type="button" className="tab-btn" lang={o.lang} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
            <Mixed>{o.label}</Mixed>
          </button>
        ))}
      </div>
      {hint && (
        <span className="sheet-meta choice-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}
