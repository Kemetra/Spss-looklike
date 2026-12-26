import { useCallback, useEffect, useRef, useState } from "react";

/** How much space an element has, now and when it changes. Null until it is known. */
export function useRoom<T extends HTMLElement>(): [ref: (el: T | null) => void, room: { w: number; h: number } | null] {
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  const watcher = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    watcher.current?.disconnect();
    if (!el) return;
    watcher.current = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    watcher.current.observe(el);
  }, []);
  useEffect(() => () => watcher.current?.disconnect(), []);
  return [ref, room];
}
