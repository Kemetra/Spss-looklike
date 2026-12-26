import React, { useRef } from "react";
import { useI18n } from "../i18n";

/** The tabs of one page and the panel they control. Arrow keys follow the reading direction. */
export function PageTabs<T extends string>({
  label,
  tabs,
  current,
  onSelect,
  end,
  upright = false,
  children,
}: {
  label: string;
  tabs: { id: T; label: string }[];
  current: T;
  onSelect: (id: T) => void;
  /** Stands at the far end of the row of tabs. */
  end?: React.ReactNode;
  /** One under another, where the tabs stand beside what they show. */
  upright?: boolean;
  children: React.ReactNode;
}) {
  const { dir } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = tabs.findIndex((x) => x.id === current);
    const [back, forward] = upright ? ["ArrowUp", "ArrowDown"] : dir === "rtl" ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"];
    const next =
      e.key === forward
        ? (at + 1) % tabs.length
        : e.key === back
          ? (at - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    listRef.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
    onSelect(tabs[next].id);
  };

  return (
    <div className="stack stack-page">
      <div className={end ? "tabs-line" : undefined} style={upright ? undefined : { marginTop: -10 }}>
      <div
        ref={listRef}
        className="page-tabs"
        role="tablist"
        aria-label={label}
        aria-orientation={upright ? "vertical" : undefined}
        onKeyDown={onKeyDown}
      >
        {tabs.map((x) => (
          <button
            key={x.id}
            id={`tab-${x.id}`}
            type="button"
            role="tab"
            className="page-tab"
            aria-selected={current === x.id}
            aria-controls="page-tabpanel"
            tabIndex={current === x.id ? 0 : -1}
            onClick={() => onSelect(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>
      {end}
      </div>
      <div id="page-tabpanel" role="tabpanel" aria-labelledby={`tab-${current}`}>
        {children}
      </div>
    </div>
  );
}
