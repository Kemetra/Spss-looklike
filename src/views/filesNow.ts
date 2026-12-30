import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Preparation, Reading } from "../types/dataAnalysis";
import type { Contents, Made, SavedSession } from "./analysisChoices";
import type { OutputItem } from "./outputs";
import type { Step } from "./repeat";
import type { Touched, Unsure } from "./touched";

/** A data file as it stands on the disk now. `rows` is known once the app has read these contents. */
export interface FileNow extends Contents {
  rows: number | null;
}
type Read = Pick<SavedSession, "source" | "sheet" | "encoding"> & { reading?: Reading | null };
/** What is on the disk where something was read from; null when nothing is known about it. */
export type FilesNow = (read: Read) => FileNow | null;
export const NO_FILES: FilesNow = () => null;

/** Every page asks the same about its results, so the answers stand above all of them. */
export interface DataToday {
  files: FilesNow;
  /** Results that were calculated before their file changed. */
  old: Step[];
  /** The data of a result as they are prepared today; null when they are not in the thesis any more. */
  preparedNow: (made: Made) => SavedSession | null;
  /** Shows how these results are calculated again; null while that is not possible. */
  again: ((steps: Step[], /** Calculates them too, when nothing is left to ask. */ atOnce?: boolean) => void) | null;
  /** Results of the same file that rest on something that was decided in another way since. */
  touched?: Touched[];
  /** The hypotheses, counted from 1, that rest on these results. */
  hypothesesOf?: (touched: Touched[]) => number[];
  /** The results that a preparation of the open data would reach as well. */
  wouldTouch?: (next: Preparation) => Touched[];
  /** Results of which nobody can tell whether a changed axis belongs in them, now and after a preparation of the open data. */
  unsure?: Unsure[];
  wouldBeUnsure?: (next: Preparation) => Unsure[];
  /** Whether an older result holds a score that came with the open file against its own answers, and does not say so. */
  unsaid?: (item: OutputItem) => boolean;
  /** How many results could be calculated again. */
  results?: number;
}
export const DataTodayContext = createContext<DataToday>({ files: NO_FILES, old: [], preparedNow: () => null, again: null });
export const useDataToday = () => useContext(DataTodayContext);

/** Often enough for someone who has the spreadsheet open beside the app. A file that nobody touched costs one look at its date. */
const LOOK_EVERY = 8000;

const keyOf = ({ source, sheet, encoding, reading }: Read) => JSON.stringify(source.type === "file" ? [source.path, sheet, encoding, reading ?? null] : null);

type Known = Read & Pick<SavedSession, "sha256" | "contents">;
/**
 * Looks at the files behind the open data and the results again and again, because nothing else tells that new answers came.
 * `skips`: places that the app does not open by itself.
 */
export function useFilesNow(works: Known[], skips: (work: Read) => boolean) {
  const [found, setFound] = useState<Record<string, FileNow>>({});
  const latest = useRef({ works, skips });
  latest.current = { works, skips };
  const looking = useRef(false);
  /** The files became others while the app was looking, so that look says nothing about them. */
  const missed = useRef(false);

  const look = useCallback(async () => {
    if (looking.current) return;
    const { works, skips } = latest.current;
    const places = new Map<string, Known[]>();
    for (const work of works) if (work.source.type === "file" && !skips(work)) places.set(keyOf(work), [...(places.get(keyOf(work)) ?? []), work]);
    if (places.size === 0) return;
    looking.current = true;
    try {
      const wanted = [...places.values()].map((all) => {
        const { source, sheet, encoding, reading } = all[0];
        return { path: source.type === "file" ? source.path : "", sheet, encoding, reading, known: [...new Set(all.map((w) => w.sha256))] };
      });
      const now = await api.filesNow(wanted);
      setFound((before) => {
        const next = Object.fromEntries([...places].flatMap(([key, known], i): [string, FileNow][] => {
          const file = now[i];
          // Another program may be writing it at this moment, so what was known stays.
          if (!file) return before[key] ? [[key, before[key]]] : [];
          const { sha256, table } = file;
          return [[key, { sha256, contents: table?.contents ?? known.find((w) => w.sha256 === sha256 && w.contents)?.contents ?? null, rows: table?.rows ?? null }]];
        }));
        return JSON.stringify(next) === JSON.stringify(before) ? before : next;
      });
    } catch {
      // Without an answer every page goes by the open data, as before.
    } finally {
      looking.current = false;
      if (missed.current) {
        missed.current = false;
        void look();
      }
    }
  }, []);

  const about = works.map((w) => `${keyOf(w)} ${w.sha256}`).join("|");
  useEffect(() => {
    missed.current = looking.current;
    void look();
  }, [about, look]);
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === "visible") void look();
    };
    const timer = window.setInterval(seen, LOOK_EVERY);
    window.addEventListener("focus", seen);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", seen);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [look]);

  const files = useMemo<FilesNow>(() => (read) => found[keyOf(read)] ?? null, [found]);
  return { files, look };
}
