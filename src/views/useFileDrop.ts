import { useEffect, useRef, useState } from "react";
import { DATA_EXTENSIONS, SPSS_OUTPUT, STUDY_PACK, api } from "../api/client";

export type DroppedAs = "data" | "thesis" | "study" | "template" | "spss";

/** Files with no table that people try all the same. The page of the data says what to do with each. */
const NOT_DATA = ["numbers", "pdf", "doc", "docx", "sps", "por"];

/** What a file is, by its name: one that was dropped on the window or chosen in the window for all files. */
export function droppedAs(path: string): DroppedAs | null {
  const extension = /\.([^.\\/]+)$/.exec(path)?.[1].toLowerCase() ?? "";
  return extension === "tsout" ? "thesis" : extension === STUDY_PACK ? "study" : extension === "tstemplate" ? "template" : SPSS_OUTPUT.includes(extension) ? "spss" : [...DATA_EXTENSIONS, ...NOT_DATA].includes(extension) ? "data" : null;
}

/** The one to open among several: a questionnaire in Word often comes along with the answers. */
export const firstToOpen = (paths: string[]) => {
  const known = paths.filter((p) => droppedAs(p) !== null);
  return known.find((p) => !NOT_DATA.some((e) => p.toLowerCase().endsWith(`.${e}`))) ?? known[0];
};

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
