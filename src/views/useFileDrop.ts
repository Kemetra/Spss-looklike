import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

export type DroppedAs = "data" | "thesis" | "spss";
const DATA = ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv", "txt", "sav", "zsav"];

/** What a file dropped on the window is, by its name. */
export function droppedAs(path: string): DroppedAs | null {
  const extension = /\.([^.\\/]+)$/.exec(path)?.[1].toLowerCase() ?? "";
  return extension === "tsout" ? "thesis" : extension === "spv" ? "spss" : DATA.includes(extension) ? "data" : null;
}

/** Files dropped on the window from outside. Returns whether some are held over it now. */
export function useFileDrop(onDrop: (paths: string[]) => void): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onDrop);
  latest.current = onDrop;
  useEffect(() => {
    if (!api.isTauri()) return;
    let live = true;
    let stop: (() => void) | undefined;
    import("@tauri-apps/api/webview")
      .then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
          if (payload.type === "enter") setOver(payload.paths.length > 0);
          else if (payload.type !== "over") setOver(false);
          if (payload.type === "drop" && payload.paths.length > 0) latest.current(payload.paths);
        }),
      )
      .then((off) => {
        if (live) stop = off;
        else off();
      })
      // Without it the buttons still open every file.
      .catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }, []);
  return over;
}
