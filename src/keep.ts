import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { isDiskFull } from "./i18n/unknownError";

/** Long enough for a few quick changes, short enough that hardly anything is ever waiting. */
const SOON = 400;
/** Someone who types without a pause is kept as well. */
const LATEST = 2000;
/** A write that failed is tried again by itself: another program may have held the place for a moment only. */
const AGAIN = 5000;

const waiting = new Set<() => Promise<unknown>>();
/** Whose last write failed, and whether that was for want of room on the disk. */
const failing = new Map<object, boolean>();
const watchers = new Set<() => void>();
const mark = (who: object, failed: boolean, full = false) => {
  if (failing.get(who) === (failed ? full : undefined)) return;
  if (failed) failing.set(who, full);
  else failing.delete(who);
  watchers.forEach((tell) => tell());
};
const watch = (tell: () => void) => {
  watchers.add(tell);
  return () => void watchers.delete(tell);
};

/** Writes everything that still waits, for a window that is about to close. Returns whether all of it is kept now. */
export const keepNow = async () => {
  const all = () => Promise.all([...waiting].map((write) => write()));
  await all();
  // What was being written just then, and failed, waits again.
  if (failing.size > 0) await all();
  return failing.size === 0;
};

/** Whether some of the work is not being kept on this computer at the moment, and whether a full disk is why. */
export const useNotKept = () => useSyncExternalStore(watch, (): boolean | "full" => ([...failing.values()].includes(true) ? "full" : failing.size > 0));

/** Keeps a changing value on this computer: soon after a change, one write after another, so an older value never lands after a newer one. */
export function useKeeper<T>(write: (value: T) => Promise<unknown>) {
  const latest = useRef(write);
  latest.current = write;
  const next = useRef<{ value: T; since: number; timer: number; turn: number } | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const who = useRef({});
  /** Whoever waits to hear that the newest value is kept. */
  const listening = useRef<((kept: boolean) => void)[]>([]);
  const newest = useRef(0);
  const here = useRef(true);

  const now = useCallback((): Promise<unknown> => {
    const due = next.current;
    if (!due) return writes.current;
    clearTimeout(due.timer);
    next.current = null;
    writes.current = writes.current.then(() => latest.current(due.value)).then(
      () => (mark(who.current, false), true),
      (error) => {
        if (here.current) mark(who.current, true, isDiskFull(error));
        // Nothing newer is on its way, so this value still has to be kept.
        if (here.current && !next.current) next.current = { value: due.value, since: Date.now(), timer: window.setTimeout(now, AGAIN), turn: due.turn };
        return false;
      },
    );
    writes.current.then((kept) => {
      // An older value that lands says nothing about the one that still waits.
      if (due.turn === newest.current) listening.current.splice(0).forEach((tell) => tell(kept as boolean));
    });
    return writes.current;
  }, []);

  /** `then` hears whether the value was kept, or the newest one when others came after it. */
  const keep = useCallback((value: T, then?: (kept: boolean) => void) => {
    const since = next.current?.since ?? Date.now();
    clearTimeout(next.current?.timer);
    const wait = Math.max(0, Math.min(SOON, since + LATEST - Date.now()));
    next.current = { value, since, timer: window.setTimeout(now, wait), turn: (newest.current += 1) };
    if (then) listening.current.push(then);
  }, [now]);

  /** The value could not be read at the start, so nothing is written over it. */
  const stop = useCallback(() => mark(who.current, true), []);

  useEffect(() => {
    const me = who.current;
    here.current = true;
    waiting.add(now);
    return () => {
      here.current = false;
      waiting.delete(now);
      clearTimeout(next.current?.timer);
      mark(me, false);
    };
  }, [now]);

  return { keep, now, stop };
}
