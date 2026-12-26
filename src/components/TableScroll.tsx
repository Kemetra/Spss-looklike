import React, { useCallback, useEffect, useRef, useState } from "react";

/** The place of a table that can be wider than the page. Only when it is, the keyboard can reach it and move it, and it is read aloud with its name. */
export const TableScroll: React.FC<{ name: string; dir?: "ltr"; className?: string; children: React.ReactElement }> = ({ name, dir, className = "", children }) => {
  const [wide, setWide] = useState(false);
  const watcher = useRef<ResizeObserver | null>(null);
  const place = useCallback((box: HTMLDivElement | null) => {
    watcher.current?.disconnect();
    if (!box) return;
    watcher.current = new ResizeObserver(() => setWide(box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1));
    watcher.current.observe(box);
    if (box.firstElementChild) watcher.current.observe(box.firstElementChild);
  }, []);
  useEffect(() => () => watcher.current?.disconnect(), []);
  return (
    <div ref={place} className={`table-scroll ${className}`.trim()} dir={dir} {...(wide && { role: "group", tabIndex: 0, "aria-label": name })}>
      {children}
    </div>
  );
};
