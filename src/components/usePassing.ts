import { useEffect, type RefObject } from "react";

/** Good news goes away by itself after `ms`, but never from under the pointer or the keyboard: it can hold something to press. */
export function usePassing(box: RefObject<HTMLElement | null>, news: unknown, ms: number, clear: () => void) {
  useEffect(() => {
    if (!news) return;
    let timer = 0;
    const later = () => {
      timer = window.setTimeout(() => (box.current?.matches(":hover, :focus-within") ? later() : clear()), ms);
    };
    later();
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `clear` is made anew at each drawing, and must not start the time again.
  }, [news, ms]);
}
