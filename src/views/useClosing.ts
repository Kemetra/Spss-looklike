import { useEffect, useRef } from "react";
import { api } from "../api/client";
import { keepNow } from "../keep";

/** Before the window closes, everything that still waits is written. `onStay` hears that a running study keeps it open. */
export function useClosing(onStay: () => void) {
  const latest = useRef(onStay);
  latest.current = onStay;
  useEffect(() => {
    if (!api.isTauri()) return;
    let live = true;
    let stops: (() => void)[] = [];
    const finish = async () => {
      // A title or a name counts once the person leaves its box, and the page needs a moment to take it in.
      (document.activeElement as HTMLElement | null)?.blur?.();
      await new Promise((r) => setTimeout(r, 60));
      await api.finishClosing(await keepNow());
    };
    import("@tauri-apps/api/event")
      .then(({ listen }) => Promise.all([listen("closing", () => void finish().catch(() => {})), listen("stay-open", () => latest.current())]))
      .then((all) => {
        if (live) stops = all;
        else all.forEach((stop) => stop());
      })
      // Without it the window closes by itself after a moment.
      .catch(() => {});
    return () => {
      live = false;
      stops.forEach((stop) => stop());
    };
  }, []);
}
